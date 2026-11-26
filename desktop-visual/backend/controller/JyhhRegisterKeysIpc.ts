import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { JyhhDbResult } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import type { JyhhAuthService } from '../service/JyhhAuthService.ts';
import { JyhhForbiddenError, jyhhCan } from '../seguridad/JyhhActor.ts';
import type { JyhhKeyManager } from '../seguridad/JyhhKeyManager.ts';
import { jyhhToDbError } from './JyhhRegisterDatabaseIpc.ts';

export const JYHH_KEYS_CHANNELS = {
  status: 'keys:status',
  pending: 'keys:pending',
  confirm: 'keys:confirm',
  regenerate: 'keys:regenerate',
  activatePrepare: 'keys:activate-prepare',
  activateConfirm: 'keys:activate-confirm',
  activateCancel: 'keys:activate-cancel',
} as const;

export interface JyhhKeysIpcDeps {
  ipcMain: IpcMain;
  ctx: JyhhDbContext;
  auth: JyhhAuthService;
  keys: JyhhKeyManager;
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean;
  log: (m: string) => void;
  relaunch: () => void;
}

function jyhhAnswersOf(jyhhArg: unknown): [string, string] {
  const jyhhA = (jyhhArg as { answers?: unknown })?.answers;
  if (!Array.isArray(jyhhA) || jyhhA.length !== 2 || !jyhhA.every((jyhhX) => typeof jyhhX === 'string' && jyhhX.length <= 16)) throw Object.assign(new Error('Respuesta no válida.'), { code: 'VALIDATION' });
  return [jyhhA[0], jyhhA[1]];
}

export function jyhhRegisterKeysIpc(jyhhDeps: JyhhKeysIpcDeps): void {
  const { ipcMain: jyhhIpcMain, ctx: jyhhCtx, auth: jyhhAuth, keys: jyhhKeys } = jyhhDeps;
  const jyhhHandle = <T>(jyhhChannel: string, jyhhFn: (actor: ReturnType<JyhhAuthService['requireActor']>, arg: unknown) => Promise<T> | T) => {
    jyhhIpcMain.handle(jyhhChannel, async (jyhhEvent, jyhhArg): Promise<JyhhDbResult<T>> => {
      if (!jyhhDeps.isTrustedSender(jyhhEvent)) return { ok: false, error: { code: 'UNTRUSTED', message: 'Origen no autorizado.' } };
      try {
        const jyhhActor = jyhhAuth.requireActor((jyhhEvent as { sender?: { id?: number } }).sender?.id ?? 0);
        if (!jyhhCan(jyhhActor, 'keys.manage')) throw new JyhhForbiddenError();
        return { ok: true, value: await jyhhFn(jyhhActor, jyhhArg) };
      } catch (jyhhErr) {
        const jyhhE = jyhhToDbError(jyhhErr);
        if (jyhhE.code === 'FORBIDDEN') jyhhCtx.audit?.record({ action: `ipc.${jyhhChannel}`, outcome: 'denied', details: { motivo: jyhhE.message } });
        if (jyhhE.code === 'INTERNAL' || jyhhE.code === 'IO') jyhhDeps.log(`[claves] ${jyhhChannel}: ${(jyhhErr as Error)?.message ?? jyhhErr}`);
        return { ok: false, error: jyhhE };
      }
    });
  };

  jyhhHandle(JYHH_KEYS_CHANNELS.status, () => jyhhKeys.status());
  jyhhHandle(JYHH_KEYS_CHANNELS.pending, () => jyhhKeys.pendingRecovery());
  jyhhHandle(JYHH_KEYS_CHANNELS.confirm, (jyhhActor, jyhhArg) => {
    const jyhhError = jyhhKeys.confirmCurrent(jyhhAnswersOf(jyhhArg));
    jyhhCtx.audit?.record({ action: 'keys.recoveryConfirmed', outcome: jyhhError ? 'denied' : 'ok', actor: jyhhActor, details: jyhhError ? { motivo: 'grupos incorrectos' } : { generacion: jyhhKeys.status().recoveryGeneration } });
    return { error: jyhhError };
  });
  jyhhHandle(JYHH_KEYS_CHANNELS.regenerate, async (jyhhActor) => {
    const jyhhShown = await jyhhKeys.regenerate();
    jyhhCtx.audit?.record({ action: 'keys.recoveryRegenerated', outcome: 'ok', actor: jyhhActor, details: { generacion: jyhhShown.generation } });
    return jyhhShown;
  });
  jyhhHandle(JYHH_KEYS_CHANNELS.activatePrepare, async (jyhhActor) => {
    const jyhhShown = await jyhhKeys.prepareActivation();
    jyhhCtx.audit?.record({ action: 'keys.activationPrepared', outcome: 'ok', actor: jyhhActor });
    return jyhhShown;
  });
  jyhhHandle(JYHH_KEYS_CHANNELS.activateConfirm, (jyhhActor, jyhhArg) => {
    const jyhhError = jyhhKeys.confirmActivation(jyhhAnswersOf(jyhhArg));
    if (jyhhError) {
      jyhhCtx.audit?.record({ action: 'keys.activated', outcome: 'denied', actor: jyhhActor, details: { motivo: 'grupos incorrectos' } });
      return { error: jyhhError, relaunching: false };
    }
    jyhhCtx.audit?.record({ action: 'keys.activated', outcome: 'ok', actor: jyhhActor, details: { conversion: 'al reiniciar' } });
    jyhhDeps.log('[claves] cifrado activado: la aplicación se reinicia para convertir los datos');
    setTimeout(() => jyhhDeps.relaunch(), 300);
    return { error: null, relaunching: true };
  });
  jyhhHandle(JYHH_KEYS_CHANNELS.activateCancel, (jyhhActor) => {
    jyhhKeys.cancelActivation();
    jyhhCtx.audit?.record({ action: 'keys.activationCancelled', outcome: 'cancelled', actor: jyhhActor });
    return { cancelled: true };
  });
}
