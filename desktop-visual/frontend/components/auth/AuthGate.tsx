// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Puerta de autenticación (solo Electron).
// - Sin sesión activa NO se piden datos (db:bootstrap exige sesión en el proceso principal).
// - Con sesión activa: se cargan los datos ya filtrados para esa cuenta y se monta la aplicación.
// - Bloqueo: el preload entrega lo pendiente (parkEntries) al proceso principal, que recarga la ventana.
// - Cambio de permisos: se guarda lo pendiente y se recarga para recibir la nueva proyección.
import React, { useCallback, useEffect, useState } from 'react';
import type { AuthState } from '../../shared/auth';
import { getPersistence, initPersistence } from '../../core/database/persistence';
import { SessionProvider, makeElectronSession } from '../../core/auth/session';
import { AuthDialog, ChangePasswordForm, ChangePasswordScreen, LockScreen, LoginScreen, RecoveryCodesPanel, SetupScreen, AuthFrame, AuthCard, ErrorNote } from './AuthScreens';

type Phase = 'loading' | 'error' | AuthState['phase'] | 'ready';

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = window.punoDesktop!.auth!;
  const [state, setState] = useState<AuthState | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'password' | 'codes' | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [codesPassword, setCodesPassword] = useState('');
  const [codesError, setCodesError] = useState<string | null>(null);
  const [emergency, setEmergency] = useState(false);

  const refresh = useCallback(async () => {
    const res = await auth.state();
    if (!res.ok) {
      setError(res.error.message);
      setPhase('error');
      return;
    }
    setState(res.value);
    if (res.value.phase !== 'active') {
      setPhase(res.value.phase);
      return;
    }
    try {
      await initPersistence(); // db:bootstrap: datos proyectados para esta cuenta
      setPhase('ready');
    } catch (err) {
      setError((err as Error).message);
      setPhase('error');
    }
  }, [auth]);

  useEffect(() => {
    // Al bloquearse: entregar lo pendiente para el diario (una sola vez; luego el proceso principal recarga)
    auth.setLockHandler(async () => {
      const p = getPersistence();
      return p.mode === 'sqlite' ? p.adapter.parkEntries() : [];
    });
    auth.onEvent((event) => {
      if (event.type === 'changed') {
        // Nuevos permisos: guardar lo pendiente y recargar para recibir los datos que corresponden
        const p = getPersistence();
        const flush = p.mode === 'sqlite' ? p.adapter.flushForClose() : Promise.resolve();
        void flush.finally(() => window.location.reload());
      }
      if (event.type === 'locked' || event.type === 'ended') {
        if (event.state) setState(event.state);
      }
    });
    void refresh();
    return () => {
      auth.onEvent(null);
      auth.setLockHandler(null);
    };
  }, [auth, refresh]);

  const logout = useCallback(async () => {
    const p = getPersistence();
    if (p.mode === 'sqlite') await p.adapter.flushForClose().catch(() => undefined);
    await auth.logout(); // el proceso principal limpia y recarga la ventana
  }, [auth]);

  if (phase === 'loading') return <AuthFrame><span className="font-body text-[13px] text-on-surface-muted">Cargando…</span></AuthFrame>;
  if (phase === 'error')
    return (
      <AuthFrame>
        <AuthCard title="No se pudo continuar" subtitle="El proceso principal informó un problema.">
          <ErrorNote message={error} />
        </AuthCard>
      </AuthFrame>
    );
  if (phase === 'needsSetup') return <SetupScreen onDone={() => void refresh()} />;
  if (phase === 'loggedOut' && emergency) return <SetupScreen emergency onDone={() => { setEmergency(false); void refresh(); }} />;
  if (phase === 'loggedOut') return <LoginScreen state={state!} onDone={() => void refresh()} onEmergency={state?.adminRecoveryRequired ? () => setEmergency(true) : undefined} />;
  if (phase === 'locked') return <LockScreen state={state!} onDone={() => void refresh()} />;
  if (phase === 'restricted') return <ChangePasswordScreen state={state!} onDone={() => void refresh()} />;

  const session = makeElectronSession(state!.user!, {
    logout,
    openChangePassword: () => setDialog('password'),
    openRecoveryCodes: () => {
      setCodes(null);
      setCodesPassword('');
      setCodesError(null);
      setDialog('codes');
    },
  });

  return (
    <SessionProvider value={session}>
      {children}
      {dialog === 'password' && (
        <AuthDialog title="Cambiar contraseña" onClose={() => setDialog(null)}>
          <ChangePasswordForm onCancel={() => setDialog(null)} onDone={() => setDialog(null)} />
        </AuthDialog>
      )}
      {dialog === 'codes' && (
        <AuthDialog title="Códigos de recuperación" onClose={() => setDialog(null)}>
          {codes ? (
            <RecoveryCodesPanel codes={codes} onDone={() => setDialog(null)} />
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await window.punoDesktop!.admin!.regenerateRecoveryCodes({ currentPassword: codesPassword });
                setCodesPassword('');
                if (!res.ok) setCodesError(res.error.message);
                else setCodes(res.value.recoveryCodes);
              }}
            >
              <p className="font-body text-[13px] text-on-surface-muted">Se generarán 10 códigos nuevos y los anteriores dejarán de servir.</p>
              <ErrorNote message={codesError} />
              <input type="password" aria-label="Contraseña actual" placeholder="Contraseña actual" className="bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none" value={codesPassword} onChange={(e) => setCodesPassword(e.target.value)} required />
              <button type="submit" className="px-4 py-2 rounded bg-primary text-on-primary text-[13px] font-label font-semibold hover:bg-primary-hover">
                Generar códigos nuevos
              </button>
            </form>
          )}
        </AuthDialog>
      )}
    </SessionProvider>
  );
};
