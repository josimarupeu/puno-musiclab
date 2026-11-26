// Etapa 2 · subetapa 2.1 — Infraestructura de comandos (sin depender de los manejadores de un módulo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ApplyResult, ChangeBatch, DbResult, PersistedSnapshot, BootstrapResponse } from '../../src/shared/ipc.ts';
import {
  OPERATION_COVERAGE,
  STORE_OPERATIONS,
  type CommandEnvelope,
  type CommandResult,
} from '../../src/shared/commands.ts';
import { SqlitePersistenceAdapter, type PersistenceEvent } from '../../src/core/database/sqliteRepository.ts';
import { applyReconcilePatch } from '../../src/core/database/reconcile.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { applyChanges, loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { validateBatch, RequestValidationError } from '../../electron/backend/validators/requests.ts';
import { validateCommand, COMMAND_PAYLOAD_SCHEMAS } from '../../electron/backend/validators/commands.ts';
import { executeCommand, emptyOutput, type HandlerRegistry } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { DB_CHANNELS, registerDatabaseIpc, toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { clone, freshDb, TEST_ACTOR, withAuth } from './helpers.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Manejador de PRUEBA (no es el del módulo): establece archived y, si se pide, cambia el nombre. */
const testHandlers: HandlerRegistry = {
  'instruments.setArchived': (ctx, payload, now) => {
    const current = ctx.repos.instruments.getById(payload.id);
    if (!current || current.deleted) return emptyOutput();
    if (payload.id === 'falla-a-mitad') throw new Error('fallo del manejador');
    const changed = current.entity.archived !== payload.archived;
    if (changed) ctx.repos.instruments.upsert({ ...current.entity, archived: payload.archived }, now);
    return { ...emptyOutput(), changed, touched: { instruments: [payload.id] } };
  },
  'instruments.update': (ctx, payload, now) => {
    // Regla de prueba: el nombre se guarda en mayúsculas (simula un valor autoritativo distinto)
    ctx.repos.instruments.upsert({ ...payload.instrument, name: payload.instrument.name.toUpperCase() }, now);
    return { ...emptyOutput(), changed: true, touched: { instruments: [payload.instrument.id] }, notices: ['Nombre normalizado.'] };
  },
};

function seeded(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  seedDemoIfEmpty(ctx);
  return ctx;
}

const env = (seq: number, command: unknown, commandId = `cmd-prueba-${seq}-${Math.random()}`) => ({ sessionId: 'sesion-prueba-cmd', seq, commandId, command });

// ---------------------------------------------------------------- validación
test('validación de comandos: tipo desconocido, sobre con campos extra, carga inválida y tamaño', () => {
  assert.throws(() => validateCommand(env(1, { type: 'usuarios.borrarTodo', payload: {} })), RequestValidationError);
  assert.throws(() => validateCommand({ ...env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true } }), extra: 1 }), RequestValidationError);
  assert.throws(() => validateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: 'sí' } })), (e: unknown) =>
    e instanceof RequestValidationError && e.invalid[0].collection === 'instruments' && e.invalid[0].id === 'x');
  assert.throws(() => validateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true, otro: 1 } })), RequestValidationError);
  assert.throws(() => validateCommand(env(1, { type: 'instruments.update', payload: { instrument: { id: 'x', history: 'h'.repeat(9_000_000) } } })), (e: unknown) =>
    e instanceof RequestValidationError && e.code === 'TOO_LARGE');
  assert.doesNotThrow(() => validateCommand(env(1, { type: 'instruments.setArchived', payload: { id: 'x', archived: true } })));
});

// ---------------------------------------------------------------- bus
test('bus: transacción completa, resultado autoritativo y repetición sin reaplicar', () => {
  const ctx = seeded();
  const id = loadSnapshot(ctx).instruments[0].id;
  const e1 = validateCommand(env(1, { type: 'instruments.setArchived', payload: { id, archived: true } }, 'cmd-repeticion-1'));
  const r1 = executeCommand(ctx, e1, testHandlers, TEST_ACTOR);
  assert.equal(r1.replayed, false);
  assert.equal(r1.upserts.instruments?.[0].archived, true);
  const updatedAt = (ctx.db.prepare('select updated_at from instruments where id = ?').get(id) as { updated_at: string }).updated_at;
  const r2 = executeCommand(ctx, { ...e1, seq: 2 }, testHandlers, TEST_ACTOR);
  assert.equal(r2.replayed, true);
  assert.equal((ctx.db.prepare('select updated_at from instruments where id = ?').get(id) as { updated_at: string }).updated_at, updatedAt);
  ctx.db.close();
});

test('bus: si el manejador falla a mitad, se revierte todo', () => {
  const ctx = seeded();
  const inst = { ...clone(loadSnapshot(ctx).instruments[0]), id: 'falla-a-mitad', code: 'INST-900' };
  applyChanges(ctx, validateBatch({ sessionId: 's-prueba-1', seq: 1, upserts: { instruments: [inst] } }));
  const before = loadSnapshot(ctx);
  assert.throws(() => executeCommand(ctx, validateCommand(env(2, { type: 'instruments.setArchived', payload: { id: 'falla-a-mitad', archived: true } })), testHandlers, TEST_ACTOR));
  assert.deepEqual(loadSnapshot(ctx), before);
  ctx.db.close();
});

test('bus: error de escritura simulado → nada aplicado y el mismo comando funciona después', () => {
  const ctx = seeded();
  const id = loadSnapshot(ctx).instruments[0].id;
  ctx.hooks!.failNextWrites = 1;
  const e = validateCommand(env(1, { type: 'instruments.setArchived', payload: { id, archived: true } }, 'cmd-io-1'));
  assert.throws(() => executeCommand(ctx, e, testHandlers, TEST_ACTOR), /simulado/);
  assert.equal(loadSnapshot(ctx).instruments[0].archived, undefined);
  assert.equal(executeCommand(ctx, { ...e, seq: 2 }, testHandlers, TEST_ACTOR).replayed, false);
  assert.equal(loadSnapshot(ctx).instruments[0].archived, true);
  ctx.db.close();
});

// ---------------------------------------------------------------- IPC
test('IPC db:command: mismo control de sesión y orden que los lotes; repetición tras respuesta perdida', async () => {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test');
  const handlers = new Map<string, (e: unknown, a?: unknown) => Promise<unknown>>();
  registerDatabaseIpc({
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
  const call = async <T>(ch: string, arg?: unknown) => (await handlers.get(ch)!({}, arg)) as DbResult<T>;
  const boot = await call<BootstrapResponse>(DB_CHANNELS.bootstrap, { legacyRaw: null });
  const sessionId = boot.ok ? boot.value.sessionId : '';
  const id = boot.ok ? boot.value.snapshot.instruments[0].id : '';
  const cmd = { type: 'instruments.setArchived', payload: { id, archived: true } };

  const r3 = await call<ApplyResult>(DB_CHANNELS.applyChanges, { sessionId, seq: 3, upserts: {} });
  assert.ok(r3.ok);
  const stale = await call<CommandResult>(DB_CHANNELS.command, { sessionId, seq: 2, commandId: 'cmd-ipc-a', command: cmd });
  assert.equal(!stale.ok && stale.error.code, 'STALE', 'un comando no puede ir por detrás de un lote');

  const ok = await call<CommandResult>(DB_CHANNELS.command, { sessionId, seq: 4, commandId: 'cmd-ipc-b', command: cmd });
  assert.ok(ok.ok && !ok.value.replayed);
  // Repetición del mismo commandId con un número antiguo (respuesta perdida): mismo resultado, sin STALE
  const replay = await call<CommandResult>(DB_CHANNELS.command, { sessionId, seq: 4, commandId: 'cmd-ipc-b', command: cmd });
  assert.ok(replay.ok && replay.value.replayed);

  const unknown = await call<CommandResult>(DB_CHANNELS.command, { sessionId, seq: 9, commandId: 'cmd-ipc-c', command: { type: 'instruments.add', payload: { instrument: boot.ok ? boot.value.snapshot.instruments[0] : {}, activityId: 'act-x' } } });
  assert.equal(!unknown.ok && unknown.error.code, 'VALIDATION', 'comando sin manejador → rechazado, no se pierde nada');
  db.close();
});

// ---------------------------------------------------------------- adaptador
interface Rig {
  ctx: DbContext;
  adapter: SqlitePersistenceAdapter;
  batches: ChangeBatch[];
  commands: CommandEnvelope[];
  events: PersistenceEvent[];
  timers: Array<() => void>;
}

function rig(): Rig {
  const ctx = seeded();
  const batches: ChangeBatch[] = [];
  const commands: CommandEnvelope[] = [];
  const events: PersistenceEvent[] = [];
  const timers: Array<() => void> = [];
  let lastSeq = 0;
  const adapter = new SqlitePersistenceAdapter(
    {
      async applyChanges(batch) {
        batches.push(clone(batch));
        try {
          const v = validateBatch(clone(batch));
          if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
          const r = applyChanges(ctx, v);
          lastSeq = v.seq;
          return { ok: true, value: r };
        } catch (err) {
          return { ok: false, error: toDbError(err) };
        }
      },
      async command(envelope) {
        commands.push(clone(envelope));
        try {
          const v = validateCommand(clone(envelope));
          if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
          const r = executeCommand(ctx, v, testHandlers, TEST_ACTOR);
          lastSeq = v.seq;
          return { ok: true, value: r };
        } catch (err) {
          return { ok: false, error: toDbError(err) };
        }
      },
      async journal() {
        return { ok: true as const, value: { journaled: true as const, pending: 0 } };
      },
      async resetDemo(): Promise<DbResult<PersistedSnapshot>> {
        return { ok: false, error: { code: 'INTERNAL', message: 'no usado' } };
      },
    },
    'sesion-prueba-rig',
    loadSnapshot(ctx),
    { setTimer: (fn) => (timers.push(fn), timers.length), clearTimer: () => undefined }
  );
  adapter.onEvent((e) => events.push(e));
  return { ctx, adapter, batches, commands, events, timers };
}

const archived = (s: PersistedSnapshot, idx: number, value: boolean): PersistedSnapshot => ({
  ...s,
  instruments: s.instruments.map((x, i) => (i === idx ? { ...x, archived: value } : x)),
});

test('adaptador: el comando va primero y la red de seguridad NO deshace el cambio aunque el estado llegue tarde', async () => {
  const r = rig();
  const base = loadSnapshot(r.ctx);
  const id = base.instruments[0].id;
  // El store aplica el cambio y encola el comando; el estado (schedule) llega DESPUÉS de que responda
  r.adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived: true } }, [['instruments', id]]);
  await r.adapter.flush();
  assert.equal(r.commands.length, 1);
  assert.equal(r.batches.length, 0, 'sin estado nuevo no se calcula ninguna diferencia (no hay reversión)');
  r.adapter.schedule(archived(base, 0, true));
  await r.adapter.flush();
  assert.equal(r.batches.length, 0, 'sin escrituras dobles: el comando ya dejó la base como la pantalla');
  assert.equal(loadSnapshot(r.ctx).instruments[0].archived, true);
  r.ctx.db.close();
});

test('adaptador: un fallo del comando lo conserva en cola, informa y reintenta con número nuevo', async () => {
  const r = rig();
  const base = loadSnapshot(r.ctx);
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
  assert.equal(loadSnapshot(r.ctx).instruments[0].archived, true);
  r.ctx.db.close();
});

test('adaptador: comando rechazado → se informa, el cambio sigue en pantalla y la red de seguridad no lo cuela', async () => {
  const r = rig();
  const base = loadSnapshot(r.ctx);
  const bad = { ...clone(base.instruments[1]), family: 'Electrónico' as never };
  r.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: bad } }, [['instruments', bad.id]]);
  const shown = { ...base, instruments: base.instruments.map((x) => (x.id === bad.id ? bad : x)), courses: base.courses.map((c, i) => (i === 0 ? { ...c, title: 'Otro cambio' } : c)) };
  r.adapter.schedule(shown);
  await r.adapter.flush();
  assert.ok(r.events.some((e) => e.kind === 'invalid'));
  assert.equal(loadSnapshot(r.ctx).instruments[1].family, base.instruments[1].family, 'el valor inválido no entró por la red de seguridad');
  assert.equal(loadSnapshot(r.ctx).courses[0].title, 'Otro cambio', 'el resto sí se guardó');
  r.ctx.db.close();
});

test('adaptador: conciliación cuando el valor autoritativo difiere; se omite si hay otro comando posterior del mismo registro', async () => {
  const r = rig();
  const base = loadSnapshot(r.ctx);
  const inst = { ...clone(base.instruments[2]), name: 'quena de prueba' };
  r.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: inst } }, [['instruments', inst.id]]);
  const shown = { ...base, instruments: base.instruments.map((x) => (x.id === inst.id ? inst : x)) };
  r.adapter.schedule(shown);
  await r.adapter.flush();
  const rec = r.events.find((e) => e.kind === 'reconcile');
  assert.ok(rec && rec.kind === 'reconcile');
  assert.equal(rec.message, 'Nombre normalizado.');
  const patched = applyReconcilePatch(shown, rec.patch);
  assert.equal(patched.instruments.find((x) => x.id === inst.id)!.name, 'QUENA DE PRUEBA');
  // Tras conciliar, no queda nada pendiente
  r.adapter.schedule(patched);
  await r.adapter.flush();
  assert.equal(r.batches.length, 0);

  // Dos comandos seguidos del mismo registro: el primero no concilia (evita parpadeos)
  const r2 = rig();
  const b2 = loadSnapshot(r2.ctx);
  const v1 = { ...clone(b2.instruments[2]), name: 'uno' };
  const v2 = { ...clone(b2.instruments[2]), name: 'dos' };
  r2.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: v1 } }, [['instruments', v1.id]]);
  r2.adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: v2 } }, [['instruments', v2.id]]);
  r2.adapter.schedule({ ...b2, instruments: b2.instruments.map((x) => (x.id === v2.id ? v2 : x)) });
  await r2.adapter.flush();
  // Los avisos (notices) se informan siempre; el parche del registro solo lo trae el último comando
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
  const base = loadSnapshot(r.ctx);
  const id = base.instruments[3].id;
  r.ctx.hooks!.failNextWrites = 1;
  r.adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived: true } }, [['instruments', id]]);
  r.adapter.schedule(archived(base, 3, true));
  await r.adapter.flush();
  assert.equal(r.adapter.pendingCommands(), 1);
  const closing = await r.adapter.flushForClose();
  assert.deepEqual([closing.ok, closing.pending], [true, 0]);
  assert.equal(loadSnapshot(r.ctx).instruments[3].archived, true);
  r.ctx.db.close();
});

test('conciliación (función pura): reemplaza, añade al principio, borra y reordena', () => {
  const s = { instruments: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }], activities: [{ id: 'x' }, { id: 'y' }] } as never as PersistedSnapshot;
  const out = applyReconcilePatch(s, {
    upserts: { instruments: [{ id: 'b', n: 2 } as never, { id: 'c', n: 3 } as never] },
    deletes: { activities: ['y'] },
    order: { instruments: ['c', 'a', 'b'] },
  }) as unknown as { instruments: Array<{ id: string; n: number }>; activities: Array<{ id: string }> };
  assert.deepEqual(out.instruments.map((x) => `${x.id}${x.n}`), ['c3', 'a1', 'b2']);
  assert.deepEqual(out.activities.map((x) => x.id), ['x']);
});

// ---------------------------------------------------------------- cobertura de las 27 operaciones
test('cobertura: las 27 operaciones del store figuran en el inventario y cada comando migrado tiene manejador y esquema', () => {
  assert.equal(Object.values(OPERATION_COVERAGE).filter((c) => c.migrated).length, 27, 'las 27 operaciones migradas');
  const store = fs.readFileSync(path.join(HERE, '../../src/store/useMusicLabStore.tsx'), 'utf8');
  const iface = store.slice(store.indexOf('interface MusicLabContextValue'), store.indexOf('const MusicLabContext'));
  const NOT_DATA = new Set(['setRoute', 'setClassroomTab', 'setAssessmentTab', 'openInstrumentDetail', 'openCourseDetail', 'openCourseEditor', 'openLessonEditor', 'openStudentDetail', 'openPlayerWithTrack', 'showToast']);
  const ops = [...iface.matchAll(/^\s+([a-zA-Z]+): \(/gm)].map((m) => m[1]).filter((n) => !NOT_DATA.has(n));
  assert.equal(ops.length, 27);
  assert.deepEqual([...ops].sort(), [...STORE_OPERATIONS].sort());
  assert.deepEqual(Object.keys(OPERATION_COVERAGE).sort(), [...STORE_OPERATIONS].sort());
  for (const [op, cov] of Object.entries(OPERATION_COVERAGE)) {
    if (!cov.migrated) continue;
    if (cov.command === 'data.resetDemo') {
      // Se ejecuta en el proceso principal por su canal propio (copia previa + transacción, etapa 1)
      assert.ok(store.includes('persistence.adapter.resetToDemo()'), 'resetDemoData usa el canal del proceso principal');
      continue;
    }
    assert.ok(cov.command in COMMAND_PAYLOAD_SCHEMAS, `${op}: esquema de ${cov.command}`);
    assert.ok((HANDLERS as Record<string, unknown>)[cov.command], `${op}: manejador de ${cov.command}`);
    assert.ok(store.includes(`type: '${cov.command}'`), `${op}: el store encola ${cov.command}`);
  }
});
