// Etapa 3 — Autorización en el proceso principal: matriz completa, propiedad, campos sensibles, proyección,
// lotes de diferencias, escalada de privilegios, canales IPC sin sesión, auth:park y exportaciones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DomainCommand } from '../../src/shared/commands.ts';
import { COMMAND_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, EXPORT_KINDS, EXPORT_PERMISSIONS, PERMISSION_KEYS, ADMIN_ONLY_PERMISSIONS, REDACTED_TEXT, type RoleKey } from '../../src/shared/permissions.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { attachSecurity } from '../../electron/backend/security/setupSecurity.ts';
import { authorizeBatch, authorizeCommand } from '../../electron/backend/security/authorization.ts';
import { projectResult, projectSnapshot } from '../../electron/backend/security/projection.ts';
import { executeCommand } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { validateBatch } from '../../electron/backend/validators/requests.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import { DB_CHANNELS, registerDatabaseIpc, toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { ADMIN_CHANNELS, AUTH_CHANNELS, PUBLIC_CHANNELS, registerAuthIpc } from '../../electron/backend/ipc/registerAuthIpc.ts';
import { AuthService } from '../../electron/backend/auth/authService.ts';
import { AccountsService } from '../../electron/backend/auth/accounts.ts';
import { ExportService } from '../../electron/backend/exports/exportService.ts';
import { PendingJournal } from '../../electron/backend/journal/pendingJournal.ts';
import { JournalService } from '../../electron/backend/journal/journalService.ts';
import { clone, freshDb, tempDir, testActor, UNUSABLE_HASH } from './helpers.ts';

function seeded(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, '01900000-0000-7000-8000-0000000000bb');
  seedDemoIfEmpty(ctx);
  return ctx;
}

/** Cuenta real en la base + actor con los permisos REALES de su rol. */
function account(ctx: DbContext, role: RoleKey, studentId: string | null = null, id = `u-${role}-${Math.random().toString(36).slice(2, 7)}`) {
  ctx.security!.insertUser({ id, username: id, displayName: `Cuenta ${role}`, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  return testActor(role, { userId: id, username: id, displayName: `Cuenta ${role}`, studentId, permissions: ctx.security!.permissionsOf(role) });
}

let k = 0;
const env = (command: DomainCommand) => validateCommand({ sessionId: 'sesion-autorizacion', seq: ++k, commandId: `cmd-autz-${k}`, command });

function sampleCommands(ctx: DbContext): DomainCommand[] {
  const b = loadSnapshot(ctx);
  return [
    { type: 'instruments.add', payload: { instrument: { ...clone(b.instruments[0]), id: 'i-n', code: 'INST-099' }, activityId: 'a-1' } },
    { type: 'instruments.update', payload: { instrument: clone(b.instruments[1]) } },
    { type: 'instruments.setArchived', payload: { id: b.instruments[2].id, archived: true } },
    { type: 'students.add', payload: { student: { ...clone(b.students[0]), id: 's-n', code: 'PML-2026-049' }, activityId: 'a-2' } },
    { type: 'students.update', payload: { student: clone(b.students[1]) } },
    { type: 'courses.save', payload: { course: clone(b.courses[1]), isNew: false, activityId: null } },
    { type: 'lessons.save', payload: { lesson: clone(b.lessons[0]) } },
    { type: 'assessments.add', payload: { assessment: { ...clone(b.assessments[0]), id: 'e-n' }, activityId: 'a-3' } },
    { type: 'submissions.grade', payload: { submissionId: b.submissions[0].id, rubric: { afinacion: 4, ritmo: 4, tecnica: 4, expresion: 4 }, feedback: 'x', activityId: 'a-4' } },
    { type: 'culture.save', payload: { entry: clone(b.culture[0]), isNew: false, activityId: null } },
    { type: 'media.addMany', payload: { items: [{ ...clone(b.media[0]), id: 'm-n' }], activityId: 'a-5' } },
    { type: 'media.update', payload: { item: clone(b.media[1]) } },
    { type: 'media.delete', payload: { id: b.media[3].id } },
    { type: 'media.setFavorite', payload: { id: b.media[2].id, favorite: true } },
    { type: 'collections.add', payload: { collection: { ...clone(b.collections[0]), id: 'co-n' } } },
    { type: 'recordings.add', payload: { recording: { ...clone(b.recordings[0]), id: 'r-n', status: 'Guardada' }, activityId: null } },
    { type: 'recordings.send', payload: { id: b.recordings[1].id, activityId: 'a-6' } },
    { type: 'exercises.add', payload: { exercise: { ...clone(b.exercises[0]), id: 'x-n' }, activityId: 'a-7' } },
    { type: 'exercises.setStatus', payload: { id: b.exercises[1].id, status: 'Completado' } },
    { type: 'aiMaterials.save', payload: { material: { ...clone(b.aiMaterials[0]), id: 'ai-n' } } },
    { type: 'aiMaterials.delete', payload: { id: b.aiMaterials[1].id } },
    { type: 'aiMaterials.deleteMany', payload: { ids: [b.aiMaterials[2].id] } },
    { type: 'offlinePacks.setDownloaded', payload: { id: b.offlinePacks[0].id, downloaded: true, lastSynced: 'Ahora mismo' } },
    { type: 'notifications.markAllRead', payload: { ids: b.notifications.map((n) => n.id) } },
    { type: 'settings.setRole', payload: { role: 'estudiante' } },
    { type: 'data.restore', payload: { snapshot: { courses: b.courses }, activityId: 'a-8' } },
  ];
}

test('matriz completa: los 26 comandos × 3 roles coinciden con COMMAND_PERMISSIONS y los permisos por defecto', () => {
  const ctx = seeded();
  const cmds = sampleCommands(ctx);
  assert.equal(new Set(cmds.map((c) => c.type)).size, Object.keys(COMMAND_PERMISSIONS).length, 'todos los tipos de comando');
  const actors = { admin: account(ctx, 'admin'), docente: account(ctx, 'docente'), estudiante: account(ctx, 'estudiante', 'est-1') };
  let checked = 0;
  for (const role of ['admin', 'docente', 'estudiante'] as const) {
    for (const c of cmds) {
      const needed = COMMAND_PERMISSIONS[c.type];
      const expected = needed !== null && DEFAULT_ROLE_PERMISSIONS[role].includes(needed);
      let allowed = true;
      try {
        authorizeCommand(ctx, actors[role], c);
      } catch {
        allowed = false;
      }
      // recordings.send de una grabación ajena/sin dueño: el estudiante no puede (propiedad)
      const exp = c.type === 'recordings.send' && role === 'estudiante' ? false : expected;
      assert.equal(allowed, exp, `${role} · ${c.type}`);
      checked++;
    }
  }
  assert.equal(checked, 78);
  ctx.db.close();
});

test('denegación dentro del bus (también para reproducciones del diario): nada se aplica y se lanza FORBIDDEN', () => {
  const ctx = seeded();
  const student = account(ctx, 'estudiante', 'est-1');
  const before = loadSnapshot(ctx);
  for (const c of sampleCommands(ctx).filter((x) => !['recordings.add'].includes(x.type))) {
    assert.throws(() => executeCommand(ctx, env(c), HANDLERS, student), (e: unknown) => toDbError(e).code === 'FORBIDDEN', c.type);
  }
  assert.deepEqual(loadSnapshot(ctx), before, 'ningún cambio');
  assert.throws(() => executeCommand(ctx, env(sampleCommands(ctx)[0]), HANDLERS, null), (e: unknown) => toDbError(e).code === 'FORBIDDEN', 'sin autor');
  assert.throws(() => executeCommand(ctx, env(sampleCommands(ctx)[0]), HANDLERS, { kind: 'upgrade' }), (e: unknown) => toDbError(e).code === 'FORBIDDEN', 'el actor de actualización no sirve con esquema 2');
  ctx.db.close();
});

test('propiedad: el dueño lo fija el proceso principal; un estudiante no envía grabaciones ajenas ni opera sin ficha', () => {
  const ctx = seeded();
  const lucia = account(ctx, 'estudiante', 'est-1');
  const mateo = account(ctx, 'estudiante', 'est-2');
  const sinFicha = testActor('estudiante', { userId: 'u-sin-ficha', studentId: null, permissions: ctx.security!.permissionsOf('estudiante') });
  const rec = { ...clone(loadSnapshot(ctx).recordings[0]), id: 'rec-lucia', status: 'Guardada' as const, ownerUserId: mateo.userId } as never;
  executeCommand(ctx, env({ type: 'recordings.add', payload: { recording: rec, activityId: null } }), HANDLERS, lucia);
  assert.equal((ctx.db.prepare('SELECT owner_user_id o FROM recordings WHERE id = ?').get('rec-lucia') as { o: string }).o, lucia.userId, 'el dueño es la sesión, no el valor de React');
  assert.throws(() => executeCommand(ctx, env({ type: 'recordings.send', payload: { id: 'rec-lucia', activityId: 'a-x' } }), HANDLERS, mateo), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  executeCommand(ctx, env({ type: 'recordings.send', payload: { id: 'rec-lucia', activityId: 'a-y' } }), HANDLERS, lucia);
  assert.equal(loadSnapshot(ctx).activities[0].title, 'Grabación enviada al docente');
  // Grabación creada ya enviada: la actividad lleva el nombre de la cuenta de la sesión (antes, fijo «Lucía Condori»)
  executeCommand(ctx, env({ type: 'recordings.add', payload: { recording: { ...clone(loadSnapshot(ctx).recordings[0]), id: 'rec-enviada', status: 'Enviada al docente' }, activityId: 'a-z' } }), HANDLERS, lucia);
  assert.equal(loadSnapshot(ctx).activities[0].title, 'Cuenta estudiante envió grabación');
  assert.throws(() => authorizeCommand(ctx, sinFicha, { type: 'recordings.add', payload: { recording: rec, activityId: null } }), /ficha de estudiante vinculada/);
  ctx.db.close();
});

test('campos sensibles: el docente no los ve ni los modifica (se conservan); el Administrador sí', () => {
  const ctx = seeded();
  const docente = account(ctx, 'docente');
  const admin = account(ctx, 'admin');
  const s0 = clone(loadSnapshot(ctx).students[0]);
  executeCommand(ctx, env({ type: 'students.update', payload: { student: { ...s0, dni: '00000000', address: 'otra', observations: 'nota docente' } } }), HANDLERS, docente);
  const stored = loadSnapshot(ctx).students[0];
  assert.equal(stored.dni, s0.dni, 'DNI conservado');
  assert.equal(stored.address, s0.address);
  assert.equal(stored.observations, 'nota docente', 'lo no sensible sí se guarda');
  const audit = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'command.students.update' ORDER BY rowid DESC LIMIT 1").get() as { d: string };
  assert.deepEqual(JSON.parse(audit.d).camposSensiblesIgnorados, ['dni', 'address']);
  assert.ok(!audit.d.includes('00000000'), 'la auditoría no guarda valores');
  const viewDoc = projectSnapshot(ctx, docente).students[0];
  assert.equal(viewDoc.dni, REDACTED_TEXT);
  assert.equal(viewDoc.age, 0);
  executeCommand(ctx, env({ type: 'students.update', payload: { student: { ...stored, dni: '11111111' } } }), HANDLERS, admin);
  assert.equal(projectSnapshot(ctx, admin).students[0].dni, '11111111');
  ctx.db.close();
});

test('proyección del estudiante: sin fichas ajenas, entregas ajenas, grabaciones sin dueño, actividad ni borradores', () => {
  const ctx = seeded();
  const lucia = account(ctx, 'estudiante', 'est-1');
  executeCommand(ctx, env({ type: 'recordings.add', payload: { recording: { ...clone(loadSnapshot(ctx).recordings[0]), id: 'rec-propia' }, activityId: null } }), HANDLERS, lucia);
  const view = projectSnapshot(ctx, lucia);
  assert.deepEqual(view.students.map((s) => s.id), ['est-1']);
  assert.equal(view.students[0].dni, REDACTED_TEXT);
  assert.ok(view.submissions.length > 0 && view.submissions.every((s) => s.studentId === 'est-1'));
  assert.deepEqual(view.recordings.map((r) => r.id), ['rec-propia'], 'las 3 históricas sin dueño no llegan');
  assert.deepEqual(view.activities, []);
  assert.deepEqual(view.aiMaterials, []);
  assert.equal(view.activeRole, 'estudiante');
  assert.ok(view.instruments.length > 0 && view.courses.length > 0, 'el catálogo sí');
  ctx.db.close();
});

test('lotes de diferencias: restricciones equivalentes (no son una vía alternativa)', () => {
  const ctx = seeded();
  const student = account(ctx, 'estudiante', 'est-1');
  const docente = account(ctx, 'docente');
  const b = loadSnapshot(ctx);
  const batch = (over: object) => validateBatch({ sessionId: 'sesion-lote-prueba', seq: 1, ...over });
  assert.throws(() => authorizeBatch(ctx, student, batch({ upserts: { courses: [clone(b.courses[0])] } })), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  assert.throws(() => authorizeBatch(ctx, student, batch({ upserts: { recordings: [clone(b.recordings[0])] } })), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  assert.throws(() => authorizeBatch(ctx, docente, batch({ settings: { activeRole: 'estudiante' } })), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  const protectedBatch = authorizeBatch(ctx, docente, batch({ upserts: { students: [{ ...clone(b.students[0]), dni: '999' }] } }));
  assert.equal(protectedBatch.upserts.students![0].dni, b.students[0].dni, 'sensibles conservados como en students.update');
  account(ctx, 'estudiante', 'est-3');
  assert.throws(() => authorizeBatch(ctx, docente, batch({ deletes: { students: ['est-3'] } })), (e: unknown) => toDbError(e).code === 'CONSTRAINT', 'ficha vinculada');
  ctx.db.close();
});

test('escalada de privilegios: 🔒 no concedibles, Administrador inmutable, sin auto-cambio de rol, último Administrador protegido', async () => {
  const ctx = seeded();
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const accounts = new AccountsService(ctx, auth);
  ctx.security!.insertUser({ id: 'u-admin', username: 'admin.unico', displayName: 'Admin', role: 'admin', groupOrDept: null, email: null, studentId: null, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  ctx.security!.insertUser({ id: 'u-doc', username: 'doc', displayName: 'Doc', role: 'docente', groupOrDept: null, email: null, studentId: null, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  auth.testLogin(1, 'admin.unico');
  auth.testLogin(2, 'doc');
  const admin = auth.requireActor(1);
  const doc = auth.requireActor(2);
  for (const p of ADMIN_ONLY_PERMISSIONS) {
    assert.throws(() => accounts.setPermission(admin, { role: 'docente', permission: p, granted: true }), (e: unknown) => toDbError(e).code === 'FORBIDDEN', p);
  }
  assert.throws(() => accounts.setPermission(admin, { role: 'admin', permission: 'audit.view', granted: false }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  // Aunque la tabla se manipulara, un 🔒 nunca llega a un rol no administrador
  ctx.db.prepare("UPDATE role_permissions SET granted = 1 WHERE permission_key = 'users.manage'").run();
  assert.equal(ctx.security!.permissionsOf('docente').has('users.manage'), false);
  assert.equal(ctx.security!.permissionsOf('admin').size, PERMISSION_KEYS.length);
  // El docente no administra cuentas ni permisos
  assert.throws(() => accounts.list(doc), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  assert.throws(() => accounts.setPermission(doc, { role: 'docente', permission: 'students.view', granted: true }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  await assert.rejects(accounts.create(2, { username: 'nuevo', displayName: 'Nuevo', role: 'admin' }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  assert.throws(() => accounts.update(admin, { id: 'u-admin', username: 'admin.unico', displayName: 'Admin', role: 'docente' }), (e: unknown) => toDbError(e).code === 'FORBIDDEN', 'propio rol');
  assert.throws(() => accounts.setStatus(admin, { id: 'u-admin', status: 'desactivado' }), (e: unknown) => toDbError(e).code === 'FORBIDDEN', 'autodesactivación');
  // Cuenta de estudiante: ficha obligatoria, válida y única
  await assert.rejects(accounts.create(1, { username: 'est.sin', displayName: 'Sin Ficha', role: 'estudiante' }), /ficha/);
  await accounts.create(1, { username: 'est.uno', displayName: 'Est Uno', role: 'estudiante', studentId: 'est-4' });
  await assert.rejects(accounts.create(1, { username: 'est.dos', displayName: 'Est Dos', role: 'estudiante', studentId: 'est-4' }), (e: unknown) => toDbError(e).code === 'CONFLICT');
  ctx.db.close();
});

test('canales IPC: sin sesión todos los canales de datos y de administración se rechazan; solo la lista pública responde', async () => {
  const ctx = seeded();
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<{ ok: boolean; error?: { code: string } }>>();
  const ipcMain = { handle: (ch: string, fn: never) => handlers.set(ch, fn), on: () => undefined } as never;
  const auth = new AuthService(ctx, { testMode: false, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const journal = new PendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const journalService = new JournalService(ctx, journal, HANDLERS, () => 'permanent');
  registerDatabaseIpc({ ipcMain, ctx, auth, journalService, isTrustedSender: () => true, senderOrigin: () => 'app://puno-musiclab', onImportFailure: async () => 'quit', onNotices: () => undefined, log: () => undefined });
  registerAuthIpc({ ipcMain, ctx, auth, journalService, isTrustedSender: () => true, saveDialog: async () => null, log: () => undefined, afterLogout: () => undefined });
  const all = [...handlers.keys()];
  const declared = [...Object.values(DB_CHANNELS).filter((c) => !c.includes('flush')), ...Object.values(ADMIN_CHANNELS), ...Object.values(AUTH_CHANNELS).filter((c) => c !== 'auth:event')];
  assert.deepEqual([...all].sort(), [...declared].sort(), 'no hay canales sin declarar');
  const event = { sender: { id: 7 } };
  for (const ch of all.filter((c) => !PUBLIC_CHANNELS.includes(c))) {
    const r = await handlers.get(ch)!(event, {});
    assert.equal(r.ok, false, ch);
    assert.ok(['UNAUTHENTICATED', 'FORBIDDEN'].includes(r.error!.code), `${ch}: ${r.error!.code}`);
  }
  const st = await handlers.get(AUTH_CHANNELS.state)!(event);
  assert.equal(st.ok, true);
  // park sin sesión bloqueada: rechazado
  const park = await handlers.get(AUTH_CHANNELS.park)!(event, []);
  assert.equal(park.ok, false);
  // Sesión bloqueada: AUTH_LOCKED en los canales de datos
  ctx.security!.insertUser({ id: 'u-lock', username: 'bloq', displayName: 'Bloq', role: 'docente', groupOrDept: null, email: null, studentId: null, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  const auth2 = auth as AuthService & { opts: { testMode: boolean } };
  (auth2 as unknown as { opts: { testMode: boolean } }).opts.testMode = true;
  auth.testLogin(7, 'bloq');
  auth.lock(7, 'idle');
  const locked = await handlers.get(DB_CHANNELS.bootstrap)!(event, { legacyRaw: null });
  assert.equal(locked.error?.code, 'AUTH_LOCKED');
  const denied = ctx.db.prepare("SELECT count(*) n FROM audit_log WHERE outcome = 'denied' AND action LIKE 'ipc.%'").get() as { n: number };
  assert.ok(denied.n > 0, 'los intentos rechazados se auditan');
  ctx.db.close();
});

test('auth:park: una sola vez, solo sesiones de datos propias y solo operaciones autorizadas (las demás a rechazadas)', async () => {
  const ctx = seeded();
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<{ ok: boolean; value?: { parked: number; sessionId?: string }; error?: { code: string } }>>();
  const ipcMain = { handle: (ch: string, fn: never) => handlers.set(ch, fn), on: () => undefined } as never;
  const resets: number[] = [];
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async (w) => void resets.push(w) } });
  const journal = new PendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const journalService = new JournalService(ctx, journal, HANDLERS, () => 'permanent');
  registerDatabaseIpc({ ipcMain, ctx, auth, journalService, isTrustedSender: () => true, senderOrigin: () => 'app://puno-musiclab', onImportFailure: async () => 'quit', onNotices: () => undefined, log: () => undefined });
  registerAuthIpc({ ipcMain, ctx, auth, journalService, isTrustedSender: () => true, saveDialog: async () => null, log: () => undefined, afterLogout: () => undefined });
  ctx.security!.insertUser({ id: 'u-est', username: 'lucia', displayName: 'Lucía', role: 'estudiante', groupOrDept: null, email: null, studentId: 'est-1', passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  auth.testLogin(3, 'lucia');
  const ev = { sender: { id: 3 } };
  const boot = (await handlers.get(DB_CHANNELS.bootstrap)!(ev, { legacyRaw: null })) as unknown as { ok: true; value: { sessionId: string } };
  const sid = boot.value.sessionId;
  const b = loadSnapshot(ctx);
  auth.lock(3, 'os-lock');
  const entries = [
    { kind: 'command', sessionId: sid, commandId: 'park-operacion-propia', command: { type: 'recordings.add', payload: { recording: { ...clone(b.recordings[0]), id: 'rec-park' }, activityId: null } } },
    { kind: 'command', sessionId: sid, commandId: 'park-operacion-no-autorizada', command: { type: 'instruments.update', payload: { instrument: clone(b.instruments[0]) } } },
    { kind: 'command', sessionId: 'sesion-de-otra-ventana', commandId: 'park-operacion-ajena', command: { type: 'recordings.add', payload: { recording: { ...clone(b.recordings[0]), id: 'rec-x' }, activityId: null } } },
    { basura: true },
  ];
  const r1 = await handlers.get(AUTH_CHANNELS.park)!(ev, entries);
  assert.equal(r1.ok && r1.value!.parked, 1, 'solo la operación propia y autorizada');
  assert.deepEqual(journal.list().map((e) => [e.id, e.actorUserId]), [['park-operacion-propia', 'u-est']]);
  assert.deepEqual(journal.rejectedEntries().map((e) => e.id), ['park-operacion-no-autorizada'], 'la no autorizada se conserva en rechazadas');
  const r2 = await handlers.get(AUTH_CHANNELS.park)!(ev, entries);
  assert.equal(r2.ok, false, 'una sola vez');
  assert.ok(resets.includes(3), 'la ventana se recarga tras el bloqueo');
  ctx.db.close();
});

test('exportaciones: permiso por tipo, contenido generado desde datos proyectados, revalidación tras el diálogo y auditoría', async () => {
  const ctx = seeded();
  const dir = tempDir();
  let dialogHook: () => void = () => undefined;
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const exports = new ExportService(ctx, auth, async (_wc, { defaultName }) => {
    dialogHook();
    return defaultName.includes('cancel') ? null : path.join(dir, defaultName);
  });
  for (const [id, role, sid] of [['u-e', 'estudiante', 'est-1'], ['u-d', 'docente', null]] as const) {
    ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId: sid, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  }
  auth.testLogin(1, 'u-e');
  auth.testLogin(2, 'u-d');
  for (const kind of EXPORT_KINDS.filter((x) => x !== 'manual')) {
    await assert.rejects(exports.save(1, { kind, options: { courseIds: ['cur-1'], studentIds: ['est-1'] } }), (e: unknown) => toDbError(e).code === 'FORBIDDEN', `estudiante ${kind}`);
  }
  assert.equal(EXPORT_PERMISSIONS.backup, 'backup.full');
  // Docente: progreso de estudiantes SIN campos sensibles; contenido de React ignorado
  const r = await exports.save(2, { kind: 'students', options: { studentIds: ['est-1'], courseIds: [], content: 'INYECTADO', fileName: '..\\..\\malo.txt' } });
  assert.equal(r.saved, true);
  const file = fs.readFileSync(path.join(dir, r.fileName!), 'utf8');
  assert.ok(!file.includes('INYECTADO') && r.fileName === 'Progreso_Puno_1_Estudiantes.pmlprogress');
  assert.equal(JSON.parse(file).students[0].dni, REDACTED_TEXT);
  // La sesión termina DURANTE el diálogo → no se escribe nada
  dialogHook = () => auth.end(2, 'logout', false);
  await assert.rejects(exports.save(2, { kind: 'courses', options: { courseIds: [loadSnapshot(ctx).courses[0].id] } }), (e: unknown) => ['UNAUTHENTICATED', 'FORBIDDEN'].includes(toDbError(e).code));
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.pmcourse')).length, 0);
  const outcomes = (ctx.db.prepare("SELECT outcome FROM audit_log WHERE action LIKE 'export.%'").all() as Array<{ outcome: string }>).map((o) => o.outcome);
  assert.ok(outcomes.includes('ok') && outcomes.includes('denied'));
  ctx.db.close();
});

// ------------------------------------------------------------------ C1: notificaciones
test('C1 · notificaciones: el estudiante no recibe las que mencionan o revelan actividad de otros estudiantes', () => {
  const ctx = seeded();
  const lucia = account(ctx, 'estudiante', 'est-1');
  const mateo = account(ctx, 'estudiante', 'est-2');
  const sinFicha = account(ctx, 'estudiante', null);
  const docente = account(ctx, 'docente');
  const admin = account(ctx, 'admin');
  const ids = (a: ReturnType<typeof account>) => projectSnapshot(ctx, a).notifications.map((n) => n.id).sort();
  // Datos de demostración: not-1 «Lucía Condori subió…», not-2 «Mateo Apaza envió…», not-3 clase, not-4 sincronización
  assert.deepEqual(ids(lucia), ['not-1', 'not-3', 'not-4'], 'Lucía: su propia actividad y las generales');
  assert.deepEqual(ids(mateo), ['not-2', 'not-3', 'not-4'], 'Mateo: su propia actividad y las generales');
  assert.deepEqual(ids(sinFicha), ['not-3', 'not-4'], 'sin ficha: solo las generales');
  // Los demás roles no cambian
  assert.deepEqual(ids(docente), ['not-1', 'not-2', 'not-3', 'not-4']);
  assert.deepEqual(ids(admin), ['not-1', 'not-2', 'not-3', 'not-4']);
  // Variantes de escritura, código, ficha borrada y actividad sin nombre (instalación existente: datos ya guardados)
  const now = ctx.now();
  const add = (id: string, title: string, detail: string) => ctx.repos.notifications.upsert({ id, title, detail, timeAgo: 'Ahora', unread: true, route: 'assessments' }, now);
  add('n-mayus', 'Entrega recibida', 'VALERIA HUANCA ticona entregó su práctica');
  add('n-sin-tilde', 'Aviso', 'Lucia Condori Quispe y Diego Flores ensayaron');
  add('n-codigo', 'Matrícula', 'Se registró PML-2026-047 en Grupo B');
  add('n-anonima', 'Nueva entrega de práctica', 'Un estudiante envió su grabación');
  add('n-general', 'Mantenimiento', 'Revisión del aula de vientos el viernes');
  ctx.repos.students.softDelete('est-5', now);
  add('n-borrada', 'Aviso', 'Camila Pari dejó un comentario');
  const luciaIds = ids(lucia);
  for (const hidden of ['n-mayus', 'n-sin-tilde', 'n-codigo', 'n-anonima', 'n-borrada']) assert.ok(!luciaIds.includes(hidden), hidden);
  assert.ok(luciaIds.includes('n-general'));
  assert.ok(ids(docente).includes('n-anonima') && ids(docente).includes('n-mayus'), 'el docente sigue viéndolas');
  // También el orden devuelto tras un comando se filtra registro a registro (no se filtran ids ajenos)
  const r = projectResult(ctx, lucia, { commandId: 'x', seq: 1, upserts: { notifications: loadSnapshot(ctx).notifications }, deletes: {}, order: { notifications: ctx.repos.notifications.activeIds() }, replayed: false, notifications: [] } as never);
  assert.ok(!(r.order.notifications ?? []).includes('not-2'));
  assert.ok(!((r.upserts.notifications ?? []) as Array<{ id: string }>).some((n) => n.id === 'not-2'));
  ctx.db.close();
});

// ------------------------------------------------------------------ I1: historial del Asistente IA
test('I1 · exportar historial IA: solo borradores proyectados, sin conversaciones, permiso ai.materials y auditoría', async () => {
  const ctx = seeded();
  const dir = tempDir();
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  const exports = new ExportService(ctx, auth, async (_wc, { defaultName }) => path.join(dir, defaultName));
  for (const [id, role, sid] of [['u-est-ia', 'estudiante', 'est-1'], ['u-doc-ia', 'docente', null]] as const) {
    ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId: sid, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  }
  auth.testLogin(1, 'u-est-ia');
  auth.testLogin(2, 'u-doc-ia');
  await assert.rejects(exports.save(1, { kind: 'aiHistory' }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  const r = await exports.save(2, { kind: 'aiHistory', options: { conversations: [{ role: 'user', text: 'CONVERSACIÓN PRIVADA' }], materials: [{ id: 'inyectado' }] } });
  assert.deepEqual(r, { saved: true, fileName: 'puno-musiclab-historial-ia.json' });
  const raw = fs.readFileSync(path.join(dir, r.fileName!), 'utf8');
  const file = JSON.parse(raw);
  assert.equal(file.format, 'pml-ai-history-v1');
  assert.ok(!('conversations' in file) && !raw.includes('CONVERSACIÓN PRIVADA') && !raw.includes('inyectado'), 'sin conversaciones ni contenido de React');
  assert.deepEqual(file.materials.map((m: { id: string }) => m.id), loadSnapshot(ctx).aiMaterials.map((m) => m.id));
  assert.equal(file.totalMaterials, file.materials.length);
  const audit = ctx.db.prepare("SELECT outcome, actor_username a FROM audit_log WHERE action = 'export.aiHistory' ORDER BY rowid").all() as Array<{ outcome: string; a: string }>;
  assert.deepEqual(audit.map((x) => [x.outcome, x.a]), [['denied', 'u-est-ia'], ['ok', 'u-doc-ia']]);
  ctx.db.close();
});
