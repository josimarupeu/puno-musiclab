import fs from 'node:fs';
import path from 'node:path';

export type DataMode = 'production' | 'development' | 'test';

export interface DataPaths {
  mode: DataMode;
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

export interface ResolvePathsOptions {
  userData: string;
  appData: string;
  isPackaged: boolean;
  isolated: boolean;
}

export function resolveDataPaths(opts: ResolvePathsOptions): DataPaths {
  const mode: DataMode = opts.isolated && !opts.isPackaged ? 'test' : opts.isPackaged ? 'production' : 'development';
  const root = mode === 'development' ? path.join(opts.appData, 'Puno MusicLab Dev') : opts.userData;
  return buildPaths(root, mode);
}

export function buildPaths(root: string, mode: DataMode): DataPaths {
  const dataDir = path.join(root, 'data');
  const backupsDir = path.join(root, 'backups');
  return {
    mode,
    root,
    dataDir,
    dbFile: path.join(dataDir, 'puno-musiclab.sqlite'),
    backupsDir,
    dbBackupsDir: path.join(backupsDir, 'db'),
    legacyBackupsDir: path.join(backupsDir, 'legacy'),
    corruptDir: path.join(backupsDir, 'corrupt'),
    replacedDir: path.join(backupsDir, 'replaced'),
    journalDir: path.join(root, 'journal'),
    auditDir: path.join(root, 'audit'),
    securityDir: path.join(root, 'security'),
    installationFile: path.join(root, 'installation.json'),
  };
}

export function ensureDirectories(paths: DataPaths): void {
  for (const dir of [paths.dataDir, paths.dbBackupsDir, paths.legacyBackupsDir, paths.corruptDir, paths.replacedDir, paths.journalDir, paths.auditDir, paths.securityDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function fileStamp(date = new Date()): string {
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${p(date.getMilliseconds(), 3)}`;
}
