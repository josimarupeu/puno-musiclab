// Puno MusicLab · Autor: JYHH · 2026
import type { CollectionName } from '../../frontend/shared/ipc.ts';
import type { CommandEnvelope, CommandMap, CommandResult, CommandType } from '../../frontend/shared/commands.ts';
import { SimulatedIoError, type DbContext } from '../services/context.ts';
import { ConstraintFailure, foreignKeyProblems } from '../services/snapshotService.ts';
import { authorizeCommand } from '../security/authorization.ts';
import type { Actor } from '../security/actor.ts';
import { payloadEntityId } from '../validators/commands.ts';

/** Lo que devuelve un manejador: qué registros tocó, cuáles borró y qué órdenes cambiaron. */
export interface HandlerOutput {
  changed: boolean;
  touched: Partial<Record<CollectionName, string[]>>;
  deleted: Partial<Record<CollectionName, string[]>>;
  orderChanged: CollectionName[];
  notices: string[];
  /** Ajustes modificados (p. ej. rol activo). */
  settings?: CommandResult['settings'];
  /** Etapa 3: detalles para la auditoría (solo nombres de campos, nunca valores sensibles). */
  audit?: Record<string, unknown>;
}

export type CommandHandler<K extends CommandType> = (ctx: DbContext, payload: CommandMap[K], now: string) => HandlerOutput;

export type HandlerRegistry = { [K in CommandType]?: CommandHandler<K> };

export function emptyOutput(): HandlerOutput {
  return { changed: false, touched: {}, deleted: {}, orderChanged: [], notices: [] };
}

export function mergeOutputs(...outs: HandlerOutput[]): HandlerOutput {
  const merged = emptyOutput();
  for (const o of outs) {
    merged.changed ||= o.changed;
    for (const [c, ids] of Object.entries(o.touched) as Array<[CollectionName, string[]]>) merged.touched[c] = [...(merged.touched[c] ?? []), ...ids];
    for (const [c, ids] of Object.entries(o.deleted) as Array<[CollectionName, string[]]>) merged.deleted[c] = [...(merged.deleted[c] ?? []), ...ids];
    for (const c of o.orderChanged) if (!merged.orderChanged.includes(c)) merged.orderChanged.push(c);
    merged.notices.push(...o.notices);
    if (o.settings) merged.settings = { ...merged.settings, ...o.settings };
    if (o.audit) merged.audit = { ...merged.audit, ...o.audit };
  }
  return merged;
}

export class UnknownCommandError extends Error {
  constructor(type: string) {
    super(`Comando no disponible: ${type}`);
    this.name = 'UnknownCommandError';
  }
}

/** Comandos ya aplicados en esta ejecución: una repetición devuelve el mismo resultado sin reaplicar. */
const APPLIED_LIMIT = 2_000;
const appliedByContext = new WeakMap<DbContext, Map<string, CommandResult>>();

function appliedMap(ctx: DbContext): Map<string, CommandResult> {
  let map = appliedByContext.get(ctx);
  if (!map) {
    map = new Map();
    appliedByContext.set(ctx, map);
  }
  return map;
}

const cacheKey = (actor: Actor | null, commandId: string) => `${actor?.kind === 'user' ? actor.userId : actor?.kind ?? 'nadie'}:${commandId}`;

/** Resultado de un comando ya aplicado en esta ejecución por ESTE autor (o null). */
export function previouslyApplied(ctx: DbContext, commandId: string, actor: Actor | null): CommandResult | null {
  return appliedMap(ctx).get(cacheKey(actor, commandId)) ?? null;
}

/**
 * Ejecuta un comando YA VALIDADO dentro de una transacción y devuelve el estado autoritativo
 * de lo afectado. Si el manejador lanza un error, la transacción se revierte por completo.
 *
 * Etapa 3: el autor lo aporta el proceso principal (sesión o vaciado único de actualización). Dentro de la
 * transacción: autorizar → manejador (con ctx.actor) → claves foráneas → registro de auditoría.
 */
export function executeCommand(ctx: DbContext, envelope: CommandEnvelope, handlers: HandlerRegistry, actor: Actor | null): CommandResult {
  const applied = appliedMap(ctx);
  const key = cacheKey(actor, envelope.commandId);
  const previous = applied.get(key);
  if (previous) return { ...previous, seq: envelope.seq, replayed: true };

  const handler = handlers[envelope.command.type] as CommandHandler<CommandType> | undefined;
  if (!handler) throw new UnknownCommandError(envelope.command.type);

  const now = ctx.now();
  let output = emptyOutput();
  let result!: CommandResult;
  ctx.db.transaction(() => {
    if (ctx.hooks && ctx.hooks.failNextWrites > 0) {
      ctx.hooks.failNextWrites -= 1;
      throw new SimulatedIoError();
    }
    ctx.db.pragma('defer_foreign_keys = ON');
    authorizeCommand(ctx, actor, envelope.command);
    ctx.actor = actor;
    try {
      output = handler(ctx, envelope.command.payload as never, now);
    } finally {
      ctx.actor = null;
    }
    // Claves foráneas diferidas: se comprueban ANTES de confirmar para informar qué registro falla
    const fk = foreignKeyProblems(ctx);
    if (fk.length) throw new ConstraintFailure(fk);
    result = buildResult(ctx, envelope, output);
    // Auditoría en la MISMA transacción: si falla, la operación tampoco se confirma
    if (ctx.audit && actor?.kind === 'user') {
      ctx.audit.append({
        action: `command.${envelope.command.type}`,
        outcome: 'ok',
        actor,
        targetType: envelope.command.type.split('.')[0],
        targetId: payloadEntityId(envelope.command.payload),
        details: { sinCambios: !output.changed, ...(output.audit ?? {}) },
      });
    }
  })();

  if (output.changed) ctx.dirty = true;
  applied.set(key, result);
  if (applied.size > APPLIED_LIMIT) applied.delete(applied.keys().next().value as string);
  return result;
}

function buildResult(ctx: DbContext, envelope: CommandEnvelope, output: HandlerOutput): CommandResult {
  const upserts: CommandResult['upserts'] = {};
  for (const [c, ids] of Object.entries(output.touched) as Array<[CollectionName, string[]]>) {
    const entities = [...new Set(ids)]
      .map((id) => ctx.repos[c].getById(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r) && !r!.deleted)
      .map((r) => r.entity);
    if (entities.length) (upserts as Record<string, unknown[]>)[c] = entities;
  }
  const order: CommandResult['order'] = {};
  for (const c of output.orderChanged) order[c] = ctx.repos[c].activeIds();
  return {
    commandId: envelope.commandId,
    seq: envelope.seq,
    upserts,
    deletes: output.deleted,
    order,
    replayed: !output.changed,
    notices: output.notices,
    ...(output.settings ? { settings: output.settings } : {}),
  };
}
