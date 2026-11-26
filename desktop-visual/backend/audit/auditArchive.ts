// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Continuidad de la auditoría al restaurar una copia completa.
// Antes de seguir con la base restaurada, se intenta rescatar de la base dañada (conservada, nunca borrada)
// los registros de auditoría POSTERIORES a la copia y se guardan en <datos>/audit/audit-archive/<fecha>.jsonl
// con sus huellas. En la base restaurada se añade 'backup.restored' y, si falta tramo, 'audit.gap'.
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../database/connection.ts';
import { fileStamp } from '../database/paths.ts';
import { sealText } from '../crypto/secureFiles.ts';

export interface ArchiveResult {
  file: string | null;
  rows: number;
  lastHash: string | null;
  readable: boolean;
}

export function archiveAuditTail(preservedDb: string | null | undefined, archiveDir: string, deviceId: string, afterSeq: number): ArchiveResult {
  if (!preservedDb || !fs.existsSync(preservedDb)) return { file: null, rows: 0, lastHash: null, readable: false };
  let db: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(preservedDb, { readonly: true });
    const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit_log'").get();
    if (!has) return { file: null, rows: 0, lastHash: null, readable: true };
    const rows = db.prepare('SELECT * FROM audit_log WHERE device_id = ? AND device_seq > ? ORDER BY device_seq').all(deviceId, afterSeq) as Array<{ hash: string }>;
    if (!rows.length) return { file: null, rows: 0, lastHash: null, readable: true };
    fs.mkdirSync(path.join(archiveDir, 'audit-archive'), { recursive: true });
    const file = path.join(archiveDir, 'audit-archive', `${fileStamp()}.jsonl`);
    fs.writeFileSync(file, sealText(rows.map((r) => JSON.stringify(r)).join('\n') + '\n'));
    return { file, rows: rows.length, lastHash: rows[rows.length - 1].hash, readable: true };
  } catch {
    return { file: null, rows: 0, lastHash: null, readable: false };
  } finally {
    try {
      db?.close();
    } catch {
      /* ignorar */
    }
  }
}
