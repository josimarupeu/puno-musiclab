import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhCommandEnvelope, JyhhCommandMap, JyhhCommandResult, JyhhCommandType } from '../../frontend/shared/JyhhCommands.ts';
import { JyhhSimulatedIoError, type JyhhDbContext } from './JyhhContext.ts';
import { JyhhConstraintFailure, jyhhForeignKeyProblems } from './JyhhSnapshotService.ts';
import { jyhhAuthorizeCommand } from '../seguridad/JyhhAuthorization.ts';
import type { JyhhActor } from '../seguridad/JyhhActor.ts';
import { jyhhPayloadEntityId } from '../model/JyhhCommands.ts';

export interface JyhhHandlerOutput {
  changed: boolean;
  touched: Partial<Record<JyhhCollectionName, string[]>>;
  deleted: Partial<Record<JyhhCollectionName, string[]>>;
  orderChanged: JyhhCollectionName[];
  notices: string[];
  settings?: JyhhCommandResult['settings'];
  audit?: Record<string, unknown>;
}

export type JyhhCommandHandler<K extends JyhhCommandType> = (ctx: JyhhDbContext, payload: JyhhCommandMap[K], now: string) => JyhhHandlerOutput;

export type JyhhHandlerRegistry = { [K in JyhhCommandType]?: JyhhCommandHandler<K> };

export function jyhhEmptyOutput(): JyhhHandlerOutput {
  return { changed: false, touched: {}, deleted: {}, orderChanged: [], notices: [] };
}

export function jyhhMergeOutputs(...jyhhOuts: JyhhHandlerOutput[]): JyhhHandlerOutput {
  const jyhhMerged = jyhhEmptyOutput();
  for (const jyhhO of jyhhOuts) {
    jyhhMerged.changed ||= jyhhO.changed;
    for (const [jyhhC, jyhhIds] of Object.entries(jyhhO.touched) as Array<[JyhhCollectionName, string[]]>) jyhhMerged.touched[jyhhC] = [...(jyhhMerged.touched[jyhhC] ?? []), ...jyhhIds];
    for (const [jyhhC, jyhhIds] of Object.entries(jyhhO.deleted) as Array<[JyhhCollectionName, string[]]>) jyhhMerged.deleted[jyhhC] = [...(jyhhMerged.deleted[jyhhC] ?? []), ...jyhhIds];
    for (const jyhhC of jyhhO.orderChanged) if (!jyhhMerged.orderChanged.includes(jyhhC)) jyhhMerged.orderChanged.push(jyhhC);
    jyhhMerged.notices.push(...jyhhO.notices);
    if (jyhhO.settings) jyhhMerged.settings = { ...jyhhMerged.settings, ...jyhhO.settings };
    if (jyhhO.audit) jyhhMerged.audit = { ...jyhhMerged.audit, ...jyhhO.audit };
  }
  return jyhhMerged;
}

export class JyhhUnknownCommandError extends Error {
  constructor(jyhhType: string) {
    super(`Comando no disponible: ${jyhhType}`);
    this.name = 'UnknownCommandError';
  }
}

const JYHH_APPLIED_LIMIT = 2_000;
const jyhhAppliedByContext = new WeakMap<JyhhDbContext, Map<string, JyhhCommandResult>>();

function jyhhAppliedMap(jyhhCtx: JyhhDbContext): Map<string, JyhhCommandResult> {
  let jyhhMap = jyhhAppliedByContext.get(jyhhCtx);
  if (!jyhhMap) {
    jyhhMap = new Map();
    jyhhAppliedByContext.set(jyhhCtx, jyhhMap);
  }
  return jyhhMap;
}

const jyhhCacheKey = (jyhhActor: JyhhActor | null, jyhhCommandId: string) => `${jyhhActor?.kind === 'user' ? jyhhActor.userId : jyhhActor?.kind ?? 'nadie'}:${jyhhCommandId}`;

export function jyhhPreviouslyApplied(jyhhCtx: JyhhDbContext, jyhhCommandId: string, jyhhActor: JyhhActor | null): JyhhCommandResult | null {
  return jyhhAppliedMap(jyhhCtx).get(jyhhCacheKey(jyhhActor, jyhhCommandId)) ?? null;
}

export function jyhhExecuteCommand(jyhhCtx: JyhhDbContext, jyhhEnvelope: JyhhCommandEnvelope, jyhhHandlers: JyhhHandlerRegistry, jyhhActor: JyhhActor | null): JyhhCommandResult {
  const jyhhApplied = jyhhAppliedMap(jyhhCtx);
  const jyhhKey = jyhhCacheKey(jyhhActor, jyhhEnvelope.commandId);
  const jyhhPrevious = jyhhApplied.get(jyhhKey);
  if (jyhhPrevious) return { ...jyhhPrevious, seq: jyhhEnvelope.seq, replayed: true };

  const jyhhHandler = jyhhHandlers[jyhhEnvelope.command.type] as JyhhCommandHandler<JyhhCommandType> | undefined;
  if (!jyhhHandler) throw new JyhhUnknownCommandError(jyhhEnvelope.command.type);

  const jyhhNow = jyhhCtx.now();
  let jyhhOutput = jyhhEmptyOutput();
  let jyhhResult!: JyhhCommandResult;
  jyhhCtx.db.transaction(() => {
    if (jyhhCtx.hooks && jyhhCtx.hooks.failNextWrites > 0) {
      jyhhCtx.hooks.failNextWrites -= 1;
      throw new JyhhSimulatedIoError();
    }
    jyhhCtx.db.pragma('defer_foreign_keys = ON');
    jyhhAuthorizeCommand(jyhhCtx, jyhhActor, jyhhEnvelope.command);
    jyhhCtx.actor = jyhhActor;
    try {
      jyhhOutput = jyhhHandler(jyhhCtx, jyhhEnvelope.command.payload as never, jyhhNow);
    } finally {
      jyhhCtx.actor = null;
    }
    const jyhhFk = jyhhForeignKeyProblems(jyhhCtx);
    if (jyhhFk.length) throw new JyhhConstraintFailure(jyhhFk);
    jyhhResult = jyhhBuildResult(jyhhCtx, jyhhEnvelope, jyhhOutput);
    if (jyhhCtx.audit && jyhhActor?.kind === 'user') {
      jyhhCtx.audit.append({
        action: `command.${jyhhEnvelope.command.type}`,
        outcome: 'ok',
        actor: jyhhActor,
        targetType: jyhhEnvelope.command.type.split('.')[0],
        targetId: jyhhPayloadEntityId(jyhhEnvelope.command.payload),
        details: { sinCambios: !jyhhOutput.changed, ...(jyhhOutput.audit ?? {}) },
      });
    }
  })();

  if (jyhhOutput.changed) jyhhCtx.dirty = true;
  jyhhApplied.set(jyhhKey, jyhhResult);
  if (jyhhApplied.size > JYHH_APPLIED_LIMIT) jyhhApplied.delete(jyhhApplied.keys().next().value as string);
  return jyhhResult;
}

function jyhhBuildResult(jyhhCtx: JyhhDbContext, jyhhEnvelope: JyhhCommandEnvelope, jyhhOutput: JyhhHandlerOutput): JyhhCommandResult {
  const jyhhUpserts: JyhhCommandResult['upserts'] = {};
  for (const [jyhhC, jyhhIds] of Object.entries(jyhhOutput.touched) as Array<[JyhhCollectionName, string[]]>) {
    const jyhhEntities = [...new Set(jyhhIds)]
      .map((jyhhId) => jyhhCtx.repos[jyhhC].getById(jyhhId))
      .filter((jyhhR): jyhhR is NonNullable<typeof jyhhR> => Boolean(jyhhR) && !jyhhR!.deleted)
      .map((jyhhR) => jyhhR.entity);
    if (jyhhEntities.length) (jyhhUpserts as Record<string, unknown[]>)[jyhhC] = jyhhEntities;
  }
  const jyhhOrder: JyhhCommandResult['order'] = {};
  for (const jyhhC of jyhhOutput.orderChanged) jyhhOrder[jyhhC] = jyhhCtx.repos[jyhhC].activeIds();
  return {
    commandId: jyhhEnvelope.commandId,
    seq: jyhhEnvelope.seq,
    upserts: jyhhUpserts,
    deletes: jyhhOutput.deleted,
    order: jyhhOrder,
    replayed: !jyhhOutput.changed,
    notices: jyhhOutput.notices,
    ...(jyhhOutput.settings ? { settings: jyhhOutput.settings } : {}),
  };
}
