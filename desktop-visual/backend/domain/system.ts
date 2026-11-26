// Puno MusicLab · Autor: JYHH · 2026
// 2.9 — Asistente IA, paquetes offline, notificaciones, rol y restauración desde archivo.
import type { CollectionName } from '../../frontend/shared/ipc.ts';
import type { RestoreSnapshot } from '../../frontend/shared/commands.ts';
import type { CommandHandler, HandlerOutput } from './commandBus.ts';
import { activity, emptyOutput, insertNew, mergeOutputs, setFields, softDeleteMany } from './helpers.ts';
import { ACTIVE_ROLE_KEY } from '../services/snapshotService.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';
import { assertLinksPreserved } from '../security/authorization.ts';

/** aiMaterials.save — al principio; la fecha visible la fija el renderer ('24 Nov 2026', decisión D5). */
export const saveAiMaterial: CommandHandler<'aiMaterials.save'> = (ctx, { material }, now) =>
  insertNew(ctx, 'aiMaterials', material, now, { at: 'start' }).output;

export const deleteAiMaterial: CommandHandler<'aiMaterials.delete'> = (ctx, { id }, now) => softDeleteMany(ctx, 'aiMaterials', [id], now);

/** aiMaterials.deleteMany — lista explícita de ids (sustituye a "conservar los 3 primeros"). */
export const deleteAiMaterials: CommandHandler<'aiMaterials.deleteMany'> = (ctx, { ids }, now) => softDeleteMany(ctx, 'aiMaterials', ids, now);

/** offlinePacks.setDownloaded — valores explícitos (sustituye al toggle). */
export const setOfflinePackDownloaded: CommandHandler<'offlinePacks.setDownloaded'> = (ctx, { id, downloaded, lastSynced }, now) =>
  setFields(ctx, 'offlinePacks', id, { downloaded, lastSynced }, now);

/** notifications.markAllRead — las notificaciones indicadas pasan a leídas (idempotente). */
export const markNotificationsRead: CommandHandler<'notifications.markAllRead'> = (ctx, { ids }, now) =>
  mergeOutputs(emptyOutput(), ...ids.map((id) => setFields(ctx, 'notifications', id, { unread: false }, now)));

/** settings.setRole — rol activo de la vista (valor explícito). */
export const setRole: CommandHandler<'settings.setRole'> = (ctx, { role }, now) => {
  const current = ctx.system.setting<string>(ACTIVE_ROLE_KEY);
  if (current === role) return { ...emptyOutput(), settings: { activeRole: role } };
  ctx.system.putSetting(ACTIVE_ROLE_KEY, role, now);
  return { ...emptyOutput(), changed: true, settings: { activeRole: role } };
};

const RESTORE_ORDER: Array<keyof RestoreSnapshot & CollectionName> = ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'];

/**
 * data.restore — sustituye, en UNA transacción, cada colección presente en el archivo (igual que el store):
 * lo que ya no está pasa a borrado lógico, lo del archivo se inserta o reactiva, y el orden queda como en el archivo.
 * Actividad «Restauración de copia local». Si algo no es válido, se revierte todo.
 */
export const restoreData: CommandHandler<'data.restore'> = (ctx, { snapshot, activityId }, now) => {
  const outputs: HandlerOutput[] = [];
  let changed = false;
  // 1) Borrados lógicos primero (liberan códigos únicos)
  for (const c of RESTORE_ORDER) {
    const list = snapshot[c] as Array<{ id: string }> | undefined;
    if (!list) continue;
    const keep = new Set(list.map((x) => x.id));
    const drop = ctx.repos[c].activeIds().filter((id) => !keep.has(id));
    // Etapa 3: una restauración no puede dejar cuentas de estudiante apuntando a fichas eliminadas
    if (c === 'students') assertLinksPreserved(ctx, drop);
    outputs.push(softDeleteMany(ctx, c, drop, now));
  }
  // 2) Altas, cambios y reactivaciones, con la posición del archivo
  for (const c of RESTORE_ORDER) {
    const list = snapshot[c] as Array<{ id: string }> | undefined;
    if (!list) continue;
    const r = ctx.repos[c] as unknown as {
      getById(id: string): { entity: unknown; deleted: boolean } | null;
      upsert(e: unknown, now: string, position?: number): number;
      setOrder(ids: string[]): number;
    };
    const touched: string[] = [];
    list.forEach((item, index) => {
      const existing = r.getById(item.id);
      if (!existing || existing.deleted || stableStringify(existing.entity) !== stableStringify(item)) {
        r.upsert(item, now, index);
        changed = true;
      }
      touched.push(item.id);
    });
    if (r.setOrder(list.map((x) => x.id)) > 0) changed = true;
    outputs.push({ ...emptyOutput(), changed, touched: { [c]: touched }, orderChanged: [c] });
  }
  outputs.push(activity(ctx, { id: activityId, title: 'Restauración de copia local', subtitle: 'Base de datos verificada', icon: 'check' }, now));
  return mergeOutputs(...outputs);
};
