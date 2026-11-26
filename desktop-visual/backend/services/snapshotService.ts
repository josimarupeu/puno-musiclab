// Puno MusicLab · Autor: JYHH · 2026
import {
  COLLECTIONS,
  type ApplyResult,
  type ChangeBatch,
  type CollectionName,
  type EntityMap,
  type InvalidItem,
  type PersistedSnapshot,
} from '../../frontend/shared/ipc.ts';
import type { ActiveUserRole } from '../../frontend/types/musiclab.ts';
import { DATA_TABLES } from '../database/migrations/index.ts';
import { SimulatedIoError, type DbContext } from './context.ts';

export const ACTIVE_ROLE_KEY = 'activeRole';

/** Lee todo el estado activo (sin borrados), en el orden de la interfaz. */
export function loadSnapshot(ctx: DbContext): PersistedSnapshot {
  const out = {} as PersistedSnapshot;
  for (const c of COLLECTIONS) {
    (out as unknown as Record<CollectionName, unknown[]>)[c] = ctx.repos[c].listActive();
  }
  out.activeRole = ctx.system.setting<ActiveUserRole>(ACTIVE_ROLE_KEY) ?? 'docente';
  return out;
}

export function countActive(ctx: DbContext): Record<CollectionName, number> {
  const counts = {} as Record<CollectionName, number>;
  for (const c of COLLECTIONS) counts[c] = ctx.repos[c].countActive();
  return counts;
}

export function isDataEmpty(ctx: DbContext): boolean {
  return DATA_TABLES.every((t) => (ctx.db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n === 0);
}

export class ConstraintFailure extends Error {
  constructor(public readonly invalid: InvalidItem[]) {
    super(`${invalid.length} registro(s) violan restricciones de la base de datos.`);
    this.name = 'ConstraintFailure';
  }
}

/** Verificación de claves foráneas de toda la base (lista de filas huérfanas). */
export function foreignKeyProblems(ctx: DbContext): InvalidItem[] {
  const rows = ctx.db.pragma('foreign_key_check') as Array<{ table: string; rowid: number; parent: string }>;
  return rows.map((r) => {
    const collection = COLLECTIONS.find((c) => ctx.repos[c].def.table === r.table) ?? 'batch';
    const idRow = ctx.db.prepare(`SELECT id FROM ${ctx.repos[collection as CollectionName]?.def.table ?? r.table} WHERE rowid = ?`).get(r.rowid) as
      | { id: string }
      | undefined;
    return { collection, id: idRow?.id ?? null, issues: [`referencia inexistente en ${r.parent}`] } as InvalidItem;
  });
}

/**
 * Aplica un lote YA VALIDADO en una sola transacción (todo o nada):
 * ajustes → borrados lógicos → altas/cambios (padres antes que hijos) → orden.
 * Las claves foráneas se comprueban al final con foreign_key_check para poder informar qué registro falla.
 */
export function applyChanges(ctx: DbContext, batch: ChangeBatch): ApplyResult {
  const now = ctx.now();
  let written = 0;
  const run = ctx.db.transaction(() => {
    if (ctx.hooks && ctx.hooks.failNextWrites > 0) {
      ctx.hooks.failNextWrites -= 1;
      throw new SimulatedIoError();
    }
    ctx.db.pragma('defer_foreign_keys = ON');
    if (batch.settings?.activeRole) {
      written += ctx.system.putSetting(ACTIVE_ROLE_KEY, batch.settings.activeRole, now);
    }
    for (const c of COLLECTIONS) {
      for (const id of batch.deletes[c] ?? []) written += ctx.repos[c].softDelete(id, now);
    }
    const invalid: InvalidItem[] = [];
    for (const c of COLLECTIONS) {
      const items = (batch.upserts[c] ?? []) as EntityMap[typeof c][];
      for (const item of items) {
        try {
          written += (ctx.repos[c] as { upsert(e: unknown, now: string): number }).upsert(item, now);
        } catch (err) {
          const code = (err as { code?: string }).code ?? '';
          if (!code.startsWith('SQLITE_CONSTRAINT')) throw err;
          invalid.push({ collection: c, id: (item as { id: string }).id, issues: [humanConstraint(code, (err as Error).message)] });
        }
      }
    }
    for (const c of COLLECTIONS) {
      const ids = batch.order[c];
      if (ids) written += ctx.repos[c].setOrder(ids);
    }
    invalid.push(...foreignKeyProblems(ctx));
    if (invalid.length) throw new ConstraintFailure(invalid);
  });
  run();
  if (written > 0) ctx.dirty = true;
  return { seq: batch.seq, written };
}

function humanConstraint(code: string, message: string): string {
  if (code === 'SQLITE_CONSTRAINT_UNIQUE') return `valor duplicado (${message.replace(/^UNIQUE constraint failed: /, '')})`;
  if (code === 'SQLITE_CONSTRAINT_NOTNULL') return `falta un valor obligatorio (${message.replace(/^NOT NULL constraint failed: /, '')})`;
  if (code === 'SQLITE_CONSTRAINT_CHECK') return 'valor fuera de lo permitido';
  return message;
}
