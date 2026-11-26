import fs from 'node:fs';
import Database from 'better-sqlite3-multiple-ciphers';
import { dbKey } from '../crypto/keyring.ts';

export type Db = Database.Database;

export interface OpenOptions {
  readonly?: boolean;
  fileMustExist?: boolean;
  key?: Buffer | null;
}

export function applyCipherKey(db: Database.Database, key: Buffer): void {
  if (key.length !== 32) throw new Error('La clave de la base debe tener 32 bytes.');
  db.pragma(`cipher='sqlcipher'`);
  db.pragma('legacy=4');
  db.pragma(`key="x'${key.toString('hex')}'"`);
}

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
    db.prepare('select count(*) as n from sqlite_master').get();
  } catch (err) {
    try {
      db.close();
    } catch {
    }
    throw err;
  }
  return db;
}

export function quickCheck(db: Db): string {
  const rows = db.pragma('quick_check') as Array<{ quick_check: string }>;
  return rows.map((r) => r.quick_check).join('; ');
}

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
