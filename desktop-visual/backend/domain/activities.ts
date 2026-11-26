import type { ActivityItem } from '../../frontend/types/musiclab.ts';
import type { DbContext } from '../services/context.ts';
import { DomainConflict } from './errors.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';

export const MAX_ACTIVITIES = 8;

export interface ActivityOutcome {
  activityId: string;
  trimmed: string[];
  changed: boolean;
}

export function pushActivity(
  ctx: DbContext,
  activity: Omit<ActivityItem, 'timeAgo'> & { timeAgo?: string },
  now: string
): ActivityOutcome {
  const full: ActivityItem = { timeAgo: 'Ahora', ...activity } as ActivityItem;
  const existing = ctx.repos.activities.getById(full.id);
  if (existing && !existing.deleted) {
    if (stableStringify(existing.entity) === stableStringify(full)) return { activityId: full.id, trimmed: [], changed: false };
    throw new DomainConflict('activities', full.id, 'ya existe una actividad distinta con ese id');
  }
  if (existing && existing.deleted) {
    return { activityId: full.id, trimmed: [], changed: false };
  }
  ctx.repos.activities.upsertAtStart(full, now);
  const trimmed = ctx.repos.activities.activeIds().slice(MAX_ACTIVITIES);
  for (const id of trimmed) ctx.repos.activities.softDelete(id, now);
  return { activityId: full.id, trimmed, changed: true };
}
