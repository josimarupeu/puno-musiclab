// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Canales de gestión del cifrado. TODOS exigen sesión ACTIVA + permiso 🔒 keys.manage
// (solo Administrador). Ninguno es público. La clave de recuperación solo viaja al renderer mientras está
// pendiente de confirmar (nunca se guarda en claro ni se registra en la auditoría o en los mensajes).
//
// La recuperación de acceso ANTES de abrir la base (otro equipo, perfil restablecido) no pasa por aquí: la
// gestiona el proceso principal con los canales keys:boot-state / keys:boot-recover, que solo existen durante
// esa fase (ver main.mjs).
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DbResult } from '../../frontend/shared/ipc.ts';
import type { DbContext } from '../services/context.ts';
import type { AuthService } from '../auth/authService.ts';
import { ForbiddenError, can } from '../security/actor.ts';
import type { KeyManager } from '../crypto/keyManager.ts';
import { toDbError } from './registerDatabaseIpc.ts';

export const KEYS_CHANNELS = {
  status: 'keys:status',
  pending: 'keys:pending',
  confirm: 'keys:confirm',
  regenerate: 'keys:regenerate',
  activatePrepare: 'keys:activate-prepare',
  activateConfirm: 'keys:activate-confirm',
  activateCancel: 'keys:activate-cancel',
} as const;

export interface KeysIpcDeps {
  ipcMain: IpcMain;
  ctx: DbContext;
  auth: AuthService;
  keys: KeyManager;
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  log: (m: string) => void;
  /** Tras activar el cifrado: reinicio ordenado (la conversión se hace al iniciar, con la base cerrada). */
  relaunch: () => void;
}

function answersOf(arg: unknown): [string, string] {
  const a = (arg as { answers?: unknown })?.answers;
  if (!Array.isArray(a) || a.length !== 2 || !a.every((x) => typeof x === 'string' && x.length <= 16)) throw Object.assign(new Error('Respuesta no válida.'), { code: 'VALIDATION' });
  return [a[0], a[1]];
}

export function registerKeysIpc(deps: KeysIpcDeps): void {
  const { ipcMain, ctx, auth, keys } = deps;
  const handle = <T>(channel: string, fn: (actor: ReturnType<AuthService['requireActor']>, arg: unknown) => Promise<T> | T) => {
    ipcMain.handle(channel, async (event, arg): Promise<DbResult<T>> => {
      if (!deps.isTrustedSender(event)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      try {
        const actor = auth.requireActor((event as { sender?: { id?: number } }).sender?.id ?? 0);
        if (!can(actor, 'keys.manage')) throw new ForbiddenError();
        return { ok: true, value: await fn(actor, arg) };
      } catch (err) {
        const e = toDbError(err);
        if (e.code === 'FORBIDDEN') ctx.audit?.record({ action: `ipc.${channel}`, outcome: 'denied', details: { motivo: e.message } });
        if (e.code === 'INTERNAL' || e.code === 'IO') deps.log(`[claves] ${channel}: ${(err as Error)?.message ?? err}`);
        return { ok: false, error: e };
      }
    });
  };

  handle(KEYS_CHANNELS.status, () => keys.status());
  handle(KEYS_CHANNELS.pending, () => keys.pendingRecovery());
  handle(KEYS_CHANNELS.confirm, (actor, arg) => {
    const error = keys.confirmCurrent(answersOf(arg));
    ctx.audit?.record({ action: 'keys.recoveryConfirmed', outcome: error ? 'denied' : 'ok', actor, details: error ? { motivo: 'grupos incorrectos' } : { generacion: keys.status().recoveryGeneration } });
    return { error };
  });
  handle(KEYS_CHANNELS.regenerate, async (actor) => {
    const shown = await keys.regenerate();
    ctx.audit?.record({ action: 'keys.recoveryRegenerated', outcome: 'ok', actor, details: { generacion: shown.generation } });
    return shown;
  });
  handle(KEYS_CHANNELS.activatePrepare, async (actor) => {
    const shown = await keys.prepareActivation();
    ctx.audit?.record({ action: 'keys.activationPrepared', outcome: 'ok', actor });
    return shown;
  });
  handle(KEYS_CHANNELS.activateConfirm, (actor, arg) => {
    const error = keys.confirmActivation(answersOf(arg));
    if (error) {
      ctx.audit?.record({ action: 'keys.activated', outcome: 'denied', actor, details: { motivo: 'grupos incorrectos' } });
      return { error, relaunching: false };
    }
    ctx.audit?.record({ action: 'keys.activated', outcome: 'ok', actor, details: { conversion: 'al reiniciar' } });
    deps.log('[claves] cifrado activado: la aplicación se reinicia para convertir los datos');
    setTimeout(() => deps.relaunch(), 300);
    return { error: null, relaunching: true };
  });
  handle(KEYS_CHANNELS.activateCancel, (actor) => {
    keys.cancelActivation();
    ctx.audit?.record({ action: 'keys.activationCancelled', outcome: 'cancelled', actor });
    return { cancelled: true };
  });
}
