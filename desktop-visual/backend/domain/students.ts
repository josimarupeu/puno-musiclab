// Puno MusicLab · Autor: JYHH · 2026
// 2.3 — Estudiantes. Misma regla que el store: al principio, código PML-2026-{14 + 7n} (D4, año conservado),
// actividad «Estudiante matriculado». Mejora: código ÚNICO (si está ocupado se avanza de 7 en 7) e inmutable.
import type { Student } from '../../frontend/types/musiclab.ts';
import type { CommandHandler } from './commandBus.ts';
import { activity, insertNew, mergeOutputs, replaceExisting } from './helpers.ts';
import { nextUniqueCode, pad3 } from './codes.ts';
import { changedSensitiveFields, protectSensitive } from '../security/authorization.ts';
import { can } from '../security/actor.ts';

/** Etapa 3 (decisión 6): sin students.editSensitive, DNI/dirección/teléfono/correo/edad no se modifican. */
function guardSensitive(ctx: Parameters<CommandHandler<'students.add'>>[0], s: Student): { student: Student; ignored: string[] } {
  if (!ctx.actor || ctx.actor.kind !== 'user' || can(ctx.actor, 'students.editSensitive')) return { student: s, ignored: [] };
  return { student: protectSensitive(ctx, s), ignored: changedSensitiveFields(ctx, s) };
}

export const addStudent: CommandHandler<'students.add'> = (ctx, { student: incoming, activityId }, now) => {
  const { student } = guardSensitive(ctx, incoming);
  const existing = ctx.repos.students.getById(student.id);
  let entity: Student = student;
  const notices: string[] = [];
  if (!existing) {
    const n = ctx.repos.students.countActive();
    const code = nextUniqueCode(ctx.db, 'students', (k) => `PML-2026-${pad3(k)}`, 14 + n * 7, 7);
    if (code !== student.code) notices.push(`El código del estudiante se ajustó a ${code} para evitar duplicados.`);
    entity = { ...student, code };
  }
  const added = insertNew(ctx, 'students', entity, now, { at: 'start', serverFields: ['code'] });
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  return mergeOutputs(
    { ...added.output, notices },
    activity(ctx, { id: activityId, title: `Estudiante matriculado: ${entity.name}`, subtitle: `${entity.course} · ${entity.group}`, icon: 'check' }, now)
  );
};

export const updateStudent: CommandHandler<'students.update'> = (ctx, { student: incoming }, now) => {
  const { student, ignored } = guardSensitive(ctx, incoming);
  const out = replaceExisting(ctx, 'students', student, now, ['code']);
  return ignored.length ? { ...out, audit: { camposSensiblesIgnorados: ignored } } : out;
};
