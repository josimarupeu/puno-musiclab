import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { jyhhIntegrityCheck, jyhhOpenDatabase, jyhhQuickCheck, type JyhhDb } from '../repository/JyhhConnection.ts';
import { jyhhChecksumOf, jyhhLatestVersion, type JyhhMigration } from '../repository/JyhhMigrator.ts';
import { JYHH_ALL_TABLES, JYHH_DATA_TABLES, JYHH_SECURITY_TABLES } from '../repository/migraciones/index.ts';
import { jyhhFileStamp, type JyhhDataPaths } from '../config/JyhhPaths.ts';

export type JyhhBackupReason = 'pre-migration' | 'pre-reset' | 'pre-restore' | 'daily' | 'close' | 'manual';

const JYHH_ROTATING: Record<string, number> = { daily: 14, close: 20 };

export interface JyhhBackupManifest {
  format: 1;
  file: string;
  sha256: string;
  bytes: number;
  createdAt: string;
  reason: JyhhBackupReason;
  schemaVersion: number;
  appVersion: string;
  counts: Record<string, number>;
}

export interface JyhhBackupInfo {
  file: string;
  manifestFile: string;
  manifest: JyhhBackupManifest;
}

export interface JyhhVerifyResult {
  ok: boolean;
  reason?: string;
  manifest?: JyhhBackupManifest;
}

export function jyhhSha256File(jyhhFile: string): string {
  return createHash('sha256').update(fs.readFileSync(jyhhFile)).digest('hex');
}

function jyhhCountRows(jyhhDb: JyhhDb): Record<string, number> {
  const jyhhCounts: Record<string, number> = {};
  for (const jyhhT of JYHH_DATA_TABLES) {
    jyhhCounts[jyhhT] = (jyhhDb.prepare(`SELECT count(*) AS n FROM ${jyhhT} WHERE deleted_at IS NULL`).get() as { n: number }).n;
  }
  return jyhhCounts;
}

export function jyhhVerifyDatabaseFile(jyhhFile: string, jyhhMigrations: JyhhMigration[]): { ok: boolean; reason?: string; schemaVersion?: number } {
  let jyhhDb: JyhhDb | null = null;
  try {
    jyhhDb = jyhhOpenDatabase(jyhhFile, { readonly: true });
    const jyhhIntegrity = jyhhIntegrityCheck(jyhhDb);
    if (jyhhIntegrity !== 'ok') return { ok: false, reason: `integrity_check: ${jyhhIntegrity}` };
    const jyhhVersion = jyhhDb.pragma('user_version', { simple: true }) as number;
    if (jyhhVersion < 1) return { ok: false, reason: 'la copia no tiene esquema' };
    if (jyhhVersion > jyhhLatestVersion(jyhhMigrations)) return { ok: false, reason: `esquema v${jyhhVersion} más nuevo que la aplicación` };
    const jyhhTables = new Set(
      (jyhhDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((jyhhR) => jyhhR.name)
    );
    const jyhhRequired = jyhhVersion >= 2 ? JYHH_ALL_TABLES : JYHH_ALL_TABLES.filter((jyhhT) => !(JYHH_SECURITY_TABLES as readonly string[]).includes(jyhhT));
    const jyhhMissing = jyhhRequired.filter((jyhhT) => !jyhhTables.has(jyhhT));
    if (jyhhMissing.length) return { ok: false, reason: `faltan tablas: ${jyhhMissing.join(', ')}` };
    const jyhhApplied = jyhhDb.prepare('SELECT version, checksum FROM schema_migrations').all() as Array<{ version: number; checksum: string }>;
    for (const jyhhRow of jyhhApplied) {
      const jyhhKnown = jyhhMigrations.find((jyhhM) => jyhhM.version === jyhhRow.version);
      if (!jyhhKnown || jyhhChecksumOf(jyhhKnown) !== jyhhRow.checksum) return { ok: false, reason: `migración v${jyhhRow.version} desconocida o alterada` };
    }
    return { ok: true, schemaVersion: jyhhVersion };
  } catch (jyhhErr) {
    return { ok: false, reason: (jyhhErr as Error).message };
  } finally {
    try {
      jyhhDb?.close();
    } catch {
    }
  }
}

export class JyhhBackupService {
  constructor(
    private readonly paths: JyhhDataPaths,
    private readonly migrations: JyhhMigration[],
    private readonly appVersion: string
  ) {}

  create(jyhhDb: JyhhDb, jyhhReason: JyhhBackupReason): JyhhBackupInfo {
    fs.mkdirSync(this.paths.dbBackupsDir, { recursive: true });
    const jyhhBase = `${jyhhFileStamp()}-${jyhhReason}`;
    const jyhhFile = path.join(this.paths.dbBackupsDir, `${jyhhBase}.sqlite`);
    const jyhhPartial = `${jyhhFile}.partial`;
    jyhhDb.prepare('VACUUM INTO ?').run(jyhhPartial);

    const jyhhCheck = jyhhVerifyDatabaseFile(jyhhPartial, this.migrations);
    if (!jyhhCheck.ok) {
      fs.renameSync(jyhhPartial, `${jyhhFile}.invalid`);
      throw new Error(`La copia de seguridad no superó la verificación: ${jyhhCheck.reason}`);
    }
    let jyhhCounts: Record<string, number> = {};
    const jyhhCopy = jyhhOpenDatabase(jyhhPartial, { readonly: true });
    try {
      jyhhCounts = jyhhCountRows(jyhhCopy);
    } finally {
      jyhhCopy.close();
    }
    fs.renameSync(jyhhPartial, jyhhFile);
    const jyhhManifest: JyhhBackupManifest = {
      format: 1,
      file: path.basename(jyhhFile),
      sha256: jyhhSha256File(jyhhFile),
      bytes: fs.statSync(jyhhFile).size,
      createdAt: new Date().toISOString(),
      reason: jyhhReason,
      schemaVersion: jyhhCheck.schemaVersion ?? 0,
      appVersion: this.appVersion,
      counts: jyhhCounts,
    };
    const jyhhManifestFile = `${jyhhFile}.json`;
    fs.writeFileSync(jyhhManifestFile, JSON.stringify(jyhhManifest, null, 2), 'utf8');
    this.rotate(jyhhReason);
    return { file: jyhhFile, manifestFile: jyhhManifestFile, manifest: jyhhManifest };
  }

  list(): JyhhBackupInfo[] {
    if (!fs.existsSync(this.paths.dbBackupsDir)) return [];
    const jyhhOut: JyhhBackupInfo[] = [];
    for (const jyhhName of fs.readdirSync(this.paths.dbBackupsDir)) {
      if (!jyhhName.endsWith('.sqlite.json')) continue;
      const jyhhManifestFile = path.join(this.paths.dbBackupsDir, jyhhName);
      try {
        const jyhhManifest = JSON.parse(fs.readFileSync(jyhhManifestFile, 'utf8')) as JyhhBackupManifest;
        jyhhOut.push({ file: path.join(this.paths.dbBackupsDir, jyhhManifest.file), manifestFile: jyhhManifestFile, manifest: jyhhManifest });
      } catch {
      }
    }
    return jyhhOut.sort((jyhhA, jyhhB) => jyhhB.manifest.createdAt.localeCompare(jyhhA.manifest.createdAt) || jyhhB.file.localeCompare(jyhhA.file));
  }

  verify(jyhhInfo: JyhhBackupInfo): JyhhVerifyResult {
    if (!fs.existsSync(jyhhInfo.file)) return { ok: false, reason: 'el archivo de la copia no existe' };
    if (jyhhSha256File(jyhhInfo.file) !== jyhhInfo.manifest.sha256) return { ok: false, reason: 'la huella SHA-256 no coincide con el manifiesto' };
    const jyhhCheck = jyhhVerifyDatabaseFile(jyhhInfo.file, this.migrations);
    if (!jyhhCheck.ok) return { ok: false, reason: jyhhCheck.reason };
    return { ok: true, manifest: jyhhInfo.manifest };
  }

  latestValid(): { info: JyhhBackupInfo; skipped: Array<{ file: string; reason: string }> } | null {
    const jyhhSkipped: Array<{ file: string; reason: string }> = [];
    for (const jyhhInfo of this.list()) {
      const jyhhV = this.verify(jyhhInfo);
      if (jyhhV.ok) return { info: jyhhInfo, skipped: jyhhSkipped };
      jyhhSkipped.push({ file: path.basename(jyhhInfo.file), reason: jyhhV.reason ?? 'desconocido' });
    }
    return null;
  }

  lastBackupAt(jyhhReason?: JyhhBackupReason): string | null {
    const jyhhFound = this.list().find((jyhhB) => !jyhhReason || jyhhB.manifest.reason === jyhhReason);
    return jyhhFound ? jyhhFound.manifest.createdAt : null;
  }

  preserveCurrent(jyhhKind: 'corrupt' | 'replaced'): string | null {
    const jyhhFiles = [this.paths.dbFile, `${this.paths.dbFile}-wal`, `${this.paths.dbFile}-shm`].filter((jyhhF) => fs.existsSync(jyhhF));
    if (!jyhhFiles.length) return null;
    const jyhhDir = path.join(jyhhKind === 'corrupt' ? this.paths.corruptDir : this.paths.replacedDir, jyhhFileStamp());
    fs.mkdirSync(jyhhDir, { recursive: true });
    const jyhhMoved: string[] = [];
    try {
      for (const jyhhF of jyhhFiles) {
        fs.renameSync(jyhhF, path.join(jyhhDir, path.basename(jyhhF)));
        jyhhMoved.push(jyhhF);
      }
    } catch (jyhhErr) {
      for (const jyhhF of jyhhMoved) {
        try {
          fs.renameSync(path.join(jyhhDir, path.basename(jyhhF)), jyhhF);
        } catch {
        }
      }
      throw new Error(`No se pudo apartar la base actual; no se modificó nada. ${(jyhhErr as Error).message}`);
    }
    return jyhhDir;
  }

  restore(jyhhInfo: JyhhBackupInfo, jyhhCurrentKind: 'corrupt' | 'replaced'): { preservedIn: string | null } {
    const jyhhV = this.verify(jyhhInfo);
    if (!jyhhV.ok) throw new Error(`La copia ${path.basename(jyhhInfo.file)} no es válida: ${jyhhV.reason}`);
    const jyhhPreservedIn = this.preserveCurrent(jyhhCurrentKind);
    const jyhhTmp = `${this.paths.dbFile}.restoring`;
    try {
      fs.copyFileSync(jyhhInfo.file, jyhhTmp);
      if (jyhhSha256File(jyhhTmp) !== jyhhInfo.manifest.sha256) throw new Error('la copia se alteró durante la restauración');
      fs.renameSync(jyhhTmp, this.paths.dbFile);
      const jyhhDb = jyhhOpenDatabase(this.paths.dbFile, { fileMustExist: true });
      try {
        const jyhhQc = jyhhQuickCheck(jyhhDb);
        if (jyhhQc !== 'ok') throw new Error(`la base restaurada no superó quick_check: ${jyhhQc}`);
      } finally {
        jyhhDb.close();
      }
      return { preservedIn: jyhhPreservedIn };
    } catch (jyhhErr) {
      if (fs.existsSync(jyhhTmp)) fs.renameSync(jyhhTmp, `${jyhhTmp}.failed-${jyhhFileStamp()}`);
      if (fs.existsSync(this.paths.dbFile)) fs.renameSync(this.paths.dbFile, `${this.paths.dbFile}.failed-${jyhhFileStamp()}`);
      if (jyhhPreservedIn) {
        for (const jyhhName of fs.readdirSync(jyhhPreservedIn)) {
          fs.copyFileSync(path.join(jyhhPreservedIn, jyhhName), path.join(this.paths.dataDir, jyhhName));
        }
      }
      throw jyhhErr;
    }
  }

  private rotate(jyhhReason: JyhhBackupReason): void {
    const jyhhKeep = JYHH_ROTATING[jyhhReason];
    if (!jyhhKeep) return;
    const jyhhSame = this.list().filter((jyhhB) => jyhhB.manifest.reason === jyhhReason);
    for (const jyhhOld of jyhhSame.slice(jyhhKeep)) {
      for (const jyhhF of [jyhhOld.file, jyhhOld.manifestFile]) {
        try {
          fs.rmSync(jyhhF, { force: true });
        } catch {
        }
      }
    }
  }
}
