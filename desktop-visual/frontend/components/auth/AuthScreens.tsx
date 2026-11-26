// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Pantallas de autenticación (configuración inicial, inicio de sesión, recuperación, bloqueo y
// cambio de contraseña). Mismo sistema de diseño: barra de título de la ventana, paneles, campos y botones.
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Lock, LogIn, Minus, ShieldCheck, Square, X } from 'lucide-react';
import { desktopBridge } from '../../core/platform/desktopBridge';
import { PASSWORD_MIN_LENGTH, type AuthState } from '../../shared/auth';
import type { DbResult } from '../../shared/ipc';
import { creditoJYHH } from '../../shared/autor';

const INPUT = 'bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none w-full';
const LABEL = 'font-label text-[12px] font-semibold text-on-surface';
const PRIMARY = 'px-4 py-2 rounded bg-primary text-on-primary text-[13px] font-label font-semibold hover:bg-primary-hover disabled:opacity-60 inline-flex items-center justify-center gap-2';
const SECONDARY = 'px-4 py-2 rounded border border-outline text-on-surface text-[13px] font-label font-semibold hover:bg-surface-elevated inline-flex items-center justify-center gap-2';
const LINK = 'font-label text-[12px] font-semibold text-primary hover:underline';

/** Barra de título nativa (la ventana no tiene marco): mover, minimizar, maximizar y cerrar. */
export const AuthFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen flex flex-col bg-surface text-on-surface">
    <div className="h-9 bg-surface-subtle border-b border-outline flex items-center justify-between px-3 select-none shrink-0 [-webkit-app-region:drag]">
      <div className="flex items-center gap-2">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="4" fill="#F5C518" />
          <path d="M9 16.5V8.5L16 7V15" stroke="#151515" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="7.5" cy="16.5" r="2" fill="#151515" />
          <circle cx="14.5" cy="15" r="2" fill="#151515" />
        </svg>
        <span className="font-label text-[11px] font-semibold tracking-wide text-on-surface-muted">Puno MusicLab Desktop — v2.4.1</span>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Minimizar ventana" onClick={() => void desktopBridge.minimizeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]">
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button type="button" aria-label="Maximizar ventana" onClick={() => void desktopBridge.toggleMaximizeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]">
          <Square className="w-3 h-3" />
        </button>
        <button type="button" aria-label="Cerrar aplicación" onClick={() => void desktopBridge.closeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-error hover:text-on-error transition-colors [-webkit-app-region:no-drag]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
    <main className="flex-1 flex items-center justify-center p-6">{children}</main>
  </div>
);

const Brand: React.FC<{ subtitle: string }> = ({ subtitle }) => (
  <div className="flex items-center gap-3">
    <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center shrink-0">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 14V10M8 17V7M12 19V5M16 16V8M20 13V11" stroke="#151515" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
    <div className="flex flex-col">
      <span className="font-headline text-[16px] font-bold text-on-surface tracking-tight">PUNO MUSICLAB</span>
      <span className="font-label text-[12px] font-semibold text-on-surface-muted">{subtitle}</span>
      <span className="font-label text-[11px] text-on-surface-muted">{creditoJYHH()}</span>
    </div>
  </div>
);

export const AuthCard: React.FC<{ title: string; subtitle: string; children: React.ReactNode; icon?: React.ReactNode }> = ({ title, subtitle, children, icon }) => (
  <section className="w-full max-w-md bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5 shadow-xl">
    <Brand subtitle="Conservatorio Digital" />
    <header className="flex flex-col gap-1">
      <h1 className="font-headline text-[18px] font-bold text-on-surface flex items-center gap-2">
        {icon}
        {title}
      </h1>
      <p className="font-body text-[13px] text-on-surface-muted">{subtitle}</p>
    </header>
    {children}
  </section>
);

export const ErrorNote: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <p role="alert" className="font-body text-[12px] text-error bg-surface border border-error/60 rounded px-3 py-2">
      {message}
    </p>
  ) : null;

/** Etiqueta asociada al campo; la ayuda va FUERA de la etiqueta (aria-describedby), no en su nombre accesible. */
const Field: React.FC<{ label: string; children: React.ReactElement<{ id?: string; 'aria-describedby'?: string }>; hint?: string }> = ({ label, children, hint }) => {
  const id = React.useId();
  const hintId = `${id}-ayuda`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {React.cloneElement(children, { id, ...(hint ? { 'aria-describedby': hintId } : {}) })}
      {hint && (
        <span id={hintId} className="font-body text-[11px] text-on-surface-muted">
          {hint}
        </span>
      )}
    </div>
  );
};

const PASSWORD_HINT = `Mínimo ${PASSWORD_MIN_LENGTH} caracteres. Puedes usar una frase con espacios, fácil de recordar y difícil de adivinar.`;

function errorOf<T>(res: DbResult<T>): string | null {
  return res.ok ? null : res.error.message;
}

/** Códigos de recuperación: se muestran UNA vez. */
export const RecoveryCodesPanel: React.FC<{ codes: string[]; onDone: () => void; doneLabel?: string }> = ({ codes, onDone, doneLabel = 'Ya los guardé en un lugar seguro' }) => {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="font-body text-[13px] text-on-surface">
        Estos son tus <strong>códigos de recuperación</strong>. Cada uno sirve <strong>una sola vez</strong> para recuperar el acceso si olvidas tu contraseña. No se volverán a mostrar: anótalos y guárdalos fuera del equipo.
      </p>
      <ol className="grid grid-cols-2 gap-2 font-mono text-[13px] text-on-surface bg-surface border border-outline rounded p-3" aria-label="Códigos de recuperación">
        {codes.map((c) => (
          <li key={c} className="tracking-wide">
            {c}
          </li>
        ))}
      </ol>
      <label className="flex items-center gap-2 font-body text-[12px] text-on-surface">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        He guardado los códigos en un lugar seguro.
      </label>
      <button type="button" className={PRIMARY} disabled={!confirmed} onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  );
};

// ------------------------------------------------------------------ configuración inicial
export const SetupScreen: React.FC<{ emergency?: boolean; onDone: () => void }> = ({ emergency = false, onDone }) => {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await window.punoDesktop!.auth!.setup({ username, displayName, password });
    setBusy(false);
    if (!res.ok) setError(res.error.message);
    else setCodes(res.value.recoveryCodes);
  };

  return (
    <AuthFrame>
      <AuthCard
        icon={<ShieldCheck className="w-5 h-5 text-primary" />}
        title={emergency ? 'Recuperación administrativa' : 'Configuración inicial'}
        subtitle={
          emergency
            ? 'La base restaurada no tiene ningún Administrador utilizable. Crea un nuevo Administrador: las cuentas existentes se conservan y esta acción queda registrada en la auditoría.'
            : 'Crea la cuenta de Administrador de este equipo. No hay usuarios ni contraseñas predeterminados.'
        }
      >
        {codes ? (
          <RecoveryCodesPanel codes={codes} onDone={onDone} doneLabel="Entrar a Puno MusicLab" />
        ) : (
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <Field label="Nombre completo">
              <input className={INPUT} value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" required />
            </Field>
            <Field label="Usuario" hint="Letras, números, punto, guion o guion bajo (3 a 64).">
              <input className={INPUT} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            </Field>
            <Field label="Contraseña" hint={PASSWORD_HINT}>
              <input className={INPUT} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
            </Field>
            <Field label="Repite la contraseña">
              <input className={INPUT} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
            </Field>
            <ErrorNote message={error} />
            <button type="submit" className={PRIMARY} disabled={busy}>
              {busy ? 'Preparando la cuenta y los códigos…' : 'Crear Administrador'}
            </button>
          </form>
        )}
      </AuthCard>
    </AuthFrame>
  );
};

// ------------------------------------------------------------------ inicio de sesión y recuperación
export const LoginScreen: React.FC<{ state: AuthState; onDone: () => void; onEmergency?: () => void }> = ({ state, onDone, onEmergency }) => {
  const [mode, setMode] = useState<'login' | 'recover' | 'recovered'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonText =
    state.reason === 'credentials-changed'
      ? 'Las credenciales cambiaron. Inicia sesión de nuevo.'
      : state.reason === 'account-disabled'
        ? 'La sesión se cerró porque la cuenta ya no está disponible.'
        : state.reason === 'max-age'
          ? 'La sesión expiró por duración máxima. Inicia sesión de nuevo.'
          : null;

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await window.punoDesktop!.auth!.login({ username, password });
    setBusy(false);
    setPassword('');
    if (!res.ok) setError(res.error.message);
    else onDone();
  };

  const recover = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await window.punoDesktop!.auth!.recover({ username, code, newPassword });
    setBusy(false);
    setCode('');
    setNewPassword('');
    if (!res.ok) setError(res.error.message);
    else setMode('recovered');
  };

  return (
    <AuthFrame>
      {mode === 'login' || mode === 'recovered' ? (
        <AuthCard icon={<LogIn className="w-5 h-5 text-primary" />} title="Iniciar sesión" subtitle="Accede con tu usuario de Puno MusicLab. Funciona sin conexión a Internet.">
          <form className="flex flex-col gap-4" onSubmit={login}>
            {mode === 'recovered' && <p className="font-body text-[12px] text-on-surface bg-surface border border-primary rounded px-3 py-2">Contraseña restablecida. Ya puedes iniciar sesión.</p>}
            {state.adminRecoveryRequired && (
              <p className="font-body text-[12px] text-on-surface bg-surface border border-outline rounded px-3 py-2">
                Se restauró una copia de la base de datos y ningún Administrador puede entrar todavía. Usa un código de recuperación de Administrador.
              </p>
            )}
            <ErrorNote message={error ?? reasonText} />
            <Field label="Usuario">
              <input className={INPUT} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
            </Field>
            <Field label="Contraseña">
              <input className={INPUT} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </Field>
            <button type="submit" className={PRIMARY} disabled={busy}>
              {busy ? 'Verificando…' : 'Entrar'}
            </button>
            <button type="button" className={LINK} onClick={() => { setMode('recover'); setError(null); }}>
              ¿Olvidaste tu contraseña? Usar un código de recuperación
            </button>
            {onEmergency && (
              <button type="button" className={LINK} onClick={onEmergency}>
                Sin códigos válidos: recuperación administrativa (crear un nuevo Administrador)
              </button>
            )}
          </form>
        </AuthCard>
      ) : (
        <AuthCard icon={<KeyRound className="w-5 h-5 text-primary" />} title="Recuperar acceso" subtitle="Escribe tu usuario y uno de tus códigos de recuperación. Si no tienes códigos, pide al Administrador que restablezca tu contraseña.">
          <form className="flex flex-col gap-4" onSubmit={recover}>
            <ErrorNote message={error} />
            <Field label="Usuario">
              <input className={INPUT} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            </Field>
            <Field label="Código de recuperación" hint="Formato XXXX-XXXX-XXXX-XXXX-XXXX. Cada código sirve una sola vez.">
              <input className={`${INPUT} font-mono`} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required />
            </Field>
            <Field label="Nueva contraseña" hint={PASSWORD_HINT}>
              <input className={INPUT} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
            </Field>
            <button type="submit" className={PRIMARY} disabled={busy}>
              {busy ? 'Verificando…' : 'Restablecer contraseña'}
            </button>
            <button type="button" className={LINK} onClick={() => { setMode('login'); setError(null); }}>
              Volver a iniciar sesión
            </button>
          </form>
        </AuthCard>
      )}
    </AuthFrame>
  );
};

// ------------------------------------------------------------------ bloqueo
export const LockScreen: React.FC<{ state: AuthState; onDone: () => void }> = ({ state, onDone }) => {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const why =
    state.reason === 'os-lock'
      ? 'Se bloqueó porque se bloqueó Windows.'
      : state.reason === 'suspend'
        ? 'Se bloqueó porque el equipo entró en suspensión.'
        : state.reason === 'blur'
          ? `Se bloqueó tras ${state.idleMinutes} minutos fuera de la aplicación.`
          : `Se bloqueó tras ${state.idleMinutes} minutos de inactividad.`;

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await window.punoDesktop!.auth!.unlock({ password });
    setBusy(false);
    setPassword('');
    if (!res.ok) setError(res.error.message);
    else onDone();
  };

  return (
    <AuthFrame>
      <AuthCard icon={<Lock className="w-5 h-5 text-primary" />} title="Sesión bloqueada" subtitle={`${why} Tus cambios pendientes se conservaron.`}>
        <form className="flex flex-col gap-4" onSubmit={unlock}>
          <p className="font-label text-[13px] font-semibold text-on-surface">{state.user?.displayName}</p>
          <ErrorNote message={error} />
          <Field label="Contraseña">
            <input className={INPUT} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required autoFocus />
          </Field>
          <button type="submit" className={PRIMARY} disabled={busy}>
            {busy ? 'Verificando…' : 'Desbloquear'}
          </button>
          <button type="button" className={SECONDARY} onClick={() => void window.punoDesktop!.auth!.logout()}>
            Cambiar de usuario
          </button>
        </form>
      </AuthCard>
    </AuthFrame>
  );
};

// ------------------------------------------------------------------ cambio de contraseña
export const ChangePasswordForm: React.FC<{ onDone: () => void; onCancel?: () => void; required?: boolean }> = ({ onDone, onCancel, required = false }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await window.punoDesktop!.auth!.changePassword({ currentPassword: current, newPassword: next });
    setBusy(false);
    setCurrent('');
    if (!res.ok) setError(errorOf(res));
    else onDone();
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <ErrorNote message={error} />
      <Field label={required ? 'Contraseña temporal' : 'Contraseña actual'}>
        <input className={INPUT} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </Field>
      <Field label="Nueva contraseña" hint={PASSWORD_HINT}>
        <input className={INPUT} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
      </Field>
      <Field label="Repite la nueva contraseña">
        <input className={INPUT} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
      </Field>
      <div className="flex gap-2 justify-end">
        {onCancel && (
          <button type="button" className={SECONDARY} onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" className={PRIMARY} disabled={busy}>
          {busy ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </div>
    </form>
  );
};

export const ChangePasswordScreen: React.FC<{ state: AuthState; onDone: () => void }> = ({ state, onDone }) => (
  <AuthFrame>
    <AuthCard icon={<KeyRound className="w-5 h-5 text-primary" />} title="Cambia tu contraseña" subtitle={`${state.user?.displayName ?? ''}: el Administrador te asignó una contraseña temporal. Debes cambiarla antes de continuar.`}>
      <ChangePasswordForm required onDone={onDone} />
      <button type="button" className={LINK} onClick={() => void window.punoDesktop!.auth!.logout()}>
        Cerrar sesión
      </button>
    </AuthCard>
  </AuthFrame>
);

/** Ventana superpuesta con el mismo estilo de los modales existentes. */
export const AuthDialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-md bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="font-headline text-[16px] font-bold text-on-surface">{title}</h2>
        <button type="button" aria-label="Cerrar" onClick={onClose} className="w-7 h-7 rounded flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated">
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);

/** Ruta sin permiso: panel con los componentes existentes. */
export const AccessDenied: React.FC = () => (
  <section className="bg-surface-panel border border-outline rounded-lg p-8 flex flex-col items-center gap-3 text-center">
    <Lock className="w-8 h-8 text-primary" />
    <h1 className="font-headline text-[18px] font-bold text-on-surface">Sin acceso</h1>
    <p className="font-body text-[13px] text-on-surface-muted max-w-md">Tu cuenta no tiene permiso para usar este módulo. Si lo necesitas, pide al Administrador que revise tus permisos.</p>
  </section>
);

/** Modo navegador: SOLO desarrollo, sin seguridad, aislado de los datos institucionales. */
export const DevModeBanner: React.FC = () =>
  // Portal al body: la aplicación sigue montándose una sola vez dentro de #root
  createPortal(
  <div role="note" data-visual-change="etapa3-modo-desarrollo" className="fixed bottom-0 left-0 right-0 z-[60] bg-primary text-on-primary text-center font-label text-[11px] font-semibold py-0.5 pointer-events-none">
    Modo desarrollo (navegador): sin seguridad ni cuentas · solo datos de demostración · no usar con datos institucionales
  </div>,
  document.body
  );
