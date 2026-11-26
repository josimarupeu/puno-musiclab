// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Conversión de una instalación EN CLARO (etapas 1–3) al cifrado.
//
// Se ejecuta al iniciar, con la clave ya activa y ANTES de abrir la base. Es idempotente y segura ante cortes:
// cada archivo se cifra en un temporal, se VERIFICA (integridad + recuentos para SQLite; bytes idénticos para el
// resto) y solo entonces sustituye al original en claro, que se elimina (decisión 6). Límite documentado: en
// discos SSD y con instantáneas del sistema, borrar un archivo no garantiza que sus bloques antiguos desaparezcan.
//
// Qué se convierte: base actual (+WAL), copias de la base (y su manifiesto), bases dañadas y reemplazadas
// conservadas, copias del localStorage anterior, diario, operaciones rechazadas, registro de seguridad,
// respaldo y archivo de la auditoría (y sus copias «dañado»).
// Qué NO: keystore.json (ya protegido), installation.json (solo un identificador aleatorio).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import type { DataPaths } from '../database/paths.ts';
import { applyCipherKey, isPlainSqliteFile } from '../database/connection.ts';
import { decryptBuffer, encryptBuffer, isCipherBuffer, isCipherFile } from './cipherFile.ts';
import { openLine, openText, sealLine, sealText } from './secureFiles.ts';

export interface MigrationReport {
  database: 'converted' | 'already' | 'absent';
  backups: number;
  preserved: number;
  auxFiles: number;
  events: string[];
}

interface StateFile {
  keyId: string;
  completedAt: string | null;
  steps: Record<string, string>;
}

const stateFile = (paths: DataPaths) => path.join(paths.securityDir, 'encryption-state.json');

function readState(paths: DataPaths): StateFile | null {
  try {
    return JSON.parse(fs.readFileSync(stateFile(paths), 'utf8')) as StateFile;
  } catch {
    return null;
  }
}

function writeState(paths: DataPaths, s: StateFile): void {
  const tmp = `${stateFile(paths)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), 'utf8');
  fs.renameSync(tmp, stateFile(paths));
}

export function migrationComplete(paths: DataPaths, keyId: string): boolean {
  const s = readState(paths);
  return Boolean(s && s.keyId === keyId && s.completedAt);
}

/** Marca una instalación NUEVA como cifrada desde el principio (no hay nada que convertir). */
export function markFreshEncrypted(paths: DataPaths, keyId: string): void {
  const now = new Date().toISOString();
  writeState(paths, { keyId, completedAt: now, steps: { fresh: now } });
}

const rmAll = (base: string) => ['', '-wal', '-shm', '-journal'].forEach((s) => fs.rmSync(base + s, { force: true }));

function tableCounts(db: Database.Database): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>) {
    out[name] = (db.prepare(`SELECT count(*) n FROM "${name.replace(/"/g, '""')}"`).get() as { n: number }).n;
  }
  return out;
}

/**
 * Copia cifrada y verificada de una base EN CLARO. La fuente no se modifica (se lee con VACUUM INTO, que incluye
 * lo que esté en su WAL). Devuelve los recuentos verificados.
 */
export function encryptSqliteCopy(src: string, dest: string, key: Buffer): Record<string, number> {
  rmAll(dest);
  const source = new Database(src, { readonly: true, fileMustExist: true });
  let expected: Record<string, number>;
  try {
    expected = tableCounts(source);
    source.prepare('VACUUM INTO ?').run(dest);
  } finally {
    source.close();
  }
  const w = new Database(dest);
  try {
    w.pragma('journal_mode = DELETE');
    w.pragma(`cipher='sqlcipher'`);
    w.pragma('legacy=4');
    w.pragma(`rekey="x'${key.toString('hex')}'"`);
  } finally {
    w.close();
  }
  if (isPlainSqliteFile(dest)) throw new Error('La copia sigue en claro tras el cifrado.');
  const v = new Database(dest, { readonly: true, fileMustExist: true });
  try {
    applyCipherKey(v, key);
    const integrity = v.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error(`integrity_check de la copia cifrada: ${String(integrity)}`);
    const got = tableCounts(v);
    if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error('Los recuentos de la copia cifrada no coinciden con el original.');
    return got;
  } finally {
    v.close();
  }
}

/** Base actual: cifra en <db>.encrypting, aparta el original como <db>.plain-pending, sustituye y borra. */
function migrateLiveDatabase(paths: DataPaths, key: Buffer, events: string[]): MigrationReport['database'] {
  const db = paths.dbFile;
  const tmp = `${db}.encrypting`;
  const pending = `${db}.plain-pending`;
  // Recuperación tras un corte entre los pasos de sustitución
  if (fs.existsSync(pending)) {
    if (fs.existsSync(db) && !isPlainSqliteFile(db) && opensWithKey(db, key)) {
      rmAll(pending);
      events.push('cifrado: se completó la sustitución interrumpida de la base');
      return 'converted';
    }
    if (!fs.existsSync(db)) {
      for (const s of ['', '-wal', '-shm']) if (fs.existsSync(pending + s)) fs.renameSync(pending + s, db + s);
      events.push('cifrado: se restituyó la base en claro tras un corte; se vuelve a cifrar');
    }
  }
  rmAll(tmp);
  if (!fs.existsSync(db)) return 'absent';
  if (!isPlainSqliteFile(db)) return 'already';
  encryptSqliteCopy(db, tmp, key);
  for (const s of ['', '-wal', '-shm']) if (fs.existsSync(db + s)) fs.renameSync(db + s, pending + s);
  fs.renameSync(tmp, db);
  if (!opensWithKey(db, key)) {
    // No debería ocurrir (ya se verificó): se deshace y se detiene
    fs.renameSync(db, `${tmp}.failed`);
    for (const s of ['', '-wal', '-shm']) if (fs.existsSync(pending + s)) fs.renameSync(pending + s, db + s);
    throw new Error('La base cifrada no se pudo abrir tras la sustitución; se restituyó el original.');
  }
  rmAll(pending);
  events.push('cifrado: base de datos convertida y verificada; el original en claro se eliminó');
  return 'converted';
}

function opensWithKey(file: string, key: Buffer): boolean {
  try {
    const d = new Database(file, { readonly: true, fileMustExist: true });
    try {
      applyCipherKey(d, key);
      return d.pragma('quick_check', { simple: true }) === 'ok';
    } finally {
      d.close();
    }
  } catch {
    return false;
  }
}

const sha256File = (f: string) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');

/** Copias de la base: cada .sqlite en claro se cifra, se verifica, se actualiza su manifiesto y se borra el claro. */
function migrateBackups(paths: DataPaths, key: Buffer): number {
  if (!fs.existsSync(paths.dbBackupsDir)) return 0;
  let n = 0;
  for (const name of fs.readdirSync(paths.dbBackupsDir)) {
    const file = path.join(paths.dbBackupsDir, name);
    if (!name.endsWith('.sqlite') || !fs.statSync(file).isFile() || !isPlainSqliteFile(file)) continue;
    const tmp = `${file}.encrypting`;
    encryptSqliteCopy(file, tmp, key);
    const manifestFile = `${file}.json`;
    fs.renameSync(tmp, file); // reemplaza el claro (el cifrado ya se verificó)
    if (fs.existsSync(manifestFile)) {
      const m = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Record<string, unknown>;
      m.sha256 = sha256File(file);
      m.bytes = fs.statSync(file).size;
      m.cipher = 'sqlcipher4';
      fs.writeFileSync(`${manifestFile}.tmp`, JSON.stringify(m, null, 2), 'utf8');
      fs.renameSync(`${manifestFile}.tmp`, manifestFile);
    }
    n++;
  }
  return n;
}

/** Cifra un archivo completo en formato PMLE (verificando que se descifra igual) y reemplaza el claro. */
function sealWholeFile(file: string, key: Buffer, keyId: string): boolean {
  const plain = fs.readFileSync(file);
  if (isCipherBuffer(plain)) return false;
  const enc = encryptBuffer(plain, key, keyId);
  if (!decryptBuffer(enc, key).equals(plain)) throw new Error(`Verificación fallida al cifrar ${path.basename(file)}`);
  const tmp = `${file}.sealing`;
  fs.writeFileSync(tmp, enc);
  fs.renameSync(tmp, file);
  return true;
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/**
 * Bases dañadas/reemplazadas conservadas y copias del localStorage: cifrado de archivo completo (PMLE).
 * Se ejecuta UNA vez por activación: lo conservado después ya procede de una base cifrada.
 */
function migratePreserved(paths: DataPaths, key: Buffer, keyId: string): number {
  let n = 0;
  for (const f of [...walk(paths.corruptDir), ...walk(paths.replacedDir), ...walk(paths.legacyBackupsDir)]) {
    if (f.endsWith('.sealing')) {
      fs.rmSync(f, { force: true });
      continue;
    }
    if (isCipherFile(f)) continue;
    if (sealWholeFile(f, key, keyId)) n++;
  }
  return n;
}

/** Archivos auxiliares: se reescriben con la clave aux (la activa) en su formato de lectura habitual. */
function migrateAux(paths: DataPaths): number {
  let n = 0;
  const skip = new Set(['keystore.json', 'keystore.json.prev', 'encryption-state.json', 'test-db-key.hex']);
  const files = [...walk(paths.journalDir), ...walk(paths.securityDir), ...walk(paths.auditDir)];
  for (const f of files) {
    const base = path.basename(f);
    if (skip.has(base) || base.endsWith('.tmp') || base.endsWith('.sealing')) continue;
    if (base === 'audit-fallback.jsonl') {
      const text = fs.readFileSync(f, 'utf8');
      const lines = text.split('\n').filter((l) => l.trim());
      if (lines.every((l) => l.startsWith('PMLE1:'))) continue;
      const sealed = lines.map((l) => sealLine(openLine(l)));
      if (sealed.some((l, i) => openLine(l) !== openLine(lines[i]))) throw new Error('Verificación fallida al cifrar el respaldo de la auditoría');
      fs.writeFileSync(`${f}.sealing`, sealed.length ? sealed.join('\n') + '\n' : '', 'utf8');
      fs.renameSync(`${f}.sealing`, f);
      n++;
      continue;
    }
    const raw = fs.readFileSync(f);
    if (isCipherBuffer(raw)) continue;
    const text = openText(raw);
    const sealed = sealText(text);
    if (openText(sealed) !== text) throw new Error(`Verificación fallida al cifrar ${base}`);
    fs.writeFileSync(`${f}.sealing`, sealed);
    fs.renameSync(`${f}.sealing`, f);
    n++;
  }
  return n;
}

/**
 * Conversión completa. `dbKey` es la clave SQLCipher; `auxKey`/`keyId` se usan para el resto (la clave aux
 * también debe estar activa en el anillo, porque secureFiles la toma de allí).
 */
export function migrateToEncrypted(paths: DataPaths, keys: { dbKey: Buffer; auxKey: Buffer; keyId: string }): MigrationReport {
  const events: string[] = [];
  const state: StateFile = readState(paths)?.keyId === keys.keyId ? readState(paths)! : { keyId: keys.keyId, completedAt: null, steps: {} };
  const report: MigrationReport = { database: 'already', backups: 0, preserved: 0, auxFiles: 0, events };
  report.database = migrateLiveDatabase(paths, keys.dbKey, events);
  report.backups = migrateBackups(paths, keys.dbKey);
  if (report.backups) events.push(`cifrado: ${report.backups} copia(s) de la base convertidas`);
  if (!state.steps.preserved) {
    report.preserved = migratePreserved(paths, keys.auxKey, keys.keyId);
    state.steps.preserved = new Date().toISOString();
    writeState(paths, state);
    if (report.preserved) events.push(`cifrado: ${report.preserved} archivo(s) conservados cifrados`);
  }
  report.auxFiles = migrateAux(paths);
  if (report.auxFiles) events.push(`cifrado: ${report.auxFiles} archivo(s) auxiliares cifrados`);
  state.completedAt = new Date().toISOString();
  writeState(paths, state);
  return report;
}
