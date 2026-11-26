import { randomUUID } from 'node:crypto';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { JyhhDbError, JyhhDbResult } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhSqliteVersion } from '../repository/JyhhConnection.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';
import { JyhhRequestValidationError, jyhhValidateBatch, jyhhValidateBootstrapRequest, jyhhValidateRestoreSnapshot } from '../model/JyhhRequests.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { jyhhBootstrap, type JyhhBootstrapNotices } from '../service/JyhhBootstrapService.ts';
import { JyhhLegacyImportError } from '../service/JyhhLegacyImportService.ts';
import { JyhhConstraintFailure, jyhhApplyChanges } from '../service/JyhhSnapshotService.ts';
import { jyhhResetToDemo } from '../service/JyhhResetService.ts';
import { JYHH_META_INITIALIZED } from '../seeder/JyhhSeedService.ts';
import { jyhhExecuteCommand, jyhhPreviouslyApplied, JyhhUnknownCommandError, type JyhhHandlerRegistry } from '../service/JyhhCommandBus.ts';
import { JYHH_HANDLERS } from '../service/JyhhHandlers.ts';
import { jyhhValidateCommand, jyhhValidateJournalInput } from '../model/JyhhCommands.ts';
import type { JyhhJournalService } from '../service/JyhhJournalService.ts';
import { JyhhForbiddenError, JyhhUnauthenticatedError, jyhhCan, type JyhhUserActor } from '../seguridad/JyhhActor.ts';
import { jyhhAuthorizeBatch, jyhhAuthorizeCommand } from '../seguridad/JyhhAuthorization.ts';
import { jyhhProjectResult, jyhhProjectSnapshot } from '../seguridad/JyhhProjection.ts';
import { JyhhAuthError, type JyhhAuthService } from '../service/JyhhAuthService.ts';
import { JyhhPasswordPolicyError } from '../service/JyhhPasswordPolicy.ts';
import { JyhhBusyError } from '../service/JyhhCryptoPool.ts';

export const JYHH_DB_CHANNELS = {
  bootstrap: 'db:bootstrap',
  applyChanges: 'db:apply-changes',
  resetDemo: 'db:reset-demo',
  validateRestore: 'db:validate-restore',
  status: 'db:status',
  command: 'db:command',
  journal: 'db:journal',
  flushRequest: 'db:flush-request',
  flushResult: 'db:flush-result',
} as const;

export interface JyhhIpcDeps {
  ipcMain: IpcMain;
  ctx: JyhhDbContext;
  isTrustedSender: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => boolean;
  senderOrigin: (event: IpcMainInvokeEvent) => string | null;
  onImportFailure: (error: JyhhLegacyImportError) => Promise<'retry' | 'quit'>;
  onNotices: (event: IpcMainInvokeEvent, notices: JyhhBootstrapNotices) => void;
  log: (message: string) => void;
  handlers?: JyhhHandlerRegistry;
  journalService?: JyhhJournalService;
  auth: JyhhAuthService;
  windowIdOf?: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => number;
  testMode?: boolean;
  journalLoadReport?: import('../service/JyhhPendingJournal.ts').JyhhJournalLoadReport;
}

export class JyhhStaleBatchError extends Error {
  constructor(jyhhMessage: string) {
    super(jyhhMessage);
    this.name = 'StaleBatchError';
  }
}

export function jyhhToDbError(jyhhErr: unknown): JyhhDbError {
  if (jyhhErr instanceof JyhhStaleBatchError) return { code: 'STALE', message: jyhhErr.message };
  if (jyhhErr instanceof JyhhUnknownCommandError) return { code: 'VALIDATION', message: jyhhErr.message };
  if (jyhhErr instanceof JyhhForbiddenError) return { code: 'FORBIDDEN', message: jyhhErr.message };
  if (jyhhErr instanceof JyhhUnauthenticatedError) return { code: jyhhErr.code, message: jyhhErr.message };
  if (jyhhErr instanceof JyhhAuthError) return { code: jyhhErr.code, message: jyhhErr.message, ...(jyhhErr.retryAfterMs ? { retryAfterMs: jyhhErr.retryAfterMs } : {}) };
  if (jyhhErr instanceof JyhhPasswordPolicyError) return { code: 'PASSWORD_POLICY', message: jyhhErr.message };
  if (jyhhErr instanceof JyhhBusyError) return { code: 'RATE_LIMITED', message: jyhhErr.message, retryAfterMs: 2000 };
  if ((jyhhErr as { code?: string })?.code === 'JOURNAL_WRITE_FAILED') {
    return { code: 'IO', message: 'No se pudo registrar la operación en el diario local.' };
  }
  if (jyhhErr instanceof JyhhRequestValidationError) return { code: jyhhErr.code, message: jyhhErr.message, invalid: jyhhErr.invalid };
  if (jyhhErr instanceof JyhhConstraintFailure) {
    return { code: 'CONSTRAINT', message: 'Algunos registros no cumplen las reglas de la base de datos.', invalid: jyhhErr.invalid };
  }
  const jyhhCode = String((jyhhErr as { code?: string })?.code ?? '');
  if (jyhhCode.startsWith('SQLITE_CONSTRAINT')) {
    return { code: 'CONSTRAINT', message: 'Algunos registros no cumplen las reglas de la base de datos.' };
  }
  if (jyhhCode.startsWith('SQLITE_IOERR') || jyhhCode.startsWith('SQLITE_FULL') || jyhhCode.startsWith('SQLITE_READONLY') || jyhhCode.startsWith('SQLITE_BUSY') || jyhhCode.startsWith('SQLITE_CANTOPEN')) {
    return { code: 'IO', message: 'No se pudo escribir en la base de datos local.' };
  }
  return { code: 'INTERNAL', message: 'Error interno de la base de datos local.' };
}

interface JyhhDataSession {
  seq: number;
  wcId: number;
}

export function jyhhRegisterDatabaseIpc(jyhhDeps: JyhhIpcDeps): { getFlushResolver: () => Map<string, (r: unknown) => void> } {
  const { ipcMain: jyhhIpcMain, ctx: jyhhCtx, auth: jyhhAuth } = jyhhDeps;
  const jyhhWcOf = jyhhDeps.windowIdOf ?? ((jyhhE: IpcMainInvokeEvent | Electron.IpcMainEvent) => (jyhhE as { sender?: { id?: number } })?.sender?.id ?? 0);
  const jyhhSessions = new Map<string, JyhhDataSession>();
  if (jyhhDeps.journalService) jyhhDeps.journalService.isLiveSession = (jyhhId) => jyhhSessions.has(jyhhId);
  const jyhhFlushWaiters = new Map<string, (r: unknown) => void>();

  const jyhhDataSession = (jyhhWcId: number, jyhhSessionId: string): JyhhDataSession => {
    const jyhhS = jyhhSessions.get(jyhhSessionId);
    if (!jyhhS || jyhhS.wcId !== jyhhWcId || !jyhhAuth.ownsDataSession(jyhhWcId, jyhhSessionId)) throw new JyhhStaleBatchError('Sesión desconocida: recarga la ventana.');
    return jyhhS;
  };

  const jyhhHandle = <T>(jyhhChannel: string, jyhhFn: (event: IpcMainInvokeEvent, arg: unknown, actor: JyhhUserActor, wcId: number) => Promise<T> | T) => {
    jyhhIpcMain.handle(jyhhChannel, async (jyhhEvent, jyhhArg): Promise<JyhhDbResult<T>> => {
      if (!jyhhDeps.isTrustedSender(jyhhEvent)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      const jyhhWcId = jyhhWcOf(jyhhEvent);
      let jyhhActor: JyhhUserActor | null = null;
      try {
        jyhhActor = jyhhAuth.requireActor(jyhhWcId);
        return { ok: true, value: await jyhhFn(jyhhEvent, jyhhArg, jyhhActor, jyhhWcId) };
      } catch (jyhhErr) {
        const jyhhDbError = jyhhToDbError(jyhhErr);
        if (jyhhDbError.code === 'INTERNAL' || jyhhDbError.code === 'IO') jyhhDeps.log(`[db] ${jyhhChannel}: ${(jyhhErr as Error)?.message ?? jyhhErr}`);
        if (jyhhDbError.code === 'FORBIDDEN' || jyhhDbError.code === 'UNAUTHENTICATED' || jyhhDbError.code === 'AUTH_LOCKED' || jyhhDbError.code === 'PASSWORD_CHANGE_REQUIRED') {
          jyhhCtx.audit?.record({ action: `ipc.${jyhhChannel}`, outcome: 'denied', actor: jyhhActor, details: { codigo: jyhhDbError.code, motivo: jyhhDbError.message } });
        } else if (jyhhActor && (jyhhChannel === JYHH_DB_CHANNELS.command || jyhhChannel === JYHH_DB_CHANNELS.applyChanges || jyhhChannel === JYHH_DB_CHANNELS.resetDemo)) {
          jyhhCtx.audit?.record({ action: `ipc.${jyhhChannel}`, outcome: 'error', actor: jyhhActor, details: { codigo: jyhhDbError.code } });
        }
        return { ok: false, error: jyhhDbError };
      }
    });
  };

  jyhhHandle(JYHH_DB_CHANNELS.bootstrap, async (jyhhEvent, jyhhArg, jyhhActor, jyhhWcId) => {
    const { legacyRaw: jyhhLegacyRaw } = jyhhValidateBootstrapRequest(jyhhArg);
    const jyhhSessionId = randomUUID();
    const jyhhLoadReport = jyhhDeps.journalLoadReport ?? { source: 'actual' as const, corruptCopies: [], unrecoverable: false };
    jyhhDeps.journalLoadReport = undefined;
    const jyhhRecovery = jyhhDeps.journalService ? jyhhDeps.journalService.recoverFor(jyhhActor, jyhhLoadReport) : null;
    const jyhhInitializer = jyhhCan(jyhhActor, 'data.resetDemo');
    for (;;) {
      try {
        const { response: jyhhResponse, notices: jyhhNotices } = jyhhInitializer || jyhhCtx.system.meta(JYHH_META_INITIALIZED)
          ? jyhhBootstrap(jyhhCtx, jyhhInitializer ? jyhhLegacyRaw : null, jyhhDeps.senderOrigin(jyhhEvent), jyhhSessionId)
          : { response: { sessionId: jyhhSessionId, source: 'database' as const, snapshot: jyhhProjectSnapshot(jyhhCtx, jyhhActor) }, notices: {} };
        jyhhSessions.set(jyhhSessionId, { seq: 0, wcId: jyhhWcId });
        jyhhAuth.registerDataSession(jyhhWcId, jyhhSessionId);
        jyhhResponse.snapshot = jyhhProjectSnapshot(jyhhCtx, jyhhActor, jyhhResponse.snapshot);
        if (jyhhRecovery && (jyhhRecovery.applied || jyhhRecovery.pending || jyhhRecovery.rejected || jyhhRecovery.journal.corruptCopies.length)) {
          jyhhResponse.recovery = {
            applied: jyhhRecovery.applied,
            pending: jyhhRecovery.pending,
            rejected: jyhhRecovery.rejected,
            damaged: jyhhRecovery.journal.corruptCopies.length > 0,
            unrecoverable: jyhhRecovery.journal.unrecoverable,
          };
        }
        if (jyhhDeps.testMode) jyhhResponse.testMode = true;
        jyhhDeps.onNotices(jyhhEvent, jyhhNotices);
        jyhhDeps.log(`[db] bootstrap: origen=${jyhhResponse.source}${jyhhResponse.legacyImport ? ` importación=${jyhhResponse.legacyImport.status}` : ''}`);
        return jyhhResponse;
      } catch (jyhhErr) {
        if (jyhhErr instanceof JyhhLegacyImportError) {
          jyhhDeps.log(`[db] ${jyhhErr.message}`);
          const jyhhChoice = await jyhhDeps.onImportFailure(jyhhErr);
          if (jyhhChoice === 'retry') {
            jyhhAuth.requireActor(jyhhWcId);
            continue;
          }
        }
        throw jyhhErr;
      }
    }
  });

  jyhhHandle(JYHH_DB_CHANNELS.applyChanges, (_event, jyhhArg, jyhhActor, jyhhWcId) => {
    if (jyhhCtx.hooks?.stats) jyhhCtx.hooks.stats.applyChanges += 1;
    const jyhhBatch = jyhhValidateBatch(jyhhArg);
    const jyhhS = jyhhDataSession(jyhhWcId, jyhhBatch.sessionId);
    if (jyhhBatch.seq <= jyhhS.seq) throw new JyhhStaleBatchError(`Lote antiguo (${jyhhBatch.seq} ≤ ${jyhhS.seq}) rechazado.`);
    jyhhAuthorizeBatch(jyhhCtx, jyhhActor, jyhhBatch);
    const jyhhResult = jyhhDeps.journalService ? jyhhDeps.journalService.submitBatch(jyhhBatch, jyhhActor) : jyhhApplyChanges(jyhhCtx, jyhhAuthorizeBatch(jyhhCtx, jyhhActor, jyhhBatch));
    jyhhS.seq = jyhhBatch.seq;
    return jyhhResult;
  });

  jyhhHandle(JYHH_DB_CHANNELS.command, (_event, jyhhArg, jyhhActor, jyhhWcId) => {
    if (jyhhCtx.hooks?.stats) jyhhCtx.hooks.stats.commands += 1;
    const jyhhEnvelope = jyhhValidateCommand(jyhhArg);
    const jyhhS = jyhhDataSession(jyhhWcId, jyhhEnvelope.sessionId);
    const jyhhPrevious = jyhhPreviouslyApplied(jyhhCtx, jyhhEnvelope.commandId, jyhhActor);
    if (jyhhPrevious) {
      jyhhS.seq = Math.max(jyhhS.seq, jyhhEnvelope.seq);
      return jyhhProjectResult(jyhhCtx, jyhhActor, { ...jyhhPrevious, seq: jyhhEnvelope.seq, replayed: true });
    }
    if (jyhhEnvelope.seq <= jyhhS.seq) throw new JyhhStaleBatchError(`Envío antiguo (${jyhhEnvelope.seq} ≤ ${jyhhS.seq}) rechazado.`);
    jyhhAuthorizeCommand(jyhhCtx, jyhhActor, jyhhEnvelope.command);
    const jyhhResult = jyhhDeps.journalService
      ? jyhhDeps.journalService.submitCommand(jyhhEnvelope, jyhhActor)
      : jyhhExecuteCommand(jyhhCtx, jyhhEnvelope, jyhhDeps.handlers ?? JYHH_HANDLERS, jyhhActor);
    jyhhS.seq = jyhhEnvelope.seq;
    return jyhhProjectResult(jyhhCtx, jyhhActor, { ...jyhhResult, seq: jyhhEnvelope.seq });
  });

  jyhhHandle(JYHH_DB_CHANNELS.journal, (_event, jyhhArg, jyhhActor, jyhhWcId) => {
    const jyhhInput = jyhhValidateJournalInput(jyhhArg);
    jyhhDataSession(jyhhWcId, jyhhInput.kind === 'command' ? jyhhInput.sessionId : jyhhInput.batch.sessionId);
    if (!jyhhDeps.journalService) throw new Error('Diario no disponible');
    if (jyhhInput.kind === 'command') jyhhAuthorizeCommand(jyhhCtx, jyhhActor, jyhhInput.command);
    else jyhhAuthorizeBatch(jyhhCtx, jyhhActor, jyhhInput.batch);
    const jyhhPending = jyhhInput.kind === 'command'
      ? jyhhDeps.journalService.journalOnly({ kind: 'command', sessionId: jyhhInput.sessionId, commandId: jyhhInput.commandId, command: jyhhInput.command }, jyhhActor)
      : jyhhDeps.journalService.journalOnly({ kind: 'batch', batch: jyhhInput.batch }, jyhhActor);
    return { journaled: true as const, pending: jyhhPending };
  });

  jyhhHandle(JYHH_DB_CHANNELS.resetDemo, (_event, _arg, jyhhActor) => {
    if (!jyhhCan(jyhhActor, 'data.resetDemo')) throw new JyhhForbiddenError();
    const { snapshot: jyhhSnapshot } = jyhhResetToDemo(jyhhCtx, () => jyhhCtx.audit?.append({ action: 'data.resetDemo', outcome: 'ok', actor: jyhhActor }));
    return jyhhProjectSnapshot(jyhhCtx, jyhhActor, jyhhSnapshot);
  });

  jyhhHandle(JYHH_DB_CHANNELS.validateRestore, (_event, jyhhArg, jyhhActor) => {
    if (!jyhhCan(jyhhActor, 'backup.restore')) throw new JyhhForbiddenError();
    const jyhhInvalid = jyhhValidateRestoreSnapshot(jyhhArg);
    if (jyhhInvalid.length) throw new JyhhRequestValidationError('La copia de seguridad no tiene un formato válido.', 'VALIDATION', jyhhInvalid);
    return { valid: true as const };
  });

  jyhhHandle(JYHH_DB_CHANNELS.status, () => ({
    engine: 'better-sqlite3-multiple-ciphers' as const,
    sqliteVersion: jyhhSqliteVersion(jyhhCtx.db),
    schemaVersion: jyhhGetSchemaVersion(jyhhCtx.db),
    mode: jyhhCtx.paths.mode,
    initializedFrom: jyhhCtx.system.meta(JYHH_META_INITIALIZED),
  }));

  jyhhIpcMain.on(JYHH_DB_CHANNELS.flushResult, (jyhhEvent, jyhhMsg: unknown) => {
    if (!jyhhDeps.isTrustedSender(jyhhEvent)) return;
    const jyhhRequestId = (jyhhMsg as { requestId?: unknown })?.requestId;
    if (typeof jyhhRequestId !== 'string') return;
    const jyhhResolve = jyhhFlushWaiters.get(jyhhRequestId);
    if (jyhhResolve) {
      jyhhFlushWaiters.delete(jyhhRequestId);
      jyhhResolve(jyhhMsg);
    }
  });

  return { getFlushResolver: () => jyhhFlushWaiters };
}
