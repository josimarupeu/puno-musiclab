// Etapa 3 — Auditoría (cadena, triggers, transacción, respaldo idempotente), diario con identidad,
// registro de seguridad ante restauraciones, migración 0002 (datos intactos, interrupción, vaciado único del
// diario antiguo), identidad de la instalación y ausencia de secretos en texto plano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../../electron/backend/database/connection.ts';
import { getSchemaVersion, migrate, MigrationError } from '../../electron/backend/database/migrator.ts';
import { MIGRATIONS } from '../../electron/backend/database/migrations/index.ts';
import { buildPaths, ensureDirectories } from '../../electron/backend/database/paths.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { attachSecurity } from '../../electron/backend/security/setupSecurity.ts';
import { SecurityLedger, reconcileWithLedger, stateFromDb } from '../../electron/backend/security/securityLedger.ts';
import { loadInstallation } from '../../electron/backend/system/installation.ts';
import { executeCommand } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import { PendingJournal } from '../../electron/backend/journal/pendingJournal.ts';
import { JournalService } from '../../electron/backend/journal/journalService.ts';
import { AuthService } from '../../electron/backend/auth/authService.ts';
import { AccountsService } from '../../electron/backend/auth/accounts.ts';
import { createBackend } from '../../electron/backend/index.ts';
import { toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import type { DomainCommand } from '../../src/shared/commands.ts';
import { clone, freshDb, tempDir, testActor, UNUSABLE_HASH, fakeSafeStorage } from './helpers.ts';

const DEVICE = '01900000-0000-7000-8000-0000000000cc';
let k = 0;
const env = (command: DomainCommand) => validateCommand({ sessionId: 'sesion-seguridad-datos', seq: ++k, commandId: `cmd-seg-${k}-${Date.now()}`, command });

function secured(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, DEVICE);
  seedDemoIfEmpty(ctx);
  return ctx;
}

function actorIn(ctx: DbContext, role: 'admin' | 'docente' | 'estudiante', id: string, studentId: string | null = null) {
  ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  return testActor(role, { userId: id, username: id, studentId, permissions: ctx.security!.permissionsOf(role) });
}

// ------------------------------------------------------------------ auditoría
test('auditoría: misma transacción que la operación, cadena verificable, solo inserción y detección de alteraciones', () => {
  const ctx = secured();
  const admin = actorIn(ctx, 'admin', 'u-admin');
  const b = loadSnapshot(ctx);
  executeCommand(ctx, env({ type: 'instruments.update', payload: { instrument: { ...clone(b.instruments[0]), name: 'Cambio auditado' } } }), HANDLERS, admin);
  // Operación revertida (referencia rota) → NINGÚN registro 'ok' de esa operación
  const before = (ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n;
  assert.throws(() => executeCommand(ctx, env({ type: 'lessons.save', payload: { lesson: { ...clone(b.lessons[0]), id: 'lec-rota', courseId: 'no-existe' } } }), HANDLERS, admin));
  assert.equal((ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n, before, 'se revirtió junto con la operación');
  // El fallo se registra APARTE con resultado 'error'
  ctx.audit!.record({ action: 'ipc.db:command', outcome: 'error', actor: admin, details: { codigo: 'CONSTRAINT' } });
  const rows = ctx.db.prepare('SELECT action, outcome, actor_username, device_id, device_seq FROM audit_log ORDER BY rowid').all() as Array<{ action: string; outcome: string; device_seq: number; device_id: string }>;
  assert.ok(rows.some((r) => r.action === 'command.instruments.update' && r.outcome === 'ok'));
  assert.ok(rows.some((r) => r.outcome === 'error'));
  assert.deepEqual(rows.map((r) => r.device_seq), rows.map((_, i) => i + 1), 'secuencia por equipo sin huecos');
  assert.ok(rows.every((r) => r.device_id === DEVICE));
  assert.deepEqual(ctx.audit!.verify(), { ok: true, checked: rows.length, brokenAt: null, gaps: 0 });
  assert.throws(() => ctx.db.prepare("UPDATE audit_log SET outcome = 'ok'").run(), /solo inserción/);
  assert.throws(() => ctx.db.prepare('DELETE FROM audit_log').run(), /solo inserción/);
  // Quien controla el archivo puede quitar los triggers: la cadena detecta una alteración PARCIAL
  ctx.db.exec('DROP TRIGGER trg_audit_no_update');
  ctx.db.prepare("UPDATE audit_log SET actor_username = 'otra persona' WHERE device_seq = 1").run();
  const v = ctx.audit!.verify();
  assert.equal(v.ok, false);
  assert.ok(v.brokenAt);
  ctx.db.close();
});

test('auditoría: archivo de respaldo cuando SQLite falla; importación interrumpida y repetida sin duplicados', () => {
  const ctx = secured();
  ctx.audit!.failNextWrites = 2;
  ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: 'alguien' });
  ctx.audit!.record({ action: 'auth.lock', outcome: 'ok', actorUsername: 'alguien' });
  const file = path.join(ctx.paths.auditDir, 'audit-fallback.jsonl');
  const content = fs.readFileSync(file, 'utf8');
  assert.equal(content.trim().split('\n').length, 2);
  assert.deepEqual(ctx.audit!.importFallback(), { imported: 2, skipped: 0 });
  // "Caída" antes de vaciar el archivo: se repite la importación → nada duplicado
  fs.writeFileSync(file, content);
  assert.deepEqual(ctx.audit!.importFallback(), { imported: 0, skipped: 2 });
  assert.equal((ctx.db.prepare("SELECT count(*) n FROM audit_log WHERE action IN ('auth.login','auth.lock')").get() as { n: number }).n, 2);
  assert.equal(ctx.audit!.verify().ok, true);
  ctx.db.close();
});

// ------------------------------------------------------------------ diario con identidad
test('diario: las operaciones de un usuario NUNCA se ejecutan con la sesión de otro; se aplican con la de su autor', () => {
  const ctx = secured();
  const ana = actorIn(ctx, 'docente', 'u-ana');
  const beto = actorIn(ctx, 'docente', 'u-beto');
  const journal = new PendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const svc = new JournalService(ctx, journal, HANDLERS, () => 'transient');
  const b = loadSnapshot(ctx);
  svc.journalOnly({ kind: 'command', sessionId: 'sesion-de-ana-1', commandId: 'cmd-pendiente-de-ana', command: { type: 'instruments.update', payload: { instrument: { ...clone(b.instruments[0]), name: 'Cambio de Ana' } } } }, ana);
  svc.drain(null, beto);
  assert.equal(loadSnapshot(ctx).instruments[0].name, b.instruments[0].name, 'Beto no ejecuta lo de Ana');
  assert.equal(journal.size(), 1);
  // Ana pierde el permiso: al volver, su operación se rechaza (conservada en rechazadas), no se aplica
  ctx.security!.setPermission('docente', 'instruments.manage', false, 'u-admin', ctx.now());
  const anaNow = testActor('docente', { userId: 'u-ana', username: 'u-ana', permissions: ctx.security!.permissionsOf('docente') });
  const svc2 = new JournalService(ctx, journal, HANDLERS, (e) => (toDbError(e).code === 'FORBIDDEN' ? 'permanent' : 'transient'));
  const r = svc2.recoverFor(anaNow, { source: 'actual', corruptCopies: [], unrecoverable: false });
  assert.deepEqual([r.applied, r.rejected, journal.size()], [0, 1, 0]);
  assert.equal(journal.rejectedEntries()[0].actorUserId, 'u-ana');
  assert.equal(loadSnapshot(ctx).instruments[0].name, b.instruments[0].name);
  ctx.db.close();
});

// ------------------------------------------------------------------ restauración y registro de seguridad
test('restaurar una copia ANTERIOR no reactiva contraseñas, cuentas, permisos ni códigos (registro externo)', async () => {
  const root = tempDir();
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  let db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  let ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, DEVICE);
  seedDemoIfEmpty(ctx);
  const ledger = new SecurityLedger(paths.securityDir);
  const head = () => ({ deviceId: DEVICE, ...(() => { const h = ctx.audit!.head(); return { deviceSeq: h.deviceSeq, hash: h.hash }; })() });
  ctx.onSecurityChange = () => ledger.write(stateFromDb(ctx, ctx.security!, head()));
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: 'frase de la directora para la prueba' });
  const accounts = new AccountsService(ctx, auth);
  const doc = await accounts.create(1, { username: 'docente.a', displayName: 'Docente A', role: 'docente' });
  const doc2 = await accounts.create(1, { username: 'docente.b', displayName: 'Docente B', role: 'docente' });
  // Copia completa en este punto
  const backup = path.join(root, 'copia-anterior.sqlite');
  db.prepare('VACUUM INTO ?').run(backup);
  // Después de la copia: contraseña restablecida, cuenta desactivada, permiso revocado, código usado
  await accounts.resetPassword(1, { id: doc.user.id });
  accounts.setStatus(auth.requireActor(1), { id: doc2.user.id, status: 'desactivado' });
  accounts.setPermission(auth.requireActor(1), { role: 'docente', permission: 'students.manage', granted: false });
  auth.logout(1);
  await auth.recover({ username: 'directora', code: recoveryCodes[0], newPassword: 'nueva frase de la directora tras recuperar' });
  db.close();
  // Restauración: se sustituye la base por la copia anterior
  fs.copyFileSync(backup, paths.dbFile);
  for (const s of ['-wal', '-shm']) fs.rmSync(paths.dbFile + s, { force: true });
  db = openDatabase(paths.dbFile);
  ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, DEVICE);
  const report = reconcileWithLedger(ctx, ctx.security!, ledger, head);
  assert.equal(report.restoredOlder, true);
  assert.ok(report.auditGap && report.auditGap.toSeq >= report.auditGap.fromSeq, 'se detecta el tramo de auditoría posterior a la copia');
  assert.equal(report.auditGap!.fromSeq, ctx.audit!.head().deviceSeq + 1);
  const user = (u: string) => ctx.security!.userByUsername(u)!;
  assert.equal(user('docente.a').security_hold, 'restauracion', 'credenciales cambiadas después de la copia → retenida');
  assert.equal(user('docente.b').status, 'desactivado', 'no se reactiva');
  assert.equal(ctx.security!.permissionsOf('docente').has('students.manage'), false, 'el permiso revocado no vuelve');
  assert.ok((ctx.db.prepare('SELECT used_at FROM recovery_codes WHERE public_id = ?').get(recoveryCodes[0].slice(0, 4)) as { used_at: string | null }).used_at, 'código usado sigue usado');
  assert.equal(user('directora').security_hold, 'restauracion', 'la directora recuperó su contraseña después: también retenida');
  // Ningún Administrador utilizable → recuperación administrativa explícita (con códigos válidos restantes)
  const auth2 = new AuthService(ctx, { testMode: false, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  assert.equal(auth2.state(9).adminRecoveryRequired, true);
  await assert.rejects(auth2.login(9, { username: 'docente.a', password: doc.temporaryPassword }), /restablecer/);
  ctx.db.close();
});

// ------------------------------------------------------------------ migración
test('migración 0002 sobre una base v1 con datos: datos idénticos; interrumpida: se revierte y la v1 queda intacta', () => {
  const paths = buildPaths(tempDir(), 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, [MIGRATIONS[0]]);
  const v1 = createContext(db, paths, 'test');
  seedDemoIfEmpty(v1);
  const before = loadSnapshot(v1);
  // Interrupción a mitad de la 0002
  const broken = { ...MIGRATIONS[1], sql: `${MIGRATIONS[1].sql}\nINSERT INTO tabla_inexistente VALUES (1);` };
  assert.throws(() => migrate(db, [MIGRATIONS[0], broken], { beforeMigrate: () => undefined }), (e: unknown) => e instanceof MigrationError && e.code === 'FAILED');
  assert.equal(getSchemaVersion(db), 1);
  assert.equal((db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('users','audit_log','roles')").get() as { n: number }).n, 0, 'nada de la 0002 quedó a medias');
  assert.deepEqual(loadSnapshot(createContext(db, paths, 'test')), before);
  // Migración correcta con copia previa
  let backups = 0;
  migrate(db, MIGRATIONS, { beforeMigrate: () => void backups++ });
  assert.equal(backups, 1);
  assert.equal(getSchemaVersion(db), 2);
  assert.deepEqual(loadSnapshot(createContext(db, paths, 'test')), before, 'datos de las etapas 0–2 intactos');
  assert.equal((db.prepare('SELECT count(*) n FROM recordings WHERE owner_user_id IS NOT NULL').get() as { n: number }).n, 0, 'grabaciones históricas sin dueño');
  db.close();
});

test('arranque real sobre una instalación de la etapa 2: vaciado ÚNICO del diario sin autor, migración y nada pendiente sin autor', async () => {
  const root = tempDir();
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, [MIGRATIONS[0]]);
  const v1 = createContext(db, paths, 'test');
  seedDemoIfEmpty(v1);
  const inst = clone(loadSnapshot(v1).instruments[0]);
  db.close();
  // Diario de la etapa 2: una operación pendiente sin autor
  const journal = new PendingJournal(paths.journalDir);
  journal.load();
  journal.add({ id: 'cmd-etapa2-pendiente', kind: 'command', sessionId: 'sesion-etapa-2', createdAt: new Date().toISOString(), attempts: 0, command: { type: 'instruments.update', payload: { instrument: { ...inst, name: 'Pendiente de la etapa 2' } } } });
  const prev = { ...process.env };
  process.env.PML_TEST_ACCOUNTS = '0';
  try {
    const backend = await createBackend({
      app: { getPath: (n: string) => (n === 'userData' ? root : path.join(root, 'appData')), isPackaged: false, getVersion: () => '0.0.0-test', quit: () => undefined } as never,
      ipcMain: { handle: () => undefined, on: () => undefined } as never,
      dialog: { showMessageBox: async () => ({ response: 1 }) } as never,
      powerMonitor: { getSystemIdleTime: () => 0, on: () => undefined } as never,
      isolated: true,
      testMode: true,
      isTrustedSender: () => true,
      senderOrigin: () => 'app://puno-musiclab',
      windowOps: { send: () => undefined, resetWindow: async () => undefined },
      saveDialog: async () => null,
      safeStorage: fakeSafeStorage(),
      requestKeyRecovery: async () => false,
      relaunch: () => undefined,
    });
    assert.ok(backend);
    const ctx = backend!.ctx;
    assert.equal(getSchemaVersion(ctx.db), 2);
    assert.equal(loadSnapshot(ctx).instruments[0].name, 'Pendiente de la etapa 2', 'aplicada antes de migrar');
    const drained = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'upgrade.journalDrained'").get() as { d: string };
    assert.equal(JSON.parse(drained.d).applied, 1);
    assert.equal(new PendingJournal(paths.journalDir).list().length, 0);
    assert.ok(fs.readdirSync(paths.dbBackupsDir).some((f) => f.includes('pre-migration')), 'copia previa a la migración');
    backend!.shutdown();
  } finally {
    process.env = prev;
  }
});

// ------------------------------------------------------------------ identidad de la instalación
test('instalación: identificador estable; carpeta copiada a otro equipo → identificador nuevo; base ajena → adopción auditada', () => {
  const root = tempDir();
  const file = path.join(root, 'installation.json');
  const a = loadInstallation(file, root);
  const b = loadInstallation(file, root);
  assert.equal(a.installationId, b.installationId);
  assert.match(a.installationId, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...parsed, binding: 'f'.repeat(64) })); // "otro equipo"
  const c = loadInstallation(file, root);
  assert.notEqual(c.installationId, a.installationId);
  assert.equal(c.previousId, a.installationId);
  const ctx = secured(); // abierta por DEVICE
  attachSecurity(ctx, c.installationId);
  const adopted = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'device.adopted'").get() as { d: string };
  assert.equal(JSON.parse(adopted.d).previousDeviceId, DEVICE);
  ctx.db.close();
});

// ------------------------------------------------------------------ secretos en texto plano
test('ningún secreto en texto plano: base, WAL, diario, auditoría, registro de seguridad y copias', async () => {
  const root = tempDir();
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  const ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, DEVICE);
  seedDemoIfEmpty(ctx);
  const ledger = new SecurityLedger(paths.securityDir);
  ctx.onSecurityChange = () => ledger.write(stateFromDb(ctx, ctx.security!, null));
  let clock = 0;
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: () => (clock += 2000) });
  const P1 = 'contraseña secreta del administrador uno';
  const P2 = 'contraseña secreta tras la recuperación';
  const P3 = 'contraseña secreta de la docente nueva';
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: P1 });
  const accounts = new AccountsService(ctx, auth);
  const { temporaryPassword: T } = await accounts.create(1, { username: 'docente.x', displayName: 'Docente X', role: 'docente' });
  await auth.login(2, { username: 'docente.x', password: T });
  await auth.changePassword(2, { currentPassword: T, newPassword: P3 });
  auth.logout(1);
  await auth.recover({ username: 'directora', code: recoveryCodes[0], newPassword: P2 });
  await auth.login(1, { username: 'directora', password: 'intento erróneo de prueba' }).catch(() => undefined);
  ctx.backups.create(db, 'manual');
  const secrets = [P1, P2, P3, T, ...recoveryCodes];
  const files: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
  walk(root);
  assert.ok(files.some((f) => f.endsWith('.sqlite-wal')) && files.some((f) => f.includes('security-ledger')) && files.some((f) => f.includes(path.join('backups', 'db'))));
  for (const f of files) {
    const bytes = fs.readFileSync(f);
    for (const s of secrets) {
      for (const enc of ['utf8', 'utf16le'] as const) {
        assert.equal(bytes.indexOf(Buffer.from(s, enc)), -1, `secreto encontrado en ${path.relative(root, f)} (${enc})`);
      }
    }
  }
  // El intento fallido no guardó la contraseña escrita
  assert.equal(fs.readFileSync(paths.dbFile).indexOf(Buffer.from('intento erróneo de prueba')), -1);
  db.close();
});

test('arranque real con la migración 0002 interrumpida: la aplicación no continúa y la base v1 queda intacta', async () => {
  const root = tempDir();
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, [MIGRATIONS[0]]);
  const v1 = createContext(db, paths, 'test');
  seedDemoIfEmpty(v1);
  const before = loadSnapshot(v1);
  db.close();
  const prev = { ...process.env };
  const original = MIGRATIONS[1].sql;
  process.env.PML_TEST_FAIL_MIGRATION = '0002';
  const fatal: string[] = [];
  try {
    const backend = await createBackend({
      app: { getPath: (n: string) => (n === 'userData' ? root : path.join(root, 'appData')), isPackaged: false, getVersion: () => '0.0.0-test', quit: () => undefined } as never,
      ipcMain: { handle: () => undefined, on: () => undefined } as never,
      dialog: { showMessageBox: async (o: { title?: string }) => (fatal.push(o.title ?? ''), { response: 0 }) } as never,
      powerMonitor: { getSystemIdleTime: () => 0, on: () => undefined } as never,
      isolated: true,
      testMode: true,
      isTrustedSender: () => true,
      senderOrigin: () => 'app://puno-musiclab',
      windowOps: { send: () => undefined, resetWindow: async () => undefined },
      saveDialog: async () => null,
      safeStorage: fakeSafeStorage(),
      requestKeyRecovery: async () => false,
      relaunch: () => undefined,
    });
    assert.equal(backend, null, 'no continúa');
    assert.ok(fatal.includes('No se pudo preparar la base de datos'));
  } finally {
    process.env = prev;
    (MIGRATIONS[1] as { sql: string }).sql = original; // la alteración era solo de esta prueba
  }
  const after = openDatabase(paths.dbFile);
  assert.equal(getSchemaVersion(after), 1);
  assert.deepEqual(loadSnapshot(createContext(after, paths, 'test')), before);
  assert.ok(fs.readdirSync(paths.dbBackupsDir).some((f) => f.includes('pre-migration')), 'hubo copia previa');
  after.close();
});
