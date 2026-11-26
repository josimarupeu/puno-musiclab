import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JyhhApplyResult, JyhhChangeBatch, JyhhDbResult, JyhhPersistedSnapshot, JyhhBootstrapResponse } from '../../frontend/shared/JyhhIpc.ts';
import {
  JYHH_OPERATION_COVERAGE,
  JYHH_STORE_OPERATIONS,
  type JyhhCommandEnvelope,
  type JyhhCommandResult,
} from '../../frontend/shared/JyhhCommands.ts';
import { JyhhSqlitePersistenceAdapter, type JyhhPersistenceEvent } from '../../frontend/core/database/JyhhSqliteRepository.ts';
import { jyhhApplyReconcilePatch } from '../../frontend/core/database/JyhhReconcile.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhApplyChanges, jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhValidateBatch, JyhhRequestValidationError } from '../../backend/model/JyhhRequests.ts';
import { jyhhValidateCommand, JYHH_COMMAND_PAYLOAD_SCHEMAS } from '../../backend/model/JyhhCommands.ts';
import { jyhhExecuteCommand, jyhhEmptyOutput, type JyhhHandlerRegistry } from '../../backend/service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { JYHH_DB_CHANNELS, jyhhRegisterDatabaseIpc, jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { clone, freshDb, TEST_ACTOR, withAuth } from './helpers.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const testHandlers: JyhhHandlerRegistry = {
  'instruments.setArchived': (ctx, payload, now) => {
    const current = ctx.repos.instruments.getById(payload.id);
    if (!current || current.deleted) return jyhhEmptyOutput();
    if (payload.id === 'falla-a-mitad') throw new Error('fallo del manejador');
    const changed = current.entity.archived !== payload.archived;
    if (changed) ctx.repos.instruments.upsert({ ...current.entity, archived: payload.archived }, now);
    return { ...jyhhEmptyOutput(), changed, touched: { instruments: [payload.id] } };
  },
  'instruments.update': (ctx, payload, now) => {
    ctx.repos.instruments.upsert({ ...payload.instrument, name: payload.instrument.name.toUpperCase() }, now);
    return { ...jyhhEmptyOutput(), changed: true, touched: { instruments: [payload.instrument.id] }, notices: ['Nombre normalizado.'] };
  },
};

function seeded(): JyhhDbContext {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  jyhhSeedDemoIfEmpty(ctx);
  return ctx;
}

const env = (seq: number, command: unknown, commandId = `cmd-prueba-${seq}-${Math.random()}`) => ({ sessionId: 'sesion-prueba-cmd', seq, commandId, command });

test('validación de comandos: tipo desconocido, sobre con campos extra, carga inválida y tamaño', () => {
  assert.throws(() => jyhhValidateCommand(env(1, { type: 'usuarios.borrarTodo', payload: {} })), JyhhRequestValidationError);
  assert.throws(() => jyhhValidateCommand({ ...env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true } }), extra: 1 }), JyhhRequestValidationError);
  assert.throws(() => jyhhValidateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: 'sí' } })), (e: unknown) =>
    e instanceof JyhhRequestValidationError && e.invalid[0].collection === 'instruments' && e.invalid[0].id === 'x');
  assert.throws(() => jyhhValidateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true, otro: 1 } })), JyhhRequestValidationError);
  assert.throws(() => jyhhValidateCommand(env(1, { type: 'instruments.update', payload: { instrument: { id: 'x', history: 'h'.repeat(9_000_000) } } })), (e: unknown) =>
    e instanceof JyhhRequestValidationError && e.code === 'TOO_LARGE');
  assert.doesNotThrow(() => jyhhValidateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true } })));
});

test('bus: transacción completa, resultado autoritativo y repetición sin reaplicar', () => {
  const ctx = seeded();
  const id = jyhhLoadSnapshot(ctx).instruments[0].id;
  const e1 = jyhhValidateCommand(env(1, { type: 'instruments.setArchived', payload: { id, archived: true } }, 'cmd-repeticion-1'));
  const r1 = jyhhExecuteCommand(ctx, e1, testHandlers, TEST_ACTOR);
  assert.equal(r1.replayed, false);
  assert.equal(r1.upserts.instruments?.[0].archived, true);
  const updatedAt = (ctx.db.prepare('select updated_at from instruments where id = ?').get(id) as { updated_at: string }).updated_at;
  const r2 = jyhhExecuteCommand(ctx, { ...e1, seq: 2 }, testHandlers, TEST_ACTOR);
  assert.equal(r2.replayed, true);
  assert.equal((ctx.db.prepare('select updated_at from instruments where id = ?').get(id) as { updated_at: string }).updated_at, updatedAt);
  ctx.db.close();
});

test('bus: si el manejador falla a mitad, se revierte todo', () => {
  const ctx = seeded();
  const inst = { ...clone(jyhhLoadSnapshot(ctx).instruments[0]), id: 'falla-a-mitad', code: 'INST-900' };
  jyhhApplyChanges(ctx, jyhhValidateBatch({ sessionId: 's-prueba-1', seq: 1, upserts: { instruments: [inst] } }));
  const before = jyhhLoadSnapshot(ctx);
  assert.throws(() => jyhhExecuteCommand(ctx, jyhhValidateCommand(env(2, { type: 'instruments.setArchived', payload: { id: 'falla-a-mitad', archived: true } })), testHandlers, TEST_ACTOR));
  assert.deepEqual(jyhhLoadSnapshot(ctx), before);
  ctx.db.close();
});

test('bus: error de escritura simulado → nada aplicado y el mismo comando funciona después', () => {
  const ctx = seeded();
  const id = jyhhLoadSnapshot(ctx).instruments[0].id;
  ctx.hooks!.failNextWrites = 1;
  const e = jyhhValidateCommand(env(1, { type: 'instruments.setArchived', payload: { id, archived: true } }, 'cmd-io-1'));
  assert.throws(() => jyhhExecuteCommand(ctx, e, testHandlers, TEST_ACTOR), /simulado/);
  assert.equal(jyhhLoadSnapshot(ctx).instruments[0].archived, undefined);
  assert.equal(jyhhExecuteCommand(ctx, { ...e, seq: 2 }, testHandlers, TEST_ACTOR).replayed, false);
  assert.equal(jyhhLoadSnapshot(ctx).instruments[0].archived, true);
  ctx.db.close();
});

test('IPC db:command: mismo control de sesión y orden que los lotes; repetición tras respuesta perdida', async () => {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test');
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<unknown>>();
  jyhhRegisterDatabaseIpc({
    ipcMain: { handle: (ch: string, fn: never) => handlers.set(ch, fn), on: () => undefined } as never,
    ctx,
    isTrustedSender: () => true,
    senderOrigin: () => 'app://puno-musiclab',
    onImportFailure: async () => 'quit',
    onNotices: () => undefined,
    log: () => undefined,
    handlers: testHandlers,
    auth: withAuth(ctx).auth,
  });
  const call = async <T>(ch: string, arg?: unknown) => (await handlers.get(ch)!({}, arg)) as JyhhDbResult<T>;
  const boot = await call<JyhhBootstrapResponse>(JYHH_DB_CHANNELS.bootstrap, { legacyRaw: null });
  const sessionId = boot.ok ? boot.value.sessionId : '';
  const id = boot.ok ? boot.value.snapshot.instruments[0].id : '';
  const cmd = { type: 'instruments.setArchived', payload: { id, archived: true } };

  const r3 = await call<JyhhApplyResult>(JYHH_DB_CHANNELS.applyChanges, { sessionId, seq: 3, upserts: {} });
  assert.ok(r3.ok);
  const stale = await call<JyhhCommandResult>(JYHH_DB_CHANNELS.command, { sessionId, seq: 2, commandId: 'cmd-ipc-a', command: cmd });
  assert.equal(!stale.ok && stale.error.code, 'STALE', 'un comando no puede ir por detrás de un lote');

  const ok = await call<JyhhCommandResult>(JYHH_DB_CHANNELS.command, { sessionId, seq: 4, commandId: 'cmd-ipc-b', command: cmd });
  assert.ok(ok.ok && !ok.value.replayed);
  const replay = await call<JyhhCommandResult>(JYHH_DB_CHANNELS.command, { sessionId, seq: 4, commandId: 'cmd-ipc-b', command: cmd });
  assert.ok(replay.ok && replay.value.replayed);

  const unknown = await call<JyhhCommandResult>(JYHH_DB_CHANNELS.command, { sessionId, seq: 9, commandId: 'cmd-ipc-c', command: { type: 'instruments.add', payload: { instrument: boot.ok ? boot.value.snapshot.instruments[0] : {}, activityId: 'act-x' } } });
  assert.equal(!unknown.ok && unknown.error.code, 'VALIDATION', 'comando sin manejador → rechazado, no se pierde nada');
  db.close();
});

interface Rig {
  ctx: JyhhDbContext;
  adapter: JyhhSqlitePersistenceAdapter;
  batches: JyhhChangeBatch[];
  commands: JyhhCommandEnvelope[];
  events: JyhhPersistenceEvent[];
  timers: Array<() => void>;
}

function rig(): Rig {
  const ctx = seeded();
  const batches: JyhhChangeBatch[] = [];
  const commands: JyhhCommandEnvelope[] = [];
  const events: JyhhPersistenceEvent[] = [];
  const timers: Array<() => void> = [];
  let lastSeq = 0;
  const adapter = new JyhhSqlitePersistenceAdapter(
    {
      async applyChanges(batch) {
        batches.push(clone(batch));
        try {
          const v = jyhhValidateBatch(clone(batch));
          if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
          const r = jyhhApplyChanges(ctx, v);
          lastSeq = v.seq;
          return { ok: true, value: r };
        } catch (err) {
          return { ok: false, error: jyhhToDbError(err) };
        }
      },
      async command(envelope) {
        commands.push(clone(envelope));
        try {
          const v = jyhhValidateCommand(clone(envelope));
          if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
          const r = jyhhExecuteCommand(ctx, v, testHandlers, TEST_ACTOR);
          lastSeq = v.seq;
          return { ok: true, value: r };
        } catch (err) {
          return { ok: false, error: jyhhToDbError(err) };
        }
      },
      async journal() {
        return { ok: true as const, value: { journaled: true as const, pending: 0 } };
      },
      async resetDemo(): Promise<JyhhDbResult<JyhhPersistedSnapshot>> {
        return { ok: false, error: { code: 'INTERNAL', message: 'no usado' } };
      },
    },
    'sesion-prueba-rig',
    jyhhLoadSnapshot(ctx),
    { setTimer: (fn) => (timers.push(fn), timers.length), clearTimer: () => undefined }
  );
  adapter.onEvent((e) => events.push(e));
  return { ctx, adapter, batches, commands, events, timers };
}

const archived = (s: JyhhPersistedSnapshot, idx: number, value: boolean): JyhhPersistedSnapshot => ({
  ...s,
  instruments: s.instruments.map((x, i) => (i === idx ? { ...x, archived: value } : x)),
});

test('adaptador: el comando va primero y la red de seguridad NO deshace el cambio aunque el estado llegue tarde', async () => {
  const r = rig();
  const base = jyhhLoadSnapshot(r.ctx);
  const id = base.instruments[0].id;
  r.adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived: true } }, [['instruments', id]]);
  await r.adapter.flush();
  assert.equal(r.commands.length, 1);
  assert.equal(r.batches.length, 0, 'sin estado nuevo no se calcula ninguna diferencia (no hay reversión)');
  r.adapter.schedule(archived(base, 0, true));
  await r.adapter.flush();
  assert.equal(r.batches.length, 0, 'sin escrituras dobles: el comando ya dejó la base como la pantalla');
  assert.equal(jyhhLoadSnapshot(r.ctx).instruments[0].archived, true);
  r.ctx.db.close();
});

test('adaptador: un fallo del comando lo conserva en cola, informa y reintenta con número nuevo', async () => {
  const r = rig();
  const base = jyhhLoadSnapshot(r.ctx);
  const id = base.instruments[0].id;
  r.ctx.hooks!.failNextWrites = 1;
  r.adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived: true } }, [['instruments', id]]);
  r.adapter.schedule(archived(base, 0, true));
  const first = await r.adapter.flush();
  assert.equal(first.ok, false);
  assert.equal(r.adapter.pendingCommands(), 1, 'el comando sigue en cola');
  assert.equal(r.events.at(-1)?.kind, 'error');
  r.timers.shift()!();
  await r.adapter.flush();
  assert.equal(r.adapter.pendingCommands(), 0);
  assert.equal(r.commands[0].commandId, r.commands[1].commandId, 'mismo comando');
  assert.ok(r.commands[1].seq > r.commands[0].seq, 'número de envío nuevo');
  assert.equal(r.events.at(-1)?.kind, 'recovered');
  assert.equal(jyhhLoadSnapshot(r.ctx).instruments[0].archived, true);
  r.ctx.db.close();
});

test('adaptador: comando rechazado → se informa, el cambio sigue en pantalla y la red de seguridad no lo cuela', async () => {
  const r = rig();
  const base = jyhhLoadSnapshot(r.ctx);
  const bad = { ...clone(base.instruments[1]), family: 'Electrónico' as never };
  r.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: bad } }, [['instruments', bad.id]]);
  const shown = { ...base, instruments: base.instruments.map((x) => (x.id === bad.id ? bad : x)), courses: base.courses.map((c, i) => (i === 0 ? { ...c, title: 'Otro cambio' } : c)) };
  r.adapter.schedule(shown);
  await r.adapter.flush();
  assert.ok(r.events.some((e) => e.kind === 'invalid'));
  assert.equal(jyhhLoadSnapshot(r.ctx).instruments[1].family, base.instruments[1].family, 'el valor inválido no entró por la red de seguridad');
  assert.equal(jyhhLoadSnapshot(r.ctx).courses[0].title, 'Otro cambio', 'el resto sí se guardó');
  r.ctx.db.close();
});

test('adaptador: conciliación cuando el valor autoritativo difiere; se omite si hay otro comando posterior del mismo registro', async () => {
  const r = rig();
  const base = jyhhLoadSnapshot(r.ctx);
  const inst = { ...clone(base.instruments[2]), name: 'quena de prueba' };
  r.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: inst } }, [['instruments', inst.id]]);
  const shown = { ...base, instruments: base.instruments.map((x) => (x.id === inst.id ? inst : x)) };
  r.adapter.schedule(shown);
  await r.adapter.flush();
  const rec = r.events.find((e) => e.kind === 'reconcile');
  assert.ok(rec && rec.kind === 'reconcile');
  assert.equal(rec.message, 'Nombre normalizado.');
  const patched = jyhhApplyReconcilePatch(shown, rec.patch);
  assert.equal(patched.instruments.find((x) => x.id === inst.id)!.name, 'QUENA DE PRUEBA');
  r.adapter.schedule(patched);
  await r.adapter.flush();
  assert.equal(r.batches.length, 0);

  const r2 = rig();
  const b2 = jyhhLoadSnapshot(r2.ctx);
  const v1 = { ...clone(b2.instruments[2]), name: 'uno' };
  const v2 = { ...clone(b2.instruments[2]), name: 'dos' };
  r2.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: v1 } }, [['instruments', v1.id]]);
  r2.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: v2 } }, [['instruments', v2.id]]);
  r2.adapter.schedule({ ...b2, instruments: b2.instruments.map((x) => (x.id === v2.id ? v2 : x)) });
  await r2.adapter.flush();
  const patchesForRecord = r2.events.filter(
    (e) => e.kind === 'reconcile' && (e.patch.upserts.instruments ?? []).some((x) => x.id === v1.id)
  );
  assert.equal(patchesForRecord.length, 1, 'solo concilia el último');
  const last = patchesForRecord[0];
  assert.equal(last.kind === 'reconcile' && (last.patch.upserts.instruments![0] as unknown as { name: string }).name, 'DOS');
  r.ctx.db.close();
  r2.ctx.db.close();
});

test('adaptador: cerrar espera a los comandos pendientes', async () => {
  const r = rig();
  const base = jyhhLoadSnapshot(r.ctx);
  const id = base.instruments[3].id;
  r.ctx.hooks!.failNextWrites = 1;
  r.adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived: true } }, [['instruments', id]]);
  r.adapter.schedule(archived(base, 3, true));
  await r.adapter.flush();
  assert.equal(r.adapter.pendingCommands(), 1);
  const closing = await r.adapter.flushForClose();
  assert.deepEqual([closing.ok, closing.pending], [true, 0]);
  assert.equal(jyhhLoadSnapshot(r.ctx).instruments[3].archived, true);
  r.ctx.db.close();
});

test('conciliación (función pura): reemplaza, añade al principio, borra y reordena', () => {
  const s = { instruments: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }], activities: [{ id: 'x' }, { id: 'y' }] } as never as JyhhPersistedSnapshot;
  const out = jyhhApplyReconcilePatch(s, {
    upserts: { instruments: [{ id: 'b', n: 2 } as never, { id: 'c', n: 3 } as never] },
    deletes: { activities: ['y'] },
    order: { instruments: ['c', 'a', 'b'] },
  }) as unknown as { instruments: Array<{ id: string; n: number }>; activities: Array<{ id: string }> };
  assert.deepEqual(out.instruments.map((x) => `${x.id}${x.n}`), ['c3', 'a1', 'b2']);
  assert.deepEqual(out.activities.map((x) => x.id), ['x']);
});

test('cobertura: las 27 operaciones del store figuran en el inventario y cada comando migrado tiene manejador y esquema', () => {
  assert.equal(Object.values(JYHH_OPERATION_COVERAGE).filter((c) => c.migrated).length, 27, 'las 27 operaciones migradas');
  const store = fs.readFileSync(path.join(HERE, '../../frontend/store/JyhhUseMusicLabStore.tsx'), 'utf8');
  const iface = store.slice(store.indexOf('interface JyhhMusicLabContextValue'), store.indexOf('const JyhhMusicLabContext '));
  const NOT_DATA = new Set(['setRoute', 'setClassroomTab', 'setAssessmentTab', 'openInstrumentDetail', 'openCourseDetail', 'openCourseEditor', 'openLessonEditor', 'openStudentDetail', 'openPlayerWithTrack', 'showToast']);
  const ops = [...iface.matchAll(/^\s+([a-zA-Z]+): \(/gm)].map((m) => m[1]).filter((n) => !NOT_DATA.has(n));
  assert.equal(ops.length, 27);
  assert.deepEqual([...ops].sort(), [...JYHH_STORE_OPERATIONS].sort());
  assert.deepEqual(Object.keys(JYHH_OPERATION_COVERAGE).sort(), [...JYHH_STORE_OPERATIONS].sort());
  for (const [op, cov] of Object.entries(JYHH_OPERATION_COVERAGE)) {
    if (!cov.migrated) continue;
    if (cov.command === 'data.resetDemo') {
      assert.ok(store.includes('jyhhPersistence.adapter.resetToDemo()'), 'resetDemoData usa el canal del proceso principal');
      continue;
    }
    assert.ok(cov.command in JYHH_COMMAND_PAYLOAD_SCHEMAS, `${op}: esquema de ${cov.command}`);
    assert.ok((JYHH_HANDLERS as Record<string, unknown>)[cov.command], `${op}: manejador de ${cov.command}`);
    assert.ok(store.includes(`type: '${cov.command}'`), `${op}: el store encola ${cov.command}`);
  }
});
