// Etapa 2 · subetapa 2.2 — Comandos de Instrumentos con los manejadores REALES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeBatch, DbResult, PersistedSnapshot } from '../../src/shared/ipc.ts';
import type { CommandEnvelope, CommandResult, DomainCommand } from '../../src/shared/commands.ts';
import type { Instrument } from '../../src/types/musiclab.ts';
import { initialSnapshot } from '../../src/core/database/normalizeSnapshot.ts';
import { SqlitePersistenceAdapter } from '../../src/core/database/sqliteRepository.ts';
import { applyReconcilePatch } from '../../src/core/database/reconcile.ts';
import { openDatabase } from '../../electron/backend/database/connection.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { applyChanges, loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { validateBatch } from '../../electron/backend/validators/requests.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import { executeCommand } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { clone, freshDb, TEST_ACTOR } from './helpers.ts';

function seeded(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  seedDemoIfEmpty(ctx);
  return ctx;
}

let seqCounter = 0;
const run = (ctx: DbContext, command: DomainCommand, commandId = `cmd-inst-${++seqCounter}-${Date.now()}`) =>
  executeCommand(ctx, validateCommand({ sessionId: 'sesion-instrumentos', seq: ++seqCounter, commandId, command }), HANDLERS, TEST_ACTOR);

/** Lo mismo que hace addInstrument en el store (para comparar). */
function newInstrument(state: PersistedSnapshot, name: string, id: string): Instrument {
  const base = clone(initialSnapshot().instruments[0]) as Instrument;
  delete base.archived; // como en el formulario: un alta no trae 'archived'
  return { ...base, name, id, code: `INST-${String(state.instruments.length + 1).padStart(3, '0')}` };
}

test('instruments.add: código INST-{n+1}, primero en la lista y actividad exacta del store', () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  const inst = newInstrument(before, 'Pinkillo nuevo', 'inst-prueba-1');
  const r = run(ctx, { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-1' } });
  const after = loadSnapshot(ctx);
  assert.equal(after.instruments[0].id, 'inst-prueba-1');
  assert.equal(after.instruments[0].code, 'INST-013');
  assert.deepEqual(after.instruments.slice(1), before.instruments, 'el resto sin cambios y en el mismo orden');
  assert.deepEqual(after.activities[0], { id: 'act-prueba-1', title: 'Pinkillo nuevo registrado', subtitle: 'Inventario · Código INST-013', timeAgo: 'Ahora', icon: 'inventory' });
  assert.deepEqual(after.activities.slice(1), before.activities);
  assert.deepEqual(r.notices, []);
  assert.deepEqual(r.order.instruments, after.instruments.map((i) => i.id));
  ctx.db.close();
});

test('instruments.add: código ÚNICO aunque la fórmula dé uno ya ocupado (p. ej. tras importar)', () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  // Un instrumento importado ya usa INST-014, justo el código que dará la fórmula (13 activos + 1)
  const imported = { ...clone(before.instruments[1]), id: 'inst-importado', code: 'INST-014' };
  applyChanges(ctx, validateBatch({ sessionId: 's-import-1', seq: 1, upserts: { instruments: [imported] } }));
  const inst = { ...newInstrument(before, 'Tarka', 'inst-prueba-2'), code: 'INST-014' }; // lo que propondría el renderer
  const r = run(ctx, { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-2' } });
  assert.equal(r.upserts.instruments![0].code, 'INST-015', 'INST-014 ocupado → se avanza a INST-015');
  assert.deepEqual(r.notices, ['El código del instrumento se ajustó a INST-015 para evitar duplicados.']);
  assert.equal(loadSnapshot(ctx).activities[0].subtitle, 'Inventario · Código INST-015', 'la actividad usa el código real');
  ctx.db.close();
});

test('instruments.add: repetir el comando no duplica (misma sesión y tras REINICIAR la app)', () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  const inst = newInstrument(before, 'Quena repetida', 'inst-prueba-3');
  const cmd: DomainCommand = { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-3' } };
  run(ctx, cmd, 'cmd-repetido-1');
  const r2 = run(ctx, cmd, 'cmd-repetido-1');
  assert.equal(r2.replayed, true);
  // "Reinicio": contexto nuevo sobre el mismo archivo (sin memoria de comandos)
  ctx.db.close();
  const ctx2 = createContext(openDatabase(ctx.paths.dbFile), ctx.paths, 'test');
  const r3 = run(ctx2, cmd, 'cmd-repetido-1');
  assert.equal(r3.replayed, true, 'tras reiniciar también es una repetición');
  assert.equal(r3.upserts.instruments![0].code, 'INST-013', 'devuelve el código real');
  const after = loadSnapshot(ctx2);
  assert.equal(after.instruments.filter((i) => i.id === 'inst-prueba-3').length, 1);
  assert.equal(after.activities.filter((a) => a.id === 'act-prueba-3').length, 1);
  assert.equal(after.instruments.length, before.instruments.length + 1);
  ctx2.db.close();
});

test('instruments.add: mismo id con contenido distinto → conflicto y nada cambia', () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  const existing = before.instruments[0];
  const other = { ...clone(existing), name: 'Otro nombre' };
  assert.throws(() => run(ctx, { type: 'instruments.add', payload: { instrument: other, activityId: 'act-conflicto' } }), (e: unknown) =>
    toDbError(e).code === 'CONSTRAINT');
  assert.deepEqual(loadSnapshot(ctx), before);
  ctx.db.close();
});

test('actividades: la lista queda limitada a 8 como en el store (las demás, borrado lógico)', () => {
  const ctx = seeded();
  for (let i = 0; i < 7; i++) {
    const s = loadSnapshot(ctx);
    run(ctx, { type: 'instruments.add', payload: { instrument: newInstrument(s, `Inst ${i}`, `inst-lim-${i}`), activityId: `act-lim-${i}` } });
  }
  const after = loadSnapshot(ctx);
  assert.equal(after.activities.length, 8);
  assert.equal(after.activities[0].id, 'act-lim-6');
  assert.equal((ctx.db.prepare('select count(*) n from activities where deleted_at is not null').get() as { n: number }).n, 3 + 7 - 8);
  ctx.db.close();
});

test('instruments.update: reemplaza el registro; el código es inmutable; inexistente → sin cambios', () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  const edited = { ...clone(before.instruments[2]), name: 'Charango editado', tuning: 'Mi-La' };
  const r = run(ctx, { type: 'instruments.update', payload: { instrument: edited } });
  assert.deepEqual(loadSnapshot(ctx).instruments[2], edited);
  assert.equal(r.replayed, false);
  const sameAgain = run(ctx, { type: 'instruments.update', payload: { instrument: edited } });
  assert.equal(sameAgain.replayed, true, 'idéntico → sin cambios');
  const codeChange = run(ctx, { type: 'instruments.update', payload: { instrument: { ...edited, code: 'INST-999' } } });
  assert.equal(loadSnapshot(ctx).instruments[2].code, before.instruments[2].code);
  assert.equal(codeChange.notices.length, 1);
  const missing = run(ctx, { type: 'instruments.update', payload: { instrument: { ...edited, id: 'no-existe' } } });
  assert.equal(missing.replayed, true);
  assert.equal(loadSnapshot(ctx).instruments.length, before.instruments.length);
  ctx.db.close();
});

test('instruments.setArchived: valor explícito e idempotente (sustituye al toggle)', () => {
  const ctx = seeded();
  const id = loadSnapshot(ctx).instruments[0].id;
  for (const value of [true, true, false, false, true]) {
    run(ctx, { type: 'instruments.setArchived', payload: { id, archived: value } });
    assert.equal(loadSnapshot(ctx).instruments[0].archived, value);
  }
  assert.equal(run(ctx, { type: 'instruments.setArchived', payload: { id, archived: true } }).replayed, true);
  assert.equal(run(ctx, { type: 'instruments.setArchived', payload: { id: 'no-existe', archived: true } }).replayed, true);
  ctx.db.close();
});

// ------------------------------------------------------------- equivalencia con el store y sin escrituras dobles
test('equivalencia: mismas operaciones que el store → la base queda igual que la pantalla y la red de seguridad no envía nada', async () => {
  const ctx = seeded();
  const batches: ChangeBatch[] = [];
  let lastSeq = 0;
  const transport = {
    async applyChanges(batch: ChangeBatch) {
      batches.push(clone(batch));
      const v = validateBatch(clone(batch));
      if (v.seq <= lastSeq) return { ok: false as const, error: { code: 'STALE' as const, message: 'antiguo' } };
      lastSeq = v.seq;
      return { ok: true as const, value: applyChanges(ctx, v) };
    },
    async command(envelope: CommandEnvelope): Promise<DbResult<CommandResult>> {
      try {
        const v = validateCommand(clone(envelope));
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
        lastSeq = v.seq;
        return { ok: true, value: executeCommand(ctx, v, HANDLERS, TEST_ACTOR) };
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
  };
  let state = loadSnapshot(ctx);
  const adapter = new SqlitePersistenceAdapter(transport, 'sesion-equivalencia', state);
  adapter.onEvent((e) => {
    if (e.kind === 'reconcile') state = applyReconcilePatch(state, e.patch);
  });

  // Réplica literal de las acciones del store (addInstrument, updateInstrument, toggleArchiveInstrument)
  const add = (name: string, n: number) => {
    const created = newInstrument(state, name, `inst-eq-${n}`);
    const activityId = `act-eq-${n}`;
    state = {
      ...state,
      instruments: [created, ...state.instruments],
      activities: [{ id: activityId, title: `${created.name} registrado`, subtitle: `Inventario · Código ${created.code}`, timeAgo: 'Ahora', icon: 'inventory' }, ...state.activities.slice(0, 7)],
    };
    adapter.enqueueCommand({ type: 'instruments.add', payload: { instrument: created, activityId } }, [['instruments', created.id], ['activities', activityId]]);
    adapter.schedule(state);
  };
  const update = (inst: Instrument) => {
    state = { ...state, instruments: state.instruments.map((i) => (i.id === inst.id ? inst : i)) };
    adapter.enqueueCommand({ type: 'instruments.update', payload: { instrument: inst } }, [['instruments', inst.id]]);
    adapter.schedule(state);
  };
  const toggle = (id: string) => {
    const target = state.instruments.find((i) => i.id === id)!;
    const archived = !target.archived;
    state = { ...state, instruments: state.instruments.map((i) => (i.id === id ? { ...i, archived } : i)) };
    adapter.enqueueCommand({ type: 'instruments.setArchived', payload: { id, archived } }, [['instruments', id]]);
    adapter.schedule(state);
  };

  add('Pinkillo', 1);
  add('Tarka', 2);
  update({ ...state.instruments[1], name: 'Pinkillo de Conima' });
  toggle(state.instruments[3].id);
  toggle(state.instruments[3].id);
  toggle(state.instruments[0].id);
  for (let i = 3; i < 10; i++) add(`Extra ${i}`, i);
  await adapter.flush();
  adapter.schedule(state);
  await adapter.flush();

  const db = loadSnapshot(ctx);
  assert.deepEqual(db.instruments, state.instruments, 'instrumentos idénticos a la pantalla');
  assert.deepEqual(db.activities, state.activities, 'actividades idénticas (y limitadas a 8)');
  assert.equal(batches.length, 0, 'sin escrituras dobles: todo fue por comandos · ' + JSON.stringify(batches.map((b) => ({ up: Object.fromEntries(Object.entries(b.upserts).map(([k, v]) => [k, (v as Array<{ id: string; archived?: boolean }>).map((x) => x.id + ':' + x.archived)])), del: b.deletes, ord: Object.keys(b.order), set: b.settings }))));
  assert.equal(adapter.pendingCount(), 0);
  ctx.db.close();
});

test('colisión de código confirmada ANTES de que llegue el estado: la pantalla se concilia y nada la sobrescribe', async () => {
  const ctx = seeded();
  const before = loadSnapshot(ctx);
  const imported = { ...clone(before.instruments[1]), id: 'inst-importado-2', code: 'INST-014' };
  applyChanges(ctx, validateBatch({ sessionId: 's-import-2', seq: 1, upserts: { instruments: [imported] } }));
  const start = loadSnapshot(ctx);
  const batches: ChangeBatch[] = [];
  let lastSeq = 1;
  const events: string[] = [];
  const adapter = new SqlitePersistenceAdapter(
    {
      async applyChanges(batch) {
        batches.push(clone(batch));
        const v = validateBatch(clone(batch));
        lastSeq = v.seq;
        return { ok: true, value: applyChanges(ctx, v) };
      },
      async command(envelope) {
        const v = validateCommand(clone(envelope));
        lastSeq = Math.max(lastSeq, v.seq);
        return { ok: true, value: executeCommand(ctx, { ...v, seq: lastSeq }, HANDLERS, TEST_ACTOR) };
      },
      async journal() {
        return { ok: true as const, value: { journaled: true as const, pending: 0 } };
      },
      async resetDemo() {
        return { ok: false, error: { code: 'INTERNAL', message: 'no usado' } };
      },
    },
    'sesion-colision',
    start
  );
  let state = start;
  adapter.onEvent((e) => {
    if (e.kind === 'reconcile') {
      state = applyReconcilePatch(state, e.patch);
      if (e.message) events.push(e.message);
    }
  });
  const created = { ...newInstrument(start, 'Tarka', 'inst-colision'), code: 'INST-014' }; // lo que propone el renderer
  // 1) El store aplica el cambio optimista (instrumento + actividad) y encola el comando
  state = {
    ...state,
    instruments: [created, ...state.instruments],
    activities: [{ id: 'act-colision', title: 'Tarka registrado', subtitle: 'Inventario · Código INST-014', timeAgo: 'Ahora', icon: 'inventory' }, ...state.activities.slice(0, 7)],
  };
  adapter.enqueueCommand({ type: 'instruments.add', payload: { instrument: created, activityId: 'act-colision' } }, [['instruments', created.id], ['activities', 'act-colision']]);
  await adapter.flush(); // 2) el comando se confirma ANTES de que llegue el estado
  adapter.schedule(state); // 3) llega el estado: la conciliación aplazada se calcula y el oyente corrige "state"
  assert.equal(state.instruments[0].code, 'INST-015', 'la pantalla se concilió con el código real');
  assert.equal(state.activities[0].subtitle, 'Inventario · Código INST-015');
  adapter.schedule(state); // 4) el store envía su estado ya conciliado
  await adapter.flush();
  const db = loadSnapshot(ctx);
  assert.equal(db.instruments[0].code, 'INST-015');
  assert.equal(db.activities[0].subtitle, 'Inventario · Código INST-015');
  assert.deepEqual(events, ['El código del instrumento se ajustó a INST-015 para evitar duplicados.']);
  assert.equal(batches.length, 0, 'la red de seguridad no reenvió el código antiguo');
  ctx.db.close();
});
