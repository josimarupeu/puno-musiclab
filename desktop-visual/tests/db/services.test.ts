import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COLLECTIONS, type ChangeBatch } from '../../src/shared/ipc.ts';
import { initialSnapshot } from '../../src/core/database/normalizeSnapshot.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { applyChanges, ConstraintFailure, loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { seedDemoIfEmpty, META_INITIALIZED } from '../../electron/backend/services/seedService.ts';
import { resetToDemo } from '../../electron/backend/services/resetService.ts';
import { bootstrap } from '../../electron/backend/services/bootstrapService.ts';
import { RequestValidationError, validateBatch, validateRestoreSnapshot } from '../../electron/backend/validators/requests.ts';
import { clone, count, freshDb } from './helpers.ts';

function seededCtx(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  seedDemoIfEmpty(ctx);
  return ctx;
}

const batch = (seq: number, partial: Partial<ChangeBatch>): ChangeBatch => ({
  sessionId: 'sesion-de-prueba',
  seq,
  upserts: {},
  deletes: {},
  order: {},
  ...partial,
});

test('datos de demostración: base vacía → snapshot idéntico al estado inicial de la interfaz', () => {
  const ctx = seededCtx();
  assert.deepEqual(loadSnapshot(ctx), initialSnapshot());
  assert.equal(ctx.system.meta(META_INITIALIZED), 'demo-seed');
  ctx.db.close();
});

test('los datos de demostración nunca reemplazan datos existentes', () => {
  const ctx = seededCtx();
  const inst = { ...clone(initialSnapshot().instruments[0]), name: 'Instrumento real del aula' };
  applyChanges(ctx, batch(1, { upserts: { instruments: [inst] } }));
  assert.equal(seedDemoIfEmpty(ctx).seeded, false);
  assert.equal(ctx.repos.instruments.getById(inst.id)!.entity.name, 'Instrumento real del aula');
  ctx.db.close();
});

test('lote: solo se escriben los registros enviados (updated_at del resto intacto)', () => {
  const ctx = seededCtx();
  const before = ctx.db.prepare('select id, updated_at from courses order by id').all();
  const course = { ...clone(initialSnapshot().courses[0]), progress: 77 };
  ctx.now = () => '2030-01-01T00:00:00.000Z';
  const r = applyChanges(ctx, batch(1, { upserts: { courses: [course] } }));
  assert.equal(r.written, 1);
  const after = ctx.db.prepare('select id, updated_at from courses order by id').all() as Array<{ id: string; updated_at: string }>;
  const changed = after.filter((row, i) => row.updated_at !== (before as typeof after)[i].updated_at).map((r) => r.id);
  assert.deepEqual(changed, [course.id]);
  ctx.db.close();
});

test('lote atómico: una restricción violada revierte TODO el lote y se informa qué registro falla', () => {
  const ctx = seededCtx();
  const snap = initialSnapshot();
  const okCourse = { ...clone(snap.courses[0]), title: 'Cambio que NO debe quedar' };
  const badLesson = { ...clone(snap.lessons[0]), id: 'lec-nueva', courseId: 'no-existe' };
  assert.throws(
    () => applyChanges(ctx, batch(1, { upserts: { courses: [okCourse], lessons: [badLesson] } })),
    (e: unknown) => e instanceof ConstraintFailure && e.invalid.some((i) => i.collection === 'lessons' && i.id === 'lec-nueva')
  );
  assert.equal(ctx.repos.courses.getById(okCourse.id)!.entity.title, snap.courses[0].title);
  assert.equal(ctx.repos.lessons.getById('lec-nueva'), null);
  ctx.db.close();
});

test('lote con padre e hijo nuevos en el mismo envío (FK diferidas)', () => {
  const ctx = seededCtx();
  const snap = initialSnapshot();
  const course = { ...clone(snap.courses[0]), id: 'cur-nuevo', code: 'CUR-900' };
  const lesson = { ...clone(snap.lessons[0]), id: 'lec-nueva', courseId: 'cur-nuevo' };
  applyChanges(ctx, batch(1, { upserts: { lessons: [lesson], courses: [course] } }));
  assert.equal(ctx.repos.lessons.getById('lec-nueva')!.entity.courseId, 'cur-nuevo');
  ctx.db.close();
});

test('borrado + orden: el borrado es lógico y el orden se respeta', () => {
  const ctx = seededCtx();
  const media = initialSnapshot().media;
  const removed = media[2].id;
  const order = media.filter((m) => m.id !== removed).map((m) => m.id).reverse();
  applyChanges(ctx, batch(1, { deletes: { media: [removed] }, order: { media: order } }));
  assert.deepEqual(loadSnapshot(ctx).media.map((m) => m.id), order);
  assert.equal(count(ctx.db, 'media', `id = '${removed}' and deleted_at is not null`), 1);
  ctx.db.close();
});

test('ajustes: activeRole se guarda y se lee', () => {
  const ctx = seededCtx();
  applyChanges(ctx, batch(1, { settings: { activeRole: 'estudiante' } }));
  assert.equal(loadSnapshot(ctx).activeRole, 'estudiante');
  ctx.db.close();
});

test('validación del lote: tipos, enumeraciones, campos de la rúbrica, colecciones desconocidas y tamaño', () => {
  const snap = initialSnapshot();
  const badInst = { ...clone(snap.instruments[0]), family: 'Electrónico' };
  const badSub = { ...clone(snap.submissions[0]), rubric: { ...snap.submissions[0].rubric, extra: 1 } };
  try {
    validateBatch(batch(1, { upserts: { instruments: [badInst], submissions: [badSub] } as never }));
    assert.fail('debía rechazar');
  } catch (e) {
    assert.ok(e instanceof RequestValidationError && e.code === 'VALIDATION');
    assert.deepEqual(e.invalid.map((i) => `${i.collection}:${i.id}`).sort(), [`instruments:${badInst.id}`, `submissions:${badSub.id}`].sort());
  }
  assert.throws(() => validateBatch({ ...batch(1, {}), upserts: { usuarios: [] } }), RequestValidationError);
  assert.throws(() => validateBatch({ ...batch(1, {}), extra: true }), RequestValidationError);
  assert.throws(() => validateBatch(batch(0, {})), RequestValidationError);
  const huge = { ...clone(snap.instruments[0]), history: 'x'.repeat(150_000) };
  assert.throws(
    () => validateBatch(batch(1, { upserts: { instruments: Array.from({ length: 60 }, (_, i) => ({ ...huge, id: `h${i}`, code: `H${i}` })) } })),
    (e: unknown) => e instanceof RequestValidationError && e.code === 'TOO_LARGE'
  );
  // Un lote válido con una sola colección se acepta
  assert.doesNotThrow(() => validateBatch(batch(1, { upserts: { courses: [clone(snap.courses[0])] } })));
});

test('validación de restauración: rechaza listas mal formadas y lecciones huérfanas', () => {
  const snap = initialSnapshot();
  assert.equal(validateRestoreSnapshot({ courses: snap.courses, lessons: snap.lessons }).length, 0);
  assert.ok(validateRestoreSnapshot({ courses: 'no es lista' }).length > 0);
  assert.ok(validateRestoreSnapshot({ students: [{ id: 'x' }] }).length > 0);
  assert.ok(validateRestoreSnapshot({ courses: [snap.courses[1]], lessons: snap.lessons }).some((i) => i.collection === 'lessons'));
  assert.ok(validateRestoreSnapshot(null).length > 0);
});

test('error de escritura simulado: nada se aplica', () => {
  const ctx = seededCtx();
  ctx.hooks!.failNextWrites = 1;
  const course = { ...clone(initialSnapshot().courses[0]), title: 'no debe guardarse' };
  assert.throws(() => applyChanges(ctx, batch(1, { upserts: { courses: [course] } })), /simulado/);
  assert.notEqual(ctx.repos.courses.getById(course.id)!.entity.title, 'no debe guardarse');
  // El siguiente intento funciona
  applyChanges(ctx, batch(2, { upserts: { courses: [course] } }));
  assert.equal(ctx.repos.courses.getById(course.id)!.entity.title, 'no debe guardarse');
  ctx.db.close();
});

test('resetDemoData: copia previa + sustitución transaccional completa', () => {
  const ctx = seededCtx();
  const extra = { ...clone(initialSnapshot().instruments[0]), id: 'inst-extra', code: 'INST-999', name: 'Añadido' };
  applyChanges(ctx, batch(1, { upserts: { instruments: [extra] }, settings: { activeRole: 'estudiante' } }));
  const { snapshot, backupFile } = resetToDemo(ctx);
  assert.ok(fs.existsSync(backupFile), 'existe la copia previa');
  assert.deepEqual(snapshot, initialSnapshot());
  assert.equal(count(ctx.db, 'instruments', ''), initialSnapshot().instruments.length, 'sustitución, no solo borrado lógico');
  ctx.db.close();
});

test('resetDemoData: si falla a mitad, se revierte todo y los datos quedan como estaban', () => {
  const ctx = seededCtx();
  const extra = { ...clone(initialSnapshot().instruments[0]), id: 'inst-extra', code: 'INST-999', name: 'Añadido' };
  applyChanges(ctx, batch(1, { upserts: { instruments: [extra] } }));
  const before = loadSnapshot(ctx);
  ctx.hooks!.failResetAfterDelete = true;
  assert.throws(() => resetToDemo(ctx), /simulado/);
  assert.deepEqual(loadSnapshot(ctx), before);
  ctx.db.close();
});

test('bootstrap: base inicializada → se usa tal cual y no reimporta', () => {
  const ctx = seededCtx();
  const { response } = bootstrap(ctx, JSON.stringify({ instruments: [] }), 'app://puno-musiclab', 's1');
  assert.equal(response.source, 'database');
  assert.equal(response.legacyImport?.status, 'skipped-db-initialized');
  assert.equal(response.snapshot.instruments.length, initialSnapshot().instruments.length);
  for (const c of COLLECTIONS) assert.ok(Array.isArray(response.snapshot[c]));
  ctx.db.close();
});
