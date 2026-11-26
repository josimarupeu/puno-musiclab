import {
  JYHH_COLLECTIONS,
  type JyhhApplyResult,
  type JyhhChangeBatch,
  type JyhhCollectionName,
  type JyhhEntityMap,
  type JyhhInvalidItem,
  type JyhhPersistedSnapshot,
} from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhActiveUserRole } from '../../frontend/types/JyhhMusiclab.ts';
import { JYHH_DATA_TABLES } from '../repository/migraciones/index.ts';
import { JyhhSimulatedIoError, type JyhhDbContext } from './JyhhContext.ts';

export const JYHH_ACTIVE_ROLE_KEY = 'activeRole';

export function jyhhLoadSnapshot(jyhhCtx: JyhhDbContext): JyhhPersistedSnapshot {
  const jyhhOut = {} as JyhhPersistedSnapshot;
  for (const jyhhC of JYHH_COLLECTIONS) {
    (jyhhOut as unknown as Record<JyhhCollectionName, unknown[]>)[jyhhC] = jyhhCtx.repos[jyhhC].listActive();
  }
  jyhhOut.activeRole = jyhhCtx.system.setting<JyhhActiveUserRole>(JYHH_ACTIVE_ROLE_KEY) ?? 'docente';
  return jyhhOut;
}

export function jyhhCountActive(jyhhCtx: JyhhDbContext): Record<JyhhCollectionName, number> {
  const jyhhCounts = {} as Record<JyhhCollectionName, number>;
  for (const jyhhC of JYHH_COLLECTIONS) jyhhCounts[jyhhC] = jyhhCtx.repos[jyhhC].countActive();
  return jyhhCounts;
}

export function jyhhIsDataEmpty(jyhhCtx: JyhhDbContext): boolean {
  return JYHH_DATA_TABLES.every((jyhhT) => (jyhhCtx.db.prepare(`SELECT count(*) AS n FROM ${jyhhT}`).get() as { n: number }).n === 0);
}

export class JyhhConstraintFailure extends Error {
  constructor(public readonly invalid: JyhhInvalidItem[]) {
    super(`${invalid.length} registro(s) violan restricciones de la base de datos.`);
    this.name = 'ConstraintFailure';
  }
}

export function jyhhForeignKeyProblems(jyhhCtx: JyhhDbContext): JyhhInvalidItem[] {
  const jyhhRows = jyhhCtx.db.pragma('foreign_key_check') as Array<{ table: string; rowid: number; parent: string }>;
  return jyhhRows.map((jyhhR) => {
    const jyhhCollection = JYHH_COLLECTIONS.find((jyhhC) => jyhhCtx.repos[jyhhC].def.table === jyhhR.table) ?? 'batch';
    const jyhhIdRow = jyhhCtx.db.prepare(`SELECT id FROM ${jyhhCtx.repos[jyhhCollection as JyhhCollectionName]?.def.table ?? jyhhR.table} WHERE rowid = ?`).get(jyhhR.rowid) as
      | { id: string }
      | undefined;
    return { collection: jyhhCollection, id: jyhhIdRow?.id ?? null, issues: [`referencia inexistente en ${jyhhR.parent}`] } as JyhhInvalidItem;
  });
}

export function jyhhApplyChanges(jyhhCtx: JyhhDbContext, jyhhBatch: JyhhChangeBatch): JyhhApplyResult {
  const jyhhNow = jyhhCtx.now();
  let jyhhWritten = 0;
  const jyhhRun = jyhhCtx.db.transaction(() => {
    if (jyhhCtx.hooks && jyhhCtx.hooks.failNextWrites > 0) {
      jyhhCtx.hooks.failNextWrites -= 1;
      throw new JyhhSimulatedIoError();
    }
    jyhhCtx.db.pragma('defer_foreign_keys = ON');
    if (jyhhBatch.settings?.activeRole) {
      jyhhWritten += jyhhCtx.system.putSetting(JYHH_ACTIVE_ROLE_KEY, jyhhBatch.settings.activeRole, jyhhNow);
    }
    for (const jyhhC of JYHH_COLLECTIONS) {
      for (const jyhhId of jyhhBatch.deletes[jyhhC] ?? []) jyhhWritten += jyhhCtx.repos[jyhhC].softDelete(jyhhId, jyhhNow);
    }
    const jyhhInvalid: JyhhInvalidItem[] = [];
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhItems = (jyhhBatch.upserts[jyhhC] ?? []) as JyhhEntityMap[typeof jyhhC][];
      for (const jyhhItem of jyhhItems) {
        try {
          jyhhWritten += (jyhhCtx.repos[jyhhC] as { upsert(e: unknown, now: string): number }).upsert(jyhhItem, jyhhNow);
        } catch (jyhhErr) {
          const jyhhCode = (jyhhErr as { code?: string }).code ?? '';
          if (!jyhhCode.startsWith('SQLITE_CONSTRAINT')) throw jyhhErr;
          jyhhInvalid.push({ collection: jyhhC, id: (jyhhItem as { id: string }).id, issues: [jyhhHumanConstraint(jyhhCode, (jyhhErr as Error).message)] });
        }
      }
    }
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhIds = jyhhBatch.order[jyhhC];
      if (jyhhIds) jyhhWritten += jyhhCtx.repos[jyhhC].setOrder(jyhhIds);
    }
    jyhhInvalid.push(...jyhhForeignKeyProblems(jyhhCtx));
    if (jyhhInvalid.length) throw new JyhhConstraintFailure(jyhhInvalid);
  });
  jyhhRun();
  if (jyhhWritten > 0) jyhhCtx.dirty = true;
  return { seq: jyhhBatch.seq, written: jyhhWritten };
}

function jyhhHumanConstraint(jyhhCode: string, jyhhMessage: string): string {
  if (jyhhCode === 'SQLITE_CONSTRAINT_UNIQUE') return `valor duplicado (${jyhhMessage.replace(/^UNIQUE constraint failed: /, '')})`;
  if (jyhhCode === 'SQLITE_CONSTRAINT_NOTNULL') return `falta un valor obligatorio (${jyhhMessage.replace(/^NOT NULL constraint failed: /, '')})`;
  if (jyhhCode === 'SQLITE_CONSTRAINT_CHECK') return 'valor fuera de lo permitido';
  return jyhhMessage;
}
