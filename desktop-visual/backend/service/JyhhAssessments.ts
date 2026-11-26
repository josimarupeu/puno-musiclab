import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhStableStringify } from '../../frontend/shared/JyhhStableStringify.ts';
import { jyhhActivity, jyhhEmptyOutput, jyhhInsertNew, jyhhMergeOutputs } from './JyhhHelpers.ts';

export const jyhhAddAssessment: JyhhCommandHandler<'assessments.add'> = (jyhhCtx, { assessment: jyhhAssessment, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'assessments', jyhhAssessment, jyhhNow, { at: 'start' });
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  return jyhhMergeOutputs(
    jyhhAdded.output,
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Nueva evaluación: ${jyhhAssessment.title}`, subtitle: `${jyhhAssessment.course} · ${jyhhAssessment.type}`, icon: 'course' }, jyhhNow)
  );
};

export const jyhhGradeSubmission: JyhhCommandHandler<'submissions.grade'> = (jyhhCtx, { submissionId: jyhhSubmissionId, rubric: jyhhRubric, feedback: jyhhFeedback, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhCurrent = jyhhCtx.repos.submissions.getById(jyhhSubmissionId);
  if (!jyhhCurrent || jyhhCurrent.deleted) return jyhhEmptyOutput();
  const jyhhSub = jyhhCurrent.entity;
  const jyhhWasPending = jyhhSub.status === 'Pendiente';
  const jyhhTotal = jyhhRubric.afinacion + jyhhRubric.ritmo + jyhhRubric.tecnica + jyhhRubric.expresion;
  const jyhhOutputs = [];

  const jyhhGraded = { ...jyhhSub, rubric: jyhhRubric, feedback: jyhhFeedback, status: 'Calificada' as const };
  const jyhhChangedSub = jyhhStableStringify(jyhhGraded) !== jyhhStableStringify(jyhhSub);
  if (jyhhChangedSub) jyhhCtx.repos.submissions.upsert(jyhhGraded, jyhhNow);
  jyhhOutputs.push({ ...jyhhEmptyOutput(), changed: jyhhChangedSub, touched: { submissions: [jyhhSubmissionId] } });

  if (jyhhWasPending) {
    const jyhhA = jyhhCtx.repos.assessments.getById(jyhhSub.assessmentId);
    if (jyhhA && !jyhhA.deleted) {
      const jyhhPendingCount = Math.max(0, jyhhA.entity.pendingCount - 1);
      jyhhCtx.repos.assessments.upsert({ ...jyhhA.entity, pendingCount: jyhhPendingCount, status: jyhhPendingCount === 0 ? 'Calificada' : jyhhA.entity.status }, jyhhNow);
      jyhhOutputs.push({ ...jyhhEmptyOutput(), changed: true, touched: { assessments: [jyhhA.entity.id] } });
    }
  }
  jyhhOutputs.push(
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Práctica calificada: ${jyhhSub.studentName}`, subtitle: `${jyhhSub.assessmentTitle} · ${jyhhTotal.toFixed(1)}/20`, icon: 'check' }, jyhhNow)
  );
  return jyhhMergeOutputs(...jyhhOutputs);
};
