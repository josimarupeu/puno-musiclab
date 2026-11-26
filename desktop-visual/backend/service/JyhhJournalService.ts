import type { JyhhApplyResult, JyhhChangeBatch } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhCommandEnvelope, JyhhCommandResult, JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { jyhhApplyChanges } from './JyhhSnapshotService.ts';
import { jyhhExecuteCommand, type JyhhHandlerRegistry } from './JyhhCommandBus.ts';
import { jyhhAuthorizeBatch } from '../seguridad/JyhhAuthorization.ts';
import type { JyhhActor } from '../seguridad/JyhhActor.ts';
import { JyhhPendingJournal, type JyhhJournalEntry, type JyhhJournalLoadReport } from './JyhhPendingJournal.ts';

export interface JyhhRecoverySummary {
  applied: number;
  pending: number;
  rejected: number;
  journal: JyhhJournalLoadReport;
}

export type JyhhErrorClassifier = (err: unknown) => 'permanent' | 'transient';

const jyhhOwnerOf = (jyhhActor: JyhhActor): string | null => (jyhhActor.kind === 'user' ? jyhhActor.userId : null);

export class JyhhJournalService {
  private readonly results = new Map<string, JyhhCommandResult | JyhhApplyResult>();
  private batchCounter = 0;

  constructor(
    private readonly ctx: JyhhDbContext,
    readonly journal: JyhhPendingJournal,
    private readonly handlers: JyhhHandlerRegistry,
    private readonly classify: JyhhErrorClassifier,
  ) {}

  isLiveSession: (sessionId: string) => boolean = () => false;

  submitCommand(jyhhEnvelope: JyhhCommandEnvelope, jyhhActor: JyhhActor): JyhhCommandResult {
    this.journal.add(this.commandEntry(jyhhEnvelope.sessionId, jyhhEnvelope.commandId, jyhhEnvelope.command, jyhhOwnerOf(jyhhActor)));
    this.drain(jyhhEnvelope.commandId, jyhhActor);
    return this.takeResult(jyhhEnvelope.commandId) as JyhhCommandResult;
  }

  submitBatch(jyhhBatch: JyhhChangeBatch, jyhhActor: JyhhActor): JyhhApplyResult {
    const jyhhId = `${jyhhBatch.sessionId}#${jyhhBatch.seq}`;
    this.journal.add({ id: jyhhId, kind: 'batch', sessionId: jyhhBatch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch: jyhhBatch, actorUserId: jyhhOwnerOf(jyhhActor) });
    this.drain(jyhhId, jyhhActor);
    return this.takeResult(jyhhId) as JyhhApplyResult;
  }

  journalOnly(
    jyhhInput: { kind: 'command'; sessionId: string; commandId: string; command: JyhhDomainCommand } | { kind: 'batch'; batch: JyhhChangeBatch },
    jyhhActor: JyhhActor,
  ): number {
    if (jyhhInput.kind === 'command') {
      this.journal.add(this.commandEntry(jyhhInput.sessionId, jyhhInput.commandId, jyhhInput.command, jyhhOwnerOf(jyhhActor)));
    } else {
      this.batchCounter += 1;
      const jyhhId = `${jyhhInput.batch.sessionId}#j${Date.now()}-${this.batchCounter}`;
      this.journal.add({ id: jyhhId, kind: 'batch', sessionId: jyhhInput.batch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch: jyhhInput.batch, actorUserId: jyhhOwnerOf(jyhhActor) });
    }
    return this.journal.size();
  }

  pendingFor(jyhhActor: JyhhActor): number {
    const jyhhOwner = jyhhOwnerOf(jyhhActor);
    return this.journal.list().filter((jyhhE) => (jyhhE.actorUserId ?? null) === jyhhOwner).length;
  }

  recoverFor(jyhhActor: JyhhActor, jyhhReport: JyhhJournalLoadReport): JyhhRecoverySummary {
    const jyhhBefore = this.pendingFor(jyhhActor);
    const jyhhRejectedBefore = this.journal.rejectedCount();
    try {
      this.drain(null, jyhhActor);
    } catch {
    }
    const jyhhPending = this.pendingFor(jyhhActor);
    const jyhhRejected = this.journal.rejectedCount() - jyhhRejectedBefore;
    return { applied: jyhhBefore - jyhhPending - jyhhRejected, pending: jyhhPending, rejected: jyhhRejected, journal: jyhhReport };
  }

  drain(jyhhCurrentId: string | null, jyhhActor: JyhhActor): void {
    const jyhhOwner = jyhhOwnerOf(jyhhActor);
    for (const jyhhEntry of this.journal.list()) {
      if ((jyhhEntry.actorUserId ?? null) !== jyhhOwner) continue;
      try {
        const jyhhResult = this.apply(jyhhEntry, jyhhActor);
        const jyhhSubsumed =
          jyhhEntry.kind === 'batch'
            ? this.journal
                .list()
                .filter((jyhhE) => jyhhE.kind === 'batch' && jyhhE.sessionId === jyhhEntry.sessionId && jyhhE.id !== jyhhEntry.id && (jyhhE.actorUserId ?? null) === jyhhOwner && this.isBefore(jyhhE.id, jyhhEntry.id))
                .map((jyhhE) => jyhhE.id)
            : [];
        this.journal.remove([jyhhEntry.id, ...jyhhSubsumed]);
        if (jyhhEntry.id === jyhhCurrentId) this.results.set(jyhhEntry.id, jyhhResult);
      } catch (jyhhErr) {
        if (this.classify(jyhhErr) === 'permanent') {
          if (jyhhEntry.id === jyhhCurrentId) {
            this.journal.remove([jyhhEntry.id]);
            throw jyhhErr;
          }
          if (this.isLiveSession(jyhhEntry.sessionId)) continue;
          this.journal.reject(jyhhEntry.id, (jyhhErr as Error)?.message ?? String(jyhhErr));
          this.ctx.audit?.record({
            action: 'journal.rejected',
            outcome: 'denied',
            actor: jyhhActor.kind === 'user' ? jyhhActor : null,
            targetType: jyhhEntry.kind,
            targetId: jyhhEntry.id,
            details: { tipo: jyhhEntry.command?.type ?? 'lote', motivo: (jyhhErr as Error)?.message ?? String(jyhhErr) },
          });
          continue;
        }
        this.journal.markFailed(jyhhEntry.id, (jyhhErr as Error)?.message ?? String(jyhhErr));
        throw jyhhErr;
      }
    }
  }

  private apply(jyhhEntry: JyhhJournalEntry, jyhhActor: JyhhActor): JyhhCommandResult | JyhhApplyResult {
    if (jyhhEntry.kind === 'command') {
      return jyhhExecuteCommand(this.ctx, { sessionId: jyhhEntry.sessionId, seq: 0, commandId: jyhhEntry.id, command: jyhhEntry.command! }, this.handlers, jyhhActor);
    }
    let jyhhResult!: JyhhApplyResult;
    this.ctx.db.transaction(() => {
      const jyhhBatch = jyhhAuthorizeBatch(this.ctx, jyhhActor, jyhhEntry.batch!);
      jyhhResult = jyhhApplyChanges(this.ctx, jyhhBatch);
      if (this.ctx.audit && jyhhActor.kind === 'user') {
        const jyhhCollections = [...new Set([...Object.keys(jyhhBatch.upserts), ...Object.keys(jyhhBatch.deletes), ...Object.keys(jyhhBatch.order)])];
        this.ctx.audit.append({ action: 'batch.apply', outcome: 'ok', actor: jyhhActor, targetType: 'lote', targetId: jyhhEntry.id, details: { colecciones: jyhhCollections, escritos: jyhhResult.written } });
      }
    })();
    return jyhhResult;
  }

  private isBefore(jyhhA: string, jyhhB: string): boolean {
    const jyhhList = this.journal.list();
    return jyhhList.findIndex((jyhhE) => jyhhE.id === jyhhA) < jyhhList.findIndex((jyhhE) => jyhhE.id === jyhhB);
  }

  private commandEntry(jyhhSessionId: string, jyhhCommandId: string, jyhhCommand: JyhhDomainCommand, jyhhActorUserId: string | null): JyhhJournalEntry {
    return { id: jyhhCommandId, kind: 'command', sessionId: jyhhSessionId, createdAt: new Date().toISOString(), attempts: 0, command: jyhhCommand, actorUserId: jyhhActorUserId };
  }

  private takeResult(jyhhId: string): JyhhCommandResult | JyhhApplyResult {
    const jyhhR = this.results.get(jyhhId);
    this.results.delete(jyhhId);
    if (!jyhhR) throw new Error(`La operación ${jyhhId} no se aplicó.`);
    return jyhhR;
  }
}
