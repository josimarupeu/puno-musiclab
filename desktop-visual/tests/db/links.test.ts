// Etapa 3 (I3) — Integridad de los vínculos cuenta ↔ ficha de estudiante en restauraciones y reinicio de la
// demostración. Bases de prueba AISLADAS (carpetas temporales). Si la operación se rechaza, nada cambia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DbResult, PersistedSnapshot } from '../../src/shared/ipc.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { resetToDemo } from '../../electron/backend/services/resetService.ts';
import { attachSecurity } from '../../electron/backend/security/setupSecurity.ts';
import { executeCommand } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import { PendingJournal } from '../../electron/backend/journal/pendingJournal.ts';
import { JournalService } from '../../electron/backend/journal/journalService.ts';
import { DB_CHANNELS, registerDatabaseIpc, toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { AuthService } from '../../electron/backend/auth/authService.ts';
import { clone, freshDb, tempDir, testActor, UNUSABLE_HASH } from './helpers.ts';

function seeded(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test');
  attachSecurity(ctx, '01900000-0000-7000-8000-0000000000dd');
  seedDemoIfEmpty(ctx);
  return ctx;
}

function user(ctx: DbContext, id: string, role: 'admin' | 'estudiante', studentId: string | null) {
  ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  return testActor(role, { userId: id, username: id, studentId, permissions: ctx.security!.permissionsOf(role) });
}

/** Estado completo comparable: datos, cuentas, auditoría y copias. */
function fullState(ctx: DbContext) {
  return {
    data: loadSnapshot(ctx),
    users: ctx.db.prepare('SELECT id, student_id, status, credential_version FROM users ORDER BY id').all(),
    audit: (ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n,
    backups: fs.readdirSync(ctx.paths.dbBackupsDir).sort(),
  };
}

let k = 0;
const env = (command: Parameters<typeof validateCommand>[0] extends unknown ? unknown : never) =>
  validateCommand({ sessionId: 'sesion-vinculos-1', seq: ++k, commandId: `cmd-vinculos-${k}-${Date.now()}`, command });

test('I3 · data.restore que eliminaría una ficha vinculada a una cuenta: CONSTRAINT y nada cambia (ni datos, ni cuentas, ni diario, ni auditoría)', () => {
  const ctx = seeded();
  const admin = user(ctx, 'u-admin', 'admin', null);
  user(ctx, 'u-lucia', 'estudiante', 'est-1');
  const before = fullState(ctx);
  const sinLucia = before.data.students.filter((s) => s.id !== 'est-1').map(clone);
  const cmd = { type: 'data.restore', payload: { snapshot: { students: sinLucia, courses: before.data.courses.map(clone) }, activityId: 'act-restaurar-1' } };
  // Directamente en el bus
  assert.throws(
    () => executeCommand(ctx, env(cmd), HANDLERS, admin),
    (e: unknown) => toDbError(e).code === 'CONSTRAINT' && toDbError(e).invalid?.[0]?.id === 'est-1' && /vinculada a una cuenta/.test(toDbError(e).invalid![0].issues[0])
  );
  assert.deepEqual(fullState(ctx), before, 'nada cambió');
  // Por el diario (como llega desde la interfaz): se rechaza, no queda pendiente ni se reintenta
  const journal = new PendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const svc = new JournalService(ctx, journal, HANDLERS, (e) => (['CONSTRAINT', 'VALIDATION', 'FORBIDDEN'].includes(toDbError(e).code) ? 'permanent' : 'transient'));
  assert.throws(() => svc.submitCommand(env(cmd), admin), (e: unknown) => toDbError(e).code === 'CONSTRAINT');
  assert.equal(journal.size(), 0);
  assert.deepEqual(fullState(ctx), before, 'nada cambió');
  assert.equal(ctx.security!.userById('u-lucia')!.student_id, 'est-1', 'el vínculo sigue intacto');
  // Control positivo: una restauración que CONSERVA la ficha vinculada sí se aplica
  const sinMateo = before.data.students.filter((s) => s.id !== 'est-2').map(clone);
  executeCommand(ctx, env({ type: 'data.restore', payload: { snapshot: { students: sinMateo }, activityId: 'act-restaurar-2' } }), HANDLERS, admin);
  const after = loadSnapshot(ctx);
  assert.ok(after.students.some((s) => s.id === 'est-1') && !after.students.some((s) => s.id === 'est-2'));
  ctx.db.close();
});

test('I3 · resetDemo con una cuenta vinculada a una ficha que no está en la demostración: rechazado ANTES de la copia y nada cambia; por IPC → CONSTRAINT', async () => {
  const ctx = seeded();
  const admin = user(ctx, 'u-admin', 'admin', null);
  // Ficha nueva (no existe en la demostración) vinculada a una cuenta
  const extra = { ...clone(loadSnapshot(ctx).students[0]), id: 'est-extra-vinculada', code: 'PML-2026-049', name: 'Estudiante Ficticio Vinculado' };
  executeCommand(ctx, env({ type: 'students.add', payload: { student: extra, activityId: 'act-extra' } }), HANDLERS, admin);
  user(ctx, 'u-extra', 'estudiante', 'est-extra-vinculada');
  const before = fullState(ctx);
  assert.throws(() => resetToDemo(ctx), (e: unknown) => toDbError(e).code === 'CONSTRAINT' && toDbError(e).invalid?.[0]?.id === 'est-extra-vinculada');
  assert.deepEqual(fullState(ctx), before, 'nada cambió (tampoco se creó la copia previa)');
  // Por el canal real db:reset-demo (Administrador con sesión)
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<DbResult<PersistedSnapshot>>>();
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  auth.testLogin(5, 'u-admin');
  registerDatabaseIpc({
    ipcMain: { handle: (ch: string, fn: never) => handlers.set(ch, fn), on: () => undefined } as never,
    ctx, auth, isTrustedSender: () => true, senderOrigin: () => 'app://puno-musiclab', onImportFailure: async () => 'quit', onNotices: () => undefined, log: () => undefined,
  });
  const r = await handlers.get(DB_CHANNELS.resetDemo)!({ sender: { id: 5 } });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.error.code, 'CONSTRAINT');
  const afterIpc = fullState(ctx);
  assert.deepEqual({ ...afterIpc, audit: before.audit }, before, 'datos, cuentas y copias intactos');
  assert.equal(afterIpc.audit, before.audit + 1, 'solo se añadió el registro del fallo');
  assert.equal((ctx.db.prepare("SELECT outcome FROM audit_log ORDER BY rowid DESC LIMIT 1").get() as { outcome: string }).outcome, 'error');
  ctx.db.close();
});

test('I3 · resetDemo con la cuenta vinculada a una ficha de la demostración: se aplica y conserva cuentas, vínculos y auditoría (control positivo)', () => {
  const ctx = seeded();
  user(ctx, 'u-lucia', 'estudiante', 'est-1');
  const auditBefore = (ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n;
  resetToDemo(ctx);
  assert.equal(ctx.security!.userById('u-lucia')!.student_id, 'est-1');
  assert.ok(loadSnapshot(ctx).students.some((s) => s.id === 'est-1'));
  assert.ok((ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n >= auditBefore, 'la auditoría no se borra');
  assert.ok(fs.readdirSync(ctx.paths.dbBackupsDir).some((f) => f.includes('pre-reset')), 'copia previa');
  ctx.db.close();
});
