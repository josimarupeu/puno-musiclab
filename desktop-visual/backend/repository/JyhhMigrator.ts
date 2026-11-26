import { createHash } from 'node:crypto';
import type { JyhhDb } from './JyhhConnection.ts';

export interface JyhhMigration {
  version: number;
  name: string;
  sql: string;
}

export type JyhhMigrationErrorCode =
  | 'DB_NEWER'
  | 'CHECKSUM_MISMATCH'
  | 'UNKNOWN_APPLIED'
  | 'INCONSISTENT'
  | 'BACKUP_FAILED'
  | 'FAILED';

export class JyhhMigrationError extends Error {
  constructor(
    public readonly code: JyhhMigrationErrorCode,
    jyhhMessage: string,
    public readonly version?: number
  ) {
    super(jyhhMessage);
    this.name = 'MigrationError';
  }
}

export interface JyhhMigrationReport {
  from: number;
  to: number;
  applied: number[];
}

export const JYHH_SCHEMA_MIGRATIONS_DDL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    TEXT NOT NULL,
  applied_at  TEXT NOT NULL,
  duration_ms INTEGER NOT NULL
);`;

export function jyhhChecksumOf(jyhhM: JyhhMigration): string {
  return createHash('sha256').update(jyhhM.sql, 'utf8').digest('hex');
}

export function jyhhGetSchemaVersion(jyhhDb: JyhhDb): number {
  return jyhhDb.pragma('user_version', { simple: true }) as number;
}

export function jyhhLatestVersion(jyhhMigrations: JyhhMigration[]): number {
  return jyhhMigrations.reduce((jyhhMax, jyhhM) => Math.max(jyhhMax, jyhhM.version), 0);
}

export function jyhhVerifyAppliedMigrations(jyhhDb: JyhhDb, jyhhMigrations: JyhhMigration[]): number {
  const jyhhCurrent = jyhhGetSchemaVersion(jyhhDb);
  const jyhhLatest = jyhhLatestVersion(jyhhMigrations);
  if (jyhhCurrent > jyhhLatest) {
    throw new JyhhMigrationError(
      'DB_NEWER',
      `La base de datos usa el esquema v${jyhhCurrent}, más nuevo que el que conoce esta versión de la aplicación (v${jyhhLatest}).`
    );
  }
  const jyhhHasTable = jyhhDb
    .prepare("select count(*) as n from sqlite_master where type = 'table' and name = 'schema_migrations'")
    .get() as { n: number };
  if (!jyhhHasTable.n) {
    if (jyhhCurrent !== 0) {
      throw new JyhhMigrationError('INCONSISTENT', `La base indica el esquema v${jyhhCurrent} pero no tiene registro de migraciones.`);
    }
    return jyhhCurrent;
  }
  const jyhhRows = jyhhDb.prepare('select version, name, checksum from schema_migrations order by version').all() as Array<{
    version: number;
    name: string;
    checksum: string;
  }>;
  for (const jyhhRow of jyhhRows) {
    const jyhhKnown = jyhhMigrations.find((jyhhM) => jyhhM.version === jyhhRow.version);
    if (!jyhhKnown) {
      throw new JyhhMigrationError('UNKNOWN_APPLIED', `La migración v${jyhhRow.version} aplicada en la base no es conocida.`, jyhhRow.version);
    }
    if (jyhhChecksumOf(jyhhKnown) !== jyhhRow.checksum) {
      throw new JyhhMigrationError(
        'CHECKSUM_MISMATCH',
        `La migración v${jyhhRow.version} (${jyhhKnown.name}) no coincide con la aplicada en la base: el archivo de migración fue modificado.`,
        jyhhRow.version
      );
    }
  }
  const jyhhMaxApplied = jyhhRows.reduce((jyhhMax, jyhhR) => Math.max(jyhhMax, jyhhR.version), 0);
  if (jyhhMaxApplied !== jyhhCurrent) {
    throw new JyhhMigrationError('INCONSISTENT', `user_version (${jyhhCurrent}) no coincide con la última migración registrada (${jyhhMaxApplied}).`);
  }
  return jyhhCurrent;
}

export interface JyhhMigrateOptions {
  beforeMigrate?: (from: number, to: number) => void;
}

export function jyhhMigrate(jyhhDb: JyhhDb, jyhhMigrations: JyhhMigration[], jyhhOpts: JyhhMigrateOptions = {}): JyhhMigrationReport {
  const jyhhSorted = [...jyhhMigrations].sort((jyhhA, jyhhB) => jyhhA.version - jyhhB.version);
  jyhhSorted.forEach((jyhhM, jyhhI) => {
    if (jyhhM.version !== jyhhI + 1) throw new Error(`Las migraciones deben ser consecutivas desde 1 (encontrada v${jyhhM.version}).`);
  });

  const jyhhFrom = jyhhVerifyAppliedMigrations(jyhhDb, jyhhSorted);
  const jyhhPending = jyhhSorted.filter((jyhhM) => jyhhM.version > jyhhFrom);
  if (jyhhPending.length === 0) return { from: jyhhFrom, to: jyhhFrom, applied: [] };

  if (jyhhFrom > 0 && jyhhOpts.beforeMigrate) {
    try {
      jyhhOpts.beforeMigrate(jyhhFrom, jyhhLatestVersion(jyhhSorted));
    } catch (jyhhErr) {
      throw new JyhhMigrationError(
        'BACKUP_FAILED',
        `No se pudo crear la copia de seguridad previa a la migración; no se modificó la base. ${(jyhhErr as Error).message}`
      );
    }
  }

  jyhhDb.exec(JYHH_SCHEMA_MIGRATIONS_DDL);
  const jyhhInsert = jyhhDb.prepare(
    'insert into schema_migrations (version, name, checksum, applied_at, duration_ms) values (?, ?, ?, ?, ?)'
  );
  const jyhhApplied: number[] = [];
  for (const jyhhM of jyhhPending) {
    const jyhhStarted = Date.now();
    const jyhhRun = jyhhDb.transaction(() => {
      jyhhDb.exec(jyhhM.sql);
      jyhhInsert.run(jyhhM.version, jyhhM.name, jyhhChecksumOf(jyhhM), new Date().toISOString(), Date.now() - jyhhStarted);
      jyhhDb.pragma(`user_version = ${Number(jyhhM.version)}`);
    });
    try {
      jyhhRun();
    } catch (jyhhErr) {
      throw new JyhhMigrationError('FAILED', `La migración v${jyhhM.version} (${jyhhM.name}) falló y se revirtió: ${(jyhhErr as Error).message}`, jyhhM.version);
    }
    jyhhApplied.push(jyhhM.version);
  }
  return { from: jyhhFrom, to: jyhhApplied[jyhhApplied.length - 1], applied: jyhhApplied };
}
