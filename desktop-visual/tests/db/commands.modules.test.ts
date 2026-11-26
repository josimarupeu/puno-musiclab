// Etapa 2 — Comandos de Estudiantes, Cursos, Lecciones, Evaluaciones, Cultura, Multimedia, Aula, IA y Sistema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CommandResult, DomainCommand } from '../../src/shared/commands.ts';
import type { PersistedSnapshot } from '../../src/shared/ipc.ts';
import { initialSnapshot } from '../../src/core/database/normalizeSnapshot.ts';
import { openDatabase } from '../../electron/backend/database/connection.ts';
import { createContext, type DbContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { applyChanges, loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { validateBatch } from '../../electron/backend/validators/requests.ts';
import { validateCommand } from '../../electron/backend/validators/commands.ts';
import { executeCommand } from '../../electron/backend/domain/commandBus.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { toDbError } from '../../electron/backend/ipc/registerDatabaseIpc.ts';
import { clone, freshDb, TEST_ACTOR, ensureActorUser } from './helpers.ts';

function seeded(): DbContext {
  const { db, paths } = freshDb();
  const ctx = createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
  seedDemoIfEmpty(ctx);
  ensureActorUser(ctx);
  return ctx;
}
let k = 0;
const run = (ctx: DbContext, command: DomainCommand, commandId = `cmd-mod-${++k}-${Date.now()}`): CommandResult =>
  executeCommand(ctx, validateCommand({ sessionId: 'sesion-modulos', seq: ++k, commandId, command }), HANDLERS, TEST_ACTOR);
const S = () => clone(initialSnapshot());

// ------------------------------------------------------------------ Estudiantes
test('students.add: al principio, código PML-2026-{14+7n}, actividad del store; código único avanzando de 7 en 7', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const st = { ...clone(base.students[0]), id: 'est-n1', name: 'Estudiante Ficticio', code: 'PML-2026-049' };
  const r = run(ctx, { type: 'students.add', payload: { student: st, activityId: 'act-e1' } });
  const after = loadSnapshot(ctx);
  assert.equal(after.students[0].id, 'est-n1');
  assert.equal(after.students[0].code, 'PML-2026-049'); // 14 + 5*7
  assert.deepEqual(after.activities[0], { id: 'act-e1', title: 'Estudiante matriculado: Estudiante Ficticio', subtitle: `${st.course} · ${st.group}`, timeAgo: 'Ahora', icon: 'check' });
  assert.deepEqual(r.notices, []);
  // Colisión: otro importado ya usa PML-2026-056 (lo que daría la fórmula con 6 estudiantes)
  applyChanges(ctx, validateBatch({ sessionId: 's-import-e', seq: 1, upserts: { students: [{ ...clone(base.students[1]), id: 'est-imp', code: 'PML-2026-063' }] } }));
  const r2 = run(ctx, { type: 'students.add', payload: { student: { ...st, id: 'est-n2', code: 'PML-2026-063' }, activityId: 'act-e2' } });
  assert.equal(r2.upserts.students![0].code, 'PML-2026-070');
  assert.equal(r2.notices.length, 1);
  ctx.db.close();
});

test('students.update: reemplaza; el código es inmutable', () => {
  const ctx = seeded();
  const s0 = clone(loadSnapshot(ctx).students[0]);
  run(ctx, { type: 'students.update', payload: { student: { ...s0, observations: 'Nueva observación', code: 'OTRO' } } });
  const after = loadSnapshot(ctx).students[0];
  assert.equal(after.observations, 'Nueva observación');
  assert.equal(after.code, s0.code);
  ctx.db.close();
});

// ------------------------------------------------------------------ Cursos y lecciones
test('courses.save: alta con CUR-{101+n} único y actividad; modificación combinada que conserva el código', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const c = { ...clone(base.courses[0]), id: 'cur-n1', title: 'Curso nuevo', code: 'CUR-107' };
  run(ctx, { type: 'courses.save', payload: { course: c, isNew: true, activityId: 'act-c1' } });
  let after = loadSnapshot(ctx);
  assert.equal(after.courses[0].code, 'CUR-107');
  assert.equal(after.activities[0].title, 'Curso creado: Curso nuevo');
  run(ctx, { type: 'courses.save', payload: { course: { ...after.courses[0], title: 'Curso renombrado', code: 'X' }, isNew: false, activityId: null } });
  after = loadSnapshot(ctx);
  assert.equal(after.courses[0].title, 'Curso renombrado');
  assert.equal(after.courses[0].code, 'CUR-107');
  ctx.db.close();
});

test('lessons.save: alta AL FINAL; reemplazo; lección con curso inexistente → restricción PERMANENTE (no se reintenta sin fin)', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const l = { ...clone(base.lessons[0]), id: 'lec-n1', title: 'Lección nueva' };
  run(ctx, { type: 'lessons.save', payload: { lesson: l } });
  assert.equal(loadSnapshot(ctx).lessons.at(-1)!.id, 'lec-n1');
  run(ctx, { type: 'lessons.save', payload: { lesson: { ...l, title: 'Lección editada' } } });
  assert.equal(loadSnapshot(ctx).lessons.at(-1)!.title, 'Lección editada');
  const before = loadSnapshot(ctx);
  assert.throws(
    () => run(ctx, { type: 'lessons.save', payload: { lesson: { ...l, id: 'lec-huerfana', courseId: 'no-existe' } } }),
    (e: unknown) => toDbError(e).code === 'CONSTRAINT' && toDbError(e).invalid?.[0]?.id === 'lec-huerfana'
  );
  assert.deepEqual(loadSnapshot(ctx), before, 'nada aplicado');
  ctx.db.close();
});

// ------------------------------------------------------------------ Evaluaciones
test('submissions.grade: transaccional; descuenta solo en la transición; repetir no descuenta; actividad del store', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const pending = base.submissions.find((x) => x.status === 'Pendiente')!;
  const a0 = base.assessments.find((a) => a.id === pending.assessmentId)!;
  const rubric = { afinacion: 4.5, ritmo: 4, tecnica: 4, expresion: 3.5 };
  const cmd: DomainCommand = { type: 'submissions.grade', payload: { submissionId: pending.id, rubric, feedback: 'Bien', activityId: 'act-g1' } };
  run(ctx, cmd, 'cmd-grade-1');
  let after = loadSnapshot(ctx);
  const a1 = after.assessments.find((a) => a.id === a0.id)!;
  assert.equal(a1.pendingCount, Math.max(0, a0.pendingCount - 1));
  assert.equal(after.submissions.find((x) => x.id === pending.id)!.status, 'Calificada');
  assert.equal(after.activities[0].subtitle, `${pending.assessmentTitle} · 16.0/20`);
  // Repetición (incluso con otro commandId, como tras reiniciar): no vuelve a descontar ni duplica la actividad
  run(ctx, cmd, 'cmd-grade-2');
  after = loadSnapshot(ctx);
  assert.equal(after.assessments.find((a) => a.id === a0.id)!.pendingCount, a1.pendingCount);
  assert.equal(after.activities.filter((x) => x.id === 'act-g1').length, 1);
  ctx.db.close();
});

test('assessments.add: al principio con actividad', () => {
  const ctx = seeded();
  const a = { ...clone(loadSnapshot(ctx).assessments[0]), id: 'eva-n1', title: 'Nueva' };
  run(ctx, { type: 'assessments.add', payload: { assessment: a, activityId: 'act-a1' } });
  const after = loadSnapshot(ctx);
  assert.equal(after.assessments[0].id, 'eva-n1');
  assert.equal(after.activities[0].title, 'Nueva evaluación: Nueva');
  ctx.db.close();
});

// ------------------------------------------------------------------ Cultura
test('culture.save: código indicado ocupado → uno libre (antes chocaba con la restricción única); modificación conserva código', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const e = { ...clone(base.culture[0]), id: 'cul-n1', title: 'Tradición nueva', code: base.culture[0].code };
  const r = run(ctx, { type: 'culture.save', payload: { entry: e, isNew: true, activityId: 'act-cu1' } });
  assert.equal(r.upserts.culture![0].code, 'CUL-PUN-009'); // 8 fichas de demostración → n+1 = 9, libre
  assert.equal(r.notices.length, 1);
  run(ctx, { type: 'culture.save', payload: { entry: { ...r.upserts.culture![0], title: 'Editada' }, isNew: false, activityId: null } });
  assert.equal(loadSnapshot(ctx).culture[0].title, 'Editada');
  ctx.db.close();
});

// ------------------------------------------------------------------ Multimedia
test('media.addMany: en el mismo orden al principio + una actividad; setFavorite explícito; delete lógico idempotente', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const m = (i: number) => ({ ...clone(base.media[0]), id: `med-n-${i}`, title: `Archivo ${i}`, category: 'Partituras' });
  run(ctx, { type: 'media.addMany', payload: { items: [m(1), m(2), m(3)], activityId: 'act-m1' } });
  let after = loadSnapshot(ctx);
  assert.deepEqual(after.media.slice(0, 3).map((x) => x.id), ['med-n-1', 'med-n-2', 'med-n-3']);
  assert.equal(after.activities[0].title, 'Importación multimedia (3 archivos)');
  assert.equal(after.activities[0].subtitle, 'Partituras');
  for (const v of [true, true, false]) {
    run(ctx, { type: 'media.setFavorite', payload: { id: 'med-n-2', favorite: v } });
    assert.equal(loadSnapshot(ctx).media.find((x) => x.id === 'med-n-2')!.favorite, v);
  }
  run(ctx, { type: 'media.delete', payload: { id: 'med-n-1' } });
  const again = run(ctx, { type: 'media.delete', payload: { id: 'med-n-1' } });
  assert.equal(again.replayed, true);
  after = loadSnapshot(ctx);
  assert.equal(after.media.some((x) => x.id === 'med-n-1'), false);
  ctx.db.close();
});

// ------------------------------------------------------------------ IA y sistema
test('aiMaterials.deleteMany: lista explícita; settings.setRole rechazado (etapa 3); notificaciones leídas; paquete explícito', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const ids = base.aiMaterials.slice(3).map((x) => x.id);
  run(ctx, { type: 'aiMaterials.deleteMany', payload: { ids } });
  assert.equal(loadSnapshot(ctx).aiMaterials.length, 3);
  // Etapa 3 (decisión B): el rol lo determina la sesión; el comando se rechaza y nada cambia
  assert.throws(() => run(ctx, { type: 'settings.setRole', payload: { role: 'estudiante' } }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  assert.equal(loadSnapshot(ctx).activeRole, 'docente');
  run(ctx, { type: 'notifications.markAllRead', payload: { ids: base.notifications.map((n) => n.id) } });
  assert.ok(loadSnapshot(ctx).notifications.every((n) => !n.unread));
  const p = base.offlinePacks[0];
  run(ctx, { type: 'offlinePacks.setDownloaded', payload: { id: p.id, downloaded: !p.downloaded, lastSynced: !p.downloaded ? 'Ahora mismo' : 'Sin descargar' } });
  assert.equal(loadSnapshot(ctx).offlinePacks[0].downloaded, !p.downloaded);
  ctx.db.close();
});

test('data.restore: sustitución atómica (borrado lógico + altas + orden) y reversión si hay una referencia rota', () => {
  const ctx = seeded();
  const base = loadSnapshot(ctx);
  const courses = [{ ...clone(base.courses[1]), title: 'Restaurado' }, clone(base.courses[0])];
  run(ctx, { type: 'data.restore', payload: { snapshot: { courses }, activityId: 'act-r1' } });
  let after = loadSnapshot(ctx);
  assert.deepEqual(after.courses.map((c) => c.id), courses.map((c) => c.id));
  assert.equal(after.courses[0].title, 'Restaurado');
  assert.equal(after.activities[0].title, 'Restauración de copia local');
  const before = loadSnapshot(ctx);
  assert.throws(
    () => run(ctx, { type: 'data.restore', payload: { snapshot: { lessons: [{ ...clone(base.lessons[0]), courseId: 'no-existe' }] }, activityId: 'act-r2' } }),
    (e: unknown) => toDbError(e).code === 'CONSTRAINT'
  );
  after = loadSnapshot(ctx);
  assert.deepEqual(after, before, 'nada aplicado');
  ctx.db.close();
});

// ------------------------------------------------------------------ Idempotencia tras reiniciar (todos los comandos)
test('las 25 operaciones con comando aceptadas: repetirlas tras REINICIAR no cambia nada ni duplica registros', () => {
  const ctx = seeded();
  const b: PersistedSnapshot = loadSnapshot(ctx);
  const sub = b.submissions.find((x) => x.status === 'Pendiente')!;
  const commands: DomainCommand[] = [
    { type: 'instruments.add', payload: { instrument: { ...clone(b.instruments[0]), id: 'i-x', code: 'INST-013' }, activityId: 'a-1' } },
    { type: 'instruments.update', payload: { instrument: { ...clone(b.instruments[1]), name: 'Tarka X' } } },
    { type: 'instruments.setArchived', payload: { id: b.instruments[2].id, archived: true } },
    { type: 'students.add', payload: { student: { ...clone(b.students[0]), id: 's-x', code: 'PML-2026-049' }, activityId: 'a-2' } },
    { type: 'students.update', payload: { student: { ...clone(b.students[1]), observations: 'x' } } },
    { type: 'courses.save', payload: { course: { ...clone(b.courses[0]), id: 'c-x', code: 'CUR-107' }, isNew: true, activityId: 'a-3' } },
    { type: 'courses.save', payload: { course: { ...clone(b.courses[1]), title: 'Y' }, isNew: false, activityId: null } },
    { type: 'lessons.save', payload: { lesson: { ...clone(b.lessons[0]), id: 'l-x' } } },
    { type: 'assessments.add', payload: { assessment: { ...clone(b.assessments[0]), id: 'e-x' }, activityId: 'a-4' } },
    { type: 'submissions.grade', payload: { submissionId: sub.id, rubric: { afinacion: 5, ritmo: 5, tecnica: 5, expresion: 5 }, feedback: 'ok', activityId: 'a-5' } },
    { type: 'culture.save', payload: { entry: { ...clone(b.culture[0]), id: 'cu-x', code: 'CUL-PUN-009' }, isNew: true, activityId: 'a-6' } },
    { type: 'media.addMany', payload: { items: [{ ...clone(b.media[0]), id: 'm-x' }], activityId: 'a-7' } },
    { type: 'media.update', payload: { item: { ...clone(b.media[1]), teacherNotes: 'n' } } },
    { type: 'media.setFavorite', payload: { id: b.media[2].id, favorite: true } },
    { type: 'media.delete', payload: { id: b.media[3].id } },
    { type: 'collections.add', payload: { collection: { ...clone(b.collections[0]), id: 'co-x' } } },
    { type: 'recordings.add', payload: { recording: { ...clone(b.recordings[0]), id: 'r-x', status: 'Enviada al docente' }, activityId: 'a-8' } },
    { type: 'recordings.send', payload: { id: b.recordings[1].id, activityId: 'a-9' } },
    { type: 'exercises.add', payload: { exercise: { ...clone(b.exercises[0]), id: 'x-x' }, activityId: 'a-10' } },
    { type: 'exercises.setStatus', payload: { id: b.exercises[1].id, status: 'Completado' } },
    { type: 'aiMaterials.save', payload: { material: { ...clone(b.aiMaterials[0]), id: 'ai-x' } } },
    { type: 'aiMaterials.delete', payload: { id: b.aiMaterials[1].id } },
    { type: 'aiMaterials.deleteMany', payload: { ids: [b.aiMaterials[2].id] } },
    { type: 'offlinePacks.setDownloaded', payload: { id: b.offlinePacks[0].id, downloaded: true, lastSynced: 'Ahora mismo' } },
    { type: 'notifications.markAllRead', payload: { ids: b.notifications.map((n) => n.id) } },
    { type: 'data.restore', payload: { snapshot: { courses: loadSnapshot(ctx).courses }, activityId: 'a-11' } },
  ];
  const types = new Set(commands.map((c) => c.type));
  assert.equal(types.size, 25, 'los 25 tipos de comando aceptados (settings.setRole se rechaza desde la etapa 3)');
  assert.throws(() => run(ctx, { type: 'settings.setRole', payload: { role: 'estudiante' } }), (e: unknown) => toDbError(e).code === 'FORBIDDEN');
  // Primera aplicación (secuencial; data.restore al final restaura el estado actual de cursos)
  commands.forEach((c, i) => {
    const cmd = c.type === 'data.restore' ? { ...c, payload: { ...c.payload, snapshot: { courses: loadSnapshot(ctx).courses } } } : c;
    commands[i] = cmd as DomainCommand;
    run(ctx, cmd as DomainCommand, `cmd-once-${i}`);
  });
  const once = loadSnapshot(ctx);
  const rowsOnce = ['instruments', 'students', 'courses', 'lessons', 'assessments', 'culture', 'media', 'collections', 'recordings', 'exercises', 'ai_materials', 'activities', 'notifications', 'submissions'].map(
    (t) => (ctx.db.prepare(`select count(*) n from ${t}`).get() as { n: number }).n
  );
  // Reinicio (sin memoria de comandos) y repetición de TODOS
  ctx.db.close();
  const ctx2 = createContext(openDatabase(ctx.paths.dbFile), ctx.paths, 'test');
  commands.forEach((c, i) => run(ctx2, c, `cmd-replay-${i}`));
  assert.deepEqual(loadSnapshot(ctx2), once, 'mismo estado tras repetir todo');
  const rowsTwice = ['instruments', 'students', 'courses', 'lessons', 'assessments', 'culture', 'media', 'collections', 'recordings', 'exercises', 'ai_materials', 'activities', 'notifications', 'submissions'].map(
    (t) => (ctx2.db.prepare(`select count(*) n from ${t}`).get() as { n: number }).n
  );
  assert.deepEqual(rowsTwice, rowsOnce, 'ninguna fila nueva (sin duplicados)');
  ctx2.db.close();
});
