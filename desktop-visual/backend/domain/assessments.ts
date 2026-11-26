// Puno MusicLab · Autor: JYHH · 2026
// 2.5 — Evaluaciones.
import type { CommandHandler } from './commandBus.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';
import { activity, emptyOutput, insertNew, mergeOutputs } from './helpers.ts';

export const addAssessment: CommandHandler<'assessments.add'> = (ctx, { assessment, activityId }, now) => {
  const added = insertNew(ctx, 'assessments', assessment, now, { at: 'start' });
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  return mergeOutputs(
    added.output,
    activity(ctx, { id: activityId, title: `Nueva evaluación: ${assessment.title}`, subtitle: `${assessment.course} · ${assessment.type}`, icon: 'course' }, now)
  );
};

/**
 * submissions.grade — transaccional (misma regla que el store):
 * entrega → rúbrica, comentario y «Calificada»; si ESTABA pendiente, la evaluación descuenta un pendiente
 * (y pasa a «Calificada» al llegar a 0); actividad «Práctica calificada». Repetirlo no vuelve a descontar.
 */
export const gradeSubmission: CommandHandler<'submissions.grade'> = (ctx, { submissionId, rubric, feedback, activityId }, now) => {
  const current = ctx.repos.submissions.getById(submissionId);
  if (!current || current.deleted) return emptyOutput(); // el store tampoco hace nada
  const sub = current.entity;
  const wasPending = sub.status === 'Pendiente';
  const total = rubric.afinacion + rubric.ritmo + rubric.tecnica + rubric.expresion;
  const outputs = [];

  const graded = { ...sub, rubric, feedback, status: 'Calificada' as const };
  const changedSub = stableStringify(graded) !== stableStringify(sub);
  if (changedSub) ctx.repos.submissions.upsert(graded, now);
  outputs.push({ ...emptyOutput(), changed: changedSub, touched: { submissions: [submissionId] } });

  if (wasPending) {
    const a = ctx.repos.assessments.getById(sub.assessmentId);
    if (a && !a.deleted) {
      const pendingCount = Math.max(0, a.entity.pendingCount - 1);
      ctx.repos.assessments.upsert({ ...a.entity, pendingCount, status: pendingCount === 0 ? 'Calificada' : a.entity.status }, now);
      outputs.push({ ...emptyOutput(), changed: true, touched: { assessments: [a.entity.id] } });
    }
  }
  outputs.push(
    activity(ctx, { id: activityId, title: `Práctica calificada: ${sub.studentName}`, subtitle: `${sub.assessmentTitle} · ${total.toFixed(1)}/20`, icon: 'check' }, now)
  );
  return mergeOutputs(...outputs);
};
