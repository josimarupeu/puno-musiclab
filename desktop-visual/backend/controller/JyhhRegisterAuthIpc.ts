import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { JyhhDbResult } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { type JyhhAuthService } from '../service/JyhhAuthService.ts';
import { JyhhAccountsService } from '../service/JyhhAccounts.ts';
import { JyhhExportService } from '../service/JyhhExportService.ts';
import { JyhhForbiddenError, jyhhCan } from '../seguridad/JyhhActor.ts';
import { jyhhAuthorizeBatch, jyhhAuthorizeCommand } from '../seguridad/JyhhAuthorization.ts';
import { jyhhValidateJournalInput } from '../model/JyhhCommands.ts';
import type { JyhhJournalService } from '../service/JyhhJournalService.ts';
import { jyhhSanitizeEntry } from '../service/JyhhPendingJournal.ts';
import type { JyhhHeldOperationSummary } from '../../frontend/shared/JyhhAuth.ts';
import { jyhhToDbError } from './JyhhRegisterDatabaseIpc.ts';

export const JYHH_AUTH_CHANNELS = {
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

export const JYHH_ADMIN_CHANNELS = {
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

export const JYHH_PUBLIC_CHANNELS: readonly string[] = [
  JYHH_AUTH_CHANNELS.state,
  JYHH_AUTH_CHANNELS.setup,
  JYHH_AUTH_CHANNELS.login,
  JYHH_AUTH_CHANNELS.recover,
  JYHH_AUTH_CHANNELS.unlock,
  JYHH_AUTH_CHANNELS.park,
  JYHH_AUTH_CHANNELS.changePassword,
  JYHH_AUTH_CHANNELS.logout,
];

export interface JyhhAuthIpcDeps {
  ipcMain: IpcMain;
  ctx: JyhhDbContext;
  auth: JyhhAuthService;
  journalService: JyhhJournalService;
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  windowIdOf?: (event: IpcMainInvokeEvent) => number;
  saveDialog: ConstructorParameters<typeof JyhhExportService>[2];
  log: (m: string) => void;
  testAutoLogin?: string | null;
  afterLogout: (wcId: number) => void;
}

export function jyhhRegisterAuthIpc(jyhhDeps: JyhhAuthIpcDeps): void {
  const { ipcMain: jyhhIpcMain, ctx: jyhhCtx, auth: jyhhAuth } = jyhhDeps;
  const jyhhWcOf = jyhhDeps.windowIdOf ?? ((jyhhE: IpcMainInvokeEvent) => (jyhhE as { sender?: { id?: number } })?.sender?.id ?? 0);
  const jyhhAccounts = new JyhhAccountsService(jyhhCtx, jyhhAuth);
  const jyhhExports = new JyhhExportService(jyhhCtx, jyhhAuth, jyhhDeps.saveDialog);
  const jyhhAutoLogged = new Set<number>();

  const jyhhHandle = <T>(jyhhChannel: string, jyhhFn: (wcId: number, arg: unknown) => Promise<T> | T) => {
    jyhhIpcMain.handle(jyhhChannel, async (jyhhEvent, jyhhArg): Promise<JyhhDbResult<T>> => {
      if (!jyhhDeps.isTrustedSender(jyhhEvent)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      try {
        return { ok: true, value: await jyhhFn(jyhhWcOf(jyhhEvent), jyhhArg) };
      } catch (jyhhErr) {
        const jyhhE = jyhhToDbError(jyhhErr);
        if (jyhhE.code === 'INTERNAL' || jyhhE.code === 'IO') jyhhDeps.log(`[auth] ${jyhhChannel}: ${(jyhhErr as Error)?.message ?? jyhhErr}`);
        if (jyhhE.code === 'FORBIDDEN' && !jyhhChannel.startsWith('auth:')) {
          jyhhCtx.audit?.record({ action: `ipc.${jyhhChannel}`, outcome: 'denied', details: { motivo: jyhhE.message } });
        }
        return { ok: false, error: jyhhE };
      }
    });
  };

  jyhhHandle(JYHH_AUTH_CHANNELS.state, (jyhhWcId) => {
    if (jyhhDeps.testAutoLogin && !jyhhAutoLogged.has(jyhhWcId) && !jyhhAuth.session(jyhhWcId)) {
      jyhhAutoLogged.add(jyhhWcId);
      if (jyhhAuth.testLogin(jyhhWcId, jyhhDeps.testAutoLogin)) jyhhDeps.log(`[auth] sesión de prueba: ${jyhhDeps.testAutoLogin}`);
    }
    return jyhhAuth.state(jyhhWcId);
  });
  jyhhHandle(JYHH_AUTH_CHANNELS.setup, (jyhhWcId, jyhhArg) => jyhhAuth.setup(jyhhWcId, jyhhArg as never));
  jyhhHandle(JYHH_AUTH_CHANNELS.login, (jyhhWcId, jyhhArg) => {
    if (jyhhAuth.session(jyhhWcId)) throw new JyhhForbiddenError('Ya hay una sesión iniciada en esta ventana.');
    return jyhhAuth.login(jyhhWcId, jyhhArg as never);
  });
  jyhhHandle(JYHH_AUTH_CHANNELS.recover, (jyhhWcId, jyhhArg) => {
    if (jyhhAuth.session(jyhhWcId)) throw new JyhhForbiddenError('Cierra la sesión antes de recuperar una cuenta.');
    return jyhhAuth.recover(jyhhArg as never);
  });
  jyhhHandle(JYHH_AUTH_CHANNELS.unlock, (jyhhWcId, jyhhArg) => jyhhAuth.unlock(jyhhWcId, (jyhhArg as { password?: unknown })?.password));
  jyhhHandle(JYHH_AUTH_CHANNELS.changePassword, (jyhhWcId, jyhhArg) => jyhhAuth.changePassword(jyhhWcId, jyhhArg as never));
  jyhhHandle(JYHH_AUTH_CHANNELS.logout, (jyhhWcId) => {
    jyhhAuth.logout(jyhhWcId);
    setTimeout(() => jyhhDeps.afterLogout(jyhhWcId), 30);
    return { loggedOut: true as const };
  });

  jyhhHandle(JYHH_AUTH_CHANNELS.park, (jyhhWcId, jyhhArg) => {
    const jyhhSession = jyhhAuth.session(jyhhWcId);
    const jyhhActor = jyhhAuth.takePark(jyhhWcId);
    const jyhhList = Array.isArray(jyhhArg) ? jyhhArg.slice(0, 1000) : [];
    let jyhhParked = 0;
    for (const jyhhRaw of jyhhList) {
      let jyhhInput;
      try {
        jyhhInput = jyhhValidateJournalInput(jyhhRaw);
      } catch {
        continue;
      }
      const jyhhDataSessionId = jyhhInput.kind === 'command' ? jyhhInput.sessionId : jyhhInput.batch.sessionId;
      if (!jyhhAuth.ownsDataSession(jyhhWcId, jyhhDataSessionId)) continue;
      try {
        if (jyhhInput.kind === 'command') jyhhAuthorizeCommand(jyhhCtx, jyhhActor, jyhhInput.command);
        else jyhhAuthorizeBatch(jyhhCtx, jyhhActor, jyhhInput.batch);
      } catch (jyhhErr) {
        jyhhDeps.journalService.journal.rejectDirect(
          jyhhInput.kind === 'command'
            ? { id: jyhhInput.commandId, kind: 'command', sessionId: jyhhInput.sessionId, createdAt: new Date().toISOString(), attempts: 0, command: jyhhInput.command, actorUserId: jyhhActor.userId }
            : { id: `${jyhhInput.batch.sessionId}#park-${Date.now()}`, kind: 'batch', sessionId: jyhhInput.batch.sessionId, createdAt: new Date().toISOString(), attempts: 0, batch: jyhhInput.batch, actorUserId: jyhhActor.userId },
          (jyhhErr as Error).message
        );
        jyhhCtx.audit?.record({ action: 'auth.park', outcome: 'denied', actor: jyhhActor, details: { motivo: (jyhhErr as Error).message } });
        continue;
      }
      jyhhDeps.journalService.journalOnly(jyhhInput.kind === 'command' ? { kind: 'command', sessionId: jyhhInput.sessionId, commandId: jyhhInput.commandId, command: jyhhInput.command } : { kind: 'batch', batch: jyhhInput.batch }, jyhhActor);
      jyhhParked += 1;
    }
    jyhhCtx.audit?.record({ action: 'auth.park', outcome: 'ok', actor: jyhhActor, details: { operaciones: jyhhParked } });
    if (jyhhSession) jyhhAuth.closePark(jyhhWcId, jyhhSession.id);
    return { parked: jyhhParked };
  });

  const jyhhAdmin = <T>(jyhhChannel: string, jyhhFn: (wcId: number, arg: unknown) => Promise<T> | T) => jyhhHandle(jyhhChannel, (jyhhWcId, jyhhArg) => jyhhFn(jyhhWcId, jyhhArg));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.listUsers, (jyhhWcId) => jyhhAccounts.list(jyhhAuth.requireActor(jyhhWcId)));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.createUser, (jyhhWcId, jyhhArg) => jyhhAccounts.create(jyhhWcId, jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.updateUser, (jyhhWcId, jyhhArg) => jyhhAccounts.update(jyhhAuth.requireActor(jyhhWcId), jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.setUserStatus, (jyhhWcId, jyhhArg) => jyhhAccounts.setStatus(jyhhAuth.requireActor(jyhhWcId), jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.resetPassword, (jyhhWcId, jyhhArg) => jyhhAccounts.resetPassword(jyhhWcId, jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.unlockUser, (jyhhWcId, jyhhArg) => jyhhAccounts.unlock(jyhhAuth.requireActor(jyhhWcId), jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.getRoles, (jyhhWcId) => jyhhAccounts.roles(jyhhAuth.requireActor(jyhhWcId)));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.setPermission, (jyhhWcId, jyhhArg) => jyhhAccounts.setPermission(jyhhAuth.requireActor(jyhhWcId), jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.getSecurity, (jyhhWcId) => jyhhAccounts.getSecurity(jyhhAuth.requireActor(jyhhWcId)));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.setSecurity, (jyhhWcId, jyhhArg) => jyhhAccounts.setSecurity(jyhhAuth.requireActor(jyhhWcId), jyhhArg as never));
  jyhhAdmin(JYHH_ADMIN_CHANNELS.regenerateCodes, async (jyhhWcId, jyhhArg) => {
    const jyhhActor = jyhhAuth.requireActor(jyhhWcId);
    if (jyhhActor.role !== 'admin') throw new JyhhForbiddenError('Solo los Administradores tienen códigos de recuperación.');
    return { recoveryCodes: await jyhhAuth.regenerateCodes(jyhhWcId, (jyhhArg as { currentPassword?: unknown })?.currentPassword) };
  });
  jyhhAdmin(JYHH_ADMIN_CHANNELS.listAudit, (jyhhWcId, jyhhArg) => {
    const jyhhActor = jyhhAuth.requireActor(jyhhWcId);
    if (!jyhhCan(jyhhActor, 'audit.view')) throw new JyhhForbiddenError();
    const jyhhQ = (jyhhArg ?? {}) as Record<string, unknown>;
    const jyhhStr = (jyhhV: unknown) => (typeof jyhhV === 'string' && jyhhV.length <= 80 ? jyhhV : undefined);
    return jyhhCtx.audit!.list({
      action: jyhhStr(jyhhQ.action),
      actor: jyhhStr(jyhhQ.actor),
      outcome: (['ok', 'denied', 'error', 'cancelled'] as const).find((jyhhO) => jyhhO === jyhhQ.outcome),
      from: jyhhStr(jyhhQ.from),
      to: jyhhStr(jyhhQ.to),
      limit: typeof jyhhQ.limit === 'number' ? jyhhQ.limit : undefined,
      before: typeof jyhhQ.before === 'number' ? jyhhQ.before : undefined,
    });
  });
  jyhhAdmin(JYHH_ADMIN_CHANNELS.verifyAudit, (jyhhWcId) => {
    const jyhhActor = jyhhAuth.requireActor(jyhhWcId);
    if (!jyhhCan(jyhhActor, 'audit.view')) throw new JyhhForbiddenError();
    const jyhhR = jyhhCtx.audit!.verify();
    jyhhCtx.audit!.record({ action: 'audit.verify', outcome: jyhhR.ok ? 'ok' : 'error', actor: jyhhActor, details: { comprobados: jyhhR.checked, discontinuidades: jyhhR.gaps } });
    return jyhhR;
  });
  jyhhAdmin(JYHH_ADMIN_CHANNELS.heldOperations, (jyhhWcId): JyhhHeldOperationSummary[] => {
    const jyhhActor = jyhhAuth.requireActor(jyhhWcId);
    if (!jyhhCan(jyhhActor, 'audit.view')) throw new JyhhForbiddenError();
    const jyhhName = (jyhhId: string | null | undefined) => (jyhhId ? jyhhAuth.repo.userById(jyhhId)?.username ?? null : null);
    const jyhhActive = new Set(jyhhAuth.repo.listUsers().filter((jyhhU) => jyhhU.status === 'activo' && !jyhhU.security_hold).map((jyhhU) => jyhhU.id));
    const jyhhHeld = jyhhDeps.journalService.journal
      .list()
      .filter((jyhhE) => !jyhhE.actorUserId || !jyhhActive.has(jyhhE.actorUserId))
      .map((jyhhE) => ({ id: jyhhE.id, type: jyhhE.command?.type ?? 'lote', actorUsername: jyhhName(jyhhE.actorUserId), createdAt: jyhhE.createdAt, state: 'retenida' as const, reason: jyhhE.actorUserId ? 'la cuenta del autor no está activa' : 'sin autor' }));
    const jyhhRejected = jyhhDeps.journalService.journal
      .rejectedEntries()
      .map((jyhhE) => jyhhSanitizeEntry(jyhhE) as typeof jyhhE)
      .map((jyhhE) => ({ id: jyhhE.id, type: jyhhE.command?.type ?? 'lote', actorUsername: jyhhName(jyhhE.actorUserId), createdAt: jyhhE.createdAt, state: 'rechazada' as const, reason: jyhhE.reason }));
    return [...jyhhHeld, ...jyhhRejected];
  });
  jyhhAdmin(JYHH_ADMIN_CHANNELS.exportSave, (jyhhWcId, jyhhArg) => jyhhExports.save(jyhhWcId, jyhhArg));
}
