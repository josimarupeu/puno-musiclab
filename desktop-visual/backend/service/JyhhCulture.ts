import type { JyhhCulturalEntry } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhInsertNew, jyhhMergeOutputs, jyhhReplaceExisting } from './JyhhHelpers.ts';
import { jyhhNextUniqueCode, jyhhPad3 } from './JyhhCodes.ts';

export const jyhhSaveCulture: JyhhCommandHandler<'culture.save'> = (jyhhCtx, { entry: jyhhEntry, isNew: jyhhIsNew, activityId: jyhhActivityId }, jyhhNow) => {
  if (!jyhhIsNew) return jyhhReplaceExisting(jyhhCtx, 'culture', jyhhEntry, jyhhNow, ['code']);
  const jyhhExisting = jyhhCtx.repos.culture.getById(jyhhEntry.id);
  let jyhhCreated: JyhhCulturalEntry = jyhhEntry;
  const jyhhNotices: string[] = [];
  if (!jyhhExisting) {
    const jyhhTaken = (jyhhCode: string) => Boolean(jyhhCtx.db.prepare('SELECT 1 FROM culture WHERE code = ? AND deleted_at IS NULL').get(jyhhCode));
    let jyhhCode = jyhhEntry.code;
    if (!jyhhCode || jyhhTaken(jyhhCode)) {
      jyhhCode = jyhhNextUniqueCode(jyhhCtx.db, 'culture', (jyhhK) => `CUL-PUN-${jyhhPad3(jyhhK)}`, jyhhCtx.repos.culture.countActive() + 1);
    }
    if (jyhhCode !== jyhhEntry.code) jyhhNotices.push(`El código de la ficha cultural se ajustó a ${jyhhCode} para evitar duplicados.`);
    jyhhCreated = { ...jyhhEntry, code: jyhhCode };
  }
  const jyhhAdded = jyhhInsertNew(jyhhCtx, 'culture', jyhhCreated, jyhhNow, { at: 'start', serverFields: ['code'] });
  if (!jyhhActivityId) return { ...jyhhAdded.output, notices: jyhhNotices };
  if (jyhhAdded.replay) return { ...jyhhAdded.output, touched: { ...jyhhAdded.output.touched, activities: [jyhhActivityId] } };
  return jyhhMergeOutputs(
    { ...jyhhAdded.output, notices: jyhhNotices },
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Contenido cultural: ${jyhhCreated.title}`, subtitle: `${jyhhCreated.province} · ${jyhhCreated.status ?? 'Publicado'}`, icon: 'course' }, jyhhNow)
  );
};
