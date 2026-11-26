// Puno MusicLab · Autor: JYHH · 2026
// Cola duradera de operaciones del proceso principal (etapa 2; identidad en la etapa 3).
// Toda escritura (comando o lote de diferencias) se registra en el diario ANTES de tocar SQLite y
// se aplica en orden, empezando por lo pendiente más antiguo. Solo se borra del diario tras confirmarse.
//
// Etapa 3:
// - Cada entrada guarda su autor (actorUserId), que pone el proceso principal desde la sesión.
// - Las entradas de un usuario SOLO se reproducen bajo la identidad de ese usuario (su sesión, con sus
//   permisos ACTUALES, revalidados dentro de la transacción). Nunca con la sesión de otro usuario.
// - Las de cuentas desactivadas o retenidas quedan retenidas (visibles para el Administrador); nunca se borran.
// - Las entradas sin autor solo se aceptan en el vaciado único de actualización (esquema < 2).
import type { ApplyResult, ChangeBatch } from '../../frontend/shared/ipc.ts';
import type { CommandEnvelope, CommandResult, DomainCommand } from '../../frontend/shared/commands.ts';
import type { DbContext } from '../services/context.ts';
import { applyChanges } from '../services/snapshotService.ts';
import { executeCommand, type HandlerRegistry } from '../domain/commandBus.ts';
import { authorizeBatch } from '../security/authorization.ts';
import type { Actor } from '../security/actor.ts';
import { PendingJournal, type JournalEntry, type JournalLoadReport } from './pendingJournal.ts';

export interface RecoverySummary {
  /** Operaciones de una sesión anterior aplicadas ahora. */
  applied: number;
  /** Operaciones que siguen pendientes (p. ej. la escritura sigue fallando). */
  pending: number;
  /** Operaciones apartadas en rejected-operations.json (no se pueden aplicar; se conservan). */
  rejected: number;
  journal: JournalLoadReport;
}

/** Clasificación de errores: los de validación/restricción/permiso no mejoran reintentando. */
export type ErrorClassifier = (err: unknown) => 'permanent' | 'transient';

const ownerOf = (actor: Actor): string | null => (actor.kind === 'user' ? actor.userId : null);

export class JournalService {
  private readonly results = new Map<string, CommandResult | ApplyResult>();
  private batchCounter = 0;

  constructor(
    private readonly ctx: DbContext,
    readonly journal: PendingJournal,
    private readonly handlers: HandlerRegistry,
    private readonly classify: ErrorClassifier,
  ) {}

  /** Sesiones abiertas en este momento (su renderer gestiona sus propios rechazos). */
  isLiveSession: (sessionId: string) => boolean = () => false;

  /** Comando: diario → SQLite (en orden) → borrado del diario. */
  submitCommand(envelope: CommandEnvelope, actor: Actor): CommandResult {
    this.journal.add(this.commandEntry(envelope.sessionId, envelope.commandId, envelope.command, ownerOf(actor)));
    this.drain(envelope.commandId, actor);
    return this.takeResult(envelope.commandId) as CommandResult;
  }

  /** Lote de diferencias (red de seguridad): diario → SQLite (en orden) → borrado del diario. */
  submitBatch(batch: ChangeBatch, actor: Actor): ApplyResult {
    const id = `${batch.sessionId}#${batch.seq}`;
    this.journal.add({ id, kind: 'batch', sessionId: batch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch, actorUserId: ownerOf(actor) });
    this.drain(id, actor);
    return this.takeResult(id) as ApplyResult;
  }

  /**
   * Solo registrar (sin tocar SQLite). Lo usa el renderer mientras las escrituras fallan y al bloquearse la
   * sesión (auth:park), para que ninguna operación quede únicamente en memoria.
   */
  journalOnly(
    input: { kind: 'command'; sessionId: string; commandId: string; command: DomainCommand } | { kind: 'batch'; batch: ChangeBatch },
    actor: Actor,
  ): number {
    if (input.kind === 'command') {
      this.journal.add(this.commandEntry(input.sessionId, input.commandId, input.command, ownerOf(actor)));
    } else {
      this.batchCounter += 1;
      const id = `${input.batch.sessionId}#j${Date.now()}-${this.batchCounter}`;
      this.journal.add({ id, kind: 'batch', sessionId: input.batch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch: input.batch, actorUserId: ownerOf(actor) });
    }
    return this.journal.size();
  }

  /** Pendientes de un usuario (o, para el vaciado de actualización, las antiguas sin autor). */
  pendingFor(actor: Actor): number {
    const owner = ownerOf(actor);
    return this.journal.list().filter((e) => (e.actorUserId ?? null) === owner).length;
  }

  /**
   * Reproduce las entradas del autor indicado (al iniciar sesión, antes de cargar sus datos).
   * Ningún error detiene el inicio de sesión: lo transitorio sigue en el diario.
   */
  recoverFor(actor: Actor, report: JournalLoadReport): RecoverySummary {
    const before = this.pendingFor(actor);
    const rejectedBefore = this.journal.rejectedCount();
    try {
      this.drain(null, actor);
    } catch {
      /* transitorio: queda pendiente para el siguiente intento */
    }
    const pending = this.pendingFor(actor);
    const rejected = this.journal.rejectedCount() - rejectedBefore;
    return { applied: before - pending - rejected, pending, rejected, journal: report };
  }

  /**
   * Aplica en orden lo pendiente DE ESTE AUTOR. Se detiene ante el primer error transitorio (lo conserva).
   * Las entradas de otros usuarios no se tocan.
   */
  drain(currentId: string | null, actor: Actor): void {
    const owner = ownerOf(actor);
    for (const entry of this.journal.list()) {
      if ((entry.actorUserId ?? null) !== owner) continue;
      try {
        const result = this.apply(entry, actor);
        const subsumed =
          entry.kind === 'batch'
            ? this.journal
                .list()
                .filter((e) => e.kind === 'batch' && e.sessionId === entry.sessionId && e.id !== entry.id && (e.actorUserId ?? null) === owner && this.isBefore(e.id, entry.id))
                .map((e) => e.id)
            : [];
        // Confirmado en SQLite: ahora sí se borra del diario (y los lotes anteriores de la sesión, ya incluidos)
        this.journal.remove([entry.id, ...subsumed]);
        if (entry.id === currentId) this.results.set(entry.id, result);
      } catch (err) {
        if (this.classify(err) === 'permanent') {
          if (entry.id === currentId) {
            // El renderer que lo envió lo mantiene en pantalla, lo aparta y avisa (no se pierde)
            this.journal.remove([entry.id]);
            throw err;
          }
          if (this.isLiveSession(entry.sessionId)) continue; // su renderer lo reenviará y lo gestionará
          this.journal.reject(entry.id, (err as Error)?.message ?? String(err));
          this.ctx.audit?.record({
            action: 'journal.rejected',
            outcome: 'denied',
            actor: actor.kind === 'user' ? actor : null,
            targetType: entry.kind,
            targetId: entry.id,
            details: { tipo: entry.command?.type ?? 'lote', motivo: (err as Error)?.message ?? String(err) },
          });
          continue;
        }
        this.journal.markFailed(entry.id, (err as Error)?.message ?? String(err));
        throw err;
      }
    }
  }

  private apply(entry: JournalEntry, actor: Actor): CommandResult | ApplyResult {
    if (entry.kind === 'command') {
      return executeCommand(this.ctx, { sessionId: entry.sessionId, seq: 0, commandId: entry.id, command: entry.command! }, this.handlers, actor);
    }
    // Lote: misma autorización equivalente y auditoría en la misma transacción
    let result!: ApplyResult;
    this.ctx.db.transaction(() => {
      const batch = authorizeBatch(this.ctx, actor, entry.batch!);
      result = applyChanges(this.ctx, batch);
      if (this.ctx.audit && actor.kind === 'user') {
        const collections = [...new Set([...Object.keys(batch.upserts), ...Object.keys(batch.deletes), ...Object.keys(batch.order)])];
        this.ctx.audit.append({ action: 'batch.apply', outcome: 'ok', actor, targetType: 'lote', targetId: entry.id, details: { colecciones: collections, escritos: result.written } });
      }
    })();
    return result;
  }

  private isBefore(a: string, b: string): boolean {
    const list = this.journal.list();
    return list.findIndex((e) => e.id === a) < list.findIndex((e) => e.id === b);
  }

  private commandEntry(sessionId: string, commandId: string, command: DomainCommand, actorUserId: string | null): JournalEntry {
    return { id: commandId, kind: 'command', sessionId, createdAt: new Date().toISOString(), attempts: 0, command, actorUserId };
  }

  private takeResult(id: string): CommandResult | ApplyResult {
    const r = this.results.get(id);
    this.results.delete(id);
    if (!r) throw new Error(`La operación ${id} no se aplicó.`);
    return r;
  }
}
