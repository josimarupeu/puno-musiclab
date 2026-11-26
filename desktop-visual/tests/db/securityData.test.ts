import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';
import { jyhhGetSchemaVersion, jyhhMigrate, JyhhMigrationError } from '../../backend/repository/JyhhMigrator.ts';
import { JYHH_MIGRATIONS } from '../../backend/repository/migraciones/index.ts';
import { jyhhBuildPaths, jyhhEnsureDirectories } from '../../backend/config/JyhhPaths.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhAttachSecurity } from '../../backend/seguridad/JyhhSetupSecurity.ts';
import { JyhhSecurityLedger, jyhhReconcileWithLedger, jyhhStateFromDb } from '../../backend/seguridad/JyhhSecurityLedger.ts';
import { jyhhLoadInstallation } from '../../backend/config/JyhhInstallation.ts';
import { jyhhExecuteCommand } from '../../backend/service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { jyhhValidateCommand } from '../../backend/model/JyhhCommands.ts';
import { JyhhPendingJournal } from '../../backend/service/JyhhPendingJournal.ts';
import { JyhhJournalService } from '../../backend/service/JyhhJournalService.ts';
import { JyhhAuthService } from '../../backend/service/JyhhAuthService.ts';
import { JyhhAccountsService } from '../../backend/service/JyhhAccounts.ts';
import { jyhhCreateBackend } from '../../backend/JyhhAplicacion.ts';
import { jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import type { JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import { clone, freshDb, tempDir, testActor, UNUSABLE_HASH, fakeSafeStorage } from './helpers.ts';

const DEVICE = '01900000-0000-7000-8000-0000000000cc';
let k = 0;
const env = (command: JyhhDomainCommand) => jyhhValidateCommand({ sessionId: 'sesion-seguridad-datos', seq: ++k, commandId: `cmd-seg-${k}-${Date.now()}`, command });

function secured(): JyhhDbContext {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, DEVICE);
  jyhhSeedDemoIfEmpty(ctx);
  return ctx;
}

function actorIn(ctx: JyhhDbContext, role: 'admin' | 'docente' | 'estudiante', id: string, studentId: string | null = null) {
  ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  return testActor(role, { userId: id, username: id, studentId, permissions: ctx.security!.permissionsOf(role) });
}

test('auditoría: misma transacción que la operación, cadena verificable, solo inserción y detección de alteraciones', () => {
  const ctx = secured();
  const admin = actorIn(ctx, 'admin', 'u-admin');
  const b = jyhhLoadSnapshot(ctx);
  jyhhExecuteCommand(ctx, env({ type: 'instruments.update', payload: { instrument: { ...clone(b.instruments[0]), name: 'Cambio auditado' } } }), JYHH_HANDLERS, admin);
  const before = (ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n;
  assert.throws(() => jyhhExecuteCommand(ctx, env({ type: 'lessons.save', payload: { lesson: { ...clone(b.lessons[0]), id: 'lec-rota', courseId: 'no-existe' } } }), JYHH_HANDLERS, admin));
  assert.equal((ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n, before, 'se revirtió junto con la operación');
  ctx.audit!.record({ action: 'ipc.db:command', outcome: 'error', actor: admin, details: { codigo: 'CONSTRAINT' } });
  const rows = ctx.db.prepare('SELECT action, outcome, actor_username, device_id, device_seq FROM audit_log ORDER BY rowid').all() as Array<{ action: string; outcome: string; device_seq: number; device_id: string }>;
  assert.ok(rows.some((r) => r.action === 'command.instruments.update' && r.outcome === 'ok'));
  assert.ok(rows.some((r) => r.outcome === 'error'));
  assert.deepEqual(rows.map((r) => r.device_seq), rows.map((_, i) => i + 1), 'secuencia por equipo sin huecos');
  assert.ok(rows.every((r) => r.device_id === DEVICE));
  assert.deepEqual(ctx.audit!.verify(), { ok: true, checked: rows.length, brokenAt: null, gaps: 0 });
  assert.throws(() => ctx.db.prepare("UPDATE audit_log SET outcome = 'ok'").run(), /solo inserción/);
  assert.throws(() => ctx.db.prepare('DELETE FROM audit_log').run(), /solo inserción/);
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
  fs.writeFileSync(file, content);
  assert.deepEqual(ctx.audit!.importFallback(), { imported: 0, skipped: 2 });
  assert.equal((ctx.db.prepare("SELECT count(*) n FROM audit_log WHERE action IN ('auth.login','auth.lock')").get() as { n: number }).n, 2);
  assert.equal(ctx.audit!.verify().ok, true);
  ctx.db.close();
});

test('diario: las operaciones de un usuario NUNCA se ejecutan con la sesión de otro; se aplican con la de su autor', () => {
  const ctx = secured();
  const ana = actorIn(ctx, 'docente', 'u-ana');
  const beto = actorIn(ctx, 'docente', 'u-beto');
  const journal = new JyhhPendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const svc = new JyhhJournalService(ctx, journal, JYHH_HANDLERS, () => 'transient');
  const b = jyhhLoadSnapshot(ctx);
  svc.journalOnly({ kind: 'command', sessionId: 'sesion-de-ana-1', commandId: 'cmd-pendiente-de-ana', command: { type: 'instruments.update', payload: { instrument: { ...clone(b.instruments[0]), name: 'Cambio de Ana' } } } }, ana);
  svc.drain(null, beto);
  assert.equal(jyhhLoadSnapshot(ctx).instruments[0].name, b.instruments[0].name, 'Beto no ejecuta lo de Ana');
  assert.equal(journal.size(), 1);
  ctx.security!.setPermission('docente', 'instruments.manage', false, 'u-admin', ctx.now());
  const anaNow = testActor('docente', { userId: 'u-ana', username: 'u-ana', permissions: ctx.security!.permissionsOf('docente') });
  const svc2 = new JyhhJournalService(ctx, journal, JYHH_HANDLERS, (e) => (jyhhToDbError(e).code === 'FORBIDDEN' ? 'permanent' : 'transient'));
  const r = svc2.recoverFor(anaNow, { source: 'actual', corruptCopies: [], unrecoverable: false });
  assert.deepEqual([r.applied, r.rejected, journal.size()], [0, 1, 0]);
  assert.equal(journal.rejectedEntries()[0].actorUserId, 'u-ana');
  assert.equal(jyhhLoadSnapshot(ctx).instruments[0].name, b.instruments[0].name);
  ctx.db.close();
});

test('restaurar una copia ANTERIOR no reactiva contraseñas, cuentas, permisos ni códigos (registro externo)', async () => {
  const root = tempDir();
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  let db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, JYHH_MIGRATIONS);
  let ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, DEVICE);
  jyhhSeedDemoIfEmpty(ctx);
  const ledger = new JyhhSecurityLedger(paths.securityDir);
  const head = () => ({ deviceId: DEVICE, ...(() => { const h = ctx.audit!.head(); return { deviceSeq: h.deviceSeq, hash: h.hash }; })() });
  ctx.onSecurityChange = () => ledger.write(jyhhStateFromDb(ctx, ctx.security!, head()));
  const auth = new JyhhAuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: 'frase de la directora para la prueba' });
  const accounts = new JyhhAccountsService(ctx, auth);
  const doc = await accounts.create(1, { username: 'docente.a', displayName: 'Docente A', role: 'docente' });
  const doc2 = await accounts.create(1, { username: 'docente.b', displayName: 'Docente B', role: 'docente' });
  const backup = path.join(root, 'copia-anterior.sqlite');
  db.prepare('VACUUM INTO ?').run(backup);
  await accounts.resetPassword(1, { id: doc.user.id });
  accounts.setStatus(auth.requireActor(1), { id: doc2.user.id, status: 'desactivado' });
  accounts.setPermission(auth.requireActor(1), { role: 'docente', permission: 'students.manage', granted: false });
  auth.logout(1);
  await auth.recover({ username: 'directora', code: recoveryCodes[0], newPassword: 'nueva frase de la directora tras recuperar' });
  db.close();
  fs.copyFileSync(backup, paths.dbFile);
  for (const s of ['-wal', '-shm']) fs.rmSync(paths.dbFile + s, { force: true });
  db = jyhhOpenDatabase(paths.dbFile);
  ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, DEVICE);
  const report = jyhhReconcileWithLedger(ctx, ctx.security!, ledger, head);
  assert.equal(report.restoredOlder, true);
  assert.ok(report.auditGap && report.auditGap.toSeq >= report.auditGap.fromSeq, 'se detecta el tramo de auditoría posterior a la copia');
  assert.equal(report.auditGap!.fromSeq, ctx.audit!.head().deviceSeq + 1);
  const user = (u: string) => ctx.security!.userByUsername(u)!;
  assert.equal(user('docente.a').security_hold, 'restauracion', 'credenciales cambiadas después de la copia → retenida');
  assert.equal(user('docente.b').status, 'desactivado', 'no se reactiva');
  assert.equal(ctx.security!.permissionsOf('docente').has('students.manage'), false, 'el permiso revocado no vuelve');
  assert.ok((ctx.db.prepare('SELECT used_at FROM recovery_codes WHERE public_id = ?').get(recoveryCodes[0].slice(0, 4)) as { used_at: string | null }).used_at, 'código usado sigue usado');
  assert.equal(user('directora').security_hold, 'restauracion', 'la directora recuperó su contraseña después: también retenida');
  const auth2 = new JyhhAuthService(ctx, { testMode: false, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  assert.equal(auth2.state(9).adminRecoveryRequired, true);
  await assert.rejects(auth2.login(9, { username: 'docente.a', password: doc.temporaryPassword }), /restablecer/);
  ctx.db.close();
});

test('migración 0002 sobre una base v1 con datos: datos idénticos; interrumpida: se revierte y la v1 queda intacta', () => {
  const paths = jyhhBuildPaths(tempDir(), 'test');
  jyhhEnsureDirectories(paths);
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, [JYHH_MIGRATIONS[0]]);
  const v1 = jyhhCreateContext(db, paths, 'test');
  jyhhSeedDemoIfEmpty(v1);
  const before = jyhhLoadSnapshot(v1);
  const broken = { ...JYHH_MIGRATIONS[1], sql: `${JYHH_MIGRATIONS[1].sql}\nINSERT INTO tabla_inexistente VALUES (1);` };
  assert.throws(() => jyhhMigrate(db, [JYHH_MIGRATIONS[0], broken], { beforeMigrate: () => undefined }), (e: unknown) => e instanceof JyhhMigrationError && e.code === 'FAILED');
  assert.equal(jyhhGetSchemaVersion(db), 1);
  assert.equal((db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('users','audit_log','roles')").get() as { n: number }).n, 0, 'nada de la 0002 quedó a medias');
  assert.deepEqual(jyhhLoadSnapshot(jyhhCreateContext(db, paths, 'test')), before);
  let backups = 0;
  jyhhMigrate(db, JYHH_MIGRATIONS, { beforeMigrate: () => void backups++ });
  assert.equal(backups, 1);
  assert.equal(jyhhGetSchemaVersion(db), 2);
  assert.deepEqual(jyhhLoadSnapshot(jyhhCreateContext(db, paths, 'test')), before, 'datos de las etapas 0–2 intactos');
  assert.equal((db.prepare('SELECT count(*) n FROM recordings WHERE owner_user_id IS NOT NULL').get() as { n: number }).n, 0, 'grabaciones históricas sin dueño');
  db.close();
});

test('arranque real sobre una instalación de la etapa 2: vaciado ÚNICO del diario sin autor, migración y nada pendiente sin autor', async () => {
  const root = tempDir();
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, [JYHH_MIGRATIONS[0]]);
  const v1 = jyhhCreateContext(db, paths, 'test');
  jyhhSeedDemoIfEmpty(v1);
  const inst = clone(jyhhLoadSnapshot(v1).instruments[0]);
  db.close();
  const journal = new JyhhPendingJournal(paths.journalDir);
  journal.load();
  journal.add({ id: 'cmd-etapa2-pendiente', kind: 'command', sessionId: 'sesion-etapa-2', createdAt: new Date().toISOString(), attempts: 0, command: { type: 'instruments.update', payload: { instrument: { ...inst, name: 'Pendiente de la etapa 2' } } } });
  const prev = { ...process.env };
  process.env.PML_TEST_ACCOUNTS = '0';
  try {
    const backend = await jyhhCreateBackend({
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
    assert.equal(jyhhGetSchemaVersion(ctx.db), 2);
    assert.equal(jyhhLoadSnapshot(ctx).instruments[0].name, 'Pendiente de la etapa 2', 'aplicada antes de migrar');
    const drained = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'upgrade.journalDrained'").get() as { d: string };
    assert.equal(JSON.parse(drained.d).applied, 1);
    assert.equal(new JyhhPendingJournal(paths.journalDir).list().length, 0);
    assert.ok(fs.readdirSync(paths.dbBackupsDir).some((f) => f.includes('pre-migration')), 'copia previa a la migración');
    backend!.shutdown();
  } finally {
    process.env = prev;
  }
});

test('instalación: identificador estable; carpeta copiada a otro equipo → identificador nuevo; base ajena → adopción auditada', () => {
  const root = tempDir();
  const file = path.join(root, 'installation.json');
  const a = jyhhLoadInstallation(file, root);
  const b = jyhhLoadInstallation(file, root);
  assert.equal(a.installationId, b.installationId);
  assert.match(a.installationId, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...parsed, binding: 'f'.repeat(64) }));
  const c = jyhhLoadInstallation(file, root);
  assert.notEqual(c.installationId, a.installationId);
  assert.equal(c.previousId, a.installationId);
  const ctx = secured();
  jyhhAttachSecurity(ctx, c.installationId);
  const adopted = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'device.adopted'").get() as { d: string };
  assert.equal(JSON.parse(adopted.d).previousDeviceId, DEVICE);
  ctx.db.close();
});

test('ningún secreto en texto plano: base, WAL, diario, auditoría, registro de seguridad y copias', async () => {
  const root = tempDir();
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, JYHH_MIGRATIONS);
  const ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, DEVICE);
  jyhhSeedDemoIfEmpty(ctx);
  const ledger = new JyhhSecurityLedger(paths.securityDir);
  ctx.onSecurityChange = () => ledger.write(jyhhStateFromDb(ctx, ctx.security!, null));
  let clock = 0;
  const auth = new JyhhAuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: () => (clock += 2000) });
  const P1 = 'contraseña secreta del administrador uno';
  const P2 = 'contraseña secreta tras la recuperación';
  const P3 = 'contraseña secreta de la docente nueva';
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: P1 });
  const accounts = new JyhhAccountsService(ctx, auth);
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
  assert.equal(fs.readFileSync(paths.dbFile).indexOf(Buffer.from('intento erróneo de prueba')), -1);
  db.close();
});

test('arranque real con la migración 0002 interrumpida: la aplicación no continúa y la base v1 queda intacta', async () => {
  const root = tempDir();
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, [JYHH_MIGRATIONS[0]]);
  const v1 = jyhhCreateContext(db, paths, 'test');
  jyhhSeedDemoIfEmpty(v1);
  const before = jyhhLoadSnapshot(v1);
  db.close();
  const prev = { ...process.env };
  const original = JYHH_MIGRATIONS[1].sql;
  process.env.PML_TEST_FAIL_MIGRATION = '0002';
  const fatal: string[] = [];
  try {
    const backend = await jyhhCreateBackend({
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
    (JYHH_MIGRATIONS[1] as { sql: string }).sql = original;
  }
  const after = jyhhOpenDatabase(paths.dbFile);
  assert.equal(jyhhGetSchemaVersion(after), 1);
  assert.deepEqual(jyhhLoadSnapshot(jyhhCreateContext(after, paths, 'test')), before);
  assert.ok(fs.readdirSync(paths.dbBackupsDir).some((f) => f.includes('pre-migration')), 'hubo copia previa');
  after.close();
});
