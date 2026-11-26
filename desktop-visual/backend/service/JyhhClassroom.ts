import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhEmptyOutput, jyhhInsertNew, jyhhMergeOutputs, jyhhSetFields } from './JyhhHelpers.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';

export const jyhhAddRecording: JyhhCommandHandler<'recordings.add'> = (jyhhCtx, { recording: jyhhRecording, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'recordings', jyhhRecording, jyhhNow, { at: 'start' });
  if (!jyhhAdded.replay && jyhhCtx.actor?.kind === 'user' && jyhhGetSchemaVersion(jyhhCtx.db) >= 2) {
    jyhhCtx.db.prepare('UPDATE recordings SET owner_user_id = ? WHERE id = ? AND owner_user_id IS NULL').run(jyhhCtx.actor.userId, jyhhRecording.id);
  }
  if (!jyhhActivityId) return jyhhAdded.output;
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  const jyhhWho = jyhhCtx.actor?.kind === 'user' ? jyhhCtx.actor.displayName : 'Lucía Condori';
  return jyhhMergeOutputs(jyhhAdded.output, jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `${jyhhWho} envió grabación`, subtitle: jyhhRecording.title, icon: 'mic' }, jyhhNow));
};

export const jyhhSendRecording: JyhhCommandHandler<'recordings.send'> = (jyhhCtx, { id: jyhhId, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhCurrent = jyhhCtx.repos.recordings.getById(jyhhId);
  if (!jyhhCurrent || jyhhCurrent.deleted) return jyhhEmptyOutput();
  return jyhhMergeOutputs(
    jyhhSetFields(jyhhCtx, 'recordings', jyhhId, { status: 'Enviada al docente' }, jyhhNow),
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: 'Grabación enviada al docente', subtitle: jyhhCurrent.entity.title, icon: 'mic' }, jyhhNow)
  );
};

export const jyhhAddExercise: JyhhCommandHandler<'exercises.add'> = (jyhhCtx, { exercise: jyhhExercise, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'exercises', jyhhExercise, jyhhNow, { at: 'start' });
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  return jyhhMergeOutputs(
    jyhhAdded.output,
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Ejercicio añadido: ${jyhhExercise.title}`, subtitle: `${jyhhExercise.instrument} · ${jyhhExercise.level}`, icon: 'course' }, jyhhNow)
  );
};

export const jyhhSetExerciseStatus: JyhhCommandHandler<'exercises.setStatus'> = (jyhhCtx, { id: jyhhId, status: jyhhStatus }, jyhhNow) =>
  jyhhSetFields(jyhhCtx, 'exercises', jyhhId, { status: jyhhStatus }, jyhhNow);
