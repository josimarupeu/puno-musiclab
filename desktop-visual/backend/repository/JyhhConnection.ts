import fs from 'node:fs';
import Database from 'better-sqlite3-multiple-ciphers';
import { jyhhDbKey } from '../seguridad/JyhhKeyring.ts';

export type JyhhDb = Database.Database;

export interface JyhhOpenOptions {
  readonly?: boolean;
  fileMustExist?: boolean;
  key?: Buffer | null;
}

export function jyhhApplyCipherKey(jyhhDb: Database.Database, jyhhKey: Buffer): void {
  if (jyhhKey.length !== 32) throw new Error('La clave de la base debe tener 32 bytes.');
  jyhhDb.pragma(`cipher='sqlcipher'`);
  jyhhDb.pragma('legacy=4');
  jyhhDb.pragma(`key="x'${jyhhKey.toString('hex')}'"`);
}

export function jyhhIsPlainSqliteFile(jyhhFile: string): boolean {
  try {
    const jyhhFd = fs.openSync(jyhhFile, 'r');
    try {
      const jyhhB = Buffer.alloc(16);
      return fs.readSync(jyhhFd, jyhhB, 0, 16, 0) === 16 && jyhhB.toString('latin1') === 'SQLite format 3\u0000';
    } finally {
      fs.closeSync(jyhhFd);
    }
  } catch {
    return false;
  }
}

export function jyhhOpenDatabase(jyhhFile: string, jyhhOpts: JyhhOpenOptions = {}): JyhhDb {
  const jyhhDb = new Database(jyhhFile, {
    readonly: Boolean(jyhhOpts.readonly),
    fileMustExist: Boolean(jyhhOpts.readonly || jyhhOpts.fileMustExist),
  });
  try {
    const jyhhKey = jyhhOpts.key === undefined ? jyhhDbKey() : jyhhOpts.key;
    if (jyhhKey) jyhhApplyCipherKey(jyhhDb, jyhhKey);
    if (!jyhhOpts.readonly) jyhhDb.pragma('journal_mode = WAL');
    jyhhDb.pragma('foreign_keys = ON');
    jyhhDb.pragma('synchronous = FULL');
    jyhhDb.pragma('busy_timeout = 5000');
    jyhhDb.prepare('select count(*) as n from sqlite_master').get();
  } catch (jyhhErr) {
    try {
      jyhhDb.close();
    } catch {
    }
    throw jyhhErr;
  }
  return jyhhDb;
}

export function jyhhQuickCheck(jyhhDb: JyhhDb): string {
  const jyhhRows = jyhhDb.pragma('quick_check') as Array<{ quick_check: string }>;
  return jyhhRows.map((jyhhR) => jyhhR.quick_check).join('; ');
}

export function jyhhIntegrityCheck(jyhhDb: JyhhDb): string {
  const jyhhRows = jyhhDb.pragma('integrity_check') as Array<{ integrity_check: string }>;
  return jyhhRows.map((jyhhR) => jyhhR.integrity_check).join('; ');
}

export function jyhhSqliteVersion(jyhhDb: JyhhDb): string {
  return (jyhhDb.prepare('select sqlite_version() as v').get() as { v: string }).v;
}

export function jyhhNowIso(): string {
  return new Date().toISOString();
}
