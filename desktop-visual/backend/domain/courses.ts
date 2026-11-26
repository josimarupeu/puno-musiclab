// Puno MusicLab · Autor: JYHH · 2026
// 2.4 — Cursos y lecciones.
import type { Course } from '../../frontend/types/musiclab.ts';
import type { CommandHandler } from './commandBus.ts';
import { activity, emptyOutput, insertNew, mergeOutputs, replaceExisting } from './helpers.ts';
import { nextUniqueCode } from './codes.ts';

/**
 * courses.save — alta: al principio, código CUR-{101+n} ÚNICO, actividad «Curso creado»;
 * modificación: combina con lo existente (como el store) y conserva el código.
 */
export const saveCourse: CommandHandler<'courses.save'> = (ctx, { course, isNew, activityId }, now) => {
  if (!isNew) return replaceExisting(ctx, 'courses', course, now, ['code']);
  const existing = ctx.repos.courses.getById(course.id);
  let entity: Course = course;
  const notices: string[] = [];
  if (!existing) {
    const n = ctx.repos.courses.countActive();
    const code = nextUniqueCode(ctx.db, 'courses', (k) => `CUR-${k}`, 101 + n);
    if (code !== course.code) notices.push(`El código del curso se ajustó a ${code} para evitar duplicados.`);
    entity = { ...course, code };
  }
  const added = insertNew(ctx, 'courses', entity, now, { at: 'start', serverFields: ['code'] });
  if (!activityId) return { ...added.output, notices };
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  return mergeOutputs(
    { ...added.output, notices },
    activity(ctx, { id: activityId, title: `Curso creado: ${entity.title}`, subtitle: `${entity.instrument} · ${entity.level}`, icon: 'course' }, now)
  );
};

/** lessons.save — si existe se reemplaza; si no, se añade AL FINAL (como el store). */
export const saveLesson: CommandHandler<'lessons.save'> = (ctx, { lesson }, now) => {
  const existing = ctx.repos.lessons.getById(lesson.id);
  if (existing && !existing.deleted) return replaceExisting(ctx, 'lessons', lesson, now);
  if (existing && existing.deleted) return emptyOutput();
  return insertNew(ctx, 'lessons', lesson, now, { at: 'end' }).output;
};
