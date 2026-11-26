import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { JyhhDbResult, JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhResetToDemo } from '../../backend/service/JyhhResetService.ts';
import { jyhhAttachSecurity } from '../../backend/seguridad/JyhhSetupSecurity.ts';
import { jyhhExecuteCommand } from '../../backend/service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { jyhhValidateCommand } from '../../backend/model/JyhhCommands.ts';
import { JyhhPendingJournal } from '../../backend/service/JyhhPendingJournal.ts';
import { JyhhJournalService } from '../../backend/service/JyhhJournalService.ts';
import { JYHH_DB_CHANNELS, jyhhRegisterDatabaseIpc, jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { JyhhAuthService } from '../../backend/service/JyhhAuthService.ts';
import { clone, freshDb, tempDir, testActor, UNUSABLE_HASH } from './helpers.ts';

function seeded(): JyhhDbContext {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, '01900000-0000-7000-8000-0000000000dd');
  jyhhSeedDemoIfEmpty(ctx);
  return ctx;
}

function user(ctx: JyhhDbContext, id: string, role: 'admin' | 'estudiante', studentId: string | null) {
  ctx.security!.insertUser({ id, username: id, displayName: id, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
  return testActor(role, { userId: id, username: id, studentId, permissions: ctx.security!.permissionsOf(role) });
}

function fullState(ctx: JyhhDbContext) {
  return {
    data: jyhhLoadSnapshot(ctx),
    users: ctx.db.prepare('SELECT id, student_id, status, credential_version FROM users ORDER BY id').all(),
    audit: (ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n,
    backups: fs.readdirSync(ctx.paths.dbBackupsDir).sort(),
  };
}

let k = 0;
const env = (command: Parameters<typeof jyhhValidateCommand>[0] extends unknown ? unknown : never) =>
  jyhhValidateCommand({ sessionId: 'sesion-vinculos-1', seq: ++k, commandId: `cmd-vinculos-${k}-${Date.now()}`, command });

test('I3 · data.restore que eliminaría una ficha vinculada a una cuenta: CONSTRAINT y nada cambia (ni datos, ni cuentas, ni diario, ni auditoría)', () => {
  const ctx = seeded();
  const admin = user(ctx, 'u-admin', 'admin', null);
  user(ctx, 'u-lucia', 'estudiante', 'est-1');
  const before = fullState(ctx);
  const sinLucia = before.data.students.filter((s) => s.id !== 'est-1').map(clone);
  const cmd = { type: 'data.restore', payload: { snapshot: { students: sinLucia, courses: before.data.courses.map(clone) }, activityId: 'act-restaurar-1' } };
  assert.throws(
    () => jyhhExecuteCommand(ctx, env(cmd), JYHH_HANDLERS, admin),
    (e: unknown) => jyhhToDbError(e).code === 'CONSTRAINT' && jyhhToDbError(e).invalid?.[0]?.id === 'est-1' && /vinculada a una cuenta/.test(jyhhToDbError(e).invalid![0].issues[0])
  );
  assert.deepEqual(fullState(ctx), before, 'nada cambió');
  const journal = new JyhhPendingJournal(path.join(tempDir(), 'journal'));
  journal.load();
  const svc = new JyhhJournalService(ctx, journal, JYHH_HANDLERS, (e) => (['CONSTRAINT', 'VALIDATION', 'FORBIDDEN'].includes(jyhhToDbError(e).code) ? 'permanent' : 'transient'));
  assert.throws(() => svc.submitCommand(env(cmd), admin), (e: unknown) => jyhhToDbError(e).code === 'CONSTRAINT');
  assert.equal(journal.size(), 0);
  assert.deepEqual(fullState(ctx), before, 'nada cambió');
  assert.equal(ctx.security!.userById('u-lucia')!.student_id, 'est-1', 'el vínculo sigue intacto');
  const sinMateo = before.data.students.filter((s) => s.id !== 'est-2').map(clone);
  jyhhExecuteCommand(ctx, env({ type: 'data.restore', payload: { snapshot: { students: sinMateo }, activityId: 'act-restaurar-2' } }), JYHH_HANDLERS, admin);
  const after = jyhhLoadSnapshot(ctx);
  assert.ok(after.students.some((s) => s.id === 'est-1') && !after.students.some((s) => s.id === 'est-2'));
  ctx.db.close();
});

test('I3 · resetDemo con una cuenta vinculada a una ficha que no está en la demostración: rechazado ANTES de la copia y nada cambia; por IPC → CONSTRAINT', async () => {
  const ctx = seeded();
  const admin = user(ctx, 'u-admin', 'admin', null);
  const extra = { ...clone(jyhhLoadSnapshot(ctx).students[0]), id: 'est-extra-vinculada', code: 'PML-2026-049', name: 'Estudiante Ficticio Vinculado' };
  jyhhExecuteCommand(ctx, env({ type: 'students.add', payload: { student: extra, activityId: 'act-extra' } }), JYHH_HANDLERS, admin);
  user(ctx, 'u-extra', 'estudiante', 'est-extra-vinculada');
  const before = fullState(ctx);
  assert.throws(() => jyhhResetToDemo(ctx), (e: unknown) => jyhhToDbError(e).code === 'CONSTRAINT' && jyhhToDbError(e).invalid?.[0]?.id === 'est-extra-vinculada');
  assert.deepEqual(fullState(ctx), before, 'nada cambió (tampoco se creó la copia previa)');
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<JyhhDbResult<JyhhPersistedSnapshot>>>();
  const auth = new JyhhAuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  auth.testLogin(5, 'u-admin');
  jyhhRegisterDatabaseIpc({
    ipcMain: { handle: (ch: string, fn: never) => handlers.set(ch, fn), on: () => undefined } as never,
    ctx, auth, isTrustedSender: () => true, senderOrigin: () => 'app://puno-musiclab', onImportFailure: async () => 'quit', onNotices: () => undefined, log: () => undefined,
  });
  const r = await handlers.get(JYHH_DB_CHANNELS.resetDemo)!({ sender: { id: 5 } });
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
  jyhhResetToDemo(ctx);
  assert.equal(ctx.security!.userById('u-lucia')!.student_id, 'est-1');
  assert.ok(jyhhLoadSnapshot(ctx).students.some((s) => s.id === 'est-1'));
  assert.ok((ctx.db.prepare('SELECT count(*) n FROM audit_log').get() as { n: number }).n >= auditBefore, 'la auditoría no se borra');
  assert.ok(fs.readdirSync(ctx.paths.dbBackupsDir).some((f) => f.includes('pre-reset')), 'copia previa');
  ctx.db.close();
});
