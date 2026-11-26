import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import type { JyhhDataPaths } from '../config/JyhhPaths.ts';
import { jyhhApplyCipherKey, jyhhIsPlainSqliteFile } from '../repository/JyhhConnection.ts';
import { jyhhDecryptBuffer, jyhhEncryptBuffer, jyhhIsCipherBuffer, jyhhIsCipherFile } from './JyhhCipherFile.ts';
import { jyhhOpenLine, jyhhOpenText, jyhhSealLine, jyhhSealText } from './JyhhSecureFiles.ts';

export interface JyhhMigrationReport {
  database: 'converted' | 'already' | 'absent';
  backups: number;
  preserved: number;
  auxFiles: number;
  events: string[];
}

interface JyhhStateFile {
  keyId: string;
  completedAt: string | null;
  steps: Record<string, string>;
}

const jyhhStateFile = (jyhhPaths: JyhhDataPaths) => path.join(jyhhPaths.securityDir, 'encryption-state.json');

function jyhhReadState(jyhhPaths: JyhhDataPaths): JyhhStateFile | null {
  try {
    return JSON.parse(fs.readFileSync(jyhhStateFile(jyhhPaths), 'utf8')) as JyhhStateFile;
  } catch {
    return null;
  }
}

function jyhhWriteState(jyhhPaths: JyhhDataPaths, jyhhS: JyhhStateFile): void {
  const jyhhTmp = `${jyhhStateFile(jyhhPaths)}.tmp`;
  fs.writeFileSync(jyhhTmp, JSON.stringify(jyhhS, null, 2), 'utf8');
  fs.renameSync(jyhhTmp, jyhhStateFile(jyhhPaths));
}

export function jyhhMigrationComplete(jyhhPaths: JyhhDataPaths, jyhhKeyId: string): boolean {
  const jyhhS = jyhhReadState(jyhhPaths);
  return Boolean(jyhhS && jyhhS.keyId === jyhhKeyId && jyhhS.completedAt);
}

export function jyhhMarkFreshEncrypted(jyhhPaths: JyhhDataPaths, jyhhKeyId: string): void {
  const jyhhNow = new Date().toISOString();
  jyhhWriteState(jyhhPaths, { keyId: jyhhKeyId, completedAt: jyhhNow, steps: { fresh: jyhhNow } });
}

const jyhhRmAll = (jyhhBase: string) => ['', '-wal', '-shm', '-journal'].forEach((jyhhS) => fs.rmSync(jyhhBase + jyhhS, { force: true }));

function jyhhTableCounts(jyhhDb: Database.Database): Record<string, number> {
  const jyhhOut: Record<string, number> = {};
  for (const { name: jyhhName } of jyhhDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>) {
    jyhhOut[jyhhName] = (jyhhDb.prepare(`SELECT count(*) n FROM "${jyhhName.replace(/"/g, '""')}"`).get() as { n: number }).n;
  }
  return jyhhOut;
}

export function jyhhEncryptSqliteCopy(jyhhSrc: string, jyhhDest: string, jyhhKey: Buffer): Record<string, number> {
  jyhhRmAll(jyhhDest);
  const jyhhSource = new Database(jyhhSrc, { readonly: true, fileMustExist: true });
  let jyhhExpected: Record<string, number>;
  try {
    jyhhExpected = jyhhTableCounts(jyhhSource);
    jyhhSource.prepare('VACUUM INTO ?').run(jyhhDest);
  } finally {
    jyhhSource.close();
  }
  const jyhhW = new Database(jyhhDest);
  try {
    jyhhW.pragma('journal_mode = DELETE');
    jyhhW.pragma(`cipher='sqlcipher'`);
    jyhhW.pragma('legacy=4');
    jyhhW.pragma(`rekey="x'${jyhhKey.toString('hex')}'"`);
  } finally {
    jyhhW.close();
  }
  if (jyhhIsPlainSqliteFile(jyhhDest)) throw new Error('La copia sigue en claro tras el cifrado.');
  const jyhhV = new Database(jyhhDest, { readonly: true, fileMustExist: true });
  try {
    jyhhApplyCipherKey(jyhhV, jyhhKey);
    const jyhhIntegrity = jyhhV.pragma('integrity_check', { simple: true });
    if (jyhhIntegrity !== 'ok') throw new Error(`integrity_check de la copia cifrada: ${String(jyhhIntegrity)}`);
    const jyhhGot = jyhhTableCounts(jyhhV);
    if (JSON.stringify(jyhhGot) !== JSON.stringify(jyhhExpected)) throw new Error('Los recuentos de la copia cifrada no coinciden con el original.');
    return jyhhGot;
  } finally {
    jyhhV.close();
  }
}

function jyhhMigrateLiveDatabase(jyhhPaths: JyhhDataPaths, jyhhKey: Buffer, jyhhEvents: string[]): JyhhMigrationReport['database'] {
  const jyhhDb = jyhhPaths.dbFile;
  const jyhhTmp = `${jyhhDb}.encrypting`;
  const jyhhPending = `${jyhhDb}.plain-pending`;
  if (fs.existsSync(jyhhPending)) {
    if (fs.existsSync(jyhhDb) && !jyhhIsPlainSqliteFile(jyhhDb) && jyhhOpensWithKey(jyhhDb, jyhhKey)) {
      jyhhRmAll(jyhhPending);
      jyhhEvents.push('cifrado: se completó la sustitución interrumpida de la base');
      return 'converted';
    }
    if (!fs.existsSync(jyhhDb)) {
      for (const jyhhS of ['', '-wal', '-shm']) if (fs.existsSync(jyhhPending + jyhhS)) fs.renameSync(jyhhPending + jyhhS, jyhhDb + jyhhS);
      jyhhEvents.push('cifrado: se restituyó la base en claro tras un corte; se vuelve a cifrar');
    }
  }
  jyhhRmAll(jyhhTmp);
  if (!fs.existsSync(jyhhDb)) return 'absent';
  if (!jyhhIsPlainSqliteFile(jyhhDb)) return 'already';
  jyhhEncryptSqliteCopy(jyhhDb, jyhhTmp, jyhhKey);
  for (const jyhhS of ['', '-wal', '-shm']) if (fs.existsSync(jyhhDb + jyhhS)) fs.renameSync(jyhhDb + jyhhS, jyhhPending + jyhhS);
  fs.renameSync(jyhhTmp, jyhhDb);
  if (!jyhhOpensWithKey(jyhhDb, jyhhKey)) {
    fs.renameSync(jyhhDb, `${jyhhTmp}.failed`);
    for (const jyhhS of ['', '-wal', '-shm']) if (fs.existsSync(jyhhPending + jyhhS)) fs.renameSync(jyhhPending + jyhhS, jyhhDb + jyhhS);
    throw new Error('La base cifrada no se pudo abrir tras la sustitución; se restituyó el original.');
  }
  jyhhRmAll(jyhhPending);
  jyhhEvents.push('cifrado: base de datos convertida y verificada; el original en claro se eliminó');
  return 'converted';
}

function jyhhOpensWithKey(jyhhFile: string, jyhhKey: Buffer): boolean {
  try {
    const jyhhD = new Database(jyhhFile, { readonly: true, fileMustExist: true });
    try {
      jyhhApplyCipherKey(jyhhD, jyhhKey);
      return jyhhD.pragma('quick_check', { simple: true }) === 'ok';
    } finally {
      jyhhD.close();
    }
  } catch {
    return false;
  }
}

const jyhhSha256File = (jyhhF: string) => createHash('sha256').update(fs.readFileSync(jyhhF)).digest('hex');

function jyhhMigrateBackups(jyhhPaths: JyhhDataPaths, jyhhKey: Buffer): number {
  if (!fs.existsSync(jyhhPaths.dbBackupsDir)) return 0;
  let jyhhN = 0;
  for (const jyhhName of fs.readdirSync(jyhhPaths.dbBackupsDir)) {
    const jyhhFile = path.join(jyhhPaths.dbBackupsDir, jyhhName);
    if (!jyhhName.endsWith('.sqlite') || !fs.statSync(jyhhFile).isFile() || !jyhhIsPlainSqliteFile(jyhhFile)) continue;
    const jyhhTmp = `${jyhhFile}.encrypting`;
    jyhhEncryptSqliteCopy(jyhhFile, jyhhTmp, jyhhKey);
    const jyhhManifestFile = `${jyhhFile}.json`;
    fs.renameSync(jyhhTmp, jyhhFile);
    if (fs.existsSync(jyhhManifestFile)) {
      const jyhhM = JSON.parse(fs.readFileSync(jyhhManifestFile, 'utf8')) as Record<string, unknown>;
      jyhhM.sha256 = jyhhSha256File(jyhhFile);
      jyhhM.bytes = fs.statSync(jyhhFile).size;
      jyhhM.cipher = 'sqlcipher4';
      fs.writeFileSync(`${jyhhManifestFile}.tmp`, JSON.stringify(jyhhM, null, 2), 'utf8');
      fs.renameSync(`${jyhhManifestFile}.tmp`, jyhhManifestFile);
    }
    jyhhN++;
  }
  return jyhhN;
}

function jyhhSealWholeFile(jyhhFile: string, jyhhKey: Buffer, jyhhKeyId: string): boolean {
  const jyhhPlain = fs.readFileSync(jyhhFile);
  if (jyhhIsCipherBuffer(jyhhPlain)) return false;
  const jyhhEnc = jyhhEncryptBuffer(jyhhPlain, jyhhKey, jyhhKeyId);
  if (!jyhhDecryptBuffer(jyhhEnc, jyhhKey).equals(jyhhPlain)) throw new Error(`Verificación fallida al cifrar ${path.basename(jyhhFile)}`);
  const jyhhTmp = `${jyhhFile}.sealing`;
  fs.writeFileSync(jyhhTmp, jyhhEnc);
  fs.renameSync(jyhhTmp, jyhhFile);
  return true;
}

function jyhhWalk(jyhhDir: string): string[] {
  if (!fs.existsSync(jyhhDir)) return [];
  const jyhhOut: string[] = [];
  for (const jyhhE of fs.readdirSync(jyhhDir, { withFileTypes: true })) {
    const jyhhP = path.join(jyhhDir, jyhhE.name);
    if (jyhhE.isDirectory()) jyhhOut.push(...jyhhWalk(jyhhP));
    else if (jyhhE.isFile()) jyhhOut.push(jyhhP);
  }
  return jyhhOut;
}

function jyhhMigratePreserved(jyhhPaths: JyhhDataPaths, jyhhKey: Buffer, jyhhKeyId: string): number {
  let jyhhN = 0;
  for (const jyhhF of [...jyhhWalk(jyhhPaths.corruptDir), ...jyhhWalk(jyhhPaths.replacedDir), ...jyhhWalk(jyhhPaths.legacyBackupsDir)]) {
    if (jyhhF.endsWith('.sealing')) {
      fs.rmSync(jyhhF, { force: true });
      continue;
    }
    if (jyhhIsCipherFile(jyhhF)) continue;
    if (jyhhSealWholeFile(jyhhF, jyhhKey, jyhhKeyId)) jyhhN++;
  }
  return jyhhN;
}

function jyhhMigrateAux(jyhhPaths: JyhhDataPaths): number {
  let jyhhN = 0;
  const jyhhSkip = new Set(['keystore.json', 'keystore.json.prev', 'encryption-state.json', 'test-db-key.hex']);
  const jyhhFiles = [...jyhhWalk(jyhhPaths.journalDir), ...jyhhWalk(jyhhPaths.securityDir), ...jyhhWalk(jyhhPaths.auditDir)];
  for (const jyhhF of jyhhFiles) {
    const jyhhBase = path.basename(jyhhF);
    if (jyhhSkip.has(jyhhBase) || jyhhBase.endsWith('.tmp') || jyhhBase.endsWith('.sealing')) continue;
    if (jyhhBase === 'audit-fallback.jsonl') {
      const jyhhText = fs.readFileSync(jyhhF, 'utf8');
      const jyhhLines = jyhhText.split('\n').filter((jyhhL) => jyhhL.trim());
      if (jyhhLines.every((jyhhL) => jyhhL.startsWith('PMLE1:'))) continue;
      const jyhhSealed = jyhhLines.map((jyhhL) => jyhhSealLine(jyhhOpenLine(jyhhL)));
      if (jyhhSealed.some((jyhhL, jyhhI) => jyhhOpenLine(jyhhL) !== jyhhOpenLine(jyhhLines[jyhhI]))) throw new Error('Verificación fallida al cifrar el respaldo de la auditoría');
      fs.writeFileSync(`${jyhhF}.sealing`, jyhhSealed.length ? jyhhSealed.join('\n') + '\n' : '', 'utf8');
      fs.renameSync(`${jyhhF}.sealing`, jyhhF);
      jyhhN++;
      continue;
    }
    const jyhhRaw = fs.readFileSync(jyhhF);
    if (jyhhIsCipherBuffer(jyhhRaw)) continue;
    const jyhhText = jyhhOpenText(jyhhRaw);
    const jyhhSealed = jyhhSealText(jyhhText);
    if (jyhhOpenText(jyhhSealed) !== jyhhText) throw new Error(`Verificación fallida al cifrar ${jyhhBase}`);
    fs.writeFileSync(`${jyhhF}.sealing`, jyhhSealed);
    fs.renameSync(`${jyhhF}.sealing`, jyhhF);
    jyhhN++;
  }
  return jyhhN;
}

export function jyhhMigrateToEncrypted(jyhhPaths: JyhhDataPaths, jyhhKeys: { dbKey: Buffer; auxKey: Buffer; keyId: string }): JyhhMigrationReport {
  const jyhhEvents: string[] = [];
  const jyhhState: JyhhStateFile = jyhhReadState(jyhhPaths)?.keyId === jyhhKeys.keyId ? jyhhReadState(jyhhPaths)! : { keyId: jyhhKeys.keyId, completedAt: null, steps: {} };
  const jyhhReport: JyhhMigrationReport = { database: 'already', backups: 0, preserved: 0, auxFiles: 0, events: jyhhEvents };
  jyhhReport.database = jyhhMigrateLiveDatabase(jyhhPaths, jyhhKeys.dbKey, jyhhEvents);
  jyhhReport.backups = jyhhMigrateBackups(jyhhPaths, jyhhKeys.dbKey);
  if (jyhhReport.backups) jyhhEvents.push(`cifrado: ${jyhhReport.backups} copia(s) de la base convertidas`);
  if (!jyhhState.steps.preserved) {
    jyhhReport.preserved = jyhhMigratePreserved(jyhhPaths, jyhhKeys.auxKey, jyhhKeys.keyId);
    jyhhState.steps.preserved = new Date().toISOString();
    jyhhWriteState(jyhhPaths, jyhhState);
    if (jyhhReport.preserved) jyhhEvents.push(`cifrado: ${jyhhReport.preserved} archivo(s) conservados cifrados`);
  }
  jyhhReport.auxFiles = jyhhMigrateAux(jyhhPaths);
  if (jyhhReport.auxFiles) jyhhEvents.push(`cifrado: ${jyhhReport.auxFiles} archivo(s) auxiliares cifrados`);
  jyhhState.completedAt = new Date().toISOString();
  jyhhWriteState(jyhhPaths, jyhhState);
  return jyhhReport;
}
