import type { JyhhDb } from './JyhhConnection.ts';

export class JyhhSystemRepository {
  private readonly getMeta;
  private readonly setMeta;
  private readonly getSetting;
  private readonly setSetting;

  constructor(private readonly db: JyhhDb) {
    this.getMeta = db.prepare('SELECT value FROM app_metadata WHERE key = ?');
    this.setMeta = db.prepare(
      'INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    this.getSetting = db.prepare('SELECT value_json FROM settings WHERE key = ?');
    this.setSetting = db.prepare(
      'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    );
  }

  meta(jyhhKey: string): string | null {
    const jyhhRow = this.getMeta.get(jyhhKey) as { value: string } | undefined;
    return jyhhRow ? jyhhRow.value : null;
  }

  putMeta(jyhhKey: string, jyhhValue: string, jyhhNow: string): void {
    this.setMeta.run(jyhhKey, jyhhValue, jyhhNow);
  }

  setting<T>(jyhhKey: string): T | null {
    const jyhhRow = this.getSetting.get(jyhhKey) as { value_json: string } | undefined;
    return jyhhRow ? (JSON.parse(jyhhRow.value_json) as T) : null;
  }

  putSetting(jyhhKey: string, jyhhValue: unknown, jyhhNow: string): number {
    return this.setSetting.run(jyhhKey, JSON.stringify(jyhhValue), jyhhNow).changes;
  }
}

export interface JyhhLegacyImportRow {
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

export class JyhhLegacyImportRepository {
  private readonly insertStmt;
  private readonly findImported;
  private readonly listStmt;

  constructor(jyhhDb: JyhhDb) {
    this.insertStmt = jyhhDb.prepare(
      `INSERT INTO legacy_imports (source, origin, snapshot_sha256, snapshot_bytes, status, backup_file,
         imported_counts_json, rejected_json, error, started_at, finished_at)
       VALUES (@source, @origin, @snapshotSha256, @snapshotBytes, @status, @backupFile,
         @importedCounts, @rejected, @error, @startedAt, @finishedAt)`
    );
    this.findImported = jyhhDb.prepare("SELECT id FROM legacy_imports WHERE snapshot_sha256 = ? AND status = 'imported'");
    this.listStmt = jyhhDb.prepare('SELECT * FROM legacy_imports ORDER BY id');
  }

  insert(jyhhRow: JyhhLegacyImportRow): void {
    this.insertStmt.run({
      ...jyhhRow,
      importedCounts: jyhhRow.importedCounts ? JSON.stringify(jyhhRow.importedCounts) : null,
      rejected: jyhhRow.rejected ? JSON.stringify(jyhhRow.rejected) : null,
    });
  }

  wasImported(jyhhSha256: string): boolean {
    return Boolean(this.findImported.get(jyhhSha256));
  }

  list(): Array<Record<string, unknown>> {
    return this.listStmt.all() as Array<Record<string, unknown>>;
  }
}
