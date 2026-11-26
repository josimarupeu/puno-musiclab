import fs from 'node:fs';
import path from 'node:path';

export type JyhhDataMode = 'production' | 'development' | 'test';

export interface JyhhDataPaths {
  mode: JyhhDataMode;
  root: string;
  dataDir: string;
  dbFile: string;
  backupsDir: string;
  dbBackupsDir: string;
  legacyBackupsDir: string;
  corruptDir: string;
  replacedDir: string;
  journalDir: string;
  auditDir: string;
  securityDir: string;
  installationFile: string;
}

export interface JyhhResolvePathsOptions {
  userData: string;
  appData: string;
  isPackaged: boolean;
  isolated: boolean;
}

export function jyhhResolveDataPaths(jyhhOpts: JyhhResolvePathsOptions): JyhhDataPaths {
  const jyhhMode: JyhhDataMode = jyhhOpts.isolated && !jyhhOpts.isPackaged ? 'test' : jyhhOpts.isPackaged ? 'production' : 'development';
  const jyhhRoot = jyhhMode === 'development' ? path.join(jyhhOpts.appData, 'Puno MusicLab Dev') : jyhhOpts.userData;
  return jyhhBuildPaths(jyhhRoot, jyhhMode);
}

export function jyhhBuildPaths(jyhhRoot: string, jyhhMode: JyhhDataMode): JyhhDataPaths {
  const jyhhDataDir = path.join(jyhhRoot, 'data');
  const jyhhBackupsDir = path.join(jyhhRoot, 'backups');
  return {
    mode: jyhhMode,
    root: jyhhRoot,
    dataDir: jyhhDataDir,
    dbFile: path.join(jyhhDataDir, 'puno-musiclab.sqlite'),
    backupsDir: jyhhBackupsDir,
    dbBackupsDir: path.join(jyhhBackupsDir, 'db'),
    legacyBackupsDir: path.join(jyhhBackupsDir, 'legacy'),
    corruptDir: path.join(jyhhBackupsDir, 'corrupt'),
    replacedDir: path.join(jyhhBackupsDir, 'replaced'),
    journalDir: path.join(jyhhRoot, 'journal'),
    auditDir: path.join(jyhhRoot, 'audit'),
    securityDir: path.join(jyhhRoot, 'security'),
    installationFile: path.join(jyhhRoot, 'installation.json'),
  };
}

export function jyhhEnsureDirectories(jyhhPaths: JyhhDataPaths): void {
  for (const jyhhDir of [jyhhPaths.dataDir, jyhhPaths.dbBackupsDir, jyhhPaths.legacyBackupsDir, jyhhPaths.corruptDir, jyhhPaths.replacedDir, jyhhPaths.journalDir, jyhhPaths.auditDir, jyhhPaths.securityDir]) {
    fs.mkdirSync(jyhhDir, { recursive: true });
  }
}

export function jyhhFileStamp(jyhhDate = new Date()): string {
  const jyhhP = (jyhhN: number, jyhhL = 2) => String(jyhhN).padStart(jyhhL, '0');
  return `${jyhhDate.getFullYear()}${jyhhP(jyhhDate.getMonth() + 1)}${jyhhP(jyhhDate.getDate())}-${jyhhP(jyhhDate.getHours())}${jyhhP(jyhhDate.getMinutes())}${jyhhP(jyhhDate.getSeconds())}-${jyhhP(jyhhDate.getMilliseconds(), 3)}`;
}
