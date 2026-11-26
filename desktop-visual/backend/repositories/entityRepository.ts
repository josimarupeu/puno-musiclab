// Puno MusicLab · Autor: JYHH · 2026
import type Database from 'better-sqlite3-multiple-ciphers';
import type { Db } from '../database/connection.ts';

type Stmt = Database.Statement<unknown[]>;
import { DEFINITIONS, fromRow, toRow, type EntityDefinition } from './definitions.ts';
import type { CollectionName, EntityMap } from '../../frontend/shared/ipc.ts';

/**
 * Repositorio genérico de una colección. Todo el SQL se construye UNA vez con los nombres
 * fijos de definitions.ts; los valores siempre van como parámetros.
 */
export class EntityRepository<C extends CollectionName> {
  readonly def: EntityDefinition;
  private readonly stmts: {
    listActive: Stmt;
    getById: Stmt;
    upsert: Stmt;
    softDelete: Stmt;
    setPosition: Stmt;
    countActive: Stmt;
    countAll: Stmt;
    deleteAll: Stmt;
    nextPosition: Stmt;
    shiftActive: Stmt;
    activeIds: Stmt;
  };

  constructor(
    private readonly db: Db,
    collection: C
  ) {
    this.def = DEFINITIONS[collection];
    const table = this.def.table;
    const cols = this.def.fields.map((f) => f.column);
    const insertCols = [...cols, 'extra_json', 'position', 'created_at', 'updated_at', 'deleted_at'];
    const placeholders = insertCols.map((c) => `@${c}`).join(', ');
    const updates = [...cols.filter((c) => c !== 'id'), 'extra_json']
      .map((c) => `${c} = excluded.${c}`)
      .concat(['updated_at = excluded.updated_at', 'deleted_at = NULL'])
      .join(', ');

    this.stmts = {
      listActive: db.prepare(`SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY position, rowid`),
      getById: db.prepare(`SELECT * FROM ${table} WHERE id = ?`),
      upsert: db.prepare(
        `INSERT INTO ${table} (${insertCols.join(', ')}) VALUES (${placeholders}) ` +
          `ON CONFLICT (id) DO UPDATE SET ${updates}`
      ),
      softDelete: db.prepare(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`),
      setPosition: db.prepare(`UPDATE ${table} SET position = ? WHERE id = ? AND position <> ?`),
      countActive: db.prepare(`SELECT count(*) AS n FROM ${table} WHERE deleted_at IS NULL`),
      countAll: db.prepare(`SELECT count(*) AS n FROM ${table}`),
      deleteAll: db.prepare(`DELETE FROM ${table}`),
      nextPosition: db.prepare(`SELECT coalesce(max(position) + 1, 0) AS p FROM ${table}`),
      shiftActive: db.prepare(`UPDATE ${table} SET position = position + 1 WHERE deleted_at IS NULL`),
      activeIds: db.prepare(`SELECT id FROM ${table} WHERE deleted_at IS NULL ORDER BY position, rowid`),
    };
  }

  listActive(): EntityMap[C][] {
    return (this.stmts.listActive.all() as Record<string, unknown>[]).map((r) => fromRow<EntityMap[C]>(this.def, r));
  }

  getById(id: string): { entity: EntityMap[C]; deleted: boolean } | null {
    const row = this.stmts.getById.get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return { entity: fromRow<EntityMap[C]>(this.def, row), deleted: row.deleted_at !== null };
  }

  /** Inserta o actualiza (y reactiva si estaba borrado). Un registro nuevo va al final salvo que se indique posición. */
  upsert(entity: EntityMap[C], now: string, position?: number): number {
    const { values, extra } = toRow(this.def, entity as unknown as Record<string, unknown>);
    const pos = position ?? (this.stmts.nextPosition.get() as { p: number }).p;
    const info = this.stmts.upsert.run({
      ...values,
      extra_json: extra,
      position: pos,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    return info.changes;
  }

  /** Borrado lógico: el registro se conserva con deleted_at. */
  softDelete(id: string, now: string): number {
    return this.stmts.softDelete.run(now, now, id).changes;
  }

  /** Fija el orden de la colección según la lista de ids (solo escribe las posiciones que cambian). */
  setOrder(ids: string[]): number {
    let changes = 0;
    ids.forEach((id, index) => {
      changes += this.stmts.setPosition.run(index, id, index).changes;
    });
    return changes;
  }

  /** Ids activos en el orden de la interfaz. */
  activeIds(): string[] {
    return (this.stmts.activeIds.all() as Array<{ id: string }>).map((r) => r.id);
  }

  /** Inserta (o actualiza) un registro como PRIMERO de la lista, igual que hace la interfaz. */
  upsertAtStart(entity: EntityMap[C], now: string): number {
    this.stmts.shiftActive.run();
    return this.upsert(entity, now, 0) + 1;
  }

  countActive(): number {
    return (this.stmts.countActive.get() as { n: number }).n;
  }

  countAll(): number {
    return (this.stmts.countAll.get() as { n: number }).n;
  }

  /** Solo para la sustitución transaccional de resetDemoData (tras una copia de seguridad). */
  deleteAllPhysically(): number {
    return this.stmts.deleteAll.run().changes;
  }
}

export type Repositories = { [K in CollectionName]: EntityRepository<K> };

export function createRepositories(db: Db): Repositories {
  return {
    instruments: new EntityRepository(db, 'instruments'),
    courses: new EntityRepository(db, 'courses'),
    lessons: new EntityRepository(db, 'lessons'),
    students: new EntityRepository(db, 'students'),
    assessments: new EntityRepository(db, 'assessments'),
    submissions: new EntityRepository(db, 'submissions'),
    recordings: new EntityRepository(db, 'recordings'),
    exercises: new EntityRepository(db, 'exercises'),
    collections: new EntityRepository(db, 'collections'),
    media: new EntityRepository(db, 'media'),
    culture: new EntityRepository(db, 'culture'),
    repertoire: new EntityRepository(db, 'repertoire'),
    aiMaterials: new EntityRepository(db, 'aiMaterials'),
    offlinePacks: new EntityRepository(db, 'offlinePacks'),
    activities: new EntityRepository(db, 'activities'),
    notifications: new EntityRepository(db, 'notifications'),
  };
}
