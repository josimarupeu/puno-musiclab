import { JYHH_COLLECTIONS, type JyhhCollectionName, type JyhhPersistedSnapshot } from '../../shared/JyhhIpc';
import type { JyhhReconcilePatch } from './JyhhSqliteRepository';

export function jyhhApplyReconcilePatch<T extends JyhhPersistedSnapshot>(jyhhState: T, jyhhPatch: JyhhReconcilePatch): T {
  let jyhhNext: T = jyhhState;
  for (const jyhhC of JYHH_COLLECTIONS) {
    const jyhhUps = jyhhPatch.upserts[jyhhC] ?? [];
    const jyhhDels = new Set(jyhhPatch.deletes[jyhhC] ?? []);
    const jyhhOrder = jyhhPatch.order[jyhhC];
    if (!jyhhUps.length && !jyhhDels.size && !jyhhOrder) continue;
    let jyhhList = ((jyhhNext[jyhhC] ?? []) as Array<{ id: string }>).filter((jyhhE) => !jyhhDels.has(jyhhE.id));
    const jyhhById = new Map(jyhhUps.map((jyhhE) => [jyhhE.id, jyhhE]));
    jyhhList = jyhhList.map((jyhhE) => jyhhById.get(jyhhE.id) ?? jyhhE);
    const jyhhPresent = new Set(jyhhList.map((jyhhE) => jyhhE.id));
    for (const jyhhE of jyhhUps) if (!jyhhPresent.has(jyhhE.id)) jyhhList = [jyhhE, ...jyhhList];
    if (jyhhOrder) {
      const jyhhIndex = new Map(jyhhOrder.map((jyhhId, jyhhI) => [jyhhId, jyhhI]));
      jyhhList = [...jyhhList].sort((jyhhA, jyhhB) => (jyhhIndex.get(jyhhA.id) ?? Number.MAX_SAFE_INTEGER) - (jyhhIndex.get(jyhhB.id) ?? Number.MAX_SAFE_INTEGER));
    }
    jyhhNext = { ...jyhhNext, [jyhhC]: jyhhList } as T;
  }
  if (jyhhPatch.activeRole && jyhhNext.activeRole !== jyhhPatch.activeRole) jyhhNext = { ...jyhhNext, activeRole: jyhhPatch.activeRole };
  return jyhhNext;
}

export type { JyhhCollectionName };
