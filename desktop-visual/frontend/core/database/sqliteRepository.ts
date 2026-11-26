import {
  COLLECTIONS,
  type ApplyResult,
  type ChangeBatch,
  type CollectionName,
  type DbResult,
  type FlushResult,
  type InvalidItem,
  type JournalEntryInput,
  type PersistedSnapshot,
} from '../../shared/ipc.ts';
import type { CommandEnvelope, CommandResult, DomainCommand } from '../../shared/commands.ts';

export interface PersistenceTransport {
  applyChanges(batch: ChangeBatch): Promise<DbResult<ApplyResult>>;
  command(envelope: CommandEnvelope): Promise<DbResult<CommandResult>>;
  journal(entry: JournalEntryInput): Promise<DbResult<{ journaled: true; pending: number }>>;
  resetDemo(): Promise<DbResult<PersistedSnapshot>>;
}

export interface ReconcilePatch {
  upserts: Partial<Record<CollectionName, Array<{ id: string }>>>;
  deletes: Partial<Record<CollectionName, string[]>>;
  order: Partial<Record<CollectionName, string[]>>;
  activeRole?: PersistedSnapshot['activeRole'];
}

export type PersistenceEvent =
  | { kind: 'error'; message: string; pending: number }
  | { kind: 'recovered'; message: string }
  | { kind: 'invalid'; message: string; invalid: InvalidItem[] }
  | { kind: 'reconcile'; patch: ReconcilePatch; message: string | null };

interface QueuedCommand {
  commandId: string;
  command: DomainCommand;
  keys: Array<[CollectionName, string]>;
  onApplied?: (result: CommandResult) => void;
}

export interface AdapterOptions {
  retryDelaysMs?: number[];
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

import { stableStringify } from '../../shared/stableStringify.ts';
export { stableStringify };

interface CommittedCollection {
  items: Map<string, string>;
  order: string[];
}

interface PreparedBatch {
  payload: ChangeBatch;
  upsertJson: Map<string, string>;
  desiredOrder: Partial<Record<CollectionName, string[]>>;
  role: PersistedSnapshot['activeRole'] | null;
  size: number;
}

const KEY_SEP = '\u0000';
const keyOf = (c: CollectionName, id: string) => `${c}${KEY_SEP}${id}`;
const DEFAULT_DELAYS = [2_000, 5_000, 10_000, 30_000, 60_000];

export class SqlitePersistenceAdapter {
  private committed = {} as Record<CollectionName, CommittedCollection>;
  private committedRole: PersistedSnapshot['activeRole'];
  private latest: PersistedSnapshot;
  private blocked = new Map<string, string>();
  private blockOnNextState = new Set<string>();
  private commands: QueuedCommand[] = [];
  private awaitingState = false;
  private deferredResults: CommandResult[] = [];
  private seq = 0;
  private running: Promise<FlushResult> | null = null;
  private failing = false;
  private retryIndex = 0;
  private retryHandle: unknown = null;
  private readonly listeners = new Set<(e: PersistenceEvent) => void>();
  private readonly delays: number[];
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  constructor(
    private readonly transport: PersistenceTransport,
    private readonly sessionId: string,
    initial: PersistedSnapshot,
    opts: AdapterOptions = {}
  ) {
    this.delays = opts.retryDelaysMs ?? DEFAULT_DELAYS;
    this.setTimer = opts.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
    this.latest = initial;
    this.committedRole = initial.activeRole;
    this.setCommitted(initial);
  }

  onEvent(listener: (e: PersistenceEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  enqueueCommand(
    command: DomainCommand,
    keys: Array<[CollectionName, string]>,
    onApplied?: (result: CommandResult) => void
  ): void {
    const queued: QueuedCommand = { commandId: newCommandId(), command, keys, onApplied };
    this.commands.push(queued);
    this.awaitingState = true;
    if (this.failing) {
      void this.journalOnly({ kind: 'command', sessionId: this.sessionId, commandId: queued.commandId, command });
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

  parkEntries(): JournalEntryInput[] {
    const entries: JournalEntryInput[] = this.commands.map((q) => ({ kind: 'command', sessionId: this.sessionId, commandId: q.commandId, command: q.command }));
    if (!this.awaitingState) {
      const exclude = new Set(this.commands.flatMap((q) => q.keys.map(([c, id]) => keyOf(c, id))));
      const batch = this.prepare(exclude);
      if (batch) entries.push({ kind: 'batch', batch: { ...batch.payload, seq: Math.max(this.seq, 1) } });
    }
    return entries;
  }

  schedule(snapshot: PersistedSnapshot): void {
    this.latest = snapshot;
    this.awaitingState = false;
    this.captureBlocks();
    if (this.deferredResults.length) {
      const pending = this.deferredResults;
      this.deferredResults = [];
      for (const result of pending) this.reconcile(result);
    }
    if (this.failing) {
      this.journalPendingDiff();
      return;
    }
    void this.flush();
  }

  retryNow(): Promise<FlushResult> {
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

  async flushForClose(): Promise<FlushResult> {
    if (this.running) await this.running.catch(() => undefined);
    this.cancelRetry();
    this.failing = false;
    const r = await this.flush();
    const pending = this.pendingCount() + this.blocked.size;
    return { ok: r.ok && pending === 0, pending, message: r.message };
  }

  async resetToDemo(): Promise<PersistedSnapshot> {
    if (this.running) await this.running.catch(() => undefined);
    this.cancelRetry();
    const res = await this.transport.resetDemo();
    if (!res.ok) throw new Error(res.error.message);
    this.commands = [];
    this.deferredResults = [];
    this.awaitingState = false;
    this.blockOnNextState.clear();
    this.blocked.clear();
    this.failing = false;
    this.retryIndex = 0;
    this.latest = res.value;
    this.committedRole = res.value.activeRole;
    this.setCommitted(res.value);
    return res.value;
  }

  flush(): Promise<FlushResult> {
    if (this.running) {
      return this.running.then(() => (this.failing ? { ok: false, pending: this.pendingCount() } : this.flush()));
    }
    const run = this.loop().finally(() => {
      if (this.running === run) this.running = null;
    });
    this.running = run;
    return run;
  }

  private recoveryPending = false;

  private done(): FlushResult {
    if (this.recoveryPending && this.commands.length === 0) {
      this.recoveryPending = false;
      this.emit({ kind: 'recovered', message: 'Los cambios pendientes se guardaron correctamente.' });
    }
    return { ok: true, pending: 0 };
  }

  private async loop(): Promise<FlushResult> {
    if (this.authPaused) return { ok: false, pending: this.pendingCount(), message: 'La sesión no está activa.' };
    for (let guard = 0; guard < 50; guard++) {
      if (this.commands.length) {
        const outcome = await this.sendFirstCommand();
        if (outcome === 'next') continue;
        return outcome;
      }
      if (this.awaitingState) return this.done();
      const batch = this.prepare();
      if (!batch) return this.done();
      batch.payload.seq = ++this.seq;
      let res: DbResult<ApplyResult>;
      try {
        res = await this.transport.applyChanges(batch.payload);
      } catch (err) {
        res = { ok: false, error: { code: 'IO', message: (err as Error)?.message ?? String(err) } };
      }
      if (res.ok) {
        this.commit(batch);
        this.lastJournaledDiff = null;
        if (this.failing || this.retryIndex > 0) {
          this.retryIndex = 0;
          this.recoveryPending = true;
        }
        this.failing = false;
        continue;
      }
      if (isAuthError(res.error.code)) {
        this.authPaused = true;
        return { ok: false, pending: this.pendingCount(), message: res.error.message };
      }
      if (res.error.code === 'FORBIDDEN') {
        for (const [k, json] of batch.upsertJson) this.blocked.set(k, json);
        this.emit({ kind: 'invalid', invalid: [], message: `${res.error.message} Los cambios siguen en pantalla pero no se guardaron.` });
        return { ok: false, pending: this.pendingCount(), message: res.error.message };
      }
      const invalid = (res.error.invalid ?? []).filter(
        (i): i is InvalidItem & { collection: CollectionName; id: string } =>
          (COLLECTIONS as readonly string[]).includes(i.collection) && typeof i.id === 'string'
      );
      const isolatable =
        (res.error.code === 'VALIDATION' || res.error.code === 'CONSTRAINT') &&
        invalid.length > 0 &&
        invalid.length === (res.error.invalid ?? []).length &&
        invalid.every((i) => batch.upsertJson.has(keyOf(i.collection, i.id)));
      if (isolatable) {
        for (const i of invalid) this.blocked.set(keyOf(i.collection, i.id), batch.upsertJson.get(keyOf(i.collection, i.id))!);
        this.emit({
          kind: 'invalid',
          invalid,
          message:
            `No se guardaron ${invalid.length} registro(s) con datos no válidos (` +
            invalid.slice(0, 3).map((i) => `${i.collection} ${i.id}`).join(', ') +
            (invalid.length > 3 ? '…' : '') +
            '). Siguen en pantalla; el resto de cambios se guarda normalmente.',
        });
        continue;
      }
      this.failing = true;
      if (!/diario/i.test(res.error.message)) this.lastJournaledDiff = stableStringify({ ...batch.payload, seq: 0 });
      const pending = batch.size;
      this.emit({
        kind: 'error',
        pending,
        message:
          failureMessage(res.error.message),
      });
      this.scheduleRetry();
      return { ok: false, pending, message: res.error.message };
    }
    return { ok: false, pending: this.pendingCount(), message: 'Demasiados reintentos seguidos.' };
  }

  private prepare(exclude?: Set<string>): PreparedBatch | null {
    const payload: ChangeBatch = { sessionId: this.sessionId, seq: this.seq + 1, upserts: {}, deletes: {}, order: {} };
    const upsertJson = new Map<string, string>();
    const desiredOrder: Partial<Record<CollectionName, string[]>> = {};
    let size = 0;

    for (const c of COLLECTIONS) {
      const committed = this.committed[c];
      const items = (this.latest[c] ?? []) as Array<{ id: string }>;
      const seen = new Set<string>();
      const upserts: unknown[] = [];
      const ids: string[] = [];
      for (const item of items) {
        const id = item?.id;
        if (typeof id !== 'string' || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
        const json = stableStringify(item);
        if (committed.items.get(id) === json) continue;
        const key = keyOf(c, id);
        if (this.blockOnNextState.has(key) || exclude?.has(key)) continue;
        const blockedJson = this.blocked.get(key);
        if (blockedJson !== undefined) {
          if (blockedJson === json) continue;
          this.blocked.delete(key);
        }
        upserts.push(item);
        upsertJson.set(key, json);
      }
      const deletes = [...committed.items.keys()].filter((id) => !seen.has(id));
      for (const id of deletes) this.blocked.delete(keyOf(c, id));
      const deleted = new Set(deletes);
      const willExist = (id: string) => upsertJson.has(keyOf(c, id)) || (committed.items.has(id) && !deleted.has(id));
      const order = ids.filter(willExist);
      desiredOrder[c] = order;
      if (upserts.length) (payload.upserts as Record<string, unknown[]>)[c] = upserts;
      if (deletes.length) payload.deletes[c] = deletes;
      if (!sameList(order, committed.order)) payload.order[c] = order;
      size += upserts.length + deletes.length + (payload.order[c] ? 1 : 0);
    }
    let role: PersistedSnapshot['activeRole'] | null = null;
    if (this.latest.activeRole !== this.committedRole) {
      role = this.latest.activeRole;
      payload.settings = { activeRole: role };
      size += 1;
    }
    if (size === 0) return null;
    return { payload, upsertJson, desiredOrder, role, size };
  }

  private commit(batch: PreparedBatch): void {
    for (const c of COLLECTIONS) {
      const committed = this.committed[c];
      for (const id of batch.payload.deletes[c] ?? []) committed.items.delete(id);
      for (const item of (batch.payload.upserts[c] ?? []) as Array<{ id: string }>) {
        committed.items.set(item.id, batch.upsertJson.get(keyOf(c, item.id))!);
      }
      committed.order = batch.desiredOrder[c] ?? committed.order;
    }
    if (batch.role) this.committedRole = batch.role;
  }

  private lastJournaledDiff: string | null = null;
  private journalFailed = false;

  private async journalOnly(entry: JournalEntryInput): Promise<void> {
    let ok = false;
    try {
      const res = await this.transport.journal(entry);
      ok = res.ok;
    } catch {
      ok = false;
    }
    if (!ok && !this.journalFailed) {
      this.journalFailed = true;
      this.emit({ kind: 'error', pending: this.pendingCount(), message: JOURNAL_FAILED_MESSAGE });
    } else if (ok) {
      this.journalFailed = false;
    }
  }

  private journalPendingDiff(): void {
    if (this.awaitingState) return;
    const exclude = new Set(this.commands.flatMap((q) => q.keys.map(([c, id]) => keyOf(c, id))));
    const batch = this.prepare(exclude);
    if (!batch) return;
    const json = stableStringify({ ...batch.payload, seq: 0 });
    if (json === this.lastJournaledDiff) return;
    this.lastJournaledDiff = json;
    void this.journalOnly({ kind: 'batch', batch: { ...batch.payload, seq: Math.max(this.seq, 1) } });
  }

  private async sendFirstCommand(): Promise<'next' | FlushResult> {
    const queued = this.commands[0];
    const envelope: CommandEnvelope = { sessionId: this.sessionId, seq: ++this.seq, commandId: queued.commandId, command: queued.command };
    let res: DbResult<CommandResult>;
    try {
      res = await this.transport.command(envelope);
    } catch (err) {
      res = { ok: false, error: { code: 'IO', message: (err as Error)?.message ?? String(err) } };
    }
    if (res.ok) {
      this.commands.shift();
      this.applyCommandResult(res.value);
      try {
        queued.onApplied?.(res.value);
      } catch {
      }
      if (this.failing || this.retryIndex > 0) {
        this.retryIndex = 0;
        this.recoveryPending = true;
      }
      this.failing = false;
      return 'next';
    }
    if (isAuthError(res.error.code)) {
      this.authPaused = true;
      return { ok: false, pending: this.pendingCount(), message: res.error.message };
    }
    if (res.error.code === 'VALIDATION' || res.error.code === 'CONSTRAINT' || res.error.code === 'FORBIDDEN') {
      this.commands.shift();
      for (const [c, id] of queued.keys) this.blockOnNextState.add(keyOf(c, id));
      this.captureBlocks();
      const invalid: InvalidItem[] = res.error.invalid?.length
        ? res.error.invalid
        : queued.keys.map(([collection, id]) => ({ collection, id, issues: [res.error.message] }));
      const which = invalid.map((i) => (i.collection + ' ' + (i.id ?? '')).trim()).slice(0, 3).join(', ');
      this.emit({
        kind: 'invalid',
        invalid,
        message:
          'No se pudo guardar la operación (' + which + '): ' + (invalid[0]?.issues[0] ?? res.error.message) +
          '. Sigue en pantalla; el resto de cambios se guarda normalmente.',
      });
      return 'next';
    }
    this.failing = true;
    const pending = this.pendingCount();
    this.emit({
      kind: 'error',
      pending,
      message:
        failureMessage(res.error.message),
    });
    this.scheduleRetry();
    return { ok: false, pending, message: res.error.message };
  }

  private applyCommandResult(result: CommandResult): void {
    for (const c of COLLECTIONS) {
      const committed = this.committed[c];
      for (const id of result.deletes[c] ?? []) committed.items.delete(id);
      for (const e of (result.upserts[c] ?? []) as Array<{ id: string }>) committed.items.set(e.id, stableStringify(e));
      const order = result.order[c];
      if (order) committed.order = [...order];
    }
    if (result.settings?.activeRole) this.committedRole = result.settings.activeRole;
    if (this.awaitingState) {
      this.deferredResults.push(result);
      return;
    }
    this.reconcile(result);
  }

  private reconcile(result: CommandResult): void {
    const laterKeys = new Set(this.commands.flatMap((q) => q.keys.map(([c, id]) => keyOf(c, id))));
    const laterCollections = new Set(this.commands.flatMap((q) => q.keys.map(([c]) => c)));
    const patch: ReconcilePatch = { upserts: {}, deletes: {}, order: {} };
    let differs = false;
    for (const c of COLLECTIONS) {
      const current = (this.latest[c] ?? []) as Array<{ id: string }>;
      const byId = new Map(current.map((e) => [e.id, e]));
      for (const e of (result.upserts[c] ?? []) as Array<{ id: string }>) {
        if (laterKeys.has(keyOf(c, e.id))) continue;
        const shown = byId.get(e.id);
        if (shown && stableStringify(shown) !== stableStringify(e)) {
          (patch.upserts[c] ??= []).push(e);
          differs = true;
        }
      }
      for (const id of result.deletes[c] ?? []) {
        if (byId.has(id) && !laterKeys.has(keyOf(c, id))) {
          (patch.deletes[c] ??= []).push(id);
          differs = true;
        }
      }
      const order = result.order[c];
      if (order && !laterCollections.has(c)) {
        const inOrder = new Set(order);
        if (!sameList(order, current.map((e) => e.id).filter((id) => inOrder.has(id)))) {
          patch.order[c] = [...order];
          differs = true;
        }
      }
    }
    if (result.settings?.activeRole && result.settings.activeRole !== this.latest.activeRole) {
      const laterRole = this.commands.some((q) => q.command.type === 'settings.setRole');
      if (!laterRole) {
        patch.activeRole = result.settings.activeRole;
        differs = true;
      }
    }
    if (differs) {
      this.awaitingState = true;
    }
    if (differs || result.notices.length) {
      this.emit({ kind: 'reconcile', patch, message: result.notices.length ? result.notices.join(' ') : null });
    }
  }

  private captureBlocks(): void {
    if (this.awaitingState || !this.blockOnNextState.size) return;
    for (const key of this.blockOnNextState) {
      const sep = key.indexOf(KEY_SEP);
      const c = key.slice(0, sep) as CollectionName;
      const id = key.slice(sep + 1);
      const entity = ((this.latest[c] ?? []) as Array<{ id: string }>).find((e) => e.id === id);
      if (entity) this.blocked.set(key, stableStringify(entity));
    }
    this.blockOnNextState.clear();
  }

  private setCommitted(snapshot: PersistedSnapshot): void {
    for (const c of COLLECTIONS) {
      const items = (snapshot[c] ?? []) as Array<{ id: string }>;
      this.committed[c] = {
        items: new Map(items.map((i) => [i.id, stableStringify(i)])),
        order: items.map((i) => i.id),
      };
    }
  }

  private scheduleRetry(): void {
    this.cancelRetry();
    const delay = this.delays[Math.min(this.retryIndex, this.delays.length - 1)];
    this.retryIndex += 1;
    this.retryHandle = this.setTimer(() => {
      this.retryHandle = null;
      this.failing = false;
      void this.flush();
    }, delay);
  }

  private cancelRetry(): void {
    if (this.retryHandle !== null) {
      this.clearTimer(this.retryHandle);
      this.retryHandle = null;
    }
  }

  private emit(e: PersistenceEvent): void {
    for (const l of this.listeners) {
      try {
        l(e);
      } catch {
      }
    }
  }
}

const JOURNAL_FAILED_MESSAGE =
  'No se pudieron guardar ni registrar los últimos cambios (la unidad de datos no está disponible). Siguen en ' +
  'pantalla pero NO están guardados: no cierre la aplicación; se reintentará automáticamente (Ctrl+S para reintentar ahora).';

function failureMessage(errorMessage: string): string {
  if (/diario/i.test(errorMessage)) return JOURNAL_FAILED_MESSAGE;
  return (
    'No se pudieron guardar los últimos cambios en la base de datos local. Quedaron registrados en el diario local ' +
    'y siguen en pantalla (pendientes, aún no guardados); se reintentará automáticamente (Ctrl+S para reintentar ahora).'
  );
}

function newCommandId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return 'cmd-' + c.randomUUID();
  return 'cmd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

function sameList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function isAuthError(code: string): boolean {
  return code === 'UNAUTHENTICATED' || code === 'AUTH_LOCKED' || code === 'PASSWORD_CHANGE_REQUIRED';
}
