import type { JyhhActivityItem } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { JyhhDomainConflict } from '../exception/JyhhErrors.ts';
import { jyhhStableStringify } from '../../frontend/shared/JyhhStableStringify.ts';

export const JYHH_MAX_ACTIVITIES = 8;

export interface JyhhActivityOutcome {
  activityId: string;
  trimmed: string[];
  changed: boolean;
}

export function jyhhPushActivity(
  jyhhCtx: JyhhDbContext,
  jyhhActivity: Omit<JyhhActivityItem, 'timeAgo'> & { timeAgo?: string },
  jyhhNow: string
): JyhhActivityOutcome {
  const jyhhFull: JyhhActivityItem = { timeAgo: 'Ahora', ...jyhhActivity } as JyhhActivityItem;
  const jyhhExisting = jyhhCtx.repos.activities.getById(jyhhFull.id);
  if (jyhhExisting && !jyhhExisting.deleted) {
    if (jyhhStableStringify(jyhhExisting.entity) === jyhhStableStringify(jyhhFull)) return { activityId: jyhhFull.id, trimmed: [], changed: false };
    throw new JyhhDomainConflict('activities', jyhhFull.id, 'ya existe una actividad distinta con ese id');
  }
  if (jyhhExisting && jyhhExisting.deleted) {
    return { activityId: jyhhFull.id, trimmed: [], changed: false };
  }
  jyhhCtx.repos.activities.upsertAtStart(jyhhFull, jyhhNow);
  const jyhhTrimmed = jyhhCtx.repos.activities.activeIds().slice(JYHH_MAX_ACTIVITIES);
  for (const jyhhId of jyhhTrimmed) jyhhCtx.repos.activities.softDelete(jyhhId, jyhhNow);
  return { activityId: jyhhFull.id, trimmed: jyhhTrimmed, changed: true };
}
