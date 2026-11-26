import type { JyhhActivityItem } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhCollectionName, JyhhEntityMap } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhStableStringify } from '../../frontend/shared/JyhhStableStringify.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { jyhhEmptyOutput, jyhhMergeOutputs, type JyhhHandlerOutput } from './JyhhCommandBus.ts';
import { jyhhPushActivity } from './JyhhActivities.ts';
import { JyhhDomainConflict } from '../exception/JyhhErrors.ts';

type JyhhRepo<C extends JyhhCollectionName> = {
  getById(id: string): { entity: JyhhEntityMap[C]; deleted: boolean } | null;
  upsert(e: JyhhEntityMap[C], now: string, position?: number): number;
  upsertAtStart(e: JyhhEntityMap[C], now: string): number;
  softDelete(id: string, now: string): number;
  activeIds(): string[];
};

const jyhhRepo = <C extends JyhhCollectionName>(jyhhCtx: JyhhDbContext, jyhhC: C) => jyhhCtx.repos[jyhhC] as unknown as JyhhRepo<C>;
const jyhhWithout = (jyhhE: object, jyhhKeys: string[]) => jyhhStableStringify({ ...jyhhE, ...Object.fromEntries(jyhhKeys.map((jyhhK) => [jyhhK, undefined])) });

export function jyhhInsertNew<C extends JyhhCollectionName>(
  jyhhCtx: JyhhDbContext,
  jyhhC: C,
  jyhhEntity: JyhhEntityMap[C],
  jyhhNow: string,
  jyhhOpts: { at: 'start' | 'end'; serverFields?: string[] }
): { output: JyhhHandlerOutput; replay: boolean } {
  const jyhhR = jyhhRepo(jyhhCtx, jyhhC);
  const jyhhId = (jyhhEntity as { id: string }).id;
  const jyhhExisting = jyhhR.getById(jyhhId);
  if (jyhhExisting) {
    if (!jyhhExisting.deleted && jyhhWithout(jyhhExisting.entity, jyhhOpts.serverFields ?? []) === jyhhWithout(jyhhEntity, jyhhOpts.serverFields ?? [])) {
      return { output: { ...jyhhEmptyOutput(), touched: { [jyhhC]: [jyhhId] } }, replay: true };
    }
    throw new JyhhDomainConflict(jyhhC, jyhhId, 'ya existe un registro distinto con ese id');
  }
  if (jyhhOpts.at === 'start') jyhhR.upsertAtStart(jyhhEntity, jyhhNow);
  else jyhhR.upsert(jyhhEntity, jyhhNow);
  return { output: { ...jyhhEmptyOutput(), changed: true, touched: { [jyhhC]: [jyhhId] }, orderChanged: [jyhhC] }, replay: false };
}

export function jyhhReplaceExisting<C extends JyhhCollectionName>(
  jyhhCtx: JyhhDbContext,
  jyhhC: C,
  jyhhEntity: JyhhEntityMap[C],
  jyhhNow: string,
  jyhhImmutable: string[] = []
): JyhhHandlerOutput {
  const jyhhR = jyhhRepo(jyhhCtx, jyhhC);
  const jyhhId = (jyhhEntity as { id: string }).id;
  const jyhhExisting = jyhhR.getById(jyhhId);
  if (!jyhhExisting || jyhhExisting.deleted) return jyhhEmptyOutput();
  const jyhhNext = { ...jyhhEntity } as Record<string, unknown>;
  const jyhhNotices: string[] = [];
  for (const jyhhK of jyhhImmutable) {
    const jyhhStored = (jyhhExisting.entity as unknown as Record<string, unknown>)[jyhhK];
    if (jyhhNext[jyhhK] !== jyhhStored) {
      if (jyhhNext[jyhhK] !== undefined) jyhhNotices.push(`El campo "${jyhhK}" no se puede cambiar; se conserva ${String(jyhhStored)}.`);
      jyhhNext[jyhhK] = jyhhStored;
    }
  }
  if (jyhhStableStringify(jyhhNext) === jyhhStableStringify(jyhhExisting.entity)) return { ...jyhhEmptyOutput(), touched: { [jyhhC]: [jyhhId] }, notices: jyhhNotices };
  jyhhR.upsert(jyhhNext as unknown as JyhhEntityMap[C], jyhhNow);
  return { ...jyhhEmptyOutput(), changed: true, touched: { [jyhhC]: [jyhhId] }, notices: jyhhNotices };
}

export function jyhhSetFields<C extends JyhhCollectionName>(jyhhCtx: JyhhDbContext, jyhhC: C, jyhhId: string, jyhhFields: Partial<JyhhEntityMap[C]>, jyhhNow: string): JyhhHandlerOutput {
  const jyhhR = jyhhRepo(jyhhCtx, jyhhC);
  const jyhhExisting = jyhhR.getById(jyhhId);
  if (!jyhhExisting || jyhhExisting.deleted) return jyhhEmptyOutput();
  const jyhhNext = { ...jyhhExisting.entity, ...jyhhFields };
  if (jyhhStableStringify(jyhhNext) === jyhhStableStringify(jyhhExisting.entity)) return { ...jyhhEmptyOutput(), touched: { [jyhhC]: [jyhhId] } };
  jyhhR.upsert(jyhhNext, jyhhNow);
  return { ...jyhhEmptyOutput(), changed: true, touched: { [jyhhC]: [jyhhId] } };
}

export function jyhhSoftDeleteMany<C extends JyhhCollectionName>(jyhhCtx: JyhhDbContext, jyhhC: C, jyhhIds: string[], jyhhNow: string): JyhhHandlerOutput {
  const jyhhR = jyhhRepo(jyhhCtx, jyhhC);
  const jyhhDeleted = jyhhIds.filter((jyhhId) => jyhhR.softDelete(jyhhId, jyhhNow) > 0);
  return jyhhDeleted.length ? { ...jyhhEmptyOutput(), changed: true, deleted: { [jyhhC]: jyhhDeleted }, orderChanged: [jyhhC] } : jyhhEmptyOutput();
}

export function jyhhActivity(jyhhCtx: JyhhDbContext, jyhhA: Omit<JyhhActivityItem, 'timeAgo'>, jyhhNow: string): JyhhHandlerOutput {
  const jyhhOut = jyhhPushActivity(jyhhCtx, jyhhA, jyhhNow);
  return {
    ...jyhhEmptyOutput(),
    changed: jyhhOut.changed,
    touched: { activities: [jyhhA.id] },
    deleted: jyhhOut.trimmed.length ? { activities: jyhhOut.trimmed } : {},
    orderChanged: jyhhOut.changed ? ['activities'] : [],
  };
}

export { jyhhMergeOutputs, jyhhEmptyOutput };
