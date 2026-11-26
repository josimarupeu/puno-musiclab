import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JYHH_COLLECTIONS, type JyhhChangeBatch } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhApplyChanges, JyhhConstraintFailure, jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhSeedDemoIfEmpty, JYHH_META_INITIALIZED } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhResetToDemo } from '../../backend/service/JyhhResetService.ts';
import { jyhhBootstrap } from '../../backend/service/JyhhBootstrapService.ts';
import { JyhhRequestValidationError, jyhhValidateBatch, jyhhValidateRestoreSnapshot } from '../../backend/model/JyhhRequests.ts';
import { clone, count, freshDb } from './helpers.ts';

function seededCtx(): JyhhDbContext {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  jyhhSeedDemoIfEmpty(ctx);
  return ctx;
}

const batch = (seq: number, partial: Partial<JyhhChangeBatch>): JyhhChangeBatch => ({
  sessionId: 'sesion-de-prueba',
  seq,
  upserts: {},
  deletes: {},
  order: {},
  ...partial,
});

test('datos de demostración: base vacía → snapshot idéntico al estado inicial de la interfaz', () => {
  const ctx = seededCtx();
  assert.deepEqual(jyhhLoadSnapshot(ctx), jyhhInitialSnapshot());
  assert.equal(ctx.system.meta(JYHH_META_INITIALIZED), 'demo-seed');
  ctx.db.close();
});

test('los datos de demostración nunca reemplazan datos existentes', () => {
  const ctx = seededCtx();
  const inst = { ...clone(jyhhInitialSnapshot().instruments[0]), name: 'Instrumento real del aula' };
  jyhhApplyChanges(ctx, batch(1, { upserts: { instruments: [inst] } }));
  assert.equal(jyhhSeedDemoIfEmpty(ctx).seeded, false);
  assert.equal(ctx.repos.instruments.getById(inst.id)!.entity.name, 'Instrumento real del aula');
  ctx.db.close();
});

test('lote: solo se escriben los registros enviados (updated_at del resto intacto)', () => {
  const ctx = seededCtx();
  const before = ctx.db.prepare('select id, updated_at from courses order by id').all();
  const course = { ...clone(jyhhInitialSnapshot().courses[0]), progress: 77 };
  ctx.now = () => '2030-01-01T00:00:00.000Z';
  const r = jyhhApplyChanges(ctx, batch(1, { upserts: { courses: [course] } }));
  assert.equal(r.written, 1);
  const after = ctx.db.prepare('select id, updated_at from courses order by id').all() as Array<{ id: string; updated_at: string }>;
  const changed = after.filter((row, i) => row.updated_at !== (before as typeof after)[i].updated_at).map((r) => r.id);
  assert.deepEqual(changed, [course.id]);
  ctx.db.close();
});

test('lote atómico: una restricción violada revierte TODO el lote y se informa qué registro falla', () => {
  const ctx = seededCtx();
  const snap = jyhhInitialSnapshot();
  const okCourse = { ...clone(snap.courses[0]), title: 'Cambio que NO debe quedar' };
  const badLesson = { ...clone(snap.lessons[0]), id: 'lec-nueva', courseId: 'no-existe' };
  assert.throws(
    () => jyhhApplyChanges(ctx, batch(1, { upserts: { courses: [okCourse], lessons: [badLesson] } })),
    (e: unknown) => e instanceof JyhhConstraintFailure && e.invalid.some((i) => i.collection === 'lessons' && i.id === 'lec-nueva')
  );
  assert.equal(ctx.repos.courses.getById(okCourse.id)!.entity.title, snap.courses[0].title);
  assert.equal(ctx.repos.lessons.getById('lec-nueva'), null);
  ctx.db.close();
});

test('lote con padre e hijo nuevos en el mismo envío (FK diferidas)', () => {
  const ctx = seededCtx();
  const snap = jyhhInitialSnapshot();
  const course = { ...clone(snap.courses[0]), id: 'cur-nuevo', code: 'CUR-900' };
  const lesson = { ...clone(snap.lessons[0]), id: 'lec-nueva', courseId: 'cur-nuevo' };
  jyhhApplyChanges(ctx, batch(1, { upserts: { lessons: [lesson], courses: [course] } }));
  assert.equal(ctx.repos.lessons.getById('lec-nueva')!.entity.courseId, 'cur-nuevo');
  ctx.db.close();
});

test('borrado + orden: el borrado es lógico y el orden se respeta', () => {
  const ctx = seededCtx();
  const media = jyhhInitialSnapshot().media;
  const removed = media[2].id;
  const order = media.filter((m) => m.id !== removed).map((m) => m.id).reverse();
  jyhhApplyChanges(ctx, batch(1, { deletes: { media: [removed] }, order: { media: order } }));
  assert.deepEqual(jyhhLoadSnapshot(ctx).media.map((m) => m.id), order);
  assert.equal(count(ctx.db, 'media', `id = '${removed}' and deleted_at is not null`), 1);
  ctx.db.close();
});

test('ajustes: activeRole se guarda y se lee', () => {
  const ctx = seededCtx();
  jyhhApplyChanges(ctx, batch(1, { settings: { activeRole: 'estudiante' } }));
  assert.equal(jyhhLoadSnapshot(ctx).activeRole, 'estudiante');
  ctx.db.close();
});

test('validación del lote: tipos, enumeraciones, campos de la rúbrica, colecciones desconocidas y tamaño', () => {
  const snap = jyhhInitialSnapshot();
  const badInst = { ...clone(snap.instruments[0]), family: 'Electrónico' };
  const badSub = { ...clone(snap.submissions[0]), rubric: { ...snap.submissions[0].rubric, extra: 1 } };
  try {
    jyhhValidateBatch(batch(1, { upserts: { instruments: [badInst], submissions: [badSub] } as never }));
    assert.fail('debía rechazar');
  } catch (e) {
    assert.ok(e instanceof JyhhRequestValidationError && e.code === 'VALIDATION');
    assert.deepEqual(e.invalid.map((i) => `${i.collection}:${i.id}`).sort(), [`instruments:${badInst.id}`, `submissions:${badSub.id}`].sort());
  }
  assert.throws(() => jyhhValidateBatch({ ...batch(1, {}), upserts: { usuarios: [] } }), JyhhRequestValidationError);
  assert.throws(() => jyhhValidateBatch({ ...batch(1, {}), extra: true }), JyhhRequestValidationError);
  assert.throws(() => jyhhValidateBatch(batch(0, {})), JyhhRequestValidationError);
  const huge = { ...clone(snap.instruments[0]), history: 'x'.repeat(150_000) };
  assert.throws(
    () => jyhhValidateBatch(batch(1, { upserts: { instruments: Array.from({ length: 60 }, (_, i) => ({ ...huge, id: `h${i}`, code: `H${i}` })) } })),
    (e: unknown) => e instanceof JyhhRequestValidationError && e.code === 'TOO_LARGE'
  );
  assert.doesNotThrow(() => jyhhValidateBatch(batch(1, { upserts: { courses: [clone(snap.courses[0])] } })));
});

test('validación de restauración: rechaza listas mal formadas y lecciones huérfanas', () => {
  const snap = jyhhInitialSnapshot();
  assert.equal(jyhhValidateRestoreSnapshot({ courses: snap.courses, lessons: snap.lessons }).length, 0);
  assert.ok(jyhhValidateRestoreSnapshot({ courses: 'no es lista' }).length > 0);
  assert.ok(jyhhValidateRestoreSnapshot({ students: [{ id: 'x' }] }).length > 0);
  assert.ok(jyhhValidateRestoreSnapshot({ courses: [snap.courses[1]], lessons: snap.lessons }).some((i) => i.collection === 'lessons'));
  assert.ok(jyhhValidateRestoreSnapshot(null).length > 0);
});

test('error de escritura simulado: nada se aplica', () => {
  const ctx = seededCtx();
  ctx.hooks!.failNextWrites = 1;
  const course = { ...clone(jyhhInitialSnapshot().courses[0]), title: 'no debe guardarse' };
  assert.throws(() => jyhhApplyChanges(ctx, batch(1, { upserts: { courses: [course] } })), /simulado/);
  assert.notEqual(ctx.repos.courses.getById(course.id)!.entity.title, 'no debe guardarse');
  jyhhApplyChanges(ctx, batch(2, { upserts: { courses: [course] } }));
  assert.equal(ctx.repos.courses.getById(course.id)!.entity.title, 'no debe guardarse');
  ctx.db.close();
});

test('resetDemoData: copia previa + sustitución transaccional completa', () => {
  const ctx = seededCtx();
  const extra = { ...clone(jyhhInitialSnapshot().instruments[0]), id: 'inst-extra', code: 'INST-999', name: 'Añadido' };
  jyhhApplyChanges(ctx, batch(1, { upserts: { instruments: [extra] }, settings: { activeRole: 'estudiante' } }));
  const { snapshot, backupFile } = jyhhResetToDemo(ctx);
  assert.ok(fs.existsSync(backupFile), 'existe la copia previa');
  assert.deepEqual(snapshot, jyhhInitialSnapshot());
  assert.equal(count(ctx.db, 'instruments', ''), jyhhInitialSnapshot().instruments.length, 'sustitución, no solo borrado lógico');
  ctx.db.close();
});

test('resetDemoData: si falla a mitad, se revierte todo y los datos quedan como estaban', () => {
  const ctx = seededCtx();
  const extra = { ...clone(jyhhInitialSnapshot().instruments[0]), id: 'inst-extra', code: 'INST-999', name: 'Añadido' };
  jyhhApplyChanges(ctx, batch(1, { upserts: { instruments: [extra] } }));
  const before = jyhhLoadSnapshot(ctx);
  ctx.hooks!.failResetAfterDelete = true;
  assert.throws(() => jyhhResetToDemo(ctx), /simulado/);
  assert.deepEqual(jyhhLoadSnapshot(ctx), before);
  ctx.db.close();
});

test('bootstrap: base inicializada → se usa tal cual y no reimporta', () => {
  const ctx = seededCtx();
  const { response } = jyhhBootstrap(ctx, JSON.stringify({ instruments: [] }), 'app://puno-musiclab', 's1');
  assert.equal(response.source, 'database');
  assert.equal(response.legacyImport?.status, 'skipped-db-initialized');
  assert.equal(response.snapshot.instruments.length, jyhhInitialSnapshot().instruments.length);
  for (const c of JYHH_COLLECTIONS) assert.ok(Array.isArray(response.snapshot[c]));
  ctx.db.close();
});
