import React, { useCallback, useEffect, useState } from 'react';
import type { JyhhAuthState } from '../../shared/JyhhAuth';
import { jyhhGetPersistence, jyhhInitPersistence } from '../../core/database/JyhhPersistence';
import { JyhhSessionProvider, jyhhMakeElectronSession } from '../../core/auth/JyhhSession';
import { JyhhAuthDialog, JyhhChangePasswordForm, JyhhChangePasswordScreen, JyhhLockScreen, JyhhLoginScreen, JyhhRecoveryCodesPanel, JyhhSetupScreen, JyhhAuthFrame, JyhhAuthCard, JyhhErrorNote } from './JyhhAuthScreens';

type JyhhPhase = 'loading' | 'error' | JyhhAuthState['phase'] | 'ready';

export const JyhhAuthGate: React.FC<{ children: React.ReactNode }> = ({ children: jyhhChildren }) => {
  const jyhhAuth = window.punoDesktop!.auth!;
  const [jyhhState, jyhhSetState] = useState<JyhhAuthState | null>(null);
  const [jyhhPhase, jyhhSetPhase] = useState<JyhhPhase>('loading');
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const [jyhhDialog, jyhhSetDialog] = useState<'password' | 'codes' | null>(null);
  const [jyhhCodes, jyhhSetCodes] = useState<string[] | null>(null);
  const [jyhhCodesPassword, jyhhSetCodesPassword] = useState('');
  const [jyhhCodesError, jyhhSetCodesError] = useState<string | null>(null);
  const [jyhhEmergency, jyhhSetEmergency] = useState(false);

  const jyhhRefresh = useCallback(async () => {
    const jyhhRes = await jyhhAuth.state();
    if (!jyhhRes.ok) {
      jyhhSetError(jyhhRes.error.message);
      jyhhSetPhase('error');
      return;
    }
    jyhhSetState(jyhhRes.value);
    if (jyhhRes.value.phase !== 'active') {
      jyhhSetPhase(jyhhRes.value.phase);
      return;
    }
    try {
      await jyhhInitPersistence(); // db:bootstrap: datos proyectados para esta cuenta
      jyhhSetPhase('ready');
    } catch (jyhhErr) {
      jyhhSetError((jyhhErr as Error).message);
      jyhhSetPhase('error');
    }
  }, [jyhhAuth]);

  useEffect(() => {
    jyhhAuth.setLockHandler(async () => {
      const jyhhP = jyhhGetPersistence();
      return jyhhP.mode === 'sqlite' ? jyhhP.adapter.parkEntries() : [];
    });
    jyhhAuth.onEvent((jyhhEvent) => {
      if (jyhhEvent.type === 'changed') {
        const jyhhP = jyhhGetPersistence();
        const jyhhFlush = jyhhP.mode === 'sqlite' ? jyhhP.adapter.flushForClose() : Promise.resolve();
        void jyhhFlush.finally(() => window.location.reload());
      }
      if (jyhhEvent.type === 'locked' || jyhhEvent.type === 'ended') {
        if (jyhhEvent.state) jyhhSetState(jyhhEvent.state);
      }
    });
    void jyhhRefresh();
    return () => {
      jyhhAuth.onEvent(null);
      jyhhAuth.setLockHandler(null);
    };
  }, [jyhhAuth, jyhhRefresh]);

  const jyhhLogout = useCallback(async () => {
    const jyhhP = jyhhGetPersistence();
    if (jyhhP.mode === 'sqlite') await jyhhP.adapter.flushForClose().catch(() => undefined);
    await jyhhAuth.logout(); // el proceso principal limpia y recarga la ventana
  }, [jyhhAuth]);

  if (jyhhPhase === 'loading') return <JyhhAuthFrame><span className="font-body text-[13px] text-on-surface-muted">Cargando…</span></JyhhAuthFrame>;
  if (jyhhPhase === 'error')
    return (
      <JyhhAuthFrame>
        <JyhhAuthCard title="No se pudo continuar" subtitle="El proceso principal informó un problema.">
          <JyhhErrorNote message={jyhhError} />
        </JyhhAuthCard>
      </JyhhAuthFrame>
    );
  if (jyhhPhase === 'needsSetup') return <JyhhSetupScreen onDone={() => void jyhhRefresh()} />;
  if (jyhhPhase === 'loggedOut' && jyhhEmergency) return <JyhhSetupScreen emergency onDone={() => { jyhhSetEmergency(false); void jyhhRefresh(); }} />;
  if (jyhhPhase === 'loggedOut') return <JyhhLoginScreen state={jyhhState!} onDone={() => void jyhhRefresh()} onEmergency={jyhhState?.adminRecoveryRequired ? () => jyhhSetEmergency(true) : undefined} />;
  if (jyhhPhase === 'locked') return <JyhhLockScreen state={jyhhState!} onDone={() => void jyhhRefresh()} />;
  if (jyhhPhase === 'restricted') return <JyhhChangePasswordScreen state={jyhhState!} onDone={() => void jyhhRefresh()} />;

  const jyhhSession = jyhhMakeElectronSession(jyhhState!.user!, {
    logout: jyhhLogout,
    openChangePassword: () => jyhhSetDialog('password'),
    openRecoveryCodes: () => {
      jyhhSetCodes(null);
      jyhhSetCodesPassword('');
      jyhhSetCodesError(null);
      jyhhSetDialog('codes');
    },
  });

  return (
    <JyhhSessionProvider value={jyhhSession}>
      {jyhhChildren}
      {jyhhDialog === 'password' && (
        <JyhhAuthDialog title="Cambiar contraseña" onClose={() => jyhhSetDialog(null)}>
          <JyhhChangePasswordForm onCancel={() => jyhhSetDialog(null)} onDone={() => jyhhSetDialog(null)} />
        </JyhhAuthDialog>
      )}
      {jyhhDialog === 'codes' && (
        <JyhhAuthDialog title="Códigos de recuperación" onClose={() => jyhhSetDialog(null)}>
          {jyhhCodes ? (
            <JyhhRecoveryCodesPanel codes={jyhhCodes} onDone={() => jyhhSetDialog(null)} />
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (jyhhE) => {
                jyhhE.preventDefault();
                const jyhhRes = await window.punoDesktop!.admin!.regenerateRecoveryCodes({ currentPassword: jyhhCodesPassword });
                jyhhSetCodesPassword('');
                if (!jyhhRes.ok) jyhhSetCodesError(jyhhRes.error.message);
                else jyhhSetCodes(jyhhRes.value.recoveryCodes);
              }}
            >
              <p className="font-body text-[13px] text-on-surface-muted">Se generarán 10 códigos nuevos y los anteriores dejarán de servir.</p>
              <JyhhErrorNote message={jyhhCodesError} />
              <input type="password" aria-label="Contraseña actual" placeholder="Contraseña actual" className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none" value={jyhhCodesPassword} onChange={(jyhhE) => jyhhSetCodesPassword(jyhhE.target.value)} required />
              <button type="submit" className="px-4 py-2 rounded bg-primary text-on-primary text-[13px] font-label font-semibold hover:bg-primary-hover">
                Generar códigos nuevos
              </button>
            </form>
          )}
        </JyhhAuthDialog>
      )}
    </JyhhSessionProvider>
  );
};
