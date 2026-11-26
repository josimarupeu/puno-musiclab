import type { CommandHandler, HandlerOutput } from './commandBus.ts';
import { activity, emptyOutput, insertNew, mergeOutputs, replaceExisting, setFields, softDeleteMany } from './helpers.ts';

export const addMediaMany: CommandHandler<'media.addMany'> = (ctx, { items, activityId }, now) => {
  const outputs: HandlerOutput[] = [];
  for (const item of [...items].reverse()) outputs.push(insertNew(ctx, 'media', item, now, { at: 'start' }).output);
  const anyNew = outputs.some((o) => o.changed);
  if (!anyNew) return mergeOutputs(...outputs, { ...emptyOutput(), touched: { activities: [activityId] } });
  outputs.push(
    activity(ctx, { id: activityId, title: `Importación multimedia (${items.length} archivos)`, subtitle: items[0]?.category ?? 'Biblioteca local', icon: 'inventory' }, now)
  );
  return mergeOutputs(...outputs);
};

export const updateMedia: CommandHandler<'media.update'> = (ctx, { item }, now) => replaceExisting(ctx, 'media', item, now);

export const deleteMedia: CommandHandler<'media.delete'> = (ctx, { id }, now) => softDeleteMany(ctx, 'media', [id], now);

export const setMediaFavorite: CommandHandler<'media.setFavorite'> = (ctx, { id, favorite }, now) =>
  setFields(ctx, 'media', id, { favorite }, now);

export const addCollection: CommandHandler<'collections.add'> = (ctx, { collection }, now) =>
  insertNew(ctx, 'collections', collection, now, { at: 'start' }).output;
