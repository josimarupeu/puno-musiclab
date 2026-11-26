// Puno MusicLab · Autor: JYHH · 2026
// Conciliación (etapa 2): aplica al estado de la interfaz el resultado autoritativo de un comando
// cuando difiere de lo mostrado (p. ej. un código ajustado para evitar duplicados). Función pura.
import { COLLECTIONS, type CollectionName, type PersistedSnapshot } from '../../shared/ipc';
import type { ReconcilePatch } from './sqliteRepository';

export function applyReconcilePatch<T extends PersistedSnapshot>(state: T, patch: ReconcilePatch): T {
  let next: T = state;
  for (const c of COLLECTIONS) {
    const ups = patch.upserts[c] ?? [];
    const dels = new Set(patch.deletes[c] ?? []);
    const order = patch.order[c];
    if (!ups.length && !dels.size && !order) continue;
    let list = ((next[c] ?? []) as Array<{ id: string }>).filter((e) => !dels.has(e.id));
    const byId = new Map(ups.map((e) => [e.id, e]));
    list = list.map((e) => byId.get(e.id) ?? e);
    const present = new Set(list.map((e) => e.id));
    for (const e of ups) if (!present.has(e.id)) list = [e, ...list];
    if (order) {
      const index = new Map(order.map((id, i) => [id, i]));
      // Los que no aparecen en el orden conservan su posición relativa al final
      list = [...list].sort((a, b) => (index.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (index.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    next = { ...next, [c]: list } as T;
  }
  if (patch.activeRole && next.activeRole !== patch.activeRole) next = { ...next, activeRole: patch.activeRole };
  return next;
}

export type { CollectionName };
