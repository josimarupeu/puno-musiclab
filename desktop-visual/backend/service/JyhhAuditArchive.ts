import fs from 'node:fs';
import path from 'node:path';
import { jyhhOpenDatabase } from '../repository/JyhhConnection.ts';
import { jyhhFileStamp } from '../config/JyhhPaths.ts';
import { jyhhSealText } from '../seguridad/JyhhSecureFiles.ts';

export interface JyhhArchiveResult {
  file: string | null;
  rows: number;
  lastHash: string | null;
  readable: boolean;
}

export function jyhhArchiveAuditTail(jyhhPreservedDb: string | null | undefined, jyhhArchiveDir: string, jyhhDeviceId: string, jyhhAfterSeq: number): JyhhArchiveResult {
  if (!jyhhPreservedDb || !fs.existsSync(jyhhPreservedDb)) return { file: null, rows: 0, lastHash: null, readable: false };
  let jyhhDb: ReturnType<typeof jyhhOpenDatabase> | null = null;
  try {
    jyhhDb = jyhhOpenDatabase(jyhhPreservedDb, { readonly: true });
    const jyhhHas = jyhhDb.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit_log'").get();
    if (!jyhhHas) return { file: null, rows: 0, lastHash: null, readable: true };
    const jyhhRows = jyhhDb.prepare('SELECT * FROM audit_log WHERE device_id = ? AND device_seq > ? ORDER BY device_seq').all(jyhhDeviceId, jyhhAfterSeq) as Array<{ hash: string }>;
    if (!jyhhRows.length) return { file: null, rows: 0, lastHash: null, readable: true };
    fs.mkdirSync(path.join(jyhhArchiveDir, 'audit-archive'), { recursive: true });
    const jyhhFile = path.join(jyhhArchiveDir, 'audit-archive', `${jyhhFileStamp()}.jsonl`);
    fs.writeFileSync(jyhhFile, jyhhSealText(jyhhRows.map((jyhhR) => JSON.stringify(jyhhR)).join('\n') + '\n'));
    return { file: jyhhFile, rows: jyhhRows.length, lastHash: jyhhRows[jyhhRows.length - 1].hash, readable: true };
  } catch {
    return { file: null, rows: 0, lastHash: null, readable: false };
  } finally {
    try {
      jyhhDb?.close();
    } catch {
    }
  }
}
