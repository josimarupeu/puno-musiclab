// Puno MusicLab · Autor: JYHH · 2026
// 2.7 — Multimedia y colecciones. (Los archivos siguen sin copiarse: etapa 4.)
import type { CommandHandler, HandlerOutput } from './commandBus.ts';
import { activity, emptyOutput, insertNew, mergeOutputs, replaceExisting, setFields, softDeleteMany } from './helpers.ts';

/** media.addMany — los nuevos van al principio EN EL MISMO ORDEN; una sola actividad «Importación multimedia». */
export const addMediaMany: CommandHandler<'media.addMany'> = (ctx, { items, activityId }, now) => {
  const outputs: HandlerOutput[] = [];
  // Se insertan del último al primero al principio, para que queden en el orden recibido
  for (const item of [...items].reverse()) outputs.push(insertNew(ctx, 'media', item, now, { at: 'start' }).output);
  const anyNew = outputs.some((o) => o.changed);
  if (!anyNew) return mergeOutputs(...outputs, { ...emptyOutput(), touched: { activities: [activityId] } });
  outputs.push(
    activity(ctx, { id: activityId, title: `Importación multimedia (${items.length} archivos)`, subtitle: items[0]?.category ?? 'Biblioteca local', icon: 'inventory' }, now)
  );
  return mergeOutputs(...outputs);
};

export const updateMedia: CommandHandler<'media.update'> = (ctx, { item }, now) => replaceExisting(ctx, 'media', item, now);

/** media.delete — borrado lógico (repetirlo no cambia nada). */
export const deleteMedia: CommandHandler<'media.delete'> = (ctx, { id }, now) => softDeleteMany(ctx, 'media', [id], now);

/** media.setFavorite — valor explícito (sustituye al toggle). */
export const setMediaFavorite: CommandHandler<'media.setFavorite'> = (ctx, { id, favorite }, now) =>
  setFields(ctx, 'media', id, { favorite }, now);

export const addCollection: CommandHandler<'collections.add'> = (ctx, { collection }, now) =>
  insertNew(ctx, 'collections', collection, now, { at: 'start' }).output;
