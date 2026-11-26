// Puno MusicLab · Autor: JYHH · 2026
// Operaciones comunes de los manejadores de dominio (todas dentro de la transacción del comando).
import type { ActivityItem } from '../../frontend/types/musiclab.ts';
import type { CollectionName, EntityMap } from '../../frontend/shared/ipc.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';
import type { DbContext } from '../services/context.ts';
import { emptyOutput, mergeOutputs, type HandlerOutput } from './commandBus.ts';
import { pushActivity } from './activities.ts';
import { DomainConflict } from './errors.ts';

type Repo<C extends CollectionName> = {
  getById(id: string): { entity: EntityMap[C]; deleted: boolean } | null;
  upsert(e: EntityMap[C], now: string, position?: number): number;
  upsertAtStart(e: EntityMap[C], now: string): number;
  softDelete(id: string, now: string): number;
  activeIds(): string[];
};

const repo = <C extends CollectionName>(ctx: DbContext, c: C) => ctx.repos[c] as unknown as Repo<C>;
const without = (e: object, keys: string[]) => stableStringify({ ...e, ...Object.fromEntries(keys.map((k) => [k, undefined])) });

/**
 * Alta con id del cliente (idempotente): si ya existe con el mismo contenido (sin contar los campos que
 * asigna el proceso principal, p. ej. el código) no hace nada; si existe distinto → conflicto (no se sobrescribe).
 */
export function insertNew<C extends CollectionName>(
  ctx: DbContext,
  c: C,
  entity: EntityMap[C],
  now: string,
  opts: { at: 'start' | 'end'; serverFields?: string[] }
): { output: HandlerOutput; replay: boolean } {
  const r = repo(ctx, c);
  const id = (entity as { id: string }).id;
  const existing = r.getById(id);
  if (existing) {
    if (!existing.deleted && without(existing.entity, opts.serverFields ?? []) === without(entity, opts.serverFields ?? [])) {
      return { output: { ...emptyOutput(), touched: { [c]: [id] } }, replay: true };
    }
    throw new DomainConflict(c, id, 'ya existe un registro distinto con ese id');
  }
  if (opts.at === 'start') r.upsertAtStart(entity, now);
  else r.upsert(entity, now); // al final (posición siguiente)
  return { output: { ...emptyOutput(), changed: true, touched: { [c]: [id] }, orderChanged: [c] }, replay: false };
}

/**
 * Reemplazo completo de un registro existente (como `map(x => x.id === id ? nuevo : x)` del store).
 * Si no existe, no hace nada (igual que el store). Los campos inmutables los conserva la base.
 */
export function replaceExisting<C extends CollectionName>(
  ctx: DbContext,
  c: C,
  entity: EntityMap[C],
  now: string,
  immutable: string[] = []
): HandlerOutput {
  const r = repo(ctx, c);
  const id = (entity as { id: string }).id;
  const existing = r.getById(id);
  if (!existing || existing.deleted) return emptyOutput();
  const next = { ...entity } as Record<string, unknown>;
  const notices: string[] = [];
  for (const k of immutable) {
    const stored = (existing.entity as unknown as Record<string, unknown>)[k];
    if (next[k] !== stored) {
      if (next[k] !== undefined) notices.push(`El campo "${k}" no se puede cambiar; se conserva ${String(stored)}.`);
      next[k] = stored;
    }
  }
  if (stableStringify(next) === stableStringify(existing.entity)) return { ...emptyOutput(), touched: { [c]: [id] }, notices };
  r.upsert(next as unknown as EntityMap[C], now);
  return { ...emptyOutput(), changed: true, touched: { [c]: [id] }, notices };
}

/** Establece campos con valores explícitos (idempotente). Si no existe, no hace nada. */
export function setFields<C extends CollectionName>(ctx: DbContext, c: C, id: string, fields: Partial<EntityMap[C]>, now: string): HandlerOutput {
  const r = repo(ctx, c);
  const existing = r.getById(id);
  if (!existing || existing.deleted) return emptyOutput();
  const next = { ...existing.entity, ...fields };
  if (stableStringify(next) === stableStringify(existing.entity)) return { ...emptyOutput(), touched: { [c]: [id] } };
  r.upsert(next, now);
  return { ...emptyOutput(), changed: true, touched: { [c]: [id] } };
}

/** Borrado lógico de una lista explícita de ids (idempotente). */
export function softDeleteMany<C extends CollectionName>(ctx: DbContext, c: C, ids: string[], now: string): HandlerOutput {
  const r = repo(ctx, c);
  const deleted = ids.filter((id) => r.softDelete(id, now) > 0);
  return deleted.length ? { ...emptyOutput(), changed: true, deleted: { [c]: deleted }, orderChanged: [c] } : emptyOutput();
}

/** Actividad asociada (misma regla que pushActivity del store) como salida de manejador. */
export function activity(ctx: DbContext, a: Omit<ActivityItem, 'timeAgo'>, now: string): HandlerOutput {
  const out = pushActivity(ctx, a, now);
  return {
    ...emptyOutput(),
    changed: out.changed,
    touched: { activities: [a.id] },
    deleted: out.trimmed.length ? { activities: out.trimmed } : {},
    orderChanged: out.changed ? ['activities'] : [],
  };
}

export { mergeOutputs, emptyOutput };
