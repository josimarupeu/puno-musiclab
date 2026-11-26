import {
  JYHH_COLLECTIONS,
  type JyhhApplyResult,
  type JyhhChangeBatch,
  type JyhhCollectionName,
  type JyhhDbResult,
  type JyhhFlushResult,
  type JyhhInvalidItem,
  type JyhhJournalEntryInput,
  type JyhhPersistedSnapshot,
} from '../../shared/JyhhIpc.ts';
import type { JyhhCommandEnvelope, JyhhCommandResult, JyhhDomainCommand } from '../../shared/JyhhCommands.ts';

export interface JyhhPersistenceTransport {
  applyChanges(batch: JyhhChangeBatch): Promise<JyhhDbResult<JyhhApplyResult>>;
  command(envelope: JyhhCommandEnvelope): Promise<JyhhDbResult<JyhhCommandResult>>;
  journal(entry: JyhhJournalEntryInput): Promise<JyhhDbResult<{ journaled: true; pending: number }>>;
  resetDemo(): Promise<JyhhDbResult<JyhhPersistedSnapshot>>;
}

export interface JyhhReconcilePatch {
  upserts: Partial<Record<JyhhCollectionName, Array<{ id: string }>>>;
  deletes: Partial<Record<JyhhCollectionName, string[]>>;
  order: Partial<Record<JyhhCollectionName, string[]>>;
  activeRole?: JyhhPersistedSnapshot['activeRole'];
}

export type JyhhPersistenceEvent =
  | { kind: 'error'; message: string; pending: number }
  | { kind: 'recovered'; message: string }
  | { kind: 'invalid'; message: string; invalid: JyhhInvalidItem[] }
  | { kind: 'reconcile'; patch: JyhhReconcilePatch; message: string | null };

interface JyhhQueuedCommand {
  commandId: string;
  command: JyhhDomainCommand;
  keys: Array<[JyhhCollectionName, string]>;
  onApplied?: (result: JyhhCommandResult) => void;
}

export interface JyhhAdapterOptions {
  retryDelaysMs?: number[];
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

import { jyhhStableStringify } from '../../shared/JyhhStableStringify.ts';
export { jyhhStableStringify };

interface JyhhCommittedCollection {
  items: Map<string, string>;
  order: string[];
}

interface JyhhPreparedBatch {
  payload: JyhhChangeBatch;
  upsertJson: Map<string, string>;
  desiredOrder: Partial<Record<JyhhCollectionName, string[]>>;
  role: JyhhPersistedSnapshot['activeRole'] | null;
  size: number;
}

const JYHH_KEY_SEP = '\u0000';
const jyhhKeyOf = (jyhhC: JyhhCollectionName, jyhhId: string) => `${jyhhC}${JYHH_KEY_SEP}${jyhhId}`;
const JYHH_DEFAULT_DELAYS = [2_000, 5_000, 10_000, 30_000, 60_000];

export class JyhhSqlitePersistenceAdapter {
  private committed = {} as Record<JyhhCollectionName, JyhhCommittedCollection>;
  private committedRole: JyhhPersistedSnapshot['activeRole'];
  private latest: JyhhPersistedSnapshot;
  private blocked = new Map<string, string>();
  private blockOnNextState = new Set<string>();
  private commands: JyhhQueuedCommand[] = [];
  private awaitingState = false;
  private deferredResults: JyhhCommandResult[] = [];
  private seq = 0;
  private running: Promise<JyhhFlushResult> | null = null;
  private failing = false;
  private retryIndex = 0;
  private retryHandle: unknown = null;
  private readonly listeners = new Set<(e: JyhhPersistenceEvent) => void>();
  private readonly delays: number[];
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  constructor(
    private readonly transport: JyhhPersistenceTransport,
    private readonly sessionId: string,
    jyhhInitial: JyhhPersistedSnapshot,
    jyhhOpts: JyhhAdapterOptions = {}
  ) {
    this.delays = jyhhOpts.retryDelaysMs ?? JYHH_DEFAULT_DELAYS;
    this.setTimer = jyhhOpts.setTimer ?? ((jyhhFn, jyhhMs) => globalThis.setTimeout(jyhhFn, jyhhMs));
    this.clearTimer = jyhhOpts.clearTimer ?? ((jyhhH) => globalThis.clearTimeout(jyhhH as ReturnType<typeof setTimeout>));
    this.latest = jyhhInitial;
    this.committedRole = jyhhInitial.activeRole;
    this.setCommitted(jyhhInitial);
  }

  onEvent(jyhhListener: (e: JyhhPersistenceEvent) => void): () => void {
    this.listeners.add(jyhhListener);
    return () => this.listeners.delete(jyhhListener);
  }

  enqueueCommand(
    jyhhCommand: JyhhDomainCommand,
    jyhhKeys: Array<[JyhhCollectionName, string]>,
    jyhhOnApplied?: (result: JyhhCommandResult) => void
  ): void {
    const jyhhQueued: JyhhQueuedCommand = { commandId: jyhhNewCommandId(), command: jyhhCommand, keys: jyhhKeys, onApplied: jyhhOnApplied };
    this.commands.push(jyhhQueued);
    this.awaitingState = true;
    if (this.failing) {
      void this.journalOnly({ kind: 'command', sessionId: this.sessionId, commandId: jyhhQueued.commandId, command: jyhhCommand });
      return;
    }
    void this.flush();
  }

  pendingCommands(): number {
    return this.commands.length;
  }

  private authPaused = false;

  isAuthPaused(): boolean {
    return this.authPaused;
  }

  parkEntries(): JyhhJournalEntryInput[] {
    const jyhhEntries: JyhhJournalEntryInput[] = this.commands.map((jyhhQ) => ({ kind: 'command', sessionId: this.sessionId, commandId: jyhhQ.commandId, command: jyhhQ.command }));
    if (!this.awaitingState) {
      const jyhhExclude = new Set(this.commands.flatMap((jyhhQ) => jyhhQ.keys.map(([jyhhC, jyhhId]) => jyhhKeyOf(jyhhC, jyhhId))));
      const jyhhBatch = this.prepare(jyhhExclude);
      if (jyhhBatch) jyhhEntries.push({ kind: 'batch', batch: { ...jyhhBatch.payload, seq: Math.max(this.seq, 1) } });
    }
    return jyhhEntries;
  }

  schedule(jyhhSnapshot: JyhhPersistedSnapshot): void {
    this.latest = jyhhSnapshot;
    this.awaitingState = false;
    this.captureBlocks();
    if (this.deferredResults.length) {
      const jyhhPending = this.deferredResults;
      this.deferredResults = [];
      for (const jyhhResult of jyhhPending) this.reconcile(jyhhResult);
    }
    if (this.failing) {
      this.journalPendingDiff();
      return;
    }
    void this.flush();
  }

  retryNow(): Promise<JyhhFlushResult> {
    this.cancelRetry();
    this.failing = false;
    return this.flush();
  }

  pendingCount(): number {
    return this.commands.length + (this.awaitingState ? 0 : (this.prepare()?.size ?? 0));
  }

  isFailing(): boolean {
    return this.failing;
  }

  async flushForClose(): Promise<JyhhFlushResult> {
    if (this.running) await this.running.catch(() => undefined);
    this.cancelRetry();
    this.failing = false;
    const jyhhR = await this.flush();
    const jyhhPending = this.pendingCount() + this.blocked.size;
    return { ok: jyhhR.ok && jyhhPending === 0, pending: jyhhPending, message: jyhhR.message };
  }

  async resetToDemo(): Promise<JyhhPersistedSnapshot> {
    if (this.running) await this.running.catch(() => undefined);
    this.cancelRetry();
    const jyhhRes = await this.transport.resetDemo();
    if (!jyhhRes.ok) throw new Error(jyhhRes.error.message);
    this.commands = [];
    this.deferredResults = [];
    this.awaitingState = false;
    this.blockOnNextState.clear();
    this.blocked.clear();
    this.failing = false;
    this.retryIndex = 0;
    this.latest = jyhhRes.value;
    this.committedRole = jyhhRes.value.activeRole;
    this.setCommitted(jyhhRes.value);
    return jyhhRes.value;
  }

  flush(): Promise<JyhhFlushResult> {
    if (this.running) {
      return this.running.then(() => (this.failing ? { ok: false, pending: this.pendingCount() } : this.flush()));
    }
    const jyhhRun = this.loop().finally(() => {
      if (this.running === jyhhRun) this.running = null;
    });
    this.running = jyhhRun;
    return jyhhRun;
  }

  private recoveryPending = false;

  private done(): JyhhFlushResult {
    if (this.recoveryPending && this.commands.length === 0) {
      this.recoveryPending = false;
      this.emit({ kind: 'recovered', message: 'Los cambios pendientes se guardaron correctamente.' });
    }
    return { ok: true, pending: 0 };
  }

  private async loop(): Promise<JyhhFlushResult> {
    if (this.authPaused) return { ok: false, pending: this.pendingCount(), message: 'La sesión no está activa.' };
    for (let jyhhGuard = 0; jyhhGuard < 50; jyhhGuard++) {
      if (this.commands.length) {
        const jyhhOutcome = await this.sendFirstCommand();
        if (jyhhOutcome === 'next') continue;
        return jyhhOutcome;
      }
      if (this.awaitingState) return this.done();
      const jyhhBatch = this.prepare();
      if (!jyhhBatch) return this.done();
      jyhhBatch.payload.seq = ++this.seq;
      let jyhhRes: JyhhDbResult<JyhhApplyResult>;
      try {
        jyhhRes = await this.transport.applyChanges(jyhhBatch.payload);
      } catch (jyhhErr) {
        jyhhRes = { ok: false, error: { code: 'IO', message: (jyhhErr as Error)?.message ?? String(jyhhErr) } };
      }
      if (jyhhRes.ok) {
        this.commit(jyhhBatch);
        this.lastJournaledDiff = null;
        if (this.failing || this.retryIndex > 0) {
          this.retryIndex = 0;
          this.recoveryPending = true;
        }
        this.failing = false;
        continue;
      }
      if (jyhhIsAuthError(jyhhRes.error.code)) {
        this.authPaused = true;
        return { ok: false, pending: this.pendingCount(), message: jyhhRes.error.message };
      }
      if (jyhhRes.error.code === 'FORBIDDEN') {
        for (const [jyhhK, jyhhJson] of jyhhBatch.upsertJson) this.blocked.set(jyhhK, jyhhJson);
        this.emit({ kind: 'invalid', invalid: [], message: `${jyhhRes.error.message} Los cambios siguen en pantalla pero no se guardaron.` });
        return { ok: false, pending: this.pendingCount(), message: jyhhRes.error.message };
      }
      const jyhhInvalid = (jyhhRes.error.invalid ?? []).filter(
        (jyhhI): jyhhI is JyhhInvalidItem & { collection: JyhhCollectionName; id: string } =>
          (JYHH_COLLECTIONS as readonly string[]).includes(jyhhI.collection) && typeof jyhhI.id === 'string'
      );
      const jyhhIsolatable =
        (jyhhRes.error.code === 'VALIDATION' || jyhhRes.error.code === 'CONSTRAINT') &&
        jyhhInvalid.length > 0 &&
        jyhhInvalid.length === (jyhhRes.error.invalid ?? []).length &&
        jyhhInvalid.every((jyhhI) => jyhhBatch.upsertJson.has(jyhhKeyOf(jyhhI.collection, jyhhI.id)));
      if (jyhhIsolatable) {
        for (const jyhhI of jyhhInvalid) this.blocked.set(jyhhKeyOf(jyhhI.collection, jyhhI.id), jyhhBatch.upsertJson.get(jyhhKeyOf(jyhhI.collection, jyhhI.id))!);
        this.emit({
          kind: 'invalid',
          invalid: jyhhInvalid,
          message:
            `No se guardaron ${jyhhInvalid.length} registro(s) con datos no válidos (` +
            jyhhInvalid.slice(0, 3).map((jyhhI) => `${jyhhI.collection} ${jyhhI.id}`).join(', ') +
            (jyhhInvalid.length > 3 ? '…' : '') +
            '). Siguen en pantalla; el resto de cambios se guarda normalmente.',
        });
        continue;
      }
      this.failing = true;
      if (!/diario/i.test(jyhhRes.error.message)) this.lastJournaledDiff = jyhhStableStringify({ ...jyhhBatch.payload, seq: 0 });
      const jyhhPending = jyhhBatch.size;
      this.emit({
        kind: 'error',
        pending: jyhhPending,
        message:
          jyhhFailureMessage(jyhhRes.error.message),
      });
      this.scheduleRetry();
      return { ok: false, pending: jyhhPending, message: jyhhRes.error.message };
    }
    return { ok: false, pending: this.pendingCount(), message: 'Demasiados reintentos seguidos.' };
  }

  private prepare(jyhhExclude?: Set<string>): JyhhPreparedBatch | null {
    const jyhhPayload: JyhhChangeBatch = { sessionId: this.sessionId, seq: this.seq + 1, upserts: {}, deletes: {}, order: {} };
    const jyhhUpsertJson = new Map<string, string>();
    const jyhhDesiredOrder: Partial<Record<JyhhCollectionName, string[]>> = {};
    let jyhhSize = 0;

    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhCommitted = this.committed[jyhhC];
      const jyhhItems = (this.latest[jyhhC] ?? []) as Array<{ id: string }>;
      const jyhhSeen = new Set<string>();
      const jyhhUpserts: unknown[] = [];
      const jyhhIds: string[] = [];
      for (const jyhhItem of jyhhItems) {
        const jyhhId = jyhhItem?.id;
        if (typeof jyhhId !== 'string' || jyhhSeen.has(jyhhId)) continue;
        jyhhSeen.add(jyhhId);
        jyhhIds.push(jyhhId);
        const jyhhJson = jyhhStableStringify(jyhhItem);
        if (jyhhCommitted.items.get(jyhhId) === jyhhJson) continue;
        const jyhhKey = jyhhKeyOf(jyhhC, jyhhId);
        if (this.blockOnNextState.has(jyhhKey) || jyhhExclude?.has(jyhhKey)) continue;
        const jyhhBlockedJson = this.blocked.get(jyhhKey);
        if (jyhhBlockedJson !== undefined) {
          if (jyhhBlockedJson === jyhhJson) continue;
          this.blocked.delete(jyhhKey);
        }
        jyhhUpserts.push(jyhhItem);
        jyhhUpsertJson.set(jyhhKey, jyhhJson);
      }
      const jyhhDeletes = [...jyhhCommitted.items.keys()].filter((jyhhId) => !jyhhSeen.has(jyhhId));
      for (const jyhhId of jyhhDeletes) this.blocked.delete(jyhhKeyOf(jyhhC, jyhhId));
      const jyhhDeleted = new Set(jyhhDeletes);
      const jyhhWillExist = (jyhhId: string) => jyhhUpsertJson.has(jyhhKeyOf(jyhhC, jyhhId)) || (jyhhCommitted.items.has(jyhhId) && !jyhhDeleted.has(jyhhId));
      const jyhhOrder = jyhhIds.filter(jyhhWillExist);
      jyhhDesiredOrder[jyhhC] = jyhhOrder;
      if (jyhhUpserts.length) (jyhhPayload.upserts as Record<string, unknown[]>)[jyhhC] = jyhhUpserts;
      if (jyhhDeletes.length) jyhhPayload.deletes[jyhhC] = jyhhDeletes;
      if (!jyhhSameList(jyhhOrder, jyhhCommitted.order)) jyhhPayload.order[jyhhC] = jyhhOrder;
      jyhhSize += jyhhUpserts.length + jyhhDeletes.length + (jyhhPayload.order[jyhhC] ? 1 : 0);
    }
    let jyhhRole: JyhhPersistedSnapshot['activeRole'] | null = null;
    if (this.latest.activeRole !== this.committedRole) {
      jyhhRole = this.latest.activeRole;
      jyhhPayload.settings = { activeRole: jyhhRole };
      jyhhSize += 1;
    }
    if (jyhhSize === 0) return null;
    return { payload: jyhhPayload, upsertJson: jyhhUpsertJson, desiredOrder: jyhhDesiredOrder, role: jyhhRole, size: jyhhSize };
  }

  private commit(jyhhBatch: JyhhPreparedBatch): void {
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhCommitted = this.committed[jyhhC];
      for (const jyhhId of jyhhBatch.payload.deletes[jyhhC] ?? []) jyhhCommitted.items.delete(jyhhId);
      for (const jyhhItem of (jyhhBatch.payload.upserts[jyhhC] ?? []) as Array<{ id: string }>) {
        jyhhCommitted.items.set(jyhhItem.id, jyhhBatch.upsertJson.get(jyhhKeyOf(jyhhC, jyhhItem.id))!);
      }
      jyhhCommitted.order = jyhhBatch.desiredOrder[jyhhC] ?? jyhhCommitted.order;
    }
    if (jyhhBatch.role) this.committedRole = jyhhBatch.role;
  }

  private lastJournaledDiff: string | null = null;
  private journalFailed = false;

  private async journalOnly(jyhhEntry: JyhhJournalEntryInput): Promise<void> {
    let jyhhOk = false;
    try {
      const jyhhRes = await this.transport.journal(jyhhEntry);
      jyhhOk = jyhhRes.ok;
    } catch {
      jyhhOk = false;
    }
    if (!jyhhOk && !this.journalFailed) {
      this.journalFailed = true;
      this.emit({ kind: 'error', pending: this.pendingCount(), message: JYHH_JOURNAL_FAILED_MESSAGE });
    } else if (jyhhOk) {
      this.journalFailed = false;
    }
  }

  private journalPendingDiff(): void {
    if (this.awaitingState) return;
    const jyhhExclude = new Set(this.commands.flatMap((jyhhQ) => jyhhQ.keys.map(([jyhhC, jyhhId]) => jyhhKeyOf(jyhhC, jyhhId))));
    const jyhhBatch = this.prepare(jyhhExclude);
    if (!jyhhBatch) return;
    const jyhhJson = jyhhStableStringify({ ...jyhhBatch.payload, seq: 0 });
    if (jyhhJson === this.lastJournaledDiff) return;
    this.lastJournaledDiff = jyhhJson;
    void this.journalOnly({ kind: 'batch', batch: { ...jyhhBatch.payload, seq: Math.max(this.seq, 1) } });
  }

  private async sendFirstCommand(): Promise<'next' | JyhhFlushResult> {
    const jyhhQueued = this.commands[0];
    const jyhhEnvelope: JyhhCommandEnvelope = { sessionId: this.sessionId, seq: ++this.seq, commandId: jyhhQueued.commandId, command: jyhhQueued.command };
    let jyhhRes: JyhhDbResult<JyhhCommandResult>;
    try {
      jyhhRes = await this.transport.command(jyhhEnvelope);
    } catch (jyhhErr) {
      jyhhRes = { ok: false, error: { code: 'IO', message: (jyhhErr as Error)?.message ?? String(jyhhErr) } };
    }
    if (jyhhRes.ok) {
      this.commands.shift();
      this.applyCommandResult(jyhhRes.value);
      try {
        jyhhQueued.onApplied?.(jyhhRes.value);
      } catch {
      }
      if (this.failing || this.retryIndex > 0) {
        this.retryIndex = 0;
        this.recoveryPending = true;
      }
      this.failing = false;
      return 'next';
    }
    if (jyhhIsAuthError(jyhhRes.error.code)) {
      this.authPaused = true;
      return { ok: false, pending: this.pendingCount(), message: jyhhRes.error.message };
    }
    if (jyhhRes.error.code === 'VALIDATION' || jyhhRes.error.code === 'CONSTRAINT' || jyhhRes.error.code === 'FORBIDDEN') {
      this.commands.shift();
      for (const [jyhhC, jyhhId] of jyhhQueued.keys) this.blockOnNextState.add(jyhhKeyOf(jyhhC, jyhhId));
      this.captureBlocks();
      const jyhhInvalid: JyhhInvalidItem[] = jyhhRes.error.invalid?.length
        ? jyhhRes.error.invalid
        : jyhhQueued.keys.map(([jyhhCollection, jyhhId]) => ({ collection: jyhhCollection, id: jyhhId, issues: [jyhhRes.error.message] }));
      const jyhhWhich = jyhhInvalid.map((jyhhI) => (jyhhI.collection + ' ' + (jyhhI.id ?? '')).trim()).slice(0, 3).join(', ');
      this.emit({
        kind: 'invalid',
        invalid: jyhhInvalid,
        message:
          'No se pudo guardar la operación (' + jyhhWhich + '): ' + (jyhhInvalid[0]?.issues[0] ?? jyhhRes.error.message) +
          '. Sigue en pantalla; el resto de cambios se guarda normalmente.',
      });
      return 'next';
    }
    this.failing = true;
    const jyhhPending = this.pendingCount();
    this.emit({
      kind: 'error',
      pending: jyhhPending,
      message:
        jyhhFailureMessage(jyhhRes.error.message),
    });
    this.scheduleRetry();
    return { ok: false, pending: jyhhPending, message: jyhhRes.error.message };
  }

  private applyCommandResult(jyhhResult: JyhhCommandResult): void {
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhCommitted = this.committed[jyhhC];
      for (const jyhhId of jyhhResult.deletes[jyhhC] ?? []) jyhhCommitted.items.delete(jyhhId);
      for (const jyhhE of (jyhhResult.upserts[jyhhC] ?? []) as Array<{ id: string }>) jyhhCommitted.items.set(jyhhE.id, jyhhStableStringify(jyhhE));
      const jyhhOrder = jyhhResult.order[jyhhC];
      if (jyhhOrder) jyhhCommitted.order = [...jyhhOrder];
    }
    if (jyhhResult.settings?.activeRole) this.committedRole = jyhhResult.settings.activeRole;
    if (this.awaitingState) {
      this.deferredResults.push(jyhhResult);
      return;
    }
    this.reconcile(jyhhResult);
  }

  private reconcile(jyhhResult: JyhhCommandResult): void {
    const jyhhLaterKeys = new Set(this.commands.flatMap((jyhhQ) => jyhhQ.keys.map(([jyhhC, jyhhId]) => jyhhKeyOf(jyhhC, jyhhId))));
    const jyhhLaterCollections = new Set(this.commands.flatMap((jyhhQ) => jyhhQ.keys.map(([jyhhC]) => jyhhC)));
    const jyhhPatch: JyhhReconcilePatch = { upserts: {}, deletes: {}, order: {} };
    let jyhhDiffers = false;
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhCurrent = (this.latest[jyhhC] ?? []) as Array<{ id: string }>;
      const jyhhById = new Map(jyhhCurrent.map((jyhhE) => [jyhhE.id, jyhhE]));
      for (const jyhhE of (jyhhResult.upserts[jyhhC] ?? []) as Array<{ id: string }>) {
        if (jyhhLaterKeys.has(jyhhKeyOf(jyhhC, jyhhE.id))) continue;
        const jyhhShown = jyhhById.get(jyhhE.id);
        if (jyhhShown && jyhhStableStringify(jyhhShown) !== jyhhStableStringify(jyhhE)) {
          (jyhhPatch.upserts[jyhhC] ??= []).push(jyhhE);
          jyhhDiffers = true;
        }
      }
      for (const jyhhId of jyhhResult.deletes[jyhhC] ?? []) {
        if (jyhhById.has(jyhhId) && !jyhhLaterKeys.has(jyhhKeyOf(jyhhC, jyhhId))) {
          (jyhhPatch.deletes[jyhhC] ??= []).push(jyhhId);
          jyhhDiffers = true;
        }
      }
      const jyhhOrder = jyhhResult.order[jyhhC];
      if (jyhhOrder && !jyhhLaterCollections.has(jyhhC)) {
        const jyhhInOrder = new Set(jyhhOrder);
        if (!jyhhSameList(jyhhOrder, jyhhCurrent.map((jyhhE) => jyhhE.id).filter((jyhhId) => jyhhInOrder.has(jyhhId)))) {
          jyhhPatch.order[jyhhC] = [...jyhhOrder];
          jyhhDiffers = true;
        }
      }
    }
    if (jyhhResult.settings?.activeRole && jyhhResult.settings.activeRole !== this.latest.activeRole) {
      const jyhhLaterRole = this.commands.some((jyhhQ) => jyhhQ.command.type === 'settings.setRole');
      if (!jyhhLaterRole) {
        jyhhPatch.activeRole = jyhhResult.settings.activeRole;
        jyhhDiffers = true;
      }
    }
    if (jyhhDiffers) {
      this.awaitingState = true;
    }
    if (jyhhDiffers || jyhhResult.notices.length) {
      this.emit({ kind: 'reconcile', patch: jyhhPatch, message: jyhhResult.notices.length ? jyhhResult.notices.join(' ') : null });
    }
  }

  private captureBlocks(): void {
    if (this.awaitingState || !this.blockOnNextState.size) return;
    for (const jyhhKey of this.blockOnNextState) {
      const jyhhSep = jyhhKey.indexOf(JYHH_KEY_SEP);
      const jyhhC = jyhhKey.slice(0, jyhhSep) as JyhhCollectionName;
      const jyhhId = jyhhKey.slice(jyhhSep + 1);
      const jyhhEntity = ((this.latest[jyhhC] ?? []) as Array<{ id: string }>).find((jyhhE) => jyhhE.id === jyhhId);
      if (jyhhEntity) this.blocked.set(jyhhKey, jyhhStableStringify(jyhhEntity));
    }
    this.blockOnNextState.clear();
  }

  private setCommitted(jyhhSnapshot: JyhhPersistedSnapshot): void {
    for (const jyhhC of JYHH_COLLECTIONS) {
      const jyhhItems = (jyhhSnapshot[jyhhC] ?? []) as Array<{ id: string }>;
      this.committed[jyhhC] = {
        items: new Map(jyhhItems.map((jyhhI) => [jyhhI.id, jyhhStableStringify(jyhhI)])),
        order: jyhhItems.map((jyhhI) => jyhhI.id),
      };
    }
  }

  private scheduleRetry(): void {
    this.cancelRetry();
    const jyhhDelay = this.delays[Math.min(this.retryIndex, this.delays.length - 1)];
    this.retryIndex += 1;
    this.retryHandle = this.setTimer(() => {
      this.retryHandle = null;
      this.failing = false;
      void this.flush();
    }, jyhhDelay);
  }

  private cancelRetry(): void {
    if (this.retryHandle !== null) {
      this.clearTimer(this.retryHandle);
      this.retryHandle = null;
    }
  }

  private emit(jyhhE: JyhhPersistenceEvent): void {
    for (const jyhhL of this.listeners) {
      try {
        jyhhL(jyhhE);
      } catch {
      }
    }
  }
}

const JYHH_JOURNAL_FAILED_MESSAGE =
  'No se pudieron guardar ni registrar los últimos cambios (la unidad de datos no está disponible). Siguen en ' +
  'pantalla pero NO están guardados: no cierre la aplicación; se reintentará automáticamente (Ctrl+S para reintentar ahora).';

function jyhhFailureMessage(jyhhErrorMessage: string): string {
  if (/diario/i.test(jyhhErrorMessage)) return JYHH_JOURNAL_FAILED_MESSAGE;
  return (
    'No se pudieron guardar los últimos cambios en la base de datos local. Quedaron registrados en el diario local ' +
    'y siguen en pantalla (pendientes, aún no guardados); se reintentará automáticamente (Ctrl+S para reintentar ahora).'
  );
}

function jyhhNewCommandId(): string {
  const jyhhC = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (jyhhC?.randomUUID) return 'cmd-' + jyhhC.randomUUID();
  return 'cmd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

function jyhhSameList(jyhhA: string[], jyhhB: string[]): boolean {
  if (jyhhA.length !== jyhhB.length) return false;
  for (let jyhhI = 0; jyhhI < jyhhA.length; jyhhI++) if (jyhhA[jyhhI] !== jyhhB[jyhhI]) return false;
  return true;
}

function jyhhIsAuthError(jyhhCode: string): boolean {
  return jyhhCode === 'UNAUTHENTICATED' || jyhhCode === 'AUTH_LOCKED' || jyhhCode === 'PASSWORD_CHANGE_REQUIRED';
}
