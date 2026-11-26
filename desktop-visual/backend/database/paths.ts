// Puno MusicLab · Autor: JYHH · 2026
import fs from 'node:fs';
import path from 'node:path';

export type DataMode = 'production' | 'development' | 'test';

export interface DataPaths {
  mode: DataMode;
  /** Carpeta raíz de los datos de Puno MusicLab. */
  root: string;
  dataDir: string;
  dbFile: string;
  backupsDir: string;
  /** Copias de la base (manifiesto .json junto a cada .sqlite). */
  dbBackupsDir: string;
  /** Copias del localStorage anterior antes de importar. */
  legacyBackupsDir: string;
  /** Bases dañadas conservadas (nunca se borran). */
  corruptDir: string;
  /** Bases reemplazadas por una restauración (nunca se borran). */
  replacedDir: string;
  /** Diario de operaciones pendientes (archivo independiente de SQLite). */
  journalDir: string;
  /** Etapa 3: respaldo y archivo de la auditoría (audit-fallback.jsonl, audit-archive/). */
  auditDir: string;
  /** Etapa 3: registro de seguridad fuera de la base (security-ledger.json). */
  securityDir: string;
  /** Etapa 3: identidad de la instalación (fuera de la base). */
  installationFile: string;
}

export interface ResolvePathsOptions {
  userData: string;
  appData: string;
  isPackaged: boolean;
  /** true cuando las pruebas aíslan userData (PML_USER_DATA_DIR). */
  isolated: boolean;
}

/**
 * Producción (app instalada): %APPDATA%\Puno MusicLab
 * Desarrollo (sin empaquetar): %APPDATA%\Puno MusicLab Dev   (base separada, H8)
 * Pruebas: la carpeta aislada indicada por las pruebas.
 */
export function resolveDataPaths(opts: ResolvePathsOptions): DataPaths {
  // Etapa 3: una carpeta aislada en el ejecutable EMPAQUETADO sigue siendo producción (sin ganchos de prueba)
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

/** Marca de tiempo apta para nombres de archivo: 20261124-213045-123 */
export function fileStamp(date = new Date()): string {
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${p(date.getMilliseconds(), 3)}`;
}
