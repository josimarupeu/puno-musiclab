// Puno MusicLab · Autor: JYHH · 2026
// Handlers IPC reales (registerDatabaseIpc) con un ipcMain simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BootstrapResponse, DbResult, PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import { initialSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import { createContext } from '../../backend/services/context.ts';
import { loadSnapshot } from '../../backend/services/snapshotService.ts';
import { DB_CHANNELS, registerDatabaseIpc } from '../../backend/ipc/registerDatabaseIpc.ts';
import { clone, freshDb, withAuth } from './helpers.ts';

type Handler = (event: unknown, arg?: unknown) => Promise<unknown>;

function setup(trusted = true) {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  const handlers = new Map<string, Handler>();
  const fakeIpc = {
    handle: (ch: string, fn: Handler) => handlers.set(ch, fn),
    on: () => undefined,
  };
  registerDatabaseIpc({
    ipcMain: fakeIpc as never,
    ctx,
    isTrustedSender: () => trusted,
    senderOrigin: () => 'app://puno-musiclab',
    onImportFailure: async () => 'quit',
    onNotices: () => undefined,
    log: () => undefined,
    auth: withAuth(ctx).auth,
  });
  const call = async <T>(ch: string, arg?: unknown) => (await handlers.get(ch)!({}, arg)) as DbResult<T>;
  return { ctx, call };
}

test('IPC: bootstrap → cambios → lote antiguo rechazado (STALE) sin sobrescribir', async () => {
  const { ctx, call } = setup();
  const boot = await call<BootstrapResponse>(DB_CHANNELS.bootstrap, { legacyRaw: null });
  assert.ok(boot.ok);
  const sessionId = boot.ok ? boot.value.sessionId : '';
  assert.equal(boot.ok && boot.value.source, 'demo-seed');

  const course = clone(initialSnapshot().courses[0]);
  const r2 = await call(DB_CHANNELS.applyChanges, { sessionId, seq: 2, upserts: { courses: [{ ...course, title: 'reciente' }] } });
  assert.ok(r2.ok);
  const r1 = await call(DB_CHANNELS.applyChanges, { sessionId, seq: 1, upserts: { courses: [{ ...course, title: 'antiguo' }] } });
  assert.equal(!r1.ok && r1.error.code, 'STALE');
  assert.equal(loadSnapshot(ctx).courses[0].title, 'reciente');

  const unknown = await call(DB_CHANNELS.applyChanges, { sessionId: 'sesion-inexistente', seq: 9, upserts: {} });
  assert.equal(!unknown.ok && unknown.error.code, 'STALE');
  ctx.db.close();
});

test('IPC: errores sin trazas internas y validación', async () => {
  const { ctx, call } = setup();
  const boot = await call<BootstrapResponse>(DB_CHANNELS.bootstrap, { legacyRaw: null });
  const sessionId = boot.ok ? boot.value.sessionId : '';
  const bad = await call(DB_CHANNELS.applyChanges, { sessionId, seq: 1, upserts: { instruments: [{ id: 'x' }] } });
  assert.equal(!bad.ok && bad.error.code, 'VALIDATION');
  assert.ok(!bad.ok && bad.error.invalid?.[0].id === 'x');
  ctx.hooks!.failNextWrites = 1;
  const io = await call(DB_CHANNELS.applyChanges, { sessionId, seq: 2, upserts: { courses: [clone(initialSnapshot().courses[0])] } });
  assert.deepEqual(!io.ok && io.error, { code: 'IO', message: 'No se pudo escribir en la base de datos local.' });
  const extraArgs = await call(DB_CHANNELS.bootstrap, { legacyRaw: null, otro: 1 });
  assert.equal(!extraArgs.ok && extraArgs.error.code, 'VALIDATION');
  ctx.db.close();
});

test('IPC: origen no confiable → UNTRUSTED en todos los canales', async () => {
  const { ctx, call } = setup(false);
  for (const ch of [DB_CHANNELS.bootstrap, DB_CHANNELS.applyChanges, DB_CHANNELS.resetDemo, DB_CHANNELS.validateRestore, DB_CHANNELS.status]) {
    const r = await call(ch, { legacyRaw: null });
    assert.equal(!r.ok && r.error.code, 'UNTRUSTED', ch);
  }
  ctx.db.close();
});

test('IPC: resetDemo y status', async () => {
  const { ctx, call } = setup();
  await call(DB_CHANNELS.bootstrap, { legacyRaw: null });
  const reset = await call<PersistedSnapshot>(DB_CHANNELS.resetDemo);
  assert.ok(reset.ok && reset.value.instruments.length === initialSnapshot().instruments.length);
  const status = await call<{ schemaVersion: number; engine: string; mode: string }>(DB_CHANNELS.status);
  assert.ok(status.ok);
  assert.deepEqual(status.ok && [status.value.engine, status.value.schemaVersion, status.value.mode], ['better-sqlite3-multiple-ciphers', 2, 'test']);
  ctx.db.close();
});
