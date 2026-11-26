import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JyhhBootstrapResponse, JyhhDbResult, JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { jyhhCreateContext } from '../../backend/service/JyhhContext.ts';
import { jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { JYHH_DB_CHANNELS, jyhhRegisterDatabaseIpc } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { clone, freshDb, withAuth } from './helpers.ts';

type Handler = (event: unknown, arg?: unknown) => Promise<unknown>;

function setup(trusted = true) {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  const handlers = new Map<string, Handler>();
  const fakeIpc = {
    handle: (ch: string, fn: Handler) => handlers.set(ch, fn),
    on: () => undefined,
  };
  jyhhRegisterDatabaseIpc({
    ipcMain: fakeIpc as never,
    ctx,
    isTrustedSender: () => trusted,
    senderOrigin: () => 'app://puno-musiclab',
    onImportFailure: async () => 'quit',
    onNotices: () => undefined,
    log: () => undefined,
    auth: withAuth(ctx).auth,
  });
  const call = async <T>(ch: string, arg?: unknown) => (await handlers.get(ch)!({}, arg)) as JyhhDbResult<T>;
  return { ctx, call };
}

test('IPC: bootstrap → cambios → lote antiguo rechazado (STALE) sin sobrescribir', async () => {
  const { ctx, call } = setup();
  const boot = await call<JyhhBootstrapResponse>(JYHH_DB_CHANNELS.bootstrap, { legacyRaw: null });
  assert.ok(boot.ok);
  const sessionId = boot.ok ? boot.value.sessionId : '';
  assert.equal(boot.ok && boot.value.source, 'demo-seed');

  const course = clone(jyhhInitialSnapshot().courses[0]);
  const r2 = await call(JYHH_DB_CHANNELS.applyChanges, { sessionId, seq: 2, upserts: { courses: [{ ...course, title: 'reciente' }] } });
  assert.ok(r2.ok);
  const r1 = await call(JYHH_DB_CHANNELS.applyChanges, { sessionId, seq: 1, upserts: { courses: [{ ...course, title: 'antiguo' }] } });
  assert.equal(!r1.ok && r1.error.code, 'STALE');
  assert.equal(jyhhLoadSnapshot(ctx).courses[0].title, 'reciente');

  const unknown = await call(JYHH_DB_CHANNELS.applyChanges, { sessionId: 'sesion-inexistente', seq: 9, upserts: {} });
  assert.equal(!unknown.ok && unknown.error.code, 'STALE');
  ctx.db.close();
});

test('IPC: errores sin trazas internas y validación', async () => {
  const { ctx, call } = setup();
  const boot = await call<JyhhBootstrapResponse>(JYHH_DB_CHANNELS.bootstrap, { legacyRaw: null });
  const sessionId = boot.ok ? boot.value.sessionId : '';
  const bad = await call(JYHH_DB_CHANNELS.applyChanges, { sessionId, seq: 1, upserts: { instruments: [{ id: 'x' }] } });
  assert.equal(!bad.ok && bad.error.code, 'VALIDATION');
  assert.ok(!bad.ok && bad.error.invalid?.[0].id === 'x');
  ctx.hooks!.failNextWrites = 1;
  const io = await call(JYHH_DB_CHANNELS.applyChanges, { sessionId, seq: 2, upserts: { courses: [clone(jyhhInitialSnapshot().courses[0])] } });
  assert.deepEqual(!io.ok && io.error, { code: 'IO', message: 'No se pudo escribir en la base de datos local.' });
  const extraArgs = await call(JYHH_DB_CHANNELS.bootstrap, { legacyRaw: null, otro: 1 });
  assert.equal(!extraArgs.ok && extraArgs.error.code, 'VALIDATION');
  ctx.db.close();
});

test('IPC: origen no confiable → UNTRUSTED en todos los canales', async () => {
  const { ctx, call } = setup(false);
  for (const ch of [JYHH_DB_CHANNELS.bootstrap, JYHH_DB_CHANNELS.applyChanges, JYHH_DB_CHANNELS.resetDemo, JYHH_DB_CHANNELS.validateRestore, JYHH_DB_CHANNELS.status]) {
    const r = await call(ch, { legacyRaw: null });
    assert.equal(!r.ok && r.error.code, 'UNTRUSTED', ch);
  }
  ctx.db.close();
});

test('IPC: resetDemo y status', async () => {
  const { ctx, call } = setup();
  await call(JYHH_DB_CHANNELS.bootstrap, { legacyRaw: null });
  const reset = await call<JyhhPersistedSnapshot>(JYHH_DB_CHANNELS.resetDemo);
  assert.ok(reset.ok && reset.value.instruments.length === jyhhInitialSnapshot().instruments.length);
  const status = await call<{ schemaVersion: number; engine: string; mode: string }>(JYHH_DB_CHANNELS.status);
  assert.ok(status.ok);
  assert.deepEqual(status.ok && [status.value.engine, status.value.schemaVersion, status.value.mode], ['better-sqlite3-multiple-ciphers', 2, 'test']);
  ctx.db.close();
});
