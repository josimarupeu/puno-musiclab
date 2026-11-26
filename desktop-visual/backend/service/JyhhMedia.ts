import type { JyhhCommandHandler, JyhhHandlerOutput } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhEmptyOutput, jyhhInsertNew, jyhhMergeOutputs, jyhhReplaceExisting, jyhhSetFields, jyhhSoftDeleteMany } from './JyhhHelpers.ts';

export const jyhhAddMediaMany: JyhhCommandHandler<'media.addMany'> = (jyhhCtx, { items: jyhhItems, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhOutputs: JyhhHandlerOutput[] = [];
  for (const jyhhItem of [...jyhhItems].reverse()) jyhhOutputs.push(jyhhInsertNew(jyhhCtx, 'media', jyhhItem, jyhhNow, { at: 'start' }).output);
  const jyhhAnyNew = jyhhOutputs.some((jyhhO) => jyhhO.changed);
  if (!jyhhAnyNew) return jyhhMergeOutputs(...jyhhOutputs, { ...jyhhEmptyOutput(), touched: { activities: [jyhhActivityId] } });
  jyhhOutputs.push(
    jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: `Importación multimedia (${jyhhItems.length} archivos)`, subtitle: jyhhItems[0]?.category ?? 'Biblioteca local', icon: 'inventory' }, jyhhNow)
  );
  return jyhhMergeOutputs(...jyhhOutputs);
};

export const jyhhUpdateMedia: JyhhCommandHandler<'media.update'> = (jyhhCtx, { item: jyhhItem }, jyhhNow) => jyhhReplaceExisting(jyhhCtx, 'media', jyhhItem, jyhhNow);

export const jyhhDeleteMedia: JyhhCommandHandler<'media.delete'> = (jyhhCtx, { id: jyhhId }, jyhhNow) => jyhhSoftDeleteMany(jyhhCtx, 'media', [jyhhId], jyhhNow);

export const jyhhSetMediaFavorite: JyhhCommandHandler<'media.setFavorite'> = (jyhhCtx, { id: jyhhId, favorite: jyhhFavorite }, jyhhNow) =>
  jyhhSetFields(jyhhCtx, 'media', jyhhId, { favorite: jyhhFavorite }, jyhhNow);

export const jyhhAddCollection: JyhhCommandHandler<'collections.add'> = (jyhhCtx, { collection: jyhhCollection }, jyhhNow) =>
  jyhhInsertNew(jyhhCtx, 'collections', jyhhCollection, jyhhNow, { at: 'start' }).output;
