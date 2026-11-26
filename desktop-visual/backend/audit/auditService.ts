// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Auditoría.
//
// - Cada registro se encadena con SHA-256 (prev_hash → hash) y lleva (device_id, device_seq) único.
// - Operaciones correctas: el registro se escribe en la MISMA transacción (si una falla, se revierten ambas).
// - Rechazos ('denied'), fallos ('error') y cancelaciones: en una transacción APARTE, tras revertir la operación.
// - Si SQLite no admite ni eso, el registro va a <datos>/audit/audit-fallback.jsonl (añadido + fsync) y se
//   incorpora al iniciar. La incorporación es idempotente por id: una importación interrumpida no duplica.
// - Nunca se registran contraseñas, hashes, códigos ni valores sensibles (lista de exclusión + límites).
//
// LÍMITE: la cadena detecta alteraciones o borrados PARCIALES; no hace la auditoría inviolable frente a
// quien controla por completo el archivo SQLite (podría reescribir toda la cadena). Tampoco el cifrado
// futuro (SEC-1) es una garantía absoluta frente a quien controla la cuenta de Windows.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuditQuery, AuditRow } from '../../frontend/shared/auth.ts';
import type { DbContext } from '../services/context.ts';
import type { Actor } from '../security/actor.ts';
import { newId } from '../system/installation.ts';
import { MissingKeyError, openLine, sealLine } from '../crypto/secureFiles.ts';
import { fileStamp } from '../database/paths.ts';

export type AuditOutcome = AuditRow['outcome'];

export interface AuditEntry {
  action: string;
  outcome: AuditOutcome;
  actor?: Actor | null;
  /** Para eventos sin sesión (inicio de sesión fallido): nombre de usuario escrito (saneado). */
  actorUsername?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown> | null;
  /** Sesión de autenticación. */
  sessionId?: string | null;
}

interface StoredRow {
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
  outcome: AuditOutcome;
  details_json: string | null;
  prev_hash: string;
  hash: string;
}

export const GENESIS_HASH = '0'.repeat(64);
const SECRET_KEY = /pass|hash|secret|token|code|clave|codigo|código|dni|address|phone|email|age/i;

/** Quita secretos y datos sensibles; limita tamaño. Se registran NOMBRES de campos, no sus valores. */
export function sanitizeDetails(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth > 3) return '[…]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeDetails(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      out[k] = SECRET_KEY.test(k) && k !== 'fields' && k !== 'changedFields' ? '[omitido]' : sanitizeDetails(v, depth + 1);
    }
    return out;
  }
  return null;
}

function rowHash(r: Omit<StoredRow, 'hash'>): string {
  const canonical = JSON.stringify([
    r.id, r.device_id, r.device_seq, r.occurred_at, r.actor_user_id, r.actor_username, r.session_id, r.action,
    r.target_type, r.target_id, r.outcome, r.details_json, r.prev_hash,
  ]);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function actorFields(e: AuditEntry): { userId: string | null; username: string | null; sessionId: string | null } {
  if (e.actor?.kind === 'user') return { userId: e.actor.userId, username: e.actor.username, sessionId: e.sessionId ?? e.actor.sessionId };
  if (e.actor?.kind === 'upgrade') return { userId: null, username: 'sistema (actualización)', sessionId: null };
  return { userId: null, username: e.actorUsername ? String(e.actorUsername).slice(0, 64) : 'sistema', sessionId: e.sessionId ?? null };
}

export class AuditService {
  private readonly fallbackFile: string;
  /** Fallo simulado de escritura (solo pruebas). */
  failNextWrites = 0;

  constructor(
    private readonly ctx: DbContext,
    readonly deviceId: string,
  ) {
    this.fallbackFile = path.join(ctx.paths.auditDir, 'audit-fallback.jsonl');
  }

  available(): boolean {
    return Boolean(this.ctx.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit_log'").get());
  }

  /** Escribe DENTRO de la transacción en curso (o en una propia si no la hay). */
  append(e: AuditEntry, id = newId(), occurredAt = this.ctx.now()): string {
    if (this.failNextWrites > 0) {
      this.failNextWrites -= 1;
      const err = new Error('Fallo simulado de auditoría (prueba)') as Error & { code: string };
      err.code = 'SQLITE_IOERR_SIMULATED';
      throw err;
    }
    const db = this.ctx.db;
    const last = db.prepare('SELECT hash FROM audit_log ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined;
    const seq = (db.prepare('SELECT coalesce(max(device_seq), 0) + 1 AS s FROM audit_log WHERE device_id = ?').get(this.deviceId) as { s: number }).s;
    const a = actorFields(e);
    const details = e.details ? JSON.stringify(sanitizeDetails(e.details)) : null;
    const row: Omit<StoredRow, 'hash'> = {
      id,
      device_id: this.deviceId,
      device_seq: seq,
      occurred_at: occurredAt,
      actor_user_id: a.userId,
      actor_username: a.username,
      session_id: a.sessionId,
      action: e.action.slice(0, 80),
      target_type: e.targetType ?? null,
      target_id: e.targetId ? String(e.targetId).slice(0, 120) : null,
      outcome: e.outcome,
      details_json: details,
      prev_hash: last?.hash ?? GENESIS_HASH,
    };
    const full: StoredRow = { ...row, hash: rowHash(row) };
    db.prepare(
      `INSERT INTO audit_log (id, device_id, device_seq, occurred_at, actor_user_id, actor_username, session_id, action,
        target_type, target_id, outcome, details_json, prev_hash, hash)
       VALUES (@id, @device_id, @device_seq, @occurred_at, @actor_user_id, @actor_username, @session_id, @action,
        @target_type, @target_id, @outcome, @details_json, @prev_hash, @hash)`
    ).run(full);
    return id;
  }

  /**
   * Registro en transacción propia (rechazos, fallos, eventos de sesión). Nunca lanza: si SQLite no lo
   * admite, el registro se guarda en el archivo de respaldo para incorporarlo después.
   */
  record(e: AuditEntry): void {
    const id = newId();
    const occurredAt = this.ctx.now();
    try {
      this.ctx.db.transaction(() => this.append(e, id, occurredAt))();
    } catch {
      this.toFallback({ ...e, id, occurredAt });
    }
  }

  private toFallback(e: AuditEntry & { id: string; occurredAt: string }): void {
    try {
      fs.mkdirSync(path.dirname(this.fallbackFile), { recursive: true });
      const a = actorFields(e);
      const line = JSON.stringify({
        id: e.id,
        occurredAt: e.occurredAt,
        action: e.action,
        outcome: e.outcome,
        actorUserId: a.userId,
        actorUsername: a.username,
        sessionId: a.sessionId,
        targetType: e.targetType ?? null,
        targetId: e.targetId ?? null,
        details: e.details ? sanitizeDetails(e.details) : null,
      });
      const fd = fs.openSync(this.fallbackFile, 'a');
      try {
        fs.writeSync(fd, `${sealLine(line)}\n`, null, 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      /* último recurso: nada más que hacer sin disco */
    }
  }

  /**
   * Incorpora el archivo de respaldo. Idempotente: cada línea tiene su id (clave primaria); si la
   * importación se interrumpe, al repetirla las filas ya importadas se omiten (sin duplicados).
   */
  importFallback(): { imported: number; skipped: number } {
    if (!fs.existsSync(this.fallbackFile)) return { imported: 0, skipped: 0 };
    const rawLines = fs.readFileSync(this.fallbackFile, 'utf8').split('\n').filter((l) => l.trim());
    // Sin clave no se importa NADA ni se vacía el archivo (no es daño); una línea alterada se conserva aparte
    const lines: string[] = [];
    let damaged = false;
    for (const l of rawLines) {
      try {
        lines.push(openLine(l));
      } catch (err) {
        if (err instanceof MissingKeyError) throw err;
        damaged = true;
      }
    }
    if (damaged) fs.copyFileSync(this.fallbackFile, path.join(path.dirname(this.fallbackFile), `${fileStamp()}-dañado-audit-fallback.jsonl`));
    let imported = 0;
    let skipped = 0;
    this.ctx.db.transaction(() => {
      const exists = this.ctx.db.prepare('SELECT 1 FROM audit_log WHERE id = ?');
      for (const line of lines) {
        let e: { id: string; occurredAt: string; action: string; outcome: AuditOutcome; actorUserId: string | null; actorUsername: string | null; sessionId: string | null; targetType: string | null; targetId: string | null; details: Record<string, unknown> | null };
        try {
          e = JSON.parse(line);
        } catch {
          skipped += 1;
          continue;
        }
        if (!e?.id || exists.get(e.id)) {
          skipped += 1;
          continue;
        }
        this.append(
          {
            action: e.action,
            outcome: e.outcome,
            actorUsername: e.actorUsername,
            sessionId: e.sessionId,
            targetType: e.targetType,
            targetId: e.targetId,
            details: { ...(e.details ?? {}), importedFromFallback: true, actorUserId: e.actorUserId },
          },
          e.id,
          e.occurredAt
        );
        imported += 1;
      }
    })();
    // Confirmado: ahora sí se vacía (si se interrumpe aquí, la siguiente importación omite lo ya incorporado)
    fs.writeFileSync(this.fallbackFile, '', 'utf8');
    return { imported, skipped };
  }

  /** Verifica la cadena completa. gaps = eventos audit.gap registrados (discontinuidades declaradas). */
  verify(): { ok: boolean; checked: number; brokenAt: string | null; gaps: number } {
    let prev = GENESIS_HASH;
    let checked = 0;
    let gaps = 0;
    for (const r of this.ctx.db.prepare('SELECT * FROM audit_log ORDER BY rowid').iterate() as Iterable<StoredRow>) {
      const { hash, ...rest } = r;
      if (r.prev_hash !== prev || rowHash(rest) !== hash) return { ok: false, checked, brokenAt: r.id, gaps };
      if (r.action === 'audit.gap') gaps += 1;
      prev = hash;
      checked += 1;
    }
    return { ok: true, checked, brokenAt: null, gaps };
  }

  head(): { hash: string; deviceSeq: number; count: number } {
    const last = this.ctx.db.prepare('SELECT hash FROM audit_log ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined;
    const seq = (this.ctx.db.prepare('SELECT coalesce(max(device_seq), 0) AS s FROM audit_log WHERE device_id = ?').get(this.deviceId) as { s: number }).s;
    const count = (this.ctx.db.prepare('SELECT count(*) AS n FROM audit_log').get() as { n: number }).n;
    return { hash: last?.hash ?? GENESIS_HASH, deviceSeq: seq, count };
  }

  list(q: AuditQuery): { rows: AuditRow[]; next: number | null } {
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.action) {
      where.push('action LIKE ?');
      params.push(`${q.action.replace(/[%_]/g, '')}%`);
    }
    if (q.actor) {
      where.push('actor_username LIKE ?');
      params.push(`%${q.actor.replace(/[%_]/g, '')}%`);
    }
    if (q.outcome) {
      where.push('outcome = ?');
      params.push(q.outcome);
    }
    if (q.from) {
      where.push('occurred_at >= ?');
      params.push(q.from);
    }
    if (q.to) {
      where.push('occurred_at <= ?');
      params.push(q.to);
    }
    if (q.before) {
      where.push('rowid < ?');
      params.push(q.before);
    }
    const limit = Math.min(Math.max(q.limit ?? 100, 1), 500);
    const rows = this.ctx.db
      .prepare(`SELECT rowid AS rid, * FROM audit_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY rowid DESC LIMIT ?`)
      .all(...params, limit + 1) as Array<StoredRow & { rid: number }>;
    const page = rows.slice(0, limit);
    return {
      rows: page.map((r) => ({
        id: r.id,
        occurredAt: r.occurred_at,
        deviceId: r.device_id,
        deviceSeq: r.device_seq,
        actorUsername: r.actor_username,
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        outcome: r.outcome,
        details: r.details_json ? (JSON.parse(r.details_json) as Record<string, unknown>) : null,
      })),
      next: rows.length > limit ? page[page.length - 1].rid : null,
    };
  }
}
