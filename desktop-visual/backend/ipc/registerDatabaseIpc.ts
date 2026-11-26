// Puno MusicLab · Autor: JYHH · 2026
import { randomUUID } from 'node:crypto';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DbError, DbResult } from '../../frontend/shared/ipc.ts';
import { sqliteVersion } from '../database/connection.ts';
import { getSchemaVersion } from '../database/migrator.ts';
import { RequestValidationError, validateBatch, validateBootstrapRequest, validateRestoreSnapshot } from '../validators/requests.ts';
import type { DbContext } from '../services/context.ts';
import { bootstrap, type BootstrapNotices } from '../services/bootstrapService.ts';
import { LegacyImportError } from '../services/legacyImportService.ts';
import { ConstraintFailure, applyChanges } from '../services/snapshotService.ts';
import { resetToDemo } from '../services/resetService.ts';
import { META_INITIALIZED } from '../services/seedService.ts';
import { executeCommand, previouslyApplied, UnknownCommandError, type HandlerRegistry } from '../domain/commandBus.ts';
import { HANDLERS } from '../domain/handlers.ts';
import { validateCommand, validateJournalInput } from '../validators/commands.ts';
import type { JournalService } from '../journal/journalService.ts';
import { ForbiddenError, UnauthenticatedError, can, type UserActor } from '../security/actor.ts';
import { authorizeBatch, authorizeCommand } from '../security/authorization.ts';
import { projectResult, projectSnapshot } from '../security/projection.ts';
import { AuthError, type AuthService } from '../auth/authService.ts';
import { PasswordPolicyError } from '../auth/passwordPolicy.ts';
import { BusyError } from '../auth/cryptoPool.ts';

export const DB_CHANNELS = {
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

export interface IpcDeps {
  ipcMain: IpcMain;
  ctx: DbContext;
  isTrustedSender: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => boolean;
  senderOrigin: (event: IpcMainInvokeEvent) => string | null;
  onImportFailure: (error: LegacyImportError) => Promise<'retry' | 'quit'>;
  onNotices: (event: IpcMainInvokeEvent, notices: BootstrapNotices) => void;
  log: (message: string) => void;
  /** Manejadores de comandos (por defecto, los del dominio). */
  handlers?: HandlerRegistry;
  /** Diario de operaciones pendientes: toda escritura pasa por él (etapa 2). */
  journalService?: JournalService;
  /** Etapa 3: sesiones y autenticación. TODOS los canales de datos exigen una sesión activa. */
  auth: AuthService;
  /** Identificador de la ventana que envía (por defecto webContents.id). */
  windowIdOf?: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => number;
  /** Datos aislados de pruebas sin empaquetar (habilita ganchos del renderer). */
  testMode?: boolean;
  /** Informe de carga del diario al iniciar (daños detectados): se comunica en el primer arranque de datos. */
  journalLoadReport?: import('../journal/pendingJournal.ts').JournalLoadReport;
}

export class StaleBatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StaleBatchError';
  }
}

/** Traduce cualquier error a un DbError sin trazas internas ni rutas. */
export function toDbError(err: unknown): DbError {
  if (err instanceof StaleBatchError) return { code: 'STALE', message: err.message };
  if (err instanceof UnknownCommandError) return { code: 'VALIDATION', message: err.message };
  if (err instanceof ForbiddenError) return { code: 'FORBIDDEN', message: err.message };
  if (err instanceof UnauthenticatedError) return { code: err.code, message: err.message };
  if (err instanceof AuthError) return { code: err.code, message: err.message, ...(err.retryAfterMs ? { retryAfterMs: err.retryAfterMs } : {}) };
  if (err instanceof PasswordPolicyError) return { code: 'PASSWORD_POLICY', message: err.message };
  if (err instanceof BusyError) return { code: 'RATE_LIMITED', message: err.message, retryAfterMs: 2000 };
  if ((err as { code?: string })?.code === 'JOURNAL_WRITE_FAILED') {
    return { code: 'IO', message: 'No se pudo registrar la operación en el diario local.' };
  }
  if (err instanceof RequestValidationError) return { code: err.code, message: err.message, invalid: err.invalid };
  if (err instanceof ConstraintFailure) {
    return { code: 'CONSTRAINT', message: 'Algunos registros no cumplen las reglas de la base de datos.', invalid: err.invalid };
  }
  const code = String((err as { code?: string })?.code ?? '');
  if (code.startsWith('SQLITE_CONSTRAINT')) {
    return { code: 'CONSTRAINT', message: 'Algunos registros no cumplen las reglas de la base de datos.' };
  }
  if (code.startsWith('SQLITE_IOERR') || code.startsWith('SQLITE_FULL') || code.startsWith('SQLITE_READONLY') || code.startsWith('SQLITE_BUSY') || code.startsWith('SQLITE_CANTOPEN')) {
    return { code: 'IO', message: 'No se pudo escribir en la base de datos local.' };
  }
  return { code: 'INTERNAL', message: 'Error interno de la base de datos local.' };
}

interface DataSession {
  seq: number;
  wcId: number;
}

export function registerDatabaseIpc(deps: IpcDeps): { getFlushResolver: () => Map<string, (r: unknown) => void> } {
  const { ipcMain, ctx, auth } = deps;
  const wcOf = deps.windowIdOf ?? ((e: IpcMainInvokeEvent | Electron.IpcMainEvent) => (e as { sender?: { id?: number } })?.sender?.id ?? 0);
  const sessions = new Map<string, DataSession>();
  if (deps.journalService) deps.journalService.isLiveSession = (id) => sessions.has(id);
  const flushWaiters = new Map<string, (r: unknown) => void>();

  /** Sesión de datos válida SOLO para la ventana y la sesión de autenticación que la abrieron. */
  const dataSession = (wcId: number, sessionId: string): DataSession => {
    const s = sessions.get(sessionId);
    if (!s || s.wcId !== wcId || !auth.ownsDataSession(wcId, sessionId)) throw new StaleBatchError('Sesión desconocida: recarga la ventana.');
    return s;
  };

  const handle = <T>(channel: string, fn: (event: IpcMainInvokeEvent, arg: unknown, actor: UserActor, wcId: number) => Promise<T> | T) => {
    ipcMain.handle(channel, async (event, arg): Promise<DbResult<T>> => {
      if (!deps.isTrustedSender(event)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      const wcId = wcOf(event);
      let actor: UserActor | null = null;
      try {
        actor = auth.requireActor(wcId);
        return { ok: true, value: await fn(event, arg, actor, wcId) };
      } catch (err) {
        const dbError = toDbError(err);
        if (dbError.code === 'INTERNAL' || dbError.code === 'IO') deps.log(`[db] ${channel}: ${(err as Error)?.message ?? err}`);
        // Rechazos y fallos se auditan aparte (la operación ya se revirtió)
        if (dbError.code === 'FORBIDDEN' || dbError.code === 'UNAUTHENTICATED' || dbError.code === 'AUTH_LOCKED' || dbError.code === 'PASSWORD_CHANGE_REQUIRED') {
          ctx.audit?.record({ action: `ipc.${channel}`, outcome: 'denied', actor, details: { codigo: dbError.code, motivo: dbError.message } });
        } else if (actor && (channel === DB_CHANNELS.command || channel === DB_CHANNELS.applyChanges || channel === DB_CHANNELS.resetDemo)) {
          ctx.audit?.record({ action: `ipc.${channel}`, outcome: 'error', actor, details: { codigo: dbError.code } });
        }
        return { ok: false, error: dbError };
      }
    });
  };

  handle(DB_CHANNELS.bootstrap, async (event, arg, actor, wcId) => {
    const { legacyRaw } = validateBootstrapRequest(arg);
    const sessionId = randomUUID();
    // Antes de cargar los datos: se reproducen SOLO las operaciones pendientes de ESTE usuario
    const loadReport = deps.journalLoadReport ?? { source: 'actual' as const, corruptCopies: [], unrecoverable: false };
    deps.journalLoadReport = undefined; // el aviso de daño se da una sola vez
    const recovery = deps.journalService ? deps.journalService.recoverFor(actor, loadReport) : null;
    // La importación del almacenamiento anterior y los datos de demostración solo los inicia un Administrador
    const initializer = can(actor, 'data.resetDemo');
    for (;;) {
      try {
        const { response, notices } = initializer || ctx.system.meta(META_INITIALIZED)
          ? bootstrap(ctx, initializer ? legacyRaw : null, deps.senderOrigin(event), sessionId)
          : { response: { sessionId, source: 'database' as const, snapshot: projectSnapshot(ctx, actor) }, notices: {} };
        sessions.set(sessionId, { seq: 0, wcId });
        auth.registerDataSession(wcId, sessionId);
        response.snapshot = projectSnapshot(ctx, actor, response.snapshot);
        if (recovery && (recovery.applied || recovery.pending || recovery.rejected || recovery.journal.corruptCopies.length)) {
          response.recovery = {
            applied: recovery.applied,
            pending: recovery.pending,
            rejected: recovery.rejected,
            damaged: recovery.journal.corruptCopies.length > 0,
            unrecoverable: recovery.journal.unrecoverable,
          };
        }
        if (deps.testMode) response.testMode = true;
        deps.onNotices(event, notices);
        deps.log(`[db] bootstrap: origen=${response.source}${response.legacyImport ? ` importación=${response.legacyImport.status}` : ''}`);
        return response;
      } catch (err) {
        if (err instanceof LegacyImportError) {
          deps.log(`[db] ${err.message}`);
          const choice = await deps.onImportFailure(err);
          if (choice === 'retry') {
            auth.requireActor(wcId); // la sesión pudo terminar durante el diálogo
            continue;
          }
        }
        throw err;
      }
    }
  });

  handle(DB_CHANNELS.applyChanges, (_event, arg, actor, wcId) => {
    if (ctx.hooks?.stats) ctx.hooks.stats.applyChanges += 1;
    const batch = validateBatch(arg);
    const s = dataSession(wcId, batch.sessionId);
    // Un lote antiguo nunca puede sobrescribir cambios más recientes
    if (batch.seq <= s.seq) throw new StaleBatchError(`Lote antiguo (${batch.seq} ≤ ${s.seq}) rechazado.`);
    authorizeBatch(ctx, actor, batch); // antes del diario: un lote no autorizado nunca se registra
    // Diario → SQLite (en orden) → borrado del diario
    const result = deps.journalService ? deps.journalService.submitBatch(batch, actor) : applyChanges(ctx, authorizeBatch(ctx, actor, batch));
    s.seq = batch.seq;
    return result;
  });

  // Comandos de dominio (etapa 2): mismo control de sesión y de orden que los lotes de diferencias
  handle(DB_CHANNELS.command, (_event, arg, actor, wcId) => {
    if (ctx.hooks?.stats) ctx.hooks.stats.commands += 1;
    const envelope = validateCommand(arg);
    const s = dataSession(wcId, envelope.sessionId);
    // Repetición de un comando ya aplicado POR ESTE USUARIO (p. ej. respuesta perdida): mismo resultado
    const previous = previouslyApplied(ctx, envelope.commandId, actor);
    if (previous) {
      s.seq = Math.max(s.seq, envelope.seq);
      return projectResult(ctx, actor, { ...previous, seq: envelope.seq, replayed: true });
    }
    if (envelope.seq <= s.seq) throw new StaleBatchError(`Envío antiguo (${envelope.seq} ≤ ${s.seq}) rechazado.`);
    authorizeCommand(ctx, actor, envelope.command); // antes del diario (y otra vez dentro de la transacción)
    const result = deps.journalService
      ? deps.journalService.submitCommand(envelope, actor)
      : executeCommand(ctx, envelope, deps.handlers ?? HANDLERS, actor);
    s.seq = envelope.seq;
    return projectResult(ctx, actor, { ...result, seq: envelope.seq });
  });

  // Solo registrar en el diario (el renderer lo usa mientras las escrituras fallan)
  handle(DB_CHANNELS.journal, (_event, arg, actor, wcId) => {
    const input = validateJournalInput(arg);
    dataSession(wcId, input.kind === 'command' ? input.sessionId : input.batch.sessionId);
    if (!deps.journalService) throw new Error('Diario no disponible');
    // No es una vía alternativa: misma autorización que la escritura real
    if (input.kind === 'command') authorizeCommand(ctx, actor, input.command);
    else authorizeBatch(ctx, actor, input.batch);
    const pending = input.kind === 'command'
      ? deps.journalService.journalOnly({ kind: 'command', sessionId: input.sessionId, commandId: input.commandId, command: input.command }, actor)
      : deps.journalService.journalOnly({ kind: 'batch', batch: input.batch }, actor);
    return { journaled: true as const, pending };
  });

  handle(DB_CHANNELS.resetDemo, (_event, _arg, actor) => {
    if (!can(actor, 'data.resetDemo')) throw new ForbiddenError();
    const { snapshot } = resetToDemo(ctx, () => ctx.audit?.append({ action: 'data.resetDemo', outcome: 'ok', actor }));
    return projectSnapshot(ctx, actor, snapshot);
  });

  handle(DB_CHANNELS.validateRestore, (_event, arg, actor) => {
    if (!can(actor, 'backup.restore')) throw new ForbiddenError();
    const invalid = validateRestoreSnapshot(arg);
    if (invalid.length) throw new RequestValidationError('La copia de seguridad no tiene un formato válido.', 'VALIDATION', invalid);
    return { valid: true as const };
  });

  handle(DB_CHANNELS.status, () => ({
    engine: 'better-sqlite3-multiple-ciphers' as const,
    sqliteVersion: sqliteVersion(ctx.db),
    schemaVersion: getSchemaVersion(ctx.db),
    mode: ctx.paths.mode,
    initializedFrom: ctx.system.meta(META_INITIALIZED),
  }));

  ipcMain.on(DB_CHANNELS.flushResult, (event, msg: unknown) => {
    if (!deps.isTrustedSender(event)) return;
    const requestId = (msg as { requestId?: unknown })?.requestId;
    if (typeof requestId !== 'string') return;
    const resolve = flushWaiters.get(requestId);
    if (resolve) {
      flushWaiters.delete(requestId);
      resolve(msg);
    }
  });

  return { getFlushResolver: () => flushWaiters };
}
