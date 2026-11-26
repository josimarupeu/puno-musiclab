// Puno MusicLab · Autor: JYHH · 2026
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { integrityCheck, openDatabase, quickCheck, type Db } from '../database/connection.ts';
import { checksumOf, latestVersion, type Migration } from '../database/migrator.ts';
import { ALL_TABLES, DATA_TABLES, SECURITY_TABLES } from '../database/migrations/index.ts';
import { fileStamp, type DataPaths } from '../database/paths.ts';

export type BackupReason = 'pre-migration' | 'pre-reset' | 'pre-restore' | 'daily' | 'close' | 'manual';

/** Copias automáticas que rotan; el resto (antes de migrar/reiniciar/restaurar, manuales) nunca se borran. */
const ROTATING: Record<string, number> = { daily: 14, close: 20 };

export interface BackupManifest {
  format: 1;
  file: string;
  sha256: string;
  bytes: number;
  createdAt: string;
  reason: BackupReason;
  schemaVersion: number;
  appVersion: string;
  counts: Record<string, number>;
}

export interface BackupInfo {
  file: string;
  manifestFile: string;
  manifest: BackupManifest;
}

export interface VerifyResult {
  ok: boolean;
  reason?: string;
  manifest?: BackupManifest;
}

export function sha256File(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function countRows(db: Db): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of DATA_TABLES) {
    counts[t] = (db.prepare(`SELECT count(*) AS n FROM ${t} WHERE deleted_at IS NULL`).get() as { n: number }).n;
  }
  return counts;
}

/**
 * Comprueba un archivo de base (copia o restaurada): integridad, versión de esquema compatible,
 * checksums de migraciones conocidos y presencia de las 20 tablas.
 */
export function verifyDatabaseFile(file: string, migrations: Migration[]): { ok: boolean; reason?: string; schemaVersion?: number } {
  let db: Db | null = null;
  try {
    db = openDatabase(file, { readonly: true });
    const integrity = integrityCheck(db);
    if (integrity !== 'ok') return { ok: false, reason: `integrity_check: ${integrity}` };
    const version = db.pragma('user_version', { simple: true }) as number;
    if (version < 1) return { ok: false, reason: 'la copia no tiene esquema' };
    if (version > latestVersion(migrations)) return { ok: false, reason: `esquema v${version} más nuevo que la aplicación` };
    const tables = new Set(
      (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((r) => r.name)
    );
    // Tablas exigidas según la versión de la copia: una copia v1 (anterior a la etapa 3) sigue siendo válida
    // y se migra al abrirla; desde v2 se exigen también las tablas de seguridad.
    const required = version >= 2 ? ALL_TABLES : ALL_TABLES.filter((t) => !(SECURITY_TABLES as readonly string[]).includes(t));
    const missing = required.filter((t) => !tables.has(t));
    if (missing.length) return { ok: false, reason: `faltan tablas: ${missing.join(', ')}` };
    const applied = db.prepare('SELECT version, checksum FROM schema_migrations').all() as Array<{ version: number; checksum: string }>;
    for (const row of applied) {
      const known = migrations.find((m) => m.version === row.version);
      if (!known || checksumOf(known) !== row.checksum) return { ok: false, reason: `migración v${row.version} desconocida o alterada` };
    }
    return { ok: true, schemaVersion: version };
  } catch (err) {
    return { ok: false, reason: (err as Error).message };
  } finally {
    try {
      db?.close();
    } catch {
      /* ignorar */
    }
  }
}

export class BackupService {
  constructor(
    private readonly paths: DataPaths,
    private readonly migrations: Migration[],
    private readonly appVersion: string
  ) {}

  /**
   * Crea una copia consistente con VACUUM INTO (en caliente), la verifica y escribe su manifiesto.
   * Si la verificación falla, la copia defectuosa se renombra a .invalid y se lanza un error.
   */
  create(db: Db, reason: BackupReason): BackupInfo {
    fs.mkdirSync(this.paths.dbBackupsDir, { recursive: true });
    const base = `${fileStamp()}-${reason}`;
    const file = path.join(this.paths.dbBackupsDir, `${base}.sqlite`);
    const partial = `${file}.partial`;
    db.prepare('VACUUM INTO ?').run(partial);

    const check = verifyDatabaseFile(partial, this.migrations);
    if (!check.ok) {
      fs.renameSync(partial, `${file}.invalid`);
      throw new Error(`La copia de seguridad no superó la verificación: ${check.reason}`);
    }
    let counts: Record<string, number> = {};
    const copy = openDatabase(partial, { readonly: true });
    try {
      counts = countRows(copy);
    } finally {
      copy.close();
    }
    fs.renameSync(partial, file);
    const manifest: BackupManifest = {
      format: 1,
      file: path.basename(file),
      sha256: sha256File(file),
      bytes: fs.statSync(file).size,
      createdAt: new Date().toISOString(),
      reason,
      schemaVersion: check.schemaVersion ?? 0,
      appVersion: this.appVersion,
      counts,
    };
    const manifestFile = `${file}.json`;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), 'utf8');
    this.rotate(reason);
    return { file, manifestFile, manifest };
  }

  /** Lista las copias con manifiesto, de la más reciente a la más antigua. */
  list(): BackupInfo[] {
    if (!fs.existsSync(this.paths.dbBackupsDir)) return [];
    const out: BackupInfo[] = [];
    for (const name of fs.readdirSync(this.paths.dbBackupsDir)) {
      if (!name.endsWith('.sqlite.json')) continue;
      const manifestFile = path.join(this.paths.dbBackupsDir, name);
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as BackupManifest;
        out.push({ file: path.join(this.paths.dbBackupsDir, manifest.file), manifestFile, manifest });
      } catch {
        /* manifiesto ilegible: se ignora, la copia no se considera válida */
      }
    }
    return out.sort((a, b) => b.manifest.createdAt.localeCompare(a.manifest.createdAt) || b.file.localeCompare(a.file));
  }

  /** Verifica integridad (sha256 del manifiesto + integrity_check) y compatibilidad (versión y checksums). */
  verify(info: BackupInfo): VerifyResult {
    if (!fs.existsSync(info.file)) return { ok: false, reason: 'el archivo de la copia no existe' };
    if (sha256File(info.file) !== info.manifest.sha256) return { ok: false, reason: 'la huella SHA-256 no coincide con el manifiesto' };
    const check = verifyDatabaseFile(info.file, this.migrations);
    if (!check.ok) return { ok: false, reason: check.reason };
    return { ok: true, manifest: info.manifest };
  }

  /** La copia válida más reciente, o null si no hay ninguna. */
  latestValid(): { info: BackupInfo; skipped: Array<{ file: string; reason: string }> } | null {
    const skipped: Array<{ file: string; reason: string }> = [];
    for (const info of this.list()) {
      const v = this.verify(info);
      if (v.ok) return { info, skipped };
      skipped.push({ file: path.basename(info.file), reason: v.reason ?? 'desconocido' });
    }
    return null;
  }

  lastBackupAt(reason?: BackupReason): string | null {
    const found = this.list().find((b) => !reason || b.manifest.reason === reason);
    return found ? found.manifest.createdAt : null;
  }

  /**
   * Mueve (no borra) la base actual y sus archivos -wal/-shm a una carpeta de conservación.
   * Devuelve la carpeta usada, o null si no había base.
   */
  preserveCurrent(kind: 'corrupt' | 'replaced'): string | null {
    const files = [this.paths.dbFile, `${this.paths.dbFile}-wal`, `${this.paths.dbFile}-shm`].filter((f) => fs.existsSync(f));
    if (!files.length) return null;
    const dir = path.join(kind === 'corrupt' ? this.paths.corruptDir : this.paths.replacedDir, fileStamp());
    fs.mkdirSync(dir, { recursive: true });
    const moved: string[] = [];
    try {
      for (const f of files) {
        fs.renameSync(f, path.join(dir, path.basename(f)));
        moved.push(f);
      }
    } catch (err) {
      // Si falla a mitad, se devuelven los archivos ya movidos: la base nunca queda repartida
      for (const f of moved) {
        try {
          fs.renameSync(path.join(dir, path.basename(f)), f);
        } catch {
          /* se informa el error original */
        }
      }
      throw new Error(`No se pudo apartar la base actual; no se modificó nada. ${(err as Error).message}`);
    }
    return dir;
  }

  /**
   * Restaura una copia verificada. La base actual (si existe) se CONSERVA en replaced/ o corrupt/;
   * si la restaurada no pasa la comprobación, se vuelve a poner la original.
   * El llamador debe haber cerrado la conexión a la base.
   */
  restore(info: BackupInfo, currentKind: 'corrupt' | 'replaced'): { preservedIn: string | null } {
    const v = this.verify(info);
    if (!v.ok) throw new Error(`La copia ${path.basename(info.file)} no es válida: ${v.reason}`);
    const preservedIn = this.preserveCurrent(currentKind);
    const tmp = `${this.paths.dbFile}.restoring`;
    try {
      fs.copyFileSync(info.file, tmp);
      if (sha256File(tmp) !== info.manifest.sha256) throw new Error('la copia se alteró durante la restauración');
      fs.renameSync(tmp, this.paths.dbFile);
      const db = openDatabase(this.paths.dbFile, { fileMustExist: true });
      try {
        const qc = quickCheck(db);
        if (qc !== 'ok') throw new Error(`la base restaurada no superó quick_check: ${qc}`);
      } finally {
        db.close();
      }
      return { preservedIn };
    } catch (err) {
      // Deshacer: apartar la restaurada y devolver la original a su sitio
      if (fs.existsSync(tmp)) fs.renameSync(tmp, `${tmp}.failed-${fileStamp()}`);
      if (fs.existsSync(this.paths.dbFile)) fs.renameSync(this.paths.dbFile, `${this.paths.dbFile}.failed-${fileStamp()}`);
      if (preservedIn) {
        for (const name of fs.readdirSync(preservedIn)) {
          fs.copyFileSync(path.join(preservedIn, name), path.join(this.paths.dataDir, name));
        }
      }
      throw err;
    }
  }

  private rotate(reason: BackupReason): void {
    const keep = ROTATING[reason];
    if (!keep) return;
    const same = this.list().filter((b) => b.manifest.reason === reason);
    for (const old of same.slice(keep)) {
      for (const f of [old.file, old.manifestFile]) {
        try {
          fs.rmSync(f, { force: true });
        } catch {
          /* ignorar */
        }
      }
    }
  }
}
