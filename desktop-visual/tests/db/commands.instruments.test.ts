import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JyhhChangeBatch, JyhhDbResult, JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhCommandEnvelope, JyhhCommandResult, JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import type { JyhhInstrument } from '../../frontend/types/JyhhMusiclab.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { JyhhSqlitePersistenceAdapter } from '../../frontend/core/database/JyhhSqliteRepository.ts';
import { jyhhApplyReconcilePatch } from '../../frontend/core/database/JyhhReconcile.ts';
import { jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhApplyChanges, jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhValidateBatch } from '../../backend/model/JyhhRequests.ts';
import { jyhhValidateCommand } from '../../backend/model/JyhhCommands.ts';
import { jyhhExecuteCommand } from '../../backend/service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { clone, freshDb, TEST_ACTOR } from './helpers.ts';

function seeded(): JyhhDbContext {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  jyhhSeedDemoIfEmpty(ctx);
  return ctx;
}

let seqCounter = 0;
const run = (ctx: JyhhDbContext, command: JyhhDomainCommand, commandId = `cmd-inst-${++seqCounter}-${Date.now()}`) =>
  jyhhExecuteCommand(ctx, jyhhValidateCommand({ sessionId: 'sesion-instrumentos', seq: ++seqCounter, commandId, command }), JYHH_HANDLERS, TEST_ACTOR);

function newInstrument(state: JyhhPersistedSnapshot, name: string, id: string): JyhhInstrument {
  const base = clone(jyhhInitialSnapshot().instruments[0]) as JyhhInstrument;
  delete base.archived;
  return { ...base, name, id, code: `INST-${String(state.instruments.length + 1).padStart(3, '0')}` };
}

test('instruments.add: código INST-{n+1}, primero en la lista y actividad exacta del store', () => {
  const ctx = seeded();
  const before = jyhhLoadSnapshot(ctx);
  const inst = newInstrument(before, 'Pinkillo nuevo', 'inst-prueba-1');
  const r = run(ctx, { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-1' } });
  const after = jyhhLoadSnapshot(ctx);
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
  const before = jyhhLoadSnapshot(ctx);
  const imported = { ...clone(before.instruments[1]), id: 'inst-importado', code: 'INST-014' };
  jyhhApplyChanges(ctx, jyhhValidateBatch({ sessionId: 's-import-1', seq: 1, upserts: { instruments: [imported] } }));
  const inst = { ...newInstrument(before, 'Tarka', 'inst-prueba-2'), code: 'INST-014' };
  const r = run(ctx, { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-2' } });
  assert.equal(r.upserts.instruments![0].code, 'INST-015', 'INST-014 ocupado → se avanza a INST-015');
  assert.deepEqual(r.notices, ['El código del instrumento se ajustó a INST-015 para evitar duplicados.']);
  assert.equal(jyhhLoadSnapshot(ctx).activities[0].subtitle, 'Inventario · Código INST-015', 'la actividad usa el código real');
  ctx.db.close();
});

test('instruments.add: repetir el comando no duplica (misma sesión y tras REINICIAR la app)', () => {
  const ctx = seeded();
  const before = jyhhLoadSnapshot(ctx);
  const inst = newInstrument(before, 'Quena repetida', 'inst-prueba-3');
  const cmd: JyhhDomainCommand = { type: 'instruments.add', payload: { instrument: inst, activityId: 'act-prueba-3' } };
  run(ctx, cmd, 'cmd-repetido-1');
  const r2 = run(ctx, cmd, 'cmd-repetido-1');
  assert.equal(r2.replayed, true);
  ctx.db.close();
  const ctx2 = jyhhCreateContext(jyhhOpenDatabase(ctx.paths.dbFile), ctx.paths, 'test');
  const r3 = run(ctx2, cmd, 'cmd-repetido-1');
  assert.equal(r3.replayed, true, 'tras reiniciar también es una repetición');
  assert.equal(r3.upserts.instruments![0].code, 'INST-013', 'devuelve el código real');
  const after = jyhhLoadSnapshot(ctx2);
  assert.equal(after.instruments.filter((i) => i.id === 'inst-prueba-3').length, 1);
  assert.equal(after.activities.filter((a) => a.id === 'act-prueba-3').length, 1);
  assert.equal(after.instruments.length, before.instruments.length + 1);
  ctx2.db.close();
});

test('instruments.add: mismo id con contenido distinto → conflicto y nada cambia', () => {
  const ctx = seeded();
  const before = jyhhLoadSnapshot(ctx);
  const existing = before.instruments[0];
  const other = { ...clone(existing), name: 'Otro nombre' };
  assert.throws(() => run(ctx, { type: 'instruments.add', payload: { instrument: other, activityId: 'act-conflicto' } }), (e: unknown) =>
    jyhhToDbError(e).code === 'CONSTRAINT');
  assert.deepEqual(jyhhLoadSnapshot(ctx), before);
  ctx.db.close();
});

test('actividades: la lista queda limitada a 8 como en el store (las demás, borrado lógico)', () => {
  const ctx = seeded();
  for (let i = 0; i < 7; i++) {
    const s = jyhhLoadSnapshot(ctx);
    run(ctx, { type: 'instruments.add', payload: { instrument: newInstrument(s, `Inst ${i}`, `inst-lim-${i}`), activityId: `act-lim-${i}` } });
  }
  const after = jyhhLoadSnapshot(ctx);
  assert.equal(after.activities.length, 8);
  assert.equal(after.activities[0].id, 'act-lim-6');
  assert.equal((ctx.db.prepare('select count(*) n from activities where deleted_at is not null').get() as { n: number }).n, 3 + 7 - 8);
  ctx.db.close();
});

test('instruments.update: reemplaza el registro; el código es inmutable; inexistente → sin cambios', () => {
  const ctx = seeded();
  const before = jyhhLoadSnapshot(ctx);
  const edited = { ...clone(before.instruments[2]), name: 'Charango editado', tuning: 'Mi-La' };
  const r = run(ctx, { type: 'instruments.update', payload: { instrument: edited } });
  assert.deepEqual(jyhhLoadSnapshot(ctx).instruments[2], edited);
  assert.equal(r.replayed, false);
  const sameAgain = run(ctx, { type: 'instruments.update', payload: { instrument: edited } });
  assert.equal(sameAgain.replayed, true, 'idéntico → sin cambios');
  const codeChange = run(ctx, { type: 'instruments.update', payload: { instrument: { ...edited, code: 'INST-999' } } });
  assert.equal(jyhhLoadSnapshot(ctx).instruments[2].code, before.instruments[2].code);
  assert.equal(codeChange.notices.length, 1);
  const missing = run(ctx, { type: 'instruments.update', payload: { instrument: { ...edited, id: 'no-existe' } } });
  assert.equal(missing.replayed, true);
  assert.equal(jyhhLoadSnapshot(ctx).instruments.length, before.instruments.length);
  ctx.db.close();
});

test('instruments.setArchived: valor explícito e idempotente (sustituye al toggle)', () => {
  const ctx = seeded();
  const id = jyhhLoadSnapshot(ctx).instruments[0].id;
  for (const value of [true, true, false, false, true]) {
    run(ctx, { type: 'instruments.setArchived', payload: { id, archived: value } });
    assert.equal(jyhhLoadSnapshot(ctx).instruments[0].archived, value);
  }
  assert.equal(run(ctx, { type: 'instruments.setArchived', payload: { id, archived: true } }).replayed, true);
  assert.equal(run(ctx, { type: 'instruments.setArchived', payload: { id: 'no-existe', archived: true } }).replayed, true);
  ctx.db.close();
});

test('equivalencia: mismas operaciones que el store → la base queda igual que la pantalla y la red de seguridad no envía nada', async () => {
  const ctx = seeded();
  const batches: JyhhChangeBatch[] = [];
  let lastSeq = 0;
  const transport = {
    async applyChanges(batch: JyhhChangeBatch) {
      batches.push(clone(batch));
      const v = jyhhValidateBatch(clone(batch));
      if (v.seq <= lastSeq) return { ok: false as const, error: { code: 'STALE' as const, message: 'antiguo' } };
      lastSeq = v.seq;
      return { ok: true as const, value: jyhhApplyChanges(ctx, v) };
    },
    async command(envelope: JyhhCommandEnvelope): Promise<JyhhDbResult<JyhhCommandResult>> {
      try {
        const v = jyhhValidateCommand(clone(envelope));
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'antiguo' } };
        lastSeq = v.seq;
        return { ok: true, value: jyhhExecuteCommand(ctx, v, JYHH_HANDLERS, TEST_ACTOR) };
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
  };
  let state = jyhhLoadSnapshot(ctx);
  const adapter = new JyhhSqlitePersistenceAdapter(transport, 'sesion-equivalencia', state);
  adapter.onEvent((e) => {
    if (e.kind === 'reconcile') state = jyhhApplyReconcilePatch(state, e.patch);
  });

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
  const update = (inst: JyhhInstrument) => {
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

  const db = jyhhLoadSnapshot(ctx);
  assert.deepEqual(db.instruments, state.instruments, 'instrumentos idénticos a la pantalla');
  assert.deepEqual(db.activities, state.activities, 'actividades idénticas (y limitadas a 8)');
  assert.equal(batches.length, 0, 'sin escrituras dobles: todo fue por comandos · ' + JSON.stringify(batches.map((b) => ({ up: Object.fromEntries(Object.entries(b.upserts).map(([k, v]) => [k, (v as Array<{ id: string; archived?: boolean }>).map((x) => x.id + ':' + x.archived)])), del: b.deletes, ord: Object.keys(b.order), set: b.settings }))));
  assert.equal(adapter.pendingCount(), 0);
  ctx.db.close();
});

test('colisión de código confirmada ANTES de que llegue el estado: la pantalla se concilia y nada la sobrescribe', async () => {
  const ctx = seeded();
  const before = jyhhLoadSnapshot(ctx);
  const imported = { ...clone(before.instruments[1]), id: 'inst-importado-2', code: 'INST-014' };
  jyhhApplyChanges(ctx, jyhhValidateBatch({ sessionId: 's-import-2', seq: 1, upserts: { instruments: [imported] } }));
  const start = jyhhLoadSnapshot(ctx);
  const batches: JyhhChangeBatch[] = [];
  let lastSeq = 1;
  const events: string[] = [];
  const adapter = new JyhhSqlitePersistenceAdapter(
    {
      async applyChanges(batch) {
        batches.push(clone(batch));
        const v = jyhhValidateBatch(clone(batch));
        lastSeq = v.seq;
        return { ok: true, value: jyhhApplyChanges(ctx, v) };
      },
      async command(envelope) {
        const v = jyhhValidateCommand(clone(envelope));
        lastSeq = Math.max(lastSeq, v.seq);
        return { ok: true, value: jyhhExecuteCommand(ctx, { ...v, seq: lastSeq }, JYHH_HANDLERS, TEST_ACTOR) };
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
      state = jyhhApplyReconcilePatch(state, e.patch);
      if (e.message) events.push(e.message);
    }
  });
  const created = { ...newInstrument(start, 'Tarka', 'inst-colision'), code: 'INST-014' };
  state = {
    ...state,
    instruments: [created, ...state.instruments],
    activities: [{ id: 'act-colision', title: 'Tarka registrado', subtitle: 'Inventario · Código INST-014', timeAgo: 'Ahora', icon: 'inventory' }, ...state.activities.slice(0, 7)],
  };
  adapter.enqueueCommand({ type: 'instruments.add', payload: { instrument: created, activityId: 'act-colision' } }, [['instruments', created.id], ['activities', 'act-colision']]);
  await adapter.flush();
  adapter.schedule(state);
  assert.equal(state.instruments[0].code, 'INST-015', 'la pantalla se concilió con el código real');
  assert.equal(state.activities[0].subtitle, 'Inventario · Código INST-015');
  adapter.schedule(state);
  await adapter.flush();
  const db = jyhhLoadSnapshot(ctx);
  assert.equal(db.instruments[0].code, 'INST-015');
  assert.equal(db.activities[0].subtitle, 'Inventario · Código INST-015');
  assert.deepEqual(events, ['El código del instrumento se ajustó a INST-015 para evitar duplicados.']);
  assert.equal(batches.length, 0, 'la red de seguridad no reenvió el código antiguo');
  ctx.db.close();
});
