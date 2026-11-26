import { JYHH_COLLECTIONS, type JyhhCollectionName, type JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { JYHH_ACTIVE_ROLE_KEY, jyhhIsDataEmpty } from '../service/JyhhSnapshotService.ts';

export const JYHH_META_INITIALIZED = 'data_initialized';
export const JYHH_META_INITIALIZED_AT = 'data_initialized_at';

export function jyhhInsertSnapshot(jyhhCtx: JyhhDbContext, jyhhSnapshot: JyhhPersistedSnapshot, jyhhNow: string): Record<JyhhCollectionName, number> {
  const jyhhCounts = {} as Record<JyhhCollectionName, number>;
  for (const jyhhC of JYHH_COLLECTIONS) {
    const jyhhItems = (jyhhSnapshot as unknown as Record<JyhhCollectionName, unknown[]>)[jyhhC];
    jyhhItems.forEach((jyhhItem, jyhhIndex) => {
      (jyhhCtx.repos[jyhhC] as { upsert(e: unknown, now: string, position?: number): number }).upsert(jyhhItem, jyhhNow, jyhhIndex);
    });
    jyhhCounts[jyhhC] = jyhhItems.length;
  }
  jyhhCtx.system.putSetting(JYHH_ACTIVE_ROLE_KEY, jyhhSnapshot.activeRole, jyhhNow);
  return jyhhCounts;
}

export function jyhhSeedDemoIfEmpty(jyhhCtx: JyhhDbContext): { seeded: boolean; counts?: Record<JyhhCollectionName, number> } {
  if (jyhhCtx.system.meta(JYHH_META_INITIALIZED) || !jyhhIsDataEmpty(jyhhCtx)) return { seeded: false };
  const jyhhNow = jyhhCtx.now();
  let jyhhCounts: Record<JyhhCollectionName, number> | undefined;
  jyhhCtx.db.transaction(() => {
    jyhhCounts = jyhhInsertSnapshot(jyhhCtx, jyhhInitialSnapshot(), jyhhNow);
    jyhhCtx.system.putMeta(JYHH_META_INITIALIZED, 'demo-seed', jyhhNow);
    jyhhCtx.system.putMeta(JYHH_META_INITIALIZED_AT, jyhhNow, jyhhNow);
  })();
  jyhhCtx.dirty = true;
  return { seeded: true, counts: jyhhCounts };
}
