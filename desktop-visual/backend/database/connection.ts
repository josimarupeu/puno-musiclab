// Puno MusicLab · Autor: JYHH · 2026
import fs from 'node:fs';
import Database from 'better-sqlite3-multiple-ciphers';
import { dbKey } from '../crypto/keyring.ts';

export type Db = Database.Database;

export interface OpenOptions {
  readonly?: boolean;
  fileMustExist?: boolean;
  /**
   * Etapa 4 (SEC-1): clave SQLCipher de 32 bytes. Si no se indica, se usa la clave activa (si el cifrado está
   * activado); null fuerza la apertura SIN clave (solo para leer bases en claro durante la migración al cifrado).
   */
  key?: Buffer | null;
}

/** Aplica el cifrado compatible con SQLCipher 4 con clave en bruto (sin derivación). Debe ir ANTES de leer. */
export function applyCipherKey(db: Database.Database, key: Buffer): void {
  if (key.length !== 32) throw new Error('La clave de la base debe tener 32 bytes.');
  db.pragma(`cipher='sqlcipher'`);
  db.pragma('legacy=4');
  db.pragma(`key="x'${key.toString('hex')}'"`);
}

/** true si el archivo es una base SQLite EN CLARO (cabecera estándar). */
export function isPlainSqliteFile(file: string): boolean {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const b = Buffer.alloc(16);
      return fs.readSync(fd, b, 0, 16, 0) === 16 && b.toString('latin1') === 'SQLite format 3\u0000';
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * Abre la base con la configuración de Puno MusicLab:
 * WAL, claves foráneas, synchronous=FULL (máxima durabilidad) y busy_timeout.
 * Lanza un error si el archivo no es una base SQLite válida.
 */
export function openDatabase(file: string, opts: OpenOptions = {}): Db {
  const db = new Database(file, {
    readonly: Boolean(opts.readonly),
    fileMustExist: Boolean(opts.readonly || opts.fileMustExist),
  });
  try {
    const key = opts.key === undefined ? dbKey() : opts.key;
    if (key) applyCipherKey(db, key);
    if (!opts.readonly) db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = FULL');
    db.pragma('busy_timeout = 5000');
    // Fuerza la lectura de la cabecera: falla aquí si el archivo está dañado
    db.prepare('select count(*) as n from sqlite_master').get();
  } catch (err) {
    try {
      db.close();
    } catch {
      /* ignorar */
    }
    throw err;
  }
  return db;
}

/** Comprobación rápida de integridad (quick_check). Devuelve 'ok' si la base está sana. */
export function quickCheck(db: Db): string {
  const rows = db.pragma('quick_check') as Array<{ quick_check: string }>;
  return rows.map((r) => r.quick_check).join('; ');
}

/** Comprobación completa de integridad (integrity_check). */
export function integrityCheck(db: Db): string {
  const rows = db.pragma('integrity_check') as Array<{ integrity_check: string }>;
  return rows.map((r) => r.integrity_check).join('; ');
}

export function sqliteVersion(db: Db): string {
  return (db.prepare('select sqlite_version() as v').get() as { v: string }).v;
}

export function nowIso(): string {
  return new Date().toISOString();
}
