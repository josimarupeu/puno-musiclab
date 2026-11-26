// Puno MusicLab · Autor: JYHH · 2026
import { COLLECTIONS, type CollectionName, type PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import { initialSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import type { DbContext } from './context.ts';
import { ACTIVE_ROLE_KEY, isDataEmpty } from './snapshotService.ts';

export const META_INITIALIZED = 'data_initialized';
export const META_INITIALIZED_AT = 'data_initialized_at';

/**
 * Inserta un snapshot completo con el orden de la interfaz. Debe llamarse DENTRO de una transacción.
 */
export function insertSnapshot(ctx: DbContext, snapshot: PersistedSnapshot, now: string): Record<CollectionName, number> {
  const counts = {} as Record<CollectionName, number>;
  for (const c of COLLECTIONS) {
    const items = (snapshot as unknown as Record<CollectionName, unknown[]>)[c];
    items.forEach((item, index) => {
      (ctx.repos[c] as { upsert(e: unknown, now: string, position?: number): number }).upsert(item, now, index);
    });
    counts[c] = items.length;
  }
  ctx.system.putSetting(ACTIVE_ROLE_KEY, snapshot.activeRole, now);
  return counts;
}

/**
 * Datos de demostración: SOLO si la base está vacía y nunca se inicializó.
 * Nunca reemplaza datos existentes.
 */
export function seedDemoIfEmpty(ctx: DbContext): { seeded: boolean; counts?: Record<CollectionName, number> } {
  if (ctx.system.meta(META_INITIALIZED) || !isDataEmpty(ctx)) return { seeded: false };
  const now = ctx.now();
  let counts: Record<CollectionName, number> | undefined;
  ctx.db.transaction(() => {
    counts = insertSnapshot(ctx, initialSnapshot(), now);
    ctx.system.putMeta(META_INITIALIZED, 'demo-seed', now);
    ctx.system.putMeta(META_INITIALIZED_AT, now, now);
  })();
  ctx.dirty = true;
  return { seeded: true, counts };
}
