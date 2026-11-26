import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { JyhhChangeBatch, JyhhDbResult, JyhhJournalEntryInput, JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhCommandEnvelope, JyhhCommandResult, JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import type { JyhhInstrument } from '../../frontend/types/JyhhMusiclab.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { JyhhSqlitePersistenceAdapter, type JyhhPersistenceEvent } from '../../frontend/core/database/JyhhSqliteRepository.ts';
import { jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { jyhhValidateBatch } from '../../backend/model/JyhhRequests.ts';
import { jyhhValidateCommand } from '../../backend/model/JyhhCommands.ts';
import { JyhhPendingJournal, type JyhhJournalEntry } from '../../backend/service/JyhhPendingJournal.ts';
import { JyhhJournalService } from '../../backend/service/JyhhJournalService.ts';
import { clone, freshDb, tempDir, TEST_ACTOR } from './helpers.ts';

const classify = (err: unknown) => {
  const code = jyhhToDbError(err).code;
  return code === 'CONSTRAINT' || code === 'VALIDATION' ? ('permanent' as const) : ('transient' as const);
};

function setup() {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  jyhhSeedDemoIfEmpty(ctx);
  const journal = new JyhhPendingJournal(path.join(paths.root, 'journal'));
  const report = journal.load();
  return { ctx, journal, report, service: new JyhhJournalService(ctx, journal, JYHH_HANDLERS, classify) };
}

function restart(ctx: JyhhDbContext, journalDir: string) {
  ctx.db.close();
  const ctx2 = jyhhCreateContext(jyhhOpenDatabase(ctx.paths.dbFile), ctx.paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  const journal = new JyhhPendingJournal(journalDir);
  const report = journal.load();
  return { ctx: ctx2, journal, report, service: new JyhhJournalService(ctx2, journal, JYHH_HANDLERS, classify) };
}

let n = 0;
function addCommand(name: string): { env: JyhhCommandEnvelope; instrument: JyhhInstrument } {
  n += 1;
  const base = clone(jyhhInitialSnapshot().instruments[0]) as JyhhInstrument;
  delete base.archived;
  const instrument = { ...base, id: `inst-diario-${n}`, name, code: 'INST-013' };
  const command: JyhhDomainCommand = { type: 'instruments.add', payload: { instrument, activityId: `act-diario-${n}` } };
  return { env: jyhhValidateCommand({ sessionId: 'sesion-diario-1', seq: n, commandId: `cmd-diario-${n}-${Date.now()}`, command }), instrument };
}
const countName = (ctx: JyhhDbContext, name: string) =>
  (ctx.db.prepare('select count(*) n from instruments where name = ?').get(name) as { n: number }).n;
const entry = (id: string): JyhhJournalEntry => ({ id, kind: 'command', sessionId: 's', createdAt: new Date().toISOString(), attempts: 0 });

test('archivo: añadir y borrar es duradero (otra instancia lo lee igual) y no duplica por id', () => {
  const dir = tempDir();
  const j = new JyhhPendingJournal(dir);
  j.load();
  j.add(entry('a'));
  j.add(entry('b'));
  j.add(entry('a'));
  assert.deepEqual(new JyhhPendingJournal(dir).list().map((e) => e.id), ['a', 'b']);
  j.remove(['a']);
  assert.deepEqual(new JyhhPendingJournal(dir).list().map((e) => e.id), ['b']);
  assert.ok(fs.existsSync(`${j.file}.prev`), 'se conserva la versión anterior');
  assert.equal(fs.existsSync(`${j.file}.tmp`), false, 'no quedan temporales');
});

test('corrupción: archivo actual truncado → se recupera la versión anterior, se guarda copia y la anterior queda intacta', () => {
  const dir = tempDir();
  const j = new JyhhPendingJournal(dir);
  j.load();
  j.add(entry('a'));
  j.add(entry('b'));
  const prevBefore = fs.readFileSync(`${j.file}.prev`);
  const actual = fs.readFileSync(j.file, 'utf8');
  fs.writeFileSync(j.file, actual.slice(0, Math.floor(actual.length / 2)));
  const j2 = new JyhhPendingJournal(dir);
  const report = j2.load();
  assert.equal(report.source, 'anterior');
  assert.deepEqual(j2.list().map((e) => e.id), ['a']);
  assert.equal(report.corruptCopies.length, 1);
  assert.ok(fs.existsSync(report.corruptCopies[0]), 'copia del dañado conservada');
  assert.deepEqual(fs.readFileSync(`${j.file}.prev`), prevBefore, 'la versión anterior válida no se pisó');
  assert.deepEqual(new JyhhPendingJournal(dir).list().map((e) => e.id), ['a'], 'el actual quedó reescrito y válido');
});

test('corrupción: suma de comprobación alterada → se detecta (no se usa contenido manipulado)', () => {
  const dir = tempDir();
  const j = new JyhhPendingJournal(dir);
  j.load();
  j.add(entry('a'));
  const doc = JSON.parse(fs.readFileSync(j.file, 'utf8'));
  doc.entries.push(entry('inyectada'));
  fs.writeFileSync(j.file, JSON.stringify(doc));
  const j2 = new JyhhPendingJournal(dir);
  const report = j2.load();
  assert.equal(report.corruptCopies.length, 1);
  assert.equal(j2.list().some((e) => e.id === 'inyectada'), false);
});

test('corrupción total (actual y anterior dañados) → se avisa, se conservan copias y nada se borra', () => {
  const dir = tempDir();
  const j = new JyhhPendingJournal(dir);
  j.load();
  j.add(entry('a'));
  j.add(entry('b'));
  fs.writeFileSync(j.file, '{dañado');
  fs.writeFileSync(`${j.file}.prev`, 'tampoco');
  const j2 = new JyhhPendingJournal(dir);
  const report = j2.load();
  assert.equal(report.unrecoverable, true);
  assert.equal(report.corruptCopies.length, 2);
  for (const c of report.corruptCopies) assert.ok(fs.existsSync(c));
});

test('caída durante el renombrado: falta el actual pero el temporal está completo → se recupera del temporal', () => {
  const dir = tempDir();
  const j = new JyhhPendingJournal(dir);
  j.load();
  j.add(entry('a'));
  j.add(entry('b'));
  fs.renameSync(j.file, `${j.file}.tmp`);
  const j2 = new JyhhPendingJournal(dir);
  const report = j2.load();
  assert.equal(report.source, 'temporal');
  assert.deepEqual(j2.list().map((e) => e.id), ['a', 'b']);
  assert.equal(report.unrecoverable, false);
});

test('se registra en el diario ANTES de SQLite: si SQLite falla, la operación queda en el diario', () => {
  const { ctx, journal, service } = setup();
  const { env } = addCommand('Antes de SQLite');
  ctx.hooks!.failNextWrites = 1;
  assert.throws(() => service.submitCommand(env, TEST_ACTOR), /simulado/);
  const pending = journal.list();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, env.commandId);
  assert.equal(pending[0].attempts, 1);
  assert.equal(countName(ctx, 'Antes de SQLite'), 0);
  ctx.db.close();
});

test('si el DIARIO no se puede escribir, no se toca SQLite (nunca se guarda algo sin registrarlo)', () => {
  const { ctx, journal, service } = setup();
  const { env } = addCommand('Sin diario');
  journal.failNextWrites = 1;
  assert.throws(() => service.submitCommand(env, TEST_ACTOR), (e: unknown) => jyhhToDbError(e).code === 'IO' && /diario/.test(jyhhToDbError(e).message));
  assert.equal(countName(ctx, 'Sin diario'), 0);
  ctx.db.close();
});

test('orden: lo pendiente más antiguo se aplica antes que lo nuevo; se borra del diario solo al confirmarse', () => {
  const { ctx, journal, service } = setup();
  const a = addCommand('Primero');
  const b = addCommand('Segundo');
  ctx.hooks!.failNextWrites = 1;
  assert.throws(() => service.submitCommand(a.env, TEST_ACTOR));
  service.submitCommand(b.env, TEST_ACTOR);
  assert.equal(journal.size(), 0);
  const ids = jyhhLoadSnapshot(ctx).instruments.map((i) => i.id);
  assert.ok(ids.indexOf(b.instrument.id) < ids.indexOf(a.instrument.id), 'Segundo quedó más arriba: se aplicó después');
  ctx.db.close();
});

test('cierre inesperado con escritura fallando → al reiniciar se recupera y se guarda UNA sola vez', () => {
  const s1 = setup();
  const { env } = addCommand('Recuperado');
  s1.ctx.hooks!.failNextWrites = 1;
  assert.throws(() => s1.service.submitCommand(env, TEST_ACTOR));
  const s2 = restart(s1.ctx, s1.journal.dir);
  const summary = s2.service.recoverFor(TEST_ACTOR, s2.report);
  assert.deepEqual([summary.applied, summary.pending, summary.rejected], [1, 0, 0]);
  assert.equal(countName(s2.ctx, 'Recuperado'), 1);
  assert.equal(s2.journal.size(), 0);
  const s3 = restart(s2.ctx, s2.journal.dir);
  assert.equal(s3.service.recoverFor(TEST_ACTOR, s3.report).applied, 0);
  assert.equal(countName(s3.ctx, 'Recuperado'), 1);
  s3.ctx.db.close();
});

test('caída ENTRE guardar en SQLite y borrar del diario → al reiniciar se reaplica sin duplicar (idempotencia)', () => {
  const s1 = setup();
  const { env } = addCommand('Ya guardado');
  s1.journal.add({ actorUserId: TEST_ACTOR.userId, id: env.commandId, kind: 'command', sessionId: env.sessionId, createdAt: new Date().toISOString(), attempts: 0, command: env.command });
  s1.service.submitCommand(env, TEST_ACTOR);
  s1.journal.add({ actorUserId: TEST_ACTOR.userId, id: env.commandId, kind: 'command', sessionId: env.sessionId, createdAt: new Date().toISOString(), attempts: 0, command: env.command });
  const s2 = restart(s1.ctx, s1.journal.dir);
  const summary = s2.service.recoverFor(TEST_ACTOR, s2.report);
  assert.equal(summary.applied, 1);
  assert.equal(countName(s2.ctx, 'Ya guardado'), 1);
  assert.equal((s2.ctx.db.prepare("select count(*) n from activities where title = 'Ya guardado registrado'").get() as { n: number }).n, 1);
  s2.ctx.db.close();
});

test('reinicio con la escritura AÚN fallando → sigue pendiente (no se pierde) y se aplica cuando funcione', () => {
  const s1 = setup();
  const { env } = addCommand('Persistente');
  s1.ctx.hooks!.failNextWrites = 1;
  assert.throws(() => s1.service.submitCommand(env, TEST_ACTOR));
  const s2 = restart(s1.ctx, s1.journal.dir);
  s2.ctx.hooks!.failNextWrites = 1;
  const summary = s2.service.recoverFor(TEST_ACTOR, s2.report);
  assert.deepEqual([summary.applied, summary.pending], [0, 1]);
  assert.equal(s2.journal.list()[0].attempts, 2);
  s2.service.drain(null, TEST_ACTOR);
  assert.equal(countName(s2.ctx, 'Persistente'), 1);
  assert.equal(s2.journal.size(), 0);
  s2.ctx.db.close();
});

test('operación de una sesión anterior que ya no puede aplicarse → se aparta en rejected-operations.json (no se descarta)', () => {
  const s1 = setup();
  const lesson = { ...clone(jyhhInitialSnapshot().lessons[0]), id: 'lec-huerfana', courseId: 'curso-inexistente' };
  const batch = jyhhValidateBatch({ sessionId: 'sesion-vieja-1', seq: 1, upserts: { lessons: [lesson] } });
  s1.journal.add({ actorUserId: TEST_ACTOR.userId, id: 'sesion-vieja-1#1', kind: 'batch', sessionId: 'sesion-vieja-1', createdAt: new Date().toISOString(), attempts: 0, batch });
  const s2 = restart(s1.ctx, s1.journal.dir);
  const summary = s2.service.recoverFor(TEST_ACTOR, s2.report);
  assert.equal(summary.rejected, 1);
  assert.equal(s2.journal.size(), 0);
  const rejected = JSON.parse(fs.readFileSync(s2.journal.rejectedFile, 'utf8'));
  assert.equal(rejected.entries[0].id, 'sesion-vieja-1#1');
  assert.ok(rejected.entries[0].reason);
  assert.equal(rejected.entries[0].batch.upserts.lessons[0].id, 'lec-huerfana', 'la operación se conserva completa');
  s2.ctx.db.close();
});

test('lotes registrados solo en el diario quedan absorbidos por el lote real posterior de la misma sesión', () => {
  const { ctx, journal, service } = setup();
  const base = jyhhLoadSnapshot(ctx);
  const c1 = { ...clone(base.courses[0]), title: 'Paso 1' };
  const c2 = { ...clone(base.courses[0]), title: 'Paso 2' };
  service.journalOnly({ kind: 'batch', batch: jyhhValidateBatch({ sessionId: 'sesion-diario-2', seq: 1, upserts: { courses: [c1] } }) }, TEST_ACTOR);
  service.journalOnly({ kind: 'batch', batch: jyhhValidateBatch({ sessionId: 'sesion-diario-2', seq: 1, upserts: { courses: [c2] } }) }, TEST_ACTOR);
  assert.equal(journal.size(), 2);
  service.submitBatch(jyhhValidateBatch({ sessionId: 'sesion-diario-2', seq: 5, upserts: { courses: [c2] } }), TEST_ACTOR);
  assert.equal(journal.size(), 0);
  assert.equal(jyhhLoadSnapshot(ctx).courses[0].title, 'Paso 2');
  ctx.db.close();
});

test('adaptador: mientras las escrituras fallan, cada operación nueva se registra en el diario (no queda solo en memoria)', async () => {
  const { ctx, journal, service } = setup();
  const events: JyhhPersistenceEvent[] = [];
  const journaled: JyhhJournalEntryInput[] = [];
  const transport = {
    async applyChanges(batch: JyhhChangeBatch) {
      try {
        return { ok: true as const, value: service.submitBatch(jyhhValidateBatch(clone(batch)), TEST_ACTOR) };
      } catch (err) {
        return { ok: false as const, error: jyhhToDbError(err) };
      }
    },
    async command(envelope: JyhhCommandEnvelope): Promise<JyhhDbResult<JyhhCommandResult>> {
      try {
        return { ok: true, value: service.submitCommand(jyhhValidateCommand(clone(envelope)), TEST_ACTOR) };
      } catch (err) {
        return { ok: false, error: jyhhToDbError(err) };
      }
    },
    async journal(input: JyhhJournalEntryInput) {
      journaled.push(clone(input));
      const pending = input.kind === 'command' ? service.journalOnly(input, TEST_ACTOR) : service.journalOnly({ kind: 'batch', batch: jyhhValidateBatch(input.batch) }, TEST_ACTOR);
      return { ok: true as const, value: { journaled: true as const, pending } };
    },
    async resetDemo(): Promise<JyhhDbResult<JyhhPersistedSnapshot>> {
      return { ok: false, error: { code: 'INTERNAL', message: 'no usado' } };
    },
  };
  const timers: Array<() => void> = [];
  let state = jyhhLoadSnapshot(ctx);
  const adapter = new JyhhSqlitePersistenceAdapter(transport, 'sesion-adaptador-diario', state, { setTimer: (fn) => (timers.push(fn), 1), clearTimer: () => undefined });
  adapter.onEvent((e) => events.push(e));

  ctx.hooks!.failNextWrites = 100;
  const first = addCommand('Uno').instrument;
  state = { ...state, instruments: [first, ...state.instruments] };
  adapter.enqueueCommand({ type: 'instruments.add', payload: { instrument: first, activityId: 'act-uno' } }, [['instruments', first.id], ['activities', 'act-uno']]);
  adapter.schedule(state);
  await adapter.flush();
  assert.equal(events.at(-1)?.kind, 'error');
  assert.match(String(events.at(-1)!.kind === 'error' ? events.at(-1)!.message : ''), /registrados en el diario local/);
  const second = addCommand('Dos').instrument;
  state = { ...state, instruments: [second, ...state.instruments] };
  adapter.enqueueCommand({ type: 'instruments.add', payload: { instrument: second, activityId: 'act-dos' } }, [['instruments', second.id], ['activities', 'act-dos']]);
  state = { ...state, notifications: state.notifications.map((x) => ({ ...x, unread: false })) };
  adapter.schedule(state);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(journaled.filter((j) => j.kind === 'command').length, 1, 'el segundo comando se registró');
  const diff = journaled.find((j) => j.kind === 'batch');
  assert.ok(diff && diff.kind === 'batch' && diff.batch.upserts.notifications?.length, 'el cambio por diferencias se registró');
  assert.equal(diff && diff.kind === 'batch' && diff.batch.upserts.instruments, undefined, 'sin los registros de comandos en cola');
  assert.equal(journal.size(), 3, 'tres operaciones duraderas en el diario');

  const s2 = restart(ctx, journal.dir);
  const summary = s2.service.recoverFor(TEST_ACTOR, s2.report);
  assert.deepEqual([summary.applied, summary.pending, summary.rejected], [3, 0, 0]);
  const after = jyhhLoadSnapshot(s2.ctx);
  assert.equal(after.instruments.filter((i) => i.name === 'Uno').length, 1);
  assert.equal(after.instruments.filter((i) => i.name === 'Dos').length, 1);
  assert.ok(after.notifications.every((x) => x.unread === false));
  s2.ctx.db.close();
});
