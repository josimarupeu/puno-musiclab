import type Database from 'better-sqlite3-multiple-ciphers';
import type { JyhhDb } from './JyhhConnection.ts';

type JyhhStmt = Database.Statement<unknown[]>;
import { JYHH_DEFINITIONS, jyhhFromRow, jyhhToRow, type JyhhEntityDefinition } from '../model/JyhhDefinitions.ts';
import type { JyhhCollectionName, JyhhEntityMap } from '../../frontend/shared/JyhhIpc.ts';

export class JyhhEntityRepository<C extends JyhhCollectionName> {
  readonly def: JyhhEntityDefinition;
  private readonly stmts: {
    listActive: JyhhStmt;
    getById: JyhhStmt;
    upsert: JyhhStmt;
    softDelete: JyhhStmt;
    setPosition: JyhhStmt;
    countActive: JyhhStmt;
    countAll: JyhhStmt;
    deleteAll: JyhhStmt;
    nextPosition: JyhhStmt;
    shiftActive: JyhhStmt;
    activeIds: JyhhStmt;
  };

  constructor(
    private readonly db: JyhhDb,
    jyhhCollection: C
  ) {
    this.def = JYHH_DEFINITIONS[jyhhCollection];
    const jyhhTable = this.def.table;
    const jyhhCols = this.def.fields.map((jyhhF) => jyhhF.column);
    const jyhhInsertCols = [...jyhhCols, 'extra_json', 'position', 'created_at', 'updated_at', 'deleted_at'];
    const jyhhPlaceholders = jyhhInsertCols.map((jyhhC) => `@${jyhhC}`).join(', ');
    const jyhhUpdates = [...jyhhCols.filter((jyhhC) => jyhhC !== 'id'), 'extra_json']
      .map((jyhhC) => `${jyhhC} = excluded.${jyhhC}`)
      .concat(['updated_at = excluded.updated_at', 'deleted_at = NULL'])
      .join(', ');

    this.stmts = {
      listActive: db.prepare(`SELECT * FROM ${jyhhTable} WHERE deleted_at IS NULL ORDER BY position, rowid`),
      getById: db.prepare(`SELECT * FROM ${jyhhTable} WHERE id = ?`),
      upsert: db.prepare(
        `INSERT INTO ${jyhhTable} (${jyhhInsertCols.join(', ')}) VALUES (${jyhhPlaceholders}) ` +
          `ON CONFLICT (id) DO UPDATE SET ${jyhhUpdates}`
      ),
      softDelete: db.prepare(`UPDATE ${jyhhTable} SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`),
      setPosition: db.prepare(`UPDATE ${jyhhTable} SET position = ? WHERE id = ? AND position <> ?`),
      countActive: db.prepare(`SELECT count(*) AS n FROM ${jyhhTable} WHERE deleted_at IS NULL`),
      countAll: db.prepare(`SELECT count(*) AS n FROM ${jyhhTable}`),
      deleteAll: db.prepare(`DELETE FROM ${jyhhTable}`),
      nextPosition: db.prepare(`SELECT coalesce(max(position) + 1, 0) AS p FROM ${jyhhTable}`),
      shiftActive: db.prepare(`UPDATE ${jyhhTable} SET position = position + 1 WHERE deleted_at IS NULL`),
      activeIds: db.prepare(`SELECT id FROM ${jyhhTable} WHERE deleted_at IS NULL ORDER BY position, rowid`),
    };
  }

  listActive(): JyhhEntityMap[C][] {
    return (this.stmts.listActive.all() as Record<string, unknown>[]).map((jyhhR) => jyhhFromRow<JyhhEntityMap[C]>(this.def, jyhhR));
  }

  getById(jyhhId: string): { entity: JyhhEntityMap[C]; deleted: boolean } | null {
    const jyhhRow = this.stmts.getById.get(jyhhId) as Record<string, unknown> | undefined;
    if (!jyhhRow) return null;
    return { entity: jyhhFromRow<JyhhEntityMap[C]>(this.def, jyhhRow), deleted: jyhhRow.deleted_at !== null };
  }

  upsert(jyhhEntity: JyhhEntityMap[C], jyhhNow: string, jyhhPosition?: number): number {
    const { values: jyhhValues, extra: jyhhExtra } = jyhhToRow(this.def, jyhhEntity as unknown as Record<string, unknown>);
    const jyhhPos = jyhhPosition ?? (this.stmts.nextPosition.get() as { p: number }).p;
    const jyhhInfo = this.stmts.upsert.run({
      ...jyhhValues,
      extra_json: jyhhExtra,
      position: jyhhPos,
      created_at: jyhhNow,
      updated_at: jyhhNow,
      deleted_at: null,
    });
    return jyhhInfo.changes;
  }

  softDelete(jyhhId: string, jyhhNow: string): number {
    return this.stmts.softDelete.run(jyhhNow, jyhhNow, jyhhId).changes;
  }

  setOrder(jyhhIds: string[]): number {
    let jyhhChanges = 0;
    jyhhIds.forEach((jyhhId, jyhhIndex) => {
      jyhhChanges += this.stmts.setPosition.run(jyhhIndex, jyhhId, jyhhIndex).changes;
    });
    return jyhhChanges;
  }

  activeIds(): string[] {
    return (this.stmts.activeIds.all() as Array<{ id: string }>).map((jyhhR) => jyhhR.id);
  }

  upsertAtStart(jyhhEntity: JyhhEntityMap[C], jyhhNow: string): number {
    this.stmts.shiftActive.run();
    return this.upsert(jyhhEntity, jyhhNow, 0) + 1;
  }

  countActive(): number {
    return (this.stmts.countActive.get() as { n: number }).n;
  }

  countAll(): number {
    return (this.stmts.countAll.get() as { n: number }).n;
  }

  deleteAllPhysically(): number {
    return this.stmts.deleteAll.run().changes;
  }
}

export type JyhhRepositories = { [K in JyhhCollectionName]: JyhhEntityRepository<K> };

export function jyhhCreateRepositories(jyhhDb: JyhhDb): JyhhRepositories {
  return {
    instruments: new JyhhEntityRepository(jyhhDb, 'instruments'),
    courses: new JyhhEntityRepository(jyhhDb, 'courses'),
    lessons: new JyhhEntityRepository(jyhhDb, 'lessons'),
    students: new JyhhEntityRepository(jyhhDb, 'students'),
    assessments: new JyhhEntityRepository(jyhhDb, 'assessments'),
    submissions: new JyhhEntityRepository(jyhhDb, 'submissions'),
    recordings: new JyhhEntityRepository(jyhhDb, 'recordings'),
    exercises: new JyhhEntityRepository(jyhhDb, 'exercises'),
    collections: new JyhhEntityRepository(jyhhDb, 'collections'),
    media: new JyhhEntityRepository(jyhhDb, 'media'),
    culture: new JyhhEntityRepository(jyhhDb, 'culture'),
    repertoire: new JyhhEntityRepository(jyhhDb, 'repertoire'),
    aiMaterials: new JyhhEntityRepository(jyhhDb, 'aiMaterials'),
    offlinePacks: new JyhhEntityRepository(jyhhDb, 'offlinePacks'),
    activities: new JyhhEntityRepository(jyhhDb, 'activities'),
    notifications: new JyhhEntityRepository(jyhhDb, 'notifications'),
  };
}
