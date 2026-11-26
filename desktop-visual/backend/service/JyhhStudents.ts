import type { JyhhStudent } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhInsertNew, jyhhMergeOutputs, jyhhReplaceExisting } from './JyhhHelpers.ts';
import { jyhhNextUniqueCode, jyhhPad3 } from './JyhhCodes.ts';
import { jyhhChangedSensitiveFields, jyhhProtectSensitive } from '../seguridad/JyhhAuthorization.ts';
import { jyhhCan } from '../seguridad/JyhhActor.ts';

function jyhhGuardSensitive(jyhhCtx: Parameters<JyhhCommandHandler<'students.add'>>[0], jyhhS: JyhhStudent): { student: JyhhStudent; ignored: string[] } {
  if (!jyhhCtx.actor || jyhhCtx.actor.kind !== 'user' || jyhhCan(jyhhCtx.actor, 'students.editSensitive')) return { student: jyhhS, ignored: [] };
  return { student: jyhhProtectSensitive(jyhhCtx, jyhhS), ignored: jyhhChangedSensitiveFields(jyhhCtx, jyhhS) };
}

export const jyhhAddStudent: JyhhCommandHandler<'students.add'> = (jyhhCtx, { student: jyhhIncoming, activityId: jyhhActivityId }, jyhhNow) => {
  const { student: jyhhStudent } = jyhhGuardSensitive(jyhhCtx, jyhhIncoming);
  const jyhhExisting = jyhhCtx.repos.students.getById(jyhhStudent.id);
  let jyhhEntity: JyhhStudent = jyhhStudent;
  const jyhhNotices: string[] = [];
  if (!jyhhExisting) {
    const jyhhN = jyhhCtx.repos.students.countActive();
    const jyhhCode = jyhhNextUniqueCode(jyhhCtx.db, 'students', (jyhhK) => `PML-2026-${jyhhPad3(jyhhK)}`, 14 + jyhhN * 7, 7);
    if (jyhhCode !== jyhhStudent.code) jyhhNotices.push(`El código del estudiante se ajustó a ${jyhhCode} para evitar duplicados.`);
    jyhhEntity = { ...jyhhStudent, code: jyhhCode };
  }
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'students', jyhhEntity, jyhhNow, { at: 'start', serverFields: ['code'] });
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  return jyhhMergeOutputs(
    { ...jyhhAdded.output, notices: jyhhNotices },
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Estudiante matriculado: ${jyhhEntity.name}`, subtitle: `${jyhhEntity.course} · ${jyhhEntity.group}`, icon: 'check' }, jyhhNow)
  );
};

export const jyhhUpdateStudent: JyhhCommandHandler<'students.update'> = (jyhhCtx, { student: jyhhIncoming }, jyhhNow) => {
  const { student: jyhhStudent, ignored: jyhhIgnored } = jyhhGuardSensitive(jyhhCtx, jyhhIncoming);
  const jyhhOut = jyhhReplaceExisting(jyhhCtx, 'students', jyhhStudent, jyhhNow, ['code']);
  return jyhhIgnored.length ? { ...jyhhOut, audit: { camposSensiblesIgnorados: jyhhIgnored } } : jyhhOut;
};
