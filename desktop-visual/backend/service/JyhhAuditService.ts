import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JyhhAuditQuery, JyhhAuditRow } from '../../frontend/shared/JyhhAuth.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import type { JyhhActor } from '../seguridad/JyhhActor.ts';
import { jyhhNewId } from '../config/JyhhInstallation.ts';
import { JyhhMissingKeyError, jyhhOpenLine, jyhhSealLine } from '../seguridad/JyhhSecureFiles.ts';
import { jyhhFileStamp } from '../config/JyhhPaths.ts';

export type JyhhAuditOutcome = JyhhAuditRow['outcome'];

export interface JyhhAuditEntry {
  action: string;
  outcome: JyhhAuditOutcome;
  actor?: JyhhActor | null;
  actorUsername?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown> | null;
  sessionId?: string | null;
}

interface JyhhStoredRow {
  id: string;
  device_id: string;
  device_seq: number;
  occurred_at: string;
  actor_user_id: string | null;
  actor_username: string | null;
  session_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  outcome: JyhhAuditOutcome;
  details_json: string | null;
  prev_hash: string;
  hash: string;
}

export const JYHH_GENESIS_HASH = '0'.repeat(64);
const JYHH_SECRET_KEY = /pass|hash|secret|token|code|clave|codigo|código|dni|address|phone|email|age/i;

export function jyhhSanitizeDetails(jyhhValue: unknown, jyhhDepth = 0): unknown {
  if (jyhhValue === null || jyhhValue === undefined) return null;
  if (typeof jyhhValue === 'string') return jyhhValue.length > 200 ? `${jyhhValue.slice(0, 200)}…` : jyhhValue;
  if (typeof jyhhValue === 'number' || typeof jyhhValue === 'boolean') return jyhhValue;
  if (jyhhDepth > 3) return '[…]';
  if (Array.isArray(jyhhValue)) return jyhhValue.slice(0, 50).map((jyhhV) => jyhhSanitizeDetails(jyhhV, jyhhDepth + 1));
  if (typeof jyhhValue === 'object') {
    const jyhhOut: Record<string, unknown> = {};
    for (const [jyhhK, jyhhV] of Object.entries(jyhhValue as Record<string, unknown>).slice(0, 40)) {
      jyhhOut[jyhhK] = JYHH_SECRET_KEY.test(jyhhK) && jyhhK !== 'fields' && jyhhK !== 'changedFields' ? '[omitido]' : jyhhSanitizeDetails(jyhhV, jyhhDepth + 1);
    }
    return jyhhOut;
  }
  return null;
}

function jyhhRowHash(jyhhR: Omit<JyhhStoredRow, 'hash'>): string {
  const jyhhCanonical = JSON.stringify([
    jyhhR.id, jyhhR.device_id, jyhhR.device_seq, jyhhR.occurred_at, jyhhR.actor_user_id, jyhhR.actor_username, jyhhR.session_id, jyhhR.action,
    jyhhR.target_type, jyhhR.target_id, jyhhR.outcome, jyhhR.details_json, jyhhR.prev_hash,
  ]);
  return createHash('sha256').update(jyhhCanonical, 'utf8').digest('hex');
}

function jyhhActorFields(jyhhE: JyhhAuditEntry): { userId: string | null; username: string | null; sessionId: string | null } {
  if (jyhhE.actor?.kind === 'user') return { userId: jyhhE.actor.userId, username: jyhhE.actor.username, sessionId: jyhhE.sessionId ?? jyhhE.actor.sessionId };
  if (jyhhE.actor?.kind === 'upgrade') return { userId: null, username: 'sistema (actualización)', sessionId: null };
  return { userId: null, username: jyhhE.actorUsername ? String(jyhhE.actorUsername).slice(0, 64) : 'sistema', sessionId: jyhhE.sessionId ?? null };
}

export class JyhhAuditService {
  private readonly fallbackFile: string;
  failNextWrites = 0;

  constructor(
    private readonly ctx: JyhhDbContext,
    readonly deviceId: string,
  ) {
    this.fallbackFile = path.join(ctx.paths.auditDir, 'audit-fallback.jsonl');
  }

  available(): boolean {
    return Boolean(this.ctx.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit_log'").get());
  }

  append(jyhhE: JyhhAuditEntry, jyhhId = jyhhNewId(), jyhhOccurredAt = this.ctx.now()): string {
    if (this.failNextWrites > 0) {
      this.failNextWrites -= 1;
      const jyhhErr = new Error('Fallo simulado de auditoría (prueba)') as Error & { code: string };
      jyhhErr.code = 'SQLITE_IOERR_SIMULATED';
      throw jyhhErr;
    }
    const jyhhDb = this.ctx.db;
    const jyhhLast = jyhhDb.prepare('SELECT hash FROM audit_log ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined;
    const jyhhSeq = (jyhhDb.prepare('SELECT coalesce(max(device_seq), 0) + 1 AS s FROM audit_log WHERE device_id = ?').get(this.deviceId) as { s: number }).s;
    const jyhhA = jyhhActorFields(jyhhE);
    const jyhhDetails = jyhhE.details ? JSON.stringify(jyhhSanitizeDetails(jyhhE.details)) : null;
    const jyhhRow: Omit<JyhhStoredRow, 'hash'> = {
      id: jyhhId,
      device_id: this.deviceId,
      device_seq: jyhhSeq,
      occurred_at: jyhhOccurredAt,
      actor_user_id: jyhhA.userId,
      actor_username: jyhhA.username,
      session_id: jyhhA.sessionId,
      action: jyhhE.action.slice(0, 80),
      target_type: jyhhE.targetType ?? null,
      target_id: jyhhE.targetId ? String(jyhhE.targetId).slice(0, 120) : null,
      outcome: jyhhE.outcome,
      details_json: jyhhDetails,
      prev_hash: jyhhLast?.hash ?? JYHH_GENESIS_HASH,
    };
    const jyhhFull: JyhhStoredRow = { ...jyhhRow, hash: jyhhRowHash(jyhhRow) };
    jyhhDb.prepare(
      `INSERT INTO audit_log (id, device_id, device_seq, occurred_at, actor_user_id, actor_username, session_id, action,
        target_type, target_id, outcome, details_json, prev_hash, hash)
       VALUES (@id, @device_id, @device_seq, @occurred_at, @actor_user_id, @actor_username, @session_id, @action,
        @target_type, @target_id, @outcome, @details_json, @prev_hash, @hash)`
    ).run(jyhhFull);
    return jyhhId;
  }

  record(jyhhE: JyhhAuditEntry): void {
    const jyhhId = jyhhNewId();
    const jyhhOccurredAt = this.ctx.now();
    try {
      this.ctx.db.transaction(() => this.append(jyhhE, jyhhId, jyhhOccurredAt))();
    } catch {
      this.toFallback({ ...jyhhE, id: jyhhId, occurredAt: jyhhOccurredAt });
    }
  }

  private toFallback(jyhhE: JyhhAuditEntry & { id: string; occurredAt: string }): void {
    try {
      fs.mkdirSync(path.dirname(this.fallbackFile), { recursive: true });
      const jyhhA = jyhhActorFields(jyhhE);
      const jyhhLine = JSON.stringify({
        id: jyhhE.id,
        occurredAt: jyhhE.occurredAt,
        action: jyhhE.action,
        outcome: jyhhE.outcome,
        actorUserId: jyhhA.userId,
        actorUsername: jyhhA.username,
        sessionId: jyhhA.sessionId,
        targetType: jyhhE.targetType ?? null,
        targetId: jyhhE.targetId ?? null,
        details: jyhhE.details ? jyhhSanitizeDetails(jyhhE.details) : null,
      });
      const jyhhFd = fs.openSync(this.fallbackFile, 'a');
      try {
        fs.writeSync(jyhhFd, `${jyhhSealLine(jyhhLine)}\n`, null, 'utf8');
        fs.fsyncSync(jyhhFd);
      } finally {
        fs.closeSync(jyhhFd);
      }
    } catch {
    }
  }

  importFallback(): { imported: number; skipped: number } {
    if (!fs.existsSync(this.fallbackFile)) return { imported: 0, skipped: 0 };
    const jyhhRawLines = fs.readFileSync(this.fallbackFile, 'utf8').split('\n').filter((jyhhL) => jyhhL.trim());
    const jyhhLines: string[] = [];
    let jyhhDamaged = false;
    for (const jyhhL of jyhhRawLines) {
      try {
        jyhhLines.push(jyhhOpenLine(jyhhL));
      } catch (jyhhErr) {
        if (jyhhErr instanceof JyhhMissingKeyError) throw jyhhErr;
        jyhhDamaged = true;
      }
    }
    if (jyhhDamaged) fs.copyFileSync(this.fallbackFile, path.join(path.dirname(this.fallbackFile), `${jyhhFileStamp()}-dañado-audit-fallback.jsonl`));
    let jyhhImported = 0;
    let jyhhSkipped = 0;
    this.ctx.db.transaction(() => {
      const jyhhExists = this.ctx.db.prepare('SELECT 1 FROM audit_log WHERE id = ?');
      for (const jyhhLine of jyhhLines) {
        let jyhhE: { id: string; occurredAt: string; action: string; outcome: JyhhAuditOutcome; actorUserId: string | null; actorUsername: string | null; sessionId: string | null; targetType: string | null; targetId: string | null; details: Record<string, unknown> | null };
        try {
          jyhhE = JSON.parse(jyhhLine);
        } catch {
          jyhhSkipped += 1;
          continue;
        }
        if (!jyhhE?.id || jyhhExists.get(jyhhE.id)) {
          jyhhSkipped += 1;
          continue;
        }
        this.append(
          {
            action: jyhhE.action,
            outcome: jyhhE.outcome,
            actorUsername: jyhhE.actorUsername,
            sessionId: jyhhE.sessionId,
            targetType: jyhhE.targetType,
            targetId: jyhhE.targetId,
            details: { ...(jyhhE.details ?? {}), importedFromFallback: true, actorUserId: jyhhE.actorUserId },
          },
          jyhhE.id,
          jyhhE.occurredAt
        );
        jyhhImported += 1;
      }
    })();
    fs.writeFileSync(this.fallbackFile, '', 'utf8');
    return { imported: jyhhImported, skipped: jyhhSkipped };
  }

  verify(): { ok: boolean; checked: number; brokenAt: string | null; gaps: number } {
    let jyhhPrev = JYHH_GENESIS_HASH;
    let jyhhChecked = 0;
    let jyhhGaps = 0;
    for (const jyhhR of this.ctx.db.prepare('SELECT * FROM audit_log ORDER BY rowid').iterate() as Iterable<JyhhStoredRow>) {
      const { hash: jyhhHash, ...jyhhRest } = jyhhR;
      if (jyhhR.prev_hash !== jyhhPrev || jyhhRowHash(jyhhRest) !== jyhhHash) return { ok: false, checked: jyhhChecked, brokenAt: jyhhR.id, gaps: jyhhGaps };
      if (jyhhR.action === 'audit.gap') jyhhGaps += 1;
      jyhhPrev = jyhhHash;
      jyhhChecked += 1;
    }
    return { ok: true, checked: jyhhChecked, brokenAt: null, gaps: jyhhGaps };
  }

  head(): { hash: string; deviceSeq: number; count: number } {
    const jyhhLast = this.ctx.db.prepare('SELECT hash FROM audit_log ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined;
    const jyhhSeq = (this.ctx.db.prepare('SELECT coalesce(max(device_seq), 0) AS s FROM audit_log WHERE device_id = ?').get(this.deviceId) as { s: number }).s;
    const jyhhCount = (this.ctx.db.prepare('SELECT count(*) AS n FROM audit_log').get() as { n: number }).n;
    return { hash: jyhhLast?.hash ?? JYHH_GENESIS_HASH, deviceSeq: jyhhSeq, count: jyhhCount };
  }

  list(jyhhQ: JyhhAuditQuery): { rows: JyhhAuditRow[]; next: number | null } {
    const jyhhWhere: string[] = [];
    const jyhhParams: unknown[] = [];
    if (jyhhQ.action) {
      jyhhWhere.push('action LIKE ?');
      jyhhParams.push(`${jyhhQ.action.replace(/[%_]/g, '')}%`);
    }
    if (jyhhQ.actor) {
      jyhhWhere.push('actor_username LIKE ?');
      jyhhParams.push(`%${jyhhQ.actor.replace(/[%_]/g, '')}%`);
    }
    if (jyhhQ.outcome) {
      jyhhWhere.push('outcome = ?');
      jyhhParams.push(jyhhQ.outcome);
    }
    if (jyhhQ.from) {
      jyhhWhere.push('occurred_at >= ?');
      jyhhParams.push(jyhhQ.from);
    }
    if (jyhhQ.to) {
      jyhhWhere.push('occurred_at <= ?');
      jyhhParams.push(jyhhQ.to);
    }
    if (jyhhQ.before) {
      jyhhWhere.push('rowid < ?');
      jyhhParams.push(jyhhQ.before);
    }
    const jyhhLimit = Math.min(Math.max(jyhhQ.limit ?? 100, 1), 500);
    const jyhhRows = this.ctx.db
      .prepare(`SELECT rowid AS rid, * FROM audit_log ${jyhhWhere.length ? `WHERE ${jyhhWhere.join(' AND ')}` : ''} ORDER BY rowid DESC LIMIT ?`)
      .all(...jyhhParams, jyhhLimit + 1) as Array<JyhhStoredRow & { rid: number }>;
    const jyhhPage = jyhhRows.slice(0, jyhhLimit);
    return {
      rows: jyhhPage.map((jyhhR) => ({
        id: jyhhR.id,
        occurredAt: jyhhR.occurred_at,
        deviceId: jyhhR.device_id,
        deviceSeq: jyhhR.device_seq,
        actorUsername: jyhhR.actor_username,
        action: jyhhR.action,
        targetType: jyhhR.target_type,
        targetId: jyhhR.target_id,
        outcome: jyhhR.outcome,
        details: jyhhR.details_json ? (JSON.parse(jyhhR.details_json) as Record<string, unknown>) : null,
      })),
      next: jyhhRows.length > jyhhLimit ? jyhhPage[jyhhPage.length - 1].rid : null,
    };
  }
}
