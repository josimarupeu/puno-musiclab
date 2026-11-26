// Adaptador del renderer contra el backend REAL (SQLite temporal) a través de un transporte en memoria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ApplyResult, ChangeBatch, DbResult, PersistedSnapshot } from '../../src/shared/ipc.ts';
import { initialSnapshot } from '../../src/core/database/normalizeSnapshot.ts';
import { SqlitePersistenceAdapter, type PersistenceEvent } from '../../src/core/database/sqliteRepository.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { applyChanges, loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { resetToDemo } from '../../electron/backend/services/resetService.ts';
import { validateBatch } from '../../electron/backend/validators/requests.ts';
import { toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { executeCommand, type HandlerRegistry } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import type { CommandEnvelope, CommandResult } from '../../src/shared/commands.ts';
import { clone, freshDb, TEST_ACTOR } from './helpers.ts';

interface Harness {
  ctx: DbContext;
  adapter: SqlitePersistenceAdapter;
  sent: ChangeBatch[];
  events: PersistenceEvent[];
  timers: Array<() => void>;
  /** Pausa el siguiente envío hasta llamar a release(). */
  holdNext(): { release: () => void };
}

function harness(handlers: HandlerRegistry = HANDLERS): Harness {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  seedDemoIfEmpty(ctx);
  const sent: ChangeBatch[] = [];
  const events: PersistenceEvent[] = [];
  const timers: Array<() => void> = [];
  let lastSeq = 0;
  let gate: Promise<void> | null = null;
  const transport = {
    async applyChanges(batch: ChangeBatch): Promise<DbResult<ApplyResult>> {
      const copy = clone(batch); // simula el clonado del IPC
      sent.push(copy);
      if (gate) {
        const g = gate;
        gate = null;
        await g;
      }
      try {
        const v = validateBatch(copy);
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'lote antiguo' } };
        const r = applyChanges(ctx, v);
        lastSeq = v.seq;
        return { ok: true, value: r };
      } catch (err) {
        return { ok: false, error: toDbError(err) };
      }
    },
    async command(envelope: CommandEnvelope): Promise<DbResult<CommandResult>> {
      const copy = clone(envelope);
      try {
        const v = validateCommand(copy);
        if (v.seq <= lastSeq) return { ok: false, error: { code: 'STALE', message: 'envío antiguo' } };
        const r = executeCommand(ctx, v, handlers, TEST_ACTOR);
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
      return { ok: true, value: resetToDemo(ctx).snapshot };
    },
  };
  const adapter = new SqlitePersistenceAdapter(transport, 'sesion-prueba-1', loadSnapshot(ctx), {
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

const withCourseTitle = (s: PersistedSnapshot, idx: number, title: string): PersistedSnapshot => ({
  ...s,
  courses: s.courses.map((c, i) => (i === idx ? { ...c, title } : c)),
});

test('sin cambios no se envía nada; un cambio envía solo ese registro', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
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
  assert.equal(loadSnapshot(h.ctx).courses[0].title, 'Título nuevo');
  h.ctx.db.close();
});

test('alta al principio, borrado y orden: la base queda igual que la interfaz', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  const nuevo = { ...clone(base.media[0]), id: 'med-nuevo', title: 'Nuevo' };
  const next = { ...base, media: [nuevo, ...base.media.filter((m) => m.id !== base.media[3].id)] };
  h.adapter.schedule(next);
  await h.adapter.flush();
  assert.deepEqual(loadSnapshot(h.ctx).media, next.media);
  h.ctx.db.close();
});

test('un fallo de escritura NO descarta cambios: se conservan, se informa y se reintenta', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  h.ctx.hooks!.failNextWrites = 2;
  const s1 = withCourseTitle(base, 0, 'Cambio A');
  h.adapter.schedule(s1);
  const r1 = await h.adapter.flush();
  assert.equal(r1.ok, false);
  assert.equal(h.events.at(-1)?.kind, 'error');
  assert.ok(h.adapter.pendingCount() > 0, 'el cambio sigue pendiente');
  assert.equal(h.timers.length, 1, 'reintento programado');

  // Llegan más cambios mientras falla: no se pierden ni se mezclan con datos viejos
  const s2 = withCourseTitle(withCourseTitle(s1, 0, 'Cambio A2'), 1, 'Cambio B');
  h.adapter.schedule(s2);
  assert.equal(h.sent.length, 1, 'no se insiste en cada cambio mientras hay fallo');

  // Reintento automático: vuelve a fallar (2.º fallo simulado)
  h.timers.shift()!();
  await h.adapter.flush();
  assert.equal(h.adapter.isFailing(), true);

  // Reintento manual (Ctrl+S): ahora funciona y guarda el estado MÁS RECIENTE
  const r3 = await h.adapter.retryNow();
  assert.equal(r3.ok, true);
  const saved = loadSnapshot(h.ctx);
  assert.equal(saved.courses[0].title, 'Cambio A2');
  assert.equal(saved.courses[1].title, 'Cambio B');
  assert.equal(h.adapter.pendingCount(), 0);
  assert.equal(h.events.at(-1)?.kind, 'recovered');
  h.ctx.db.close();
});

test('cambios durante un envío en curso: se envían después y ninguno antiguo pisa al reciente', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  const hold = h.holdNext();
  h.adapter.schedule(withCourseTitle(base, 0, 'v1'));
  const first = h.adapter.flush();
  // Mientras el lote v1 está en vuelo, el usuario sigue editando el mismo registro
  h.adapter.schedule(withCourseTitle(base, 0, 'v2'));
  h.adapter.schedule(withCourseTitle(base, 0, 'v3'));
  hold.release();
  await first;
  await h.adapter.flush();
  assert.equal(loadSnapshot(h.ctx).courses[0].title, 'v3');
  assert.equal(h.sent.length, 2, 'v1 y después solo v3 (v2 se resume en v3)');
  assert.deepEqual(h.sent.map((b) => b.seq), [1, 2], 'números de lote crecientes');
  h.ctx.db.close();
});

test('registro inválido: se aparta solo ese, el resto se guarda; al corregirlo se guarda', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  const malo = { ...clone(base.instruments[0]), family: 'Electrónico' as never };
  const s1 = { ...withCourseTitle(base, 0, 'Curso guardado'), instruments: [malo, ...base.instruments.slice(1)] };
  h.adapter.schedule(s1);
  const r = await h.adapter.flush();
  assert.equal(r.ok, true, 'el resto se guardó');
  assert.equal(loadSnapshot(h.ctx).courses[0].title, 'Curso guardado');
  assert.equal(loadSnapshot(h.ctx).instruments[0].family, base.instruments[0].family, 'el inválido no entró');
  assert.ok(h.events.some((e) => e.kind === 'invalid'));
  // No se reenvía mientras siga igual
  const before = h.sent.length;
  h.adapter.schedule({ ...s1 });
  await h.adapter.flush();
  assert.equal(h.sent.length, before);
  // Corregido → se guarda
  const corregido = { ...malo, family: 'Cuerda' as const };
  h.adapter.schedule({ ...s1, instruments: [corregido, ...base.instruments.slice(1)] });
  await h.adapter.flush();
  assert.equal(loadSnapshot(h.ctx).instruments[0].family, 'Cuerda');
  h.ctx.db.close();
});

test('cierre de ventana: flushForClose informa de pendientes si no se pudo guardar', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  h.ctx.hooks!.failNextWrites = 5;
  h.adapter.schedule(withCourseTitle(base, 2, 'pendiente'));
  await h.adapter.flush();
  const r = await h.adapter.flushForClose();
  assert.equal(r.ok, false);
  assert.ok(r.pending > 0);
  h.ctx.hooks!.failNextWrites = 0;
  const ok = await h.adapter.flushForClose();
  assert.deepEqual([ok.ok, ok.pending], [true, 0]);
  assert.equal(loadSnapshot(h.ctx).courses[2].title, 'pendiente');
  h.ctx.db.close();
});

test('resetToDemo: espera el envío en curso y deja adaptador y base sincronizados', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  h.adapter.schedule({ ...base, activeRole: 'estudiante' });
  const snap = await h.adapter.resetToDemo();
  assert.deepEqual(snap, initialSnapshot());
  h.adapter.schedule(snap);
  assert.equal(h.adapter.pendingCount(), 0);
  h.ctx.db.close();
});

test('condición 3: onApplied se llama SOLO tras la confirmación (no al fallar), una vez y con el resultado real', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  const calls: CommandResult[] = [];
  const st = { ...clone(base.students[0]), id: 'est-ok', name: 'Ficticio', code: 'PML-2026-049' };
  h.ctx.hooks!.failNextWrites = 1;
  // Mismo orden que el store: el comando se encola en la acción; schedule llega después (efecto tras el render)
  h.adapter.enqueueCommand({ type: 'students.add', payload: { student: st, activityId: 'act-ok' } }, [['students', 'est-ok'], ['activities', 'act-ok']], (r) => calls.push(r));
  h.adapter.schedule({ ...base, students: [st, ...base.students] });
  const r1 = await h.adapter.flush();
  assert.equal(r1.ok, false);
  assert.equal(calls.length, 0, 'sin confirmación no hay aviso de guardado');
  const r2 = await h.adapter.retryNow();
  assert.equal(r2.ok, true);
  assert.equal(calls.length, 1, 'un aviso tras la confirmación');
  assert.equal(calls[0].upserts.students?.find((x) => x.id === 'est-ok')?.code, 'PML-2026-049', 'con el código asignado por el proceso principal');
  // El aviso de recuperación va después (es el último visible)
  assert.equal(h.events.at(-1)?.kind, 'recovered');
  assert.equal(h.sent.length, 0, 'ningún lote de diferencias');
  h.ctx.db.close();
});

test('settings.setRole (etapa 3, decisión B): el proceso principal lo rechaza; el rol no cambia y no hay lotes de diferencias', async () => {
  const h = harness();
  const base = loadSnapshot(h.ctx);
  h.adapter.enqueueCommand({ type: 'settings.setRole', payload: { role: 'estudiante' } }, []);
  // En Electron el store ya no cambia el rol en pantalla (setActiveRole no envía nada): el estado sigue igual
  h.adapter.schedule({ ...base });
  await h.adapter.flush();
  assert.equal(loadSnapshot(h.ctx).activeRole, 'docente', 'el rol lo determina la sesión, no la interfaz');
  assert.ok(h.events.some((e) => e.kind === 'invalid' && /rol lo determina la sesión/.test(e.message)), 'se avisa del rechazo');
  assert.equal(h.adapter.pendingCommands(), 0, 'el comando rechazado no queda reintentándose');
  assert.equal(h.sent.length, 0, 'ningún lote de diferencias');
  h.ctx.db.close();
});
