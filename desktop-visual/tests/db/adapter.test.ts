import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JyhhApplyResult, JyhhChangeBatch, JyhhDbResult, JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { JyhhSqlitePersistenceAdapter, type JyhhPersistenceEvent } from '../../frontend/core/database/JyhhSqliteRepository.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhApplyChanges, jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhResetToDemo } from '../../backend/service/JyhhResetService.ts';
import { jyhhValidateBatch } from '../../backend/model/JyhhRequests.ts';
import { jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { jyhhExecuteCommand, type JyhhHandlerRegistry } from '../../backend/service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { jyhhValidateCommand } from '../../backend/model/JyhhCommands.ts';
import type { JyhhCommandEnvelope, JyhhCommandResult } from '../../frontend/shared/JyhhCommands.ts';
import { clone, freshDb, TEST_ACTOR } from './helpers.ts';

interface Harness {
  ctx: JyhhDbContext;
  adapter: JyhhSqlitePersistenceAdapter;
  sent: JyhhChangeBatch[];
  events: JyhhPersistenceEvent[];
  timers: Array<() => void>;
  holdNext(): { release: () => void };
}

function harness(handlers: JyhhHandlerRegistry = JYHH_HANDLERS): Harness {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  jyhhSeedDemoIfEmpty(ctx);
  const sent: JyhhChangeBatch[] = [];
  const events: JyhhPersistenceEvent[] = [];
  const timers: Array<() => void> = [];
  let lastSeq = 0;
  let gate: Promise<void> | null = null;
  const transport = {
    async applyChanges(batch: JyhhChangeBatch): Promise<JyhhDbResult<JyhhApplyResult>> {
      const copy = clone(batch);
      sent.push(copy);
      if (gate) {
        const g = gate;
        gate = null;
        await g;
      }
      try {
        const v = jyhhValidateBatch(copy);
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'lote antiguo' } };
        const r = jyhhApplyChanges(ctx, v);
        lastSeq = v.seq;
        return { ok: true, value: r };
      } catch (err) {
        return { ok: false, error: jyhhToDbError(err) };
      }
    },
    async command(envelope: JyhhCommandEnvelope): Promise<JyhhDbResult<JyhhCommandResult>> {
      const copy = clone(envelope);
      try {
        const v = jyhhValidateCommand(copy);
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'envío antiguo' } };
        const r = jyhhExecuteCommand(ctx, v, handlers, TEST_ACTOR);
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
      return { ok: true, value: jyhhResetToDemo(ctx).snapshot };
    },
  };
  const adapter = new JyhhSqlitePersistenceAdapter(transport, 'sesion-prueba-1', jyhhLoadSnapshot(ctx), {
    setTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => {},
  });
  adapter.onEvent((e) => events.push(e));
  return {
    ctx,
    adapter,
    sent,
    events,
    timers,
    holdNext() {
      let release!: () => void;
      gate = new Promise<void>((r) => (release = r));
      return { release };
    },
  };
}

const withCourseTitle = (s: JyhhPersistedSnapshot, idx: number, title: string): JyhhPersistedSnapshot => ({
  ...s,
  courses: s.courses.map((c, i) => (i === idx ? { ...c, title } : c)),
});

test('sin cambios no se envía nada; un cambio envía solo ese registro', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  h.adapter.schedule(base);
  await h.adapter.flush();
  assert.equal(h.sent.length, 0);

  h.adapter.schedule(withCourseTitle(base, 0, 'Título nuevo'));
  await h.adapter.flush();
  assert.equal(h.sent.length, 1);
  assert.deepEqual(Object.keys(h.sent[0].upserts), ['courses']);
  assert.equal(h.sent[0].upserts.courses!.length, 1);
  assert.deepEqual(h.sent[0].deletes, {});
  assert.deepEqual(h.sent[0].order, {});
  assert.equal(jyhhLoadSnapshot(h.ctx).courses[0].title, 'Título nuevo');
  h.ctx.db.close();
});

test('alta al principio, borrado y orden: la base queda igual que la interfaz', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  const nuevo = { ...clone(base.media[0]), id: 'med-nuevo', title: 'Nuevo' };
  const next = { ...base, media: [nuevo, ...base.media.filter((m) => m.id !== base.media[3].id)] };
  h.adapter.schedule(next);
  await h.adapter.flush();
  assert.deepEqual(jyhhLoadSnapshot(h.ctx).media, next.media);
  h.ctx.db.close();
});

test('un fallo de escritura NO descarta cambios: se conservan, se informa y se reintenta', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  h.ctx.hooks!.failNextWrites = 2;
  const s1 = withCourseTitle(base, 0, 'Cambio A');
  h.adapter.schedule(s1);
  const r1 = await h.adapter.flush();
  assert.equal(r1.ok, false);
  assert.equal(h.events.at(-1)?.kind, 'error');
  assert.ok(h.adapter.pendingCount() > 0, 'el cambio sigue pendiente');
  assert.equal(h.timers.length, 1, 'reintento programado');

  const s2 = withCourseTitle(withCourseTitle(s1, 0, 'Cambio A2'), 1, 'Cambio B');
  h.adapter.schedule(s2);
  assert.equal(h.sent.length, 1, 'no se insiste en cada cambio mientras hay fallo');

  h.timers.shift()!();
  await h.adapter.flush();
  assert.equal(h.adapter.isFailing(), true);

  const r3 = await h.adapter.retryNow();
  assert.equal(r3.ok, true);
  const saved = jyhhLoadSnapshot(h.ctx);
  assert.equal(saved.courses[0].title, 'Cambio A2');
  assert.equal(saved.courses[1].title, 'Cambio B');
  assert.equal(h.adapter.pendingCount(), 0);
  assert.equal(h.events.at(-1)?.kind, 'recovered');
  h.ctx.db.close();
});

test('cambios durante un envío en curso: se envían después y ninguno antiguo pisa al reciente', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  const hold = h.holdNext();
  h.adapter.schedule(withCourseTitle(base, 0, 'v1'));
  const first = h.adapter.flush();
  h.adapter.schedule(withCourseTitle(base, 0, 'v2'));
  h.adapter.schedule(withCourseTitle(base, 0, 'v3'));
  hold.release();
  await first;
  await h.adapter.flush();
  assert.equal(jyhhLoadSnapshot(h.ctx).courses[0].title, 'v3');
  assert.equal(h.sent.length, 2, 'v1 y después solo v3 (v2 se resume en v3)');
  assert.deepEqual(h.sent.map((b) => b.seq), [1, 2], 'números de lote crecientes');
  h.ctx.db.close();
});

test('registro inválido: se aparta solo ese, el resto se guarda; al corregirlo se guarda', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  const malo = { ...clone(base.instruments[0]), family: 'Electrónico' as never };
  const s1 = { ...withCourseTitle(base, 0, 'Curso guardado'), instruments: [malo, ...base.instruments.slice(1)] };
  h.adapter.schedule(s1);
  const r = await h.adapter.flush();
  assert.equal(r.ok, true, 'el resto se guardó');
  assert.equal(jyhhLoadSnapshot(h.ctx).courses[0].title, 'Curso guardado');
  assert.equal(jyhhLoadSnapshot(h.ctx).instruments[0].family, base.instruments[0].family, 'el inválido no entró');
  assert.ok(h.events.some((e) => e.kind === 'invalid'));
  const before = h.sent.length;
  h.adapter.schedule({ ...s1 });
  await h.adapter.flush();
  assert.equal(h.sent.length, before);
  const corregido = { ...malo, family: 'Cuerda' as const };
  h.adapter.schedule({ ...s1, instruments: [corregido, ...base.instruments.slice(1)] });
  await h.adapter.flush();
  assert.equal(jyhhLoadSnapshot(h.ctx).instruments[0].family, 'Cuerda');
  h.ctx.db.close();
});

test('cierre de ventana: flushForClose informa de pendientes si no se pudo guardar', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  h.ctx.hooks!.failNextWrites = 5;
  h.adapter.schedule(withCourseTitle(base, 2, 'pendiente'));
  await h.adapter.flush();
  const r = await h.adapter.flushForClose();
  assert.equal(r.ok, false);
  assert.ok(r.pending > 0);
  h.ctx.hooks!.failNextWrites = 0;
  const ok = await h.adapter.flushForClose();
  assert.deepEqual([ok.ok, ok.pending], [true, 0]);
  assert.equal(jyhhLoadSnapshot(h.ctx).courses[2].title, 'pendiente');
  h.ctx.db.close();
});

test('resetToDemo: espera el envío en curso y deja adaptador y base sincronizados', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  h.adapter.schedule({ ...base, activeRole: 'estudiante' });
  const snap = await h.adapter.resetToDemo();
  assert.deepEqual(snap, jyhhInitialSnapshot());
  h.adapter.schedule(snap);
  assert.equal(h.adapter.pendingCount(), 0);
  h.ctx.db.close();
});

test('condición 3: onApplied se llama SOLO tras la confirmación (no al fallar), una vez y con el resultado real', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  const calls: JyhhCommandResult[] = [];
  const st = { ...clone(base.students[0]), id: 'est-ok', name: 'Ficticio', code: 'PML-2026-049' };
  h.ctx.hooks!.failNextWrites = 1;
  h.adapter.enqueueCommand({ type: 'students.add', payload: { student: st, activityId: 'act-ok' } }, [['students', 'est-ok'], ['activities', 'act-ok']], (r) => calls.push(r));
  h.adapter.schedule({ ...base, students: [st, ...base.students] });
  const r1 = await h.adapter.flush();
  assert.equal(r1.ok, false);
  assert.equal(calls.length, 0, 'sin confirmación no hay aviso de guardado');
  const r2 = await h.adapter.retryNow();
  assert.equal(r2.ok, true);
  assert.equal(calls.length, 1, 'un aviso tras la confirmación');
  assert.equal(calls[0].upserts.students?.find((x) => x.id === 'est-ok')?.code, 'PML-2026-049', 'con el código asignado por el proceso principal');
  assert.equal(h.events.at(-1)?.kind, 'recovered');
  assert.equal(h.sent.length, 0, 'ningún lote de diferencias');
  h.ctx.db.close();
});

test('settings.setRole (etapa 3, decisión B): el proceso principal lo rechaza; el rol no cambia y no hay lotes de diferencias', async () => {
  const h = harness();
  const base = jyhhLoadSnapshot(h.ctx);
  h.adapter.enqueueCommand({ type: 'settings.setRole', payload: { role: 'estudiante' } }, []);
  h.adapter.schedule({ ...base });
  await h.adapter.flush();
  assert.equal(jyhhLoadSnapshot(h.ctx).activeRole, 'docente', 'el rol lo determina la sesión, no la interfaz');
  assert.ok(h.events.some((e) => e.kind === 'invalid' && /rol lo determina la sesión/.test(e.message)), 'se avisa del rechazo');
  assert.equal(h.adapter.pendingCommands(), 0, 'el comando rechazado no queda reintentándose');
  assert.equal(h.sent.length, 0, 'ningún lote de diferencias');
  h.ctx.db.close();
});
