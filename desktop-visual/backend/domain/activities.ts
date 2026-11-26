// Puno MusicLab · Autor: JYHH · 2026
import type { ActivityItem } from '../../frontend/types/musiclab.ts';
import type { DbContext } from '../services/context.ts';
import { DomainConflict } from './errors.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';

/** Igual que pushActivity del store: la nueva actividad va primero y la lista se limita a 8. */
export const MAX_ACTIVITIES = 8;

export interface ActivityOutcome {
  activityId: string;
  /** Actividades que salen de la lista (borrado lógico). */
  trimmed: string[];
  changed: boolean;
}

/**
 * Registra una actividad dentro de la transacción del comando que la produce.
 * Idempotente: si ya existe con el mismo contenido no hace nada; si existe distinta es un conflicto.
 */
export function pushActivity(
  ctx: DbContext,
  activity: Omit<ActivityItem, 'timeAgo'> & { timeAgo?: string },
  now: string
): ActivityOutcome {
  const full: ActivityItem = { timeAgo: 'Ahora', ...activity } as ActivityItem; // D5: texto 'Ahora' conservado
  const existing = ctx.repos.activities.getById(full.id);
  if (existing && !existing.deleted) {
    if (stableStringify(existing.entity) === stableStringify(full)) return { activityId: full.id, trimmed: [], changed: false };
    throw new DomainConflict('activities', full.id, 'ya existe una actividad distinta con ese id');
  }
  if (existing && existing.deleted) {
    // Ya se registró y quedó fuera de la lista: repetir el comando no la vuelve a añadir
    return { activityId: full.id, trimmed: [], changed: false };
  }
  ctx.repos.activities.upsertAtStart(full, now);
  const trimmed = ctx.repos.activities.activeIds().slice(MAX_ACTIVITIES);
  for (const id of trimmed) ctx.repos.activities.softDelete(id, now);
  return { activityId: full.id, trimmed, changed: true };
}
