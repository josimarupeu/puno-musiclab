// Puno MusicLab · Autor: JYHH · 2026
import { createHash } from 'node:crypto';
import type { Db } from './connection.ts';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export type MigrationErrorCode =
  | 'DB_NEWER'
  | 'CHECKSUM_MISMATCH'
  | 'UNKNOWN_APPLIED'
  | 'INCONSISTENT'
  | 'BACKUP_FAILED'
  | 'FAILED';

export class MigrationError extends Error {
  constructor(
    public readonly code: MigrationErrorCode,
    message: string,
    public readonly version?: number
  ) {
    super(message);
    this.name = 'MigrationError';
  }
}

export interface MigrationReport {
  from: number;
  to: number;
  applied: number[];
}

export const SCHEMA_MIGRATIONS_DDL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    TEXT NOT NULL,
  applied_at  TEXT NOT NULL,
  duration_ms INTEGER NOT NULL
);`;

export function checksumOf(m: Migration): string {
  return createHash('sha256').update(m.sql, 'utf8').digest('hex');
}

export function getSchemaVersion(db: Db): number {
  return db.pragma('user_version', { simple: true }) as number;
}

export function latestVersion(migrations: Migration[]): number {
  return migrations.reduce((max, m) => Math.max(max, m.version), 0);
}

/**
 * Verifica que las migraciones aplicadas coinciden con las conocidas (versión y checksum).
 * No modifica la base. Lanza MigrationError si hay incoherencias.
 */
export function verifyAppliedMigrations(db: Db, migrations: Migration[]): number {
  const current = getSchemaVersion(db);
  const latest = latestVersion(migrations);
  if (current > latest) {
    throw new MigrationError(
      'DB_NEWER',
      `La base de datos usa el esquema v${current}, más nuevo que el que conoce esta versión de la aplicación (v${latest}).`
    );
  }
  const hasTable = db
    .prepare("select count(*) as n from sqlite_master where type = 'table' and name = 'schema_migrations'")
    .get() as { n: number };
  if (!hasTable.n) {
    if (current !== 0) {
      throw new MigrationError('INCONSISTENT', `La base indica el esquema v${current} pero no tiene registro de migraciones.`);
    }
    return current;
  }
  const rows = db.prepare('select version, name, checksum from schema_migrations order by version').all() as Array<{
    version: number;
    name: string;
    checksum: string;
  }>;
  for (const row of rows) {
    const known = migrations.find((m) => m.version === row.version);
    if (!known) {
      throw new MigrationError('UNKNOWN_APPLIED', `La migración v${row.version} aplicada en la base no es conocida.`, row.version);
    }
    if (checksumOf(known) !== row.checksum) {
      throw new MigrationError(
        'CHECKSUM_MISMATCH',
        `La migración v${row.version} (${known.name}) no coincide con la aplicada en la base: el archivo de migración fue modificado.`,
        row.version
      );
    }
  }
  const maxApplied = rows.reduce((max, r) => Math.max(max, r.version), 0);
  if (maxApplied !== current) {
    throw new MigrationError('INCONSISTENT', `user_version (${current}) no coincide con la última migración registrada (${maxApplied}).`);
  }
  return current;
}

export interface MigrateOptions {
  /** Se llama antes de migrar una base que ya tenía datos (copia de seguridad obligatoria). */
  beforeMigrate?: (from: number, to: number) => void;
}

/**
 * Aplica las migraciones pendientes, cada una en su propia transacción.
 * Si una migración falla, se revierte y se lanza MigrationError('FAILED').
 */
export function migrate(db: Db, migrations: Migration[], opts: MigrateOptions = {}): MigrationReport {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  sorted.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Las migraciones deben ser consecutivas desde 1 (encontrada v${m.version}).`);
  });

  const from = verifyAppliedMigrations(db, sorted);
  const pending = sorted.filter((m) => m.version > from);
  if (pending.length === 0) return { from, to: from, applied: [] };

  if (from > 0 && opts.beforeMigrate) {
    try {
      opts.beforeMigrate(from, latestVersion(sorted));
    } catch (err) {
      throw new MigrationError(
        'BACKUP_FAILED',
        `No se pudo crear la copia de seguridad previa a la migración; no se modificó la base. ${(err as Error).message}`
      );
    }
  }

  db.exec(SCHEMA_MIGRATIONS_DDL);
  const insert = db.prepare(
    'insert into schema_migrations (version, name, checksum, applied_at, duration_ms) values (?, ?, ?, ?, ?)'
  );
  const applied: number[] = [];
  for (const m of pending) {
    const started = Date.now();
    const run = db.transaction(() => {
      db.exec(m.sql);
      insert.run(m.version, m.name, checksumOf(m), new Date().toISOString(), Date.now() - started);
      db.pragma(`user_version = ${Number(m.version)}`);
    });
    try {
      run();
    } catch (err) {
      throw new MigrationError('FAILED', `La migración v${m.version} (${m.name}) falló y se revirtió: ${(err as Error).message}`, m.version);
    }
    applied.push(m.version);
  }
  return { from, to: applied[applied.length - 1], applied };
}
