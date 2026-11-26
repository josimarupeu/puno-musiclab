import type { JyhhCourse } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhEmptyOutput, jyhhInsertNew, jyhhMergeOutputs, jyhhReplaceExisting } from './JyhhHelpers.ts';
import { jyhhNextUniqueCode } from './JyhhCodes.ts';

export const jyhhSaveCourse: JyhhCommandHandler<'courses.save'> = (jyhhCtx, { course: jyhhCourse, isNew: jyhhIsNew, activityId: jyhhActivityId }, jyhhNow) => {
  if (!jyhhIsNew) return jyhhReplaceExisting(jyhhCtx, 'courses', jyhhCourse, jyhhNow, ['code']);
  const jyhhExisting = jyhhCtx.repos.courses.getById(jyhhCourse.id);
  let jyhhEntity: JyhhCourse = jyhhCourse;
  const jyhhNotices: string[] = [];
  if (!jyhhExisting) {
    const jyhhN = jyhhCtx.repos.courses.countActive();
    const jyhhCode = jyhhNextUniqueCode(jyhhCtx.db, 'courses', (jyhhK) => `CUR-${jyhhK}`, 101 + jyhhN);
    if (jyhhCode !== jyhhCourse.code) jyhhNotices.push(`El código del curso se ajustó a ${jyhhCode} para evitar duplicados.`);
    jyhhEntity = { ...jyhhCourse, code: jyhhCode };
  }
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'courses', jyhhEntity, jyhhNow, { at: 'start', serverFields: ['code'] });
  if (!jyhhActivityId) return { ...jyhhAdded.output, notices: jyhhNotices };
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  return jyhhMergeOutputs(
    { ...jyhhAdded.output, notices: jyhhNotices },
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Curso creado: ${jyhhEntity.title}`, subtitle: `${jyhhEntity.instrument} · ${jyhhEntity.level}`, icon: 'course' }, jyhhNow)
  );
};

export const jyhhSaveLesson: JyhhCommandHandler<'lessons.save'> = (jyhhCtx, { lesson: jyhhLesson }, jyhhNow) => {
  const jyhhExisting = jyhhCtx.repos.lessons.getById(jyhhLesson.id);
  if (jyhhExisting && !jyhhExisting.deleted) return jyhhReplaceExisting(jyhhCtx, 'lessons', jyhhLesson, jyhhNow);
  if (jyhhExisting && jyhhExisting.deleted) return jyhhEmptyOutput();
  return jyhhInsertNew(jyhhCtx, 'lessons', jyhhLesson, jyhhNow, { at: 'end' }).output;
};
