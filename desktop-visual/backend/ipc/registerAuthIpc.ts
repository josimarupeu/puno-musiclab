// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Canales de autenticación, administración, auditoría y exportación.
//
// LISTA EXPLÍCITA DE CANALES PÚBLICOS (sin sesión activa), cada uno limitado a su fase:
//   auth:state           siempre (no devuelve datos académicos)
//   auth:setup           solo sin cuentas (o recuperación administrativa tras restaurar una copia)
//   auth:login           sin sesión
//   auth:recover         sin sesión
//   auth:unlock          sesión bloqueada del mismo usuario
//   auth:park            sesión bloqueada, una vez, durante la ventana de bloqueo
//   auth:changePassword  sesión activa o con cambio obligatorio
//   auth:logout          cualquier sesión
// Todos los demás canales exigen una sesión ACTIVA y el permiso correspondiente (denegación por defecto).
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DbResult } from '../../frontend/shared/ipc.ts';
import type { DbContext } from '../services/context.ts';
import { type AuthService } from '../auth/authService.ts';
import { AccountsService } from '../auth/accounts.ts';
import { ExportService } from '../exports/exportService.ts';
import { ForbiddenError, can } from '../security/actor.ts';
import { authorizeBatch, authorizeCommand } from '../security/authorization.ts';
import { validateJournalInput } from '../validators/commands.ts';
import type { JournalService } from '../journal/journalService.ts';
import { sanitizeEntry } from '../journal/pendingJournal.ts';
import type { HeldOperationSummary } from '../../frontend/shared/auth.ts';
import { toDbError } from './registerDatabaseIpc.ts';

export const AUTH_CHANNELS = {
  state: 'auth:state',
  setup: 'auth:setup',
  login: 'auth:login',
  recover: 'auth:recover',
  unlock: 'auth:unlock',
  park: 'auth:park',
  changePassword: 'auth:changePassword',
  logout: 'auth:logout',
  event: 'auth:event',
} as const;

export const ADMIN_CHANNELS = {
  listUsers: 'admin:users:list',
  createUser: 'admin:users:create',
  updateUser: 'admin:users:update',
  setUserStatus: 'admin:users:status',
  resetPassword: 'admin:users:reset-password',
  unlockUser: 'admin:users:unlock',
  getRoles: 'admin:roles:get',
  setPermission: 'admin:roles:set',
  getSecurity: 'admin:security:get',
  setSecurity: 'admin:security:set',
  regenerateCodes: 'admin:codes:regenerate',
  listAudit: 'admin:audit:list',
  verifyAudit: 'admin:audit:verify',
  heldOperations: 'admin:audit:held',
  exportSave: 'export:save',
} as const;

/** Canales que NO exigen sesión activa (cada uno valida su fase). Las pruebas comprueban esta lista. */
export const PUBLIC_CHANNELS: readonly string[] = [
  AUTH_CHANNELS.state,
  AUTH_CHANNELS.setup,
  AUTH_CHANNELS.login,
  AUTH_CHANNELS.recover,
  AUTH_CHANNELS.unlock,
  AUTH_CHANNELS.park,
  AUTH_CHANNELS.changePassword,
  AUTH_CHANNELS.logout,
];

export interface AuthIpcDeps {
  ipcMain: IpcMain;
  ctx: DbContext;
  auth: AuthService;
  journalService: JournalService;
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  windowIdOf?: (event: IpcMainInvokeEvent) => number;
  saveDialog: ConstructorParameters<typeof ExportService>[2];
  log: (m: string) => void;
  /** Solo pruebas sin empaquetar: abre automáticamente la sesión de esta cuenta de prueba (una vez). */
  testAutoLogin?: string | null;
  /** Tras cerrar sesión: limpiar y recargar la ventana. */
  afterLogout: (wcId: number) => void;
}

export function registerAuthIpc(deps: AuthIpcDeps): void {
  const { ipcMain, ctx, auth } = deps;
  const wcOf = deps.windowIdOf ?? ((e: IpcMainInvokeEvent) => (e as { sender?: { id?: number } })?.sender?.id ?? 0);
  const accounts = new AccountsService(ctx, auth);
  const exports = new ExportService(ctx, auth, deps.saveDialog);
  const autoLogged = new Set<number>();

  const handle = <T>(channel: string, fn: (wcId: number, arg: unknown) => Promise<T> | T) => {
    ipcMain.handle(channel, async (event, arg): Promise<DbResult<T>> => {
      if (!deps.isTrustedSender(event)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      try {
        return { ok: true, value: await fn(wcOf(event), arg) };
      } catch (err) {
        const e = toDbError(err);
        if (e.code === 'INTERNAL' || e.code === 'IO') deps.log(`[auth] ${channel}: ${(err as Error)?.message ?? err}`);
        if (e.code === 'FORBIDDEN' && !channel.startsWith('auth:')) {
          ctx.audit?.record({ action: `ipc.${channel}`, outcome: 'denied', details: { motivo: e.message } });
        }
        return { ok: false, error: e };
      }
    });
  };

  // ------------------------------------------------------------------ públicos
  handle(AUTH_CHANNELS.state, (wcId) => {
    if (deps.testAutoLogin && !autoLogged.has(wcId) && !auth.session(wcId)) {
      autoLogged.add(wcId);
      if (auth.testLogin(wcId, deps.testAutoLogin)) deps.log(`[auth] sesión de prueba: ${deps.testAutoLogin}`);
    }
    return auth.state(wcId);
  });
  handle(AUTH_CHANNELS.setup, (wcId, arg) => auth.setup(wcId, arg as never));
  handle(AUTH_CHANNELS.login, (wcId, arg) => {
    if (auth.session(wcId)) throw new ForbiddenError('Ya hay una sesión iniciada en esta ventana.');
    return auth.login(wcId, arg as never);
  });
  handle(AUTH_CHANNELS.recover, (wcId, arg) => {
    if (auth.session(wcId)) throw new ForbiddenError('Cierra la sesión antes de recuperar una cuenta.');
    return auth.recover(arg as never);
  });
  handle(AUTH_CHANNELS.unlock, (wcId, arg) => auth.unlock(wcId, (arg as { password?: unknown })?.password));
  handle(AUTH_CHANNELS.changePassword, (wcId, arg) => auth.changePassword(wcId, arg as never));
  handle(AUTH_CHANNELS.logout, (wcId) => {
    auth.logout(wcId);
    setTimeout(() => deps.afterLogout(wcId), 30);
    return { loggedOut: true as const };
  });

  // Sesión bloqueada: SOLO conserva en el diario operaciones legítimas y pendientes de ESA sesión
  handle(AUTH_CHANNELS.park, (wcId, arg) => {
    const session = auth.session(wcId);
    const actor = auth.takePark(wcId); // una sola vez, durante la ventana de bloqueo
    const list = Array.isArray(arg) ? arg.slice(0, 1000) : [];
    let parked = 0;
    for (const raw of list) {
      let input;
      try {
        input = validateJournalInput(raw);
      } catch {
        continue; // formato no válido: no es una operación pendiente legítima
      }
      const dataSessionId = input.kind === 'command' ? input.sessionId : input.batch.sessionId;
      if (!auth.ownsDataSession(wcId, dataSessionId)) continue; // no pertenece a la sesión bloqueada
      try {
        if (input.kind === 'command') authorizeCommand(ctx, actor, input.command);
        else authorizeBatch(ctx, actor, input.batch);
      } catch (err) {
        // No autorizada: no entra en el diario, pero NO se descarta en silencio (rechazadas, saneada)
        deps.journalService.journal.rejectDirect(
          input.kind === 'command'
            ? { id: input.commandId, kind: 'command', sessionId: input.sessionId, createdAt: new Date().toISOString(), attempts: 0, command: input.command, actorUserId: actor.userId }
            : { id: `${input.batch.sessionId}#park-${Date.now()}`, kind: 'batch', sessionId: input.batch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch: input.batch, actorUserId: actor.userId },
          (err as Error).message
        );
        ctx.audit?.record({ action: 'auth.park', outcome: 'denied', actor, details: { motivo: (err as Error).message } });
        continue;
      }
      deps.journalService.journalOnly(input.kind === 'command' ? { kind: 'command', sessionId: input.sessionId, commandId: input.commandId, command: input.command } : { kind: 'batch', batch: input.batch }, actor);
      parked += 1;
    }
    ctx.audit?.record({ action: 'auth.park', outcome: 'ok', actor, details: { operaciones: parked } });
    if (session) auth.closePark(wcId, session.id);
    return { parked };
  });

  // ------------------------------------------------------------------ administración (sesión activa + permiso)
  const admin = <T>(channel: string, fn: (wcId: number, arg: unknown) => Promise<T> | T) => handle(channel, (wcId, arg) => fn(wcId, arg));
  admin(ADMIN_CHANNELS.listUsers, (wcId) => accounts.list(auth.requireActor(wcId)));
  admin(ADMIN_CHANNELS.createUser, (wcId, arg) => accounts.create(wcId, arg as never));
  admin(ADMIN_CHANNELS.updateUser, (wcId, arg) => accounts.update(auth.requireActor(wcId), arg as never));
  admin(ADMIN_CHANNELS.setUserStatus, (wcId, arg) => accounts.setStatus(auth.requireActor(wcId), arg as never));
  admin(ADMIN_CHANNELS.resetPassword, (wcId, arg) => accounts.resetPassword(wcId, arg as never));
  admin(ADMIN_CHANNELS.unlockUser, (wcId, arg) => accounts.unlock(auth.requireActor(wcId), arg as never));
  admin(ADMIN_CHANNELS.getRoles, (wcId) => accounts.roles(auth.requireActor(wcId)));
  admin(ADMIN_CHANNELS.setPermission, (wcId, arg) => accounts.setPermission(auth.requireActor(wcId), arg as never));
  admin(ADMIN_CHANNELS.getSecurity, (wcId) => accounts.getSecurity(auth.requireActor(wcId)));
  admin(ADMIN_CHANNELS.setSecurity, (wcId, arg) => accounts.setSecurity(auth.requireActor(wcId), arg as never));
  admin(ADMIN_CHANNELS.regenerateCodes, async (wcId, arg) => {
    const actor = auth.requireActor(wcId);
    if (actor.role !== 'admin') throw new ForbiddenError('Solo los Administradores tienen códigos de recuperación.');
    return { recoveryCodes: await auth.regenerateCodes(wcId, (arg as { currentPassword?: unknown })?.currentPassword) };
  });
  admin(ADMIN_CHANNELS.listAudit, (wcId, arg) => {
    const actor = auth.requireActor(wcId);
    if (!can(actor, 'audit.view')) throw new ForbiddenError();
    const q = (arg ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v.length <= 80 ? v : undefined);
    return ctx.audit!.list({
      action: str(q.action),
      actor: str(q.actor),
      outcome: (['ok', 'denied', 'error', 'cancelled'] as const).find((o) => o === q.outcome),
      from: str(q.from),
      to: str(q.to),
      limit: typeof q.limit === 'number' ? q.limit : undefined,
      before: typeof q.before === 'number' ? q.before : undefined,
    });
  });
  admin(ADMIN_CHANNELS.verifyAudit, (wcId) => {
    const actor = auth.requireActor(wcId);
    if (!can(actor, 'audit.view')) throw new ForbiddenError();
    const r = ctx.audit!.verify();
    ctx.audit!.record({ action: 'audit.verify', outcome: r.ok ? 'ok' : 'error', actor, details: { comprobados: r.checked, discontinuidades: r.gaps } });
    return r;
  });
  admin(ADMIN_CHANNELS.heldOperations, (wcId): HeldOperationSummary[] => {
    const actor = auth.requireActor(wcId);
    if (!can(actor, 'audit.view')) throw new ForbiddenError();
    const name = (id: string | null | undefined) => (id ? auth.repo.userById(id)?.username ?? null : null);
    const active = new Set(auth.repo.listUsers().filter((u) => u.status === 'activo' && !u.security_hold).map((u) => u.id));
    const held = deps.journalService.journal
      .list()
      .filter((e) => !e.actorUserId || !active.has(e.actorUserId))
      .map((e) => ({ id: e.id, type: e.command?.type ?? 'lote', actorUsername: name(e.actorUserId), createdAt: e.createdAt, state: 'retenida' as const, reason: e.actorUserId ? 'la cuenta del autor no está activa' : 'sin autor' }));
    const rejected = deps.journalService.journal
      .rejectedEntries()
      .map((e) => sanitizeEntry(e) as typeof e)
      .map((e) => ({ id: e.id, type: e.command?.type ?? 'lote', actorUsername: name(e.actorUserId), createdAt: e.createdAt, state: 'rechazada' as const, reason: e.reason }));
    return [...held, ...rejected];
  });
  admin(ADMIN_CHANNELS.exportSave, (wcId, arg) => exports.save(wcId, arg));
}
