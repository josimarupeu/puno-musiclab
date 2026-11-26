// Puno MusicLab · Autor: JYHH · 2026
import type { Db } from '../database/connection.ts';

/** app_metadata y settings (clave → valor). */
export class SystemRepository {
  private readonly getMeta;
  private readonly setMeta;
  private readonly getSetting;
  private readonly setSetting;

  constructor(private readonly db: Db) {
    this.getMeta = db.prepare('SELECT value FROM app_metadata WHERE key = ?');
    this.setMeta = db.prepare(
      'INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    this.getSetting = db.prepare('SELECT value_json FROM settings WHERE key = ?');
    this.setSetting = db.prepare(
      'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    );
  }

  meta(key: string): string | null {
    const row = this.getMeta.get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  putMeta(key: string, value: string, now: string): void {
    this.setMeta.run(key, value, now);
  }

  setting<T>(key: string): T | null {
    const row = this.getSetting.get(key) as { value_json: string } | undefined;
    return row ? (JSON.parse(row.value_json) as T) : null;
  }

  putSetting(key: string, value: unknown, now: string): number {
    return this.setSetting.run(key, JSON.stringify(value), now).changes;
  }
}

export interface LegacyImportRow {
  source: string;
  origin: string | null;
  snapshotSha256: string;
  snapshotBytes: number;
  status: 'imported' | 'failed';
  backupFile: string | null;
  importedCounts: Record<string, number> | null;
  rejected: unknown[] | null;
  error: string | null;
  startedAt: string;
  finishedAt: string;
}

export class LegacyImportRepository {
  private readonly insertStmt;
  private readonly findImported;
  private readonly listStmt;

  constructor(db: Db) {
    this.insertStmt = db.prepare(
      `INSERT INTO legacy_imports (source, origin, snapshot_sha256, snapshot_bytes, status, backup_file,
         imported_counts_json, rejected_json, error, started_at, finished_at)
       VALUES (@source, @origin, @snapshotSha256, @snapshotBytes, @status, @backupFile,
         @importedCounts, @rejected, @error, @startedAt, @finishedAt)`
    );
    this.findImported = db.prepare("SELECT id FROM legacy_imports WHERE snapshot_sha256 = ? AND status = 'imported'");
    this.listStmt = db.prepare('SELECT * FROM legacy_imports ORDER BY id');
  }

  insert(row: LegacyImportRow): void {
    this.insertStmt.run({
      ...row,
      importedCounts: row.importedCounts ? JSON.stringify(row.importedCounts) : null,
      rejected: row.rejected ? JSON.stringify(row.rejected) : null,
    });
  }

  wasImported(sha256: string): boolean {
    return Boolean(this.findImported.get(sha256));
  }

  list(): Array<Record<string, unknown>> {
    return this.listStmt.all() as Array<Record<string, unknown>>;
  }
}
