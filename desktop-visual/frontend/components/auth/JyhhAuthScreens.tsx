import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Lock, LogIn, Minus, ShieldCheck, Square, X } from 'lucide-react';
import { jyhhDesktopBridge } from '../../core/platform/JyhhDesktopBridge';
import { JYHH_PASSWORD_MIN_LENGTH, type JyhhAuthState } from '../../shared/JyhhAuth';
import type { JyhhDbResult } from '../../shared/JyhhIpc';
import { creditoJYHH } from '../../shared/JyhhAutor';

const JYHH_INPUT = 'bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none w-full';
const JYHH_LABEL = 'font-label text-[12px] font-semibold text-on-surface';
const JYHH_PRIMARY = 'px-4 py-2 rounded bg-primary text-on-primary text-[13px] font-label font-semibold hover:bg-primary-hover disabled:opacity-60 inline-flex items-center justify-center gap-2';
const JYHH_SECONDARY = 'px-4 py-2 rounded border border-outline text-on-surface text-[13px] font-label font-semibold hover:bg-surface-elevated inline-flex items-center justify-center gap-2';
const JYHH_LINK = 'font-label text-[12px] font-semibold text-primary hover:underline';

export const JyhhAuthFrame: React.FC<{ children: React.ReactNode }> = ({ children: jyhhChildren }) => (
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
        <button type="button" aria-label="Minimizar ventana" onClick={() => void jyhhDesktopBridge.minimizeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]">
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button type="button" aria-label="Maximizar ventana" onClick={() => void jyhhDesktopBridge.toggleMaximizeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]">
          <Square className="w-3 h-3" />
        </button>
        <button type="button" aria-label="Cerrar aplicación" onClick={() => void jyhhDesktopBridge.closeWindow()} className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-error hover:text-on-error transition-colors [-webkit-app-region:no-drag]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
    <main className="flex-1 flex items-center justify-center p-6">{jyhhChildren}</main>
  </div>
);

const JyhhBrand: React.FC<{ subtitle: string }> = ({ subtitle: jyhhSubtitle }) => (
  <div className="flex items-center gap-3">
    <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center shrink-0">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 14V10M8 17V7M12 19V5M16 16V8M20 13V11" stroke="#151515" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
    <div className="flex flex-col">
      <span className="font-headline text-[16px] font-bold text-on-surface tracking-tight">PUNO MUSICLAB</span>
      <span className="font-label text-[12px] font-semibold text-on-surface-muted">{jyhhSubtitle}</span>
      <span className="font-label text-[11px] text-on-surface-muted">{creditoJYHH()}</span>
    </div>
  </div>
);

export const JyhhAuthCard: React.FC<{ title: string; subtitle: string; children: React.ReactNode; icon?: React.ReactNode }> = ({ title: jyhhTitle, subtitle: jyhhSubtitle, children: jyhhChildren, icon: jyhhIcon }) => (
  <section className="w-full max-w-md bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5 shadow-xl">
    <JyhhBrand subtitle="Conservatorio Digital" />
    <header className="flex flex-col gap-1">
      <h1 className="font-headline text-[18px] font-bold text-on-surface flex items-center gap-2">
        {jyhhIcon}
        {jyhhTitle}
      </h1>
      <p className="font-body text-[13px] text-on-surface-muted">{jyhhSubtitle}</p>
    </header>
    {jyhhChildren}
  </section>
);

export const JyhhErrorNote: React.FC<{ message: string | null }> = ({ message: jyhhMessage }) =>
  jyhhMessage ? (
    <p role="alert" className="font-body text-[12px] text-error bg-surface border border-error/60 rounded px-3 py-2">
      {jyhhMessage}
    </p>
  ) : null;

const JyhhField: React.FC<{ label: string; children: React.ReactElement<{ id?: string; 'aria-describedby'?: string }>; hint?: string }> = ({ label: jyhhLabel, children: jyhhChildren, hint: jyhhHint }) => {
  const jyhhId = React.useId();
  const jyhhHintId = `${jyhhId}-ayuda`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={jyhhId} className={JYHH_LABEL}>
        {jyhhLabel}
      </label>
      {React.cloneElement(jyhhChildren, { id: jyhhId, ...(jyhhHint ? { 'aria-describedby': jyhhHintId } : {}) })}
      {jyhhHint && (
        <span id={jyhhHintId} className="font-body text-[11px] text-on-surface-muted">
          {jyhhHint}
        </span>
      )}
    </div>
  );
};

const JYHH_PASSWORD_HINT = `Mínimo ${JYHH_PASSWORD_MIN_LENGTH} caracteres. Puedes usar una frase con espacios, fácil de recordar y difícil de adivinar.`;

function jyhhErrorOf<T>(jyhhRes: JyhhDbResult<T>): string | null {
  return jyhhRes.ok ? null : jyhhRes.error.message;
}

export const JyhhRecoveryCodesPanel: React.FC<{ codes: string[]; onDone: () => void; doneLabel?: string }> = ({ codes: jyhhCodes, onDone: jyhhOnDone, doneLabel: jyhhDoneLabel = 'Ya los guardé en un lugar seguro' }) => {
  const [jyhhConfirmed, jyhhSetConfirmed] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="font-body text-[13px] text-on-surface">
        Estos son tus <strong>códigos de recuperación</strong>. Cada uno sirve <strong>una sola vez</strong> para recuperar el acceso si olvidas tu contraseña. No se volverán a mostrar: anótalos y guárdalos fuera del equipo.
      </p>
      <ol className="grid grid-cols-2 gap-2 font-mono text-[13px] text-on-surface bg-surface border border-outline rounded p-3" aria-label="Códigos de recuperación">
        {jyhhCodes.map((jyhhC) => (
          <li key={jyhhC} className="tracking-wide">
            {jyhhC}
          </li>
        ))}
      </ol>
      <label className="flex items-center gap-2 font-body text-[12px] text-on-surface">
        <input type="checkbox" checked={jyhhConfirmed} onChange={(jyhhE) => jyhhSetConfirmed(jyhhE.target.checked)} />
        He guardado los códigos en un lugar seguro.
      </label>
      <button type="button" className={JYHH_PRIMARY} disabled={!jyhhConfirmed} onClick={jyhhOnDone}>
        {jyhhDoneLabel}
      </button>
    </div>
  );
};

export const JyhhSetupScreen: React.FC<{ emergency?: boolean; onDone: () => void }> = ({ emergency: jyhhEmergency = false, onDone: jyhhOnDone }) => {
  const [jyhhUsername, jyhhSetUsername] = useState('');
  const [jyhhDisplayName, jyhhSetDisplayName] = useState('');
  const [jyhhPassword, jyhhSetPassword] = useState('');
  const [jyhhConfirm, jyhhSetConfirm] = useState('');
  const [jyhhBusy, jyhhSetBusy] = useState(false);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const [jyhhCodes, jyhhSetCodes] = useState<string[] | null>(null);

  const jyhhSubmit = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (jyhhPassword !== jyhhConfirm) {
      jyhhSetError('Las contraseñas no coinciden.');
      return;
    }
    jyhhSetBusy(true);
    jyhhSetError(null);
    const jyhhRes = await window.punoDesktop!.auth!.setup({ username: jyhhUsername, displayName: jyhhDisplayName, password: jyhhPassword });
    jyhhSetBusy(false);
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else jyhhSetCodes(jyhhRes.value.recoveryCodes);
  };

  return (
    <JyhhAuthFrame>
      <JyhhAuthCard
        icon={<ShieldCheck className="w-5 h-5 text-primary" />}
        title={jyhhEmergency ? 'Recuperación administrativa' : 'Configuración inicial'}
        subtitle={
          jyhhEmergency
            ? 'La base restaurada no tiene ningún Administrador utilizable. Crea un nuevo Administrador: las cuentas existentes se conservan y esta acción queda registrada en la auditoría.'
            : 'Crea la cuenta de Administrador de este equipo. No hay usuarios ni contraseñas predeterminados.'
        }
      >
        {jyhhCodes ? (
          <JyhhRecoveryCodesPanel codes={jyhhCodes} onDone={jyhhOnDone} doneLabel="Entrar a Puno MusicLab" />
        ) : (
          <form className="flex flex-col gap-4" onSubmit={jyhhSubmit}>
            <JyhhField label="Nombre completo">
              <input className={JYHH_INPUT} value={jyhhDisplayName} onChange={(jyhhE) => jyhhSetDisplayName(jyhhE.target.value)} autoComplete="name" required />
            </JyhhField>
            <JyhhField label="Usuario" hint="Letras, números, punto, guion o guion bajo (3 a 64).">
              <input className={JYHH_INPUT} value={jyhhUsername} onChange={(jyhhE) => jyhhSetUsername(jyhhE.target.value)} autoComplete="username" required />
            </JyhhField>
            <JyhhField label="Contraseña" hint={JYHH_PASSWORD_HINT}>
              <input className={JYHH_INPUT} type="password" value={jyhhPassword} onChange={(jyhhE) => jyhhSetPassword(jyhhE.target.value)} autoComplete="new-password" required />
            </JyhhField>
            <JyhhField label="Repite la contraseña">
              <input className={JYHH_INPUT} type="password" value={jyhhConfirm} onChange={(jyhhE) => jyhhSetConfirm(jyhhE.target.value)} autoComplete="new-password" required />
            </JyhhField>
            <JyhhErrorNote message={jyhhError} />
            <button type="submit" className={JYHH_PRIMARY} disabled={jyhhBusy}>
              {jyhhBusy ? 'Preparando la cuenta y los códigos…' : 'Crear Administrador'}
            </button>
          </form>
        )}
      </JyhhAuthCard>
    </JyhhAuthFrame>
  );
};

export const JyhhLoginScreen: React.FC<{ state: JyhhAuthState; onDone: () => void; onEmergency?: () => void }> = ({ state: jyhhState, onDone: jyhhOnDone, onEmergency: jyhhOnEmergency }) => {
  const [jyhhMode, jyhhSetMode] = useState<'login' | 'recover' | 'recovered'>('login');
  const [jyhhUsername, jyhhSetUsername] = useState('');
  const [jyhhPassword, jyhhSetPassword] = useState('');
  const [jyhhCode, jyhhSetCode] = useState('');
  const [jyhhNewPassword, jyhhSetNewPassword] = useState('');
  const [jyhhBusy, jyhhSetBusy] = useState(false);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const jyhhReasonText =
    jyhhState.reason === 'credentials-changed'
      ? 'Las credenciales cambiaron. Inicia sesión de nuevo.'
      : jyhhState.reason === 'account-disabled'
        ? 'La sesión se cerró porque la cuenta ya no está disponible.'
        : jyhhState.reason === 'max-age'
          ? 'La sesión expiró por duración máxima. Inicia sesión de nuevo.'
          : null;

  const jyhhLogin = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    jyhhSetBusy(true);
    jyhhSetError(null);
    const jyhhRes = await window.punoDesktop!.auth!.login({ username: jyhhUsername, password: jyhhPassword });
    jyhhSetBusy(false);
    jyhhSetPassword('');
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else jyhhOnDone();
  };

  const jyhhRecover = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    jyhhSetBusy(true);
    jyhhSetError(null);
    const jyhhRes = await window.punoDesktop!.auth!.recover({ username: jyhhUsername, code: jyhhCode, newPassword: jyhhNewPassword });
    jyhhSetBusy(false);
    jyhhSetCode('');
    jyhhSetNewPassword('');
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else jyhhSetMode('recovered');
  };

  return (
    <JyhhAuthFrame>
      {jyhhMode === 'login' || jyhhMode === 'recovered' ? (
        <JyhhAuthCard icon={<LogIn className="w-5 h-5 text-primary" />} title="Iniciar sesión" subtitle="Accede con tu usuario de Puno MusicLab. Funciona sin conexión a Internet.">
          <form className="flex flex-col gap-4" onSubmit={jyhhLogin}>
            {jyhhMode === 'recovered' && <p className="font-body text-[12px] text-on-surface bg-surface border border-primary rounded px-3 py-2">Contraseña restablecida. Ya puedes iniciar sesión.</p>}
            {jyhhState.adminRecoveryRequired && (
              <p className="font-body text-[12px] text-on-surface bg-surface border border-outline rounded px-3 py-2">
                Se restauró una copia de la base de datos y ningún Administrador puede entrar todavía. Usa un código de recuperación de Administrador.
              </p>
            )}
            <JyhhErrorNote message={jyhhError ?? jyhhReasonText} />
            <JyhhField label="Usuario">
              <input className={JYHH_INPUT} value={jyhhUsername} onChange={(jyhhE) => jyhhSetUsername(jyhhE.target.value)} autoComplete="username" required autoFocus />
            </JyhhField>
            <JyhhField label="Contraseña">
              <input className={JYHH_INPUT} type="password" value={jyhhPassword} onChange={(jyhhE) => jyhhSetPassword(jyhhE.target.value)} autoComplete="current-password" required />
            </JyhhField>
            <button type="submit" className={JYHH_PRIMARY} disabled={jyhhBusy}>
              {jyhhBusy ? 'Verificando…' : 'Entrar'}
            </button>
            <button type="button" className={JYHH_LINK} onClick={() => { jyhhSetMode('recover'); jyhhSetError(null); }}>
              ¿Olvidaste tu contraseña? Usar un código de recuperación
            </button>
            {jyhhOnEmergency && (
              <button type="button" className={JYHH_LINK} onClick={jyhhOnEmergency}>
                Sin códigos válidos: recuperación administrativa (crear un nuevo Administrador)
              </button>
            )}
          </form>
        </JyhhAuthCard>
      ) : (
        <JyhhAuthCard icon={<KeyRound className="w-5 h-5 text-primary" />} title="Recuperar acceso" subtitle="Escribe tu usuario y uno de tus códigos de recuperación. Si no tienes códigos, pide al Administrador que restablezca tu contraseña.">
          <form className="flex flex-col gap-4" onSubmit={jyhhRecover}>
            <JyhhErrorNote message={jyhhError} />
            <JyhhField label="Usuario">
              <input className={JYHH_INPUT} value={jyhhUsername} onChange={(jyhhE) => jyhhSetUsername(jyhhE.target.value)} autoComplete="username" required />
            </JyhhField>
            <JyhhField label="Código de recuperación" hint="Formato XXXX-XXXX-XXXX-XXXX-XXXX. Cada código sirve una sola vez.">
              <input className={`${JYHH_INPUT} font-mono`} value={jyhhCode} onChange={(jyhhE) => jyhhSetCode(jyhhE.target.value)} autoComplete="one-time-code" required />
            </JyhhField>
            <JyhhField label="Nueva contraseña" hint={JYHH_PASSWORD_HINT}>
              <input className={JYHH_INPUT} type="password" value={jyhhNewPassword} onChange={(jyhhE) => jyhhSetNewPassword(jyhhE.target.value)} autoComplete="new-password" required />
            </JyhhField>
            <button type="submit" className={JYHH_PRIMARY} disabled={jyhhBusy}>
              {jyhhBusy ? 'Verificando…' : 'Restablecer contraseña'}
            </button>
            <button type="button" className={JYHH_LINK} onClick={() => { jyhhSetMode('login'); jyhhSetError(null); }}>
              Volver a iniciar sesión
            </button>
          </form>
        </JyhhAuthCard>
      )}
    </JyhhAuthFrame>
  );
};

export const JyhhLockScreen: React.FC<{ state: JyhhAuthState; onDone: () => void }> = ({ state: jyhhState, onDone: jyhhOnDone }) => {
  const [jyhhPassword, jyhhSetPassword] = useState('');
  const [jyhhBusy, jyhhSetBusy] = useState(false);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const jyhhWhy =
    jyhhState.reason === 'os-lock'
      ? 'Se bloqueó porque se bloqueó Windows.'
      : jyhhState.reason === 'suspend'
        ? 'Se bloqueó porque el equipo entró en suspensión.'
        : jyhhState.reason === 'blur'
          ? `Se bloqueó tras ${jyhhState.idleMinutes} minutos fuera de la aplicación.`
          : `Se bloqueó tras ${jyhhState.idleMinutes} minutos de inactividad.`;

  const jyhhUnlock = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    jyhhSetBusy(true);
    jyhhSetError(null);
    const jyhhRes = await window.punoDesktop!.auth!.unlock({ password: jyhhPassword });
    jyhhSetBusy(false);
    jyhhSetPassword('');
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else jyhhOnDone();
  };

  return (
    <JyhhAuthFrame>
      <JyhhAuthCard icon={<Lock className="w-5 h-5 text-primary" />} title="Sesión bloqueada" subtitle={`${jyhhWhy} Tus cambios pendientes se conservaron.`}>
        <form className="flex flex-col gap-4" onSubmit={jyhhUnlock}>
          <p className="font-label text-[13px] font-semibold text-on-surface">{jyhhState.user?.displayName}</p>
          <JyhhErrorNote message={jyhhError} />
          <JyhhField label="Contraseña">
            <input className={JYHH_INPUT} type="password" value={jyhhPassword} onChange={(jyhhE) => jyhhSetPassword(jyhhE.target.value)} autoComplete="current-password" required autoFocus />
          </JyhhField>
          <button type="submit" className={JYHH_PRIMARY} disabled={jyhhBusy}>
            {jyhhBusy ? 'Verificando…' : 'Desbloquear'}
          </button>
          <button type="button" className={JYHH_SECONDARY} onClick={() => void window.punoDesktop!.auth!.logout()}>
            Cambiar de usuario
          </button>
        </form>
      </JyhhAuthCard>
    </JyhhAuthFrame>
  );
};

export const JyhhChangePasswordForm: React.FC<{ onDone: () => void; onCancel?: () => void; required?: boolean }> = ({ onDone: jyhhOnDone, onCancel: jyhhOnCancel, required: jyhhRequired = false }) => {
  const [jyhhCurrent, jyhhSetCurrent] = useState('');
  const [jyhhNext, jyhhSetNext] = useState('');
  const [jyhhConfirm, jyhhSetConfirm] = useState('');
  const [jyhhBusy, jyhhSetBusy] = useState(false);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const jyhhSubmit = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (jyhhNext !== jyhhConfirm) {
      jyhhSetError('Las contraseñas nuevas no coinciden.');
      return;
    }
    jyhhSetBusy(true);
    jyhhSetError(null);
    const jyhhRes = await window.punoDesktop!.auth!.changePassword({ currentPassword: jyhhCurrent, newPassword: jyhhNext });
    jyhhSetBusy(false);
    jyhhSetCurrent('');
    if (!jyhhRes.ok) jyhhSetError(jyhhErrorOf(jyhhRes));
    else jyhhOnDone();
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={jyhhSubmit}>
      <JyhhErrorNote message={jyhhError} />
      <JyhhField label={jyhhRequired ? 'Contraseña temporal' : 'Contraseña actual'}>
        <input className={JYHH_INPUT} type="password" value={jyhhCurrent} onChange={(jyhhE) => jyhhSetCurrent(jyhhE.target.value)} autoComplete="current-password" required />
      </JyhhField>
      <JyhhField label="Nueva contraseña" hint={JYHH_PASSWORD_HINT}>
        <input className={JYHH_INPUT} type="password" value={jyhhNext} onChange={(jyhhE) => jyhhSetNext(jyhhE.target.value)} autoComplete="new-password" required />
      </JyhhField>
      <JyhhField label="Repite la nueva contraseña">
        <input className={JYHH_INPUT} type="password" value={jyhhConfirm} onChange={(jyhhE) => jyhhSetConfirm(jyhhE.target.value)} autoComplete="new-password" required />
      </JyhhField>
      <div className="flex gap-2 justify-end">
        {jyhhOnCancel && (
          <button type="button" className={JYHH_SECONDARY} onClick={jyhhOnCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" className={JYHH_PRIMARY} disabled={jyhhBusy}>
          {jyhhBusy ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </div>
    </form>
  );
};

export const JyhhChangePasswordScreen: React.FC<{ state: JyhhAuthState; onDone: () => void }> = ({ state: jyhhState, onDone: jyhhOnDone }) => (
  <JyhhAuthFrame>
    <JyhhAuthCard icon={<KeyRound className="w-5 h-5 text-primary" />} title="Cambia tu contraseña" subtitle={`${jyhhState.user?.displayName ?? ''}: el Administrador te asignó una contraseña temporal. Debes cambiarla antes de continuar.`}>
      <JyhhChangePasswordForm required onDone={jyhhOnDone} />
      <button type="button" className={JYHH_LINK} onClick={() => void window.punoDesktop!.auth!.logout()}>
        Cerrar sesión
      </button>
    </JyhhAuthCard>
  </JyhhAuthFrame>
);

export const JyhhAuthDialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title: jyhhTitle, onClose: jyhhOnClose, children: jyhhChildren }) => (
  <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label={jyhhTitle}>
    <div className="w-full max-w-md bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="font-headline text-[16px] font-bold text-on-surface">{jyhhTitle}</h2>
        <button type="button" aria-label="Cerrar" onClick={jyhhOnClose} className="w-7 h-7 rounded flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated">
          <X className="w-4 h-4" />
        </button>
      </div>
      {jyhhChildren}
    </div>
  </div>
);

export const JyhhAccessDenied: React.FC = () => (
  <section className="bg-surface-panel border border-outline rounded-lg p-8 flex flex-col items-center gap-3 text-center">
    <Lock className="w-8 h-8 text-primary" />
    <h1 className="font-headline text-[18px] font-bold text-on-surface">Sin acceso</h1>
    <p className="font-body text-[13px] text-on-surface-muted max-w-md">Tu cuenta no tiene permiso para usar este módulo. Si lo necesitas, pide al Administrador que revise tus permisos.</p>
  </section>
);

export const JyhhDevModeBanner: React.FC = () =>
  createPortal(
  <div role="note" data-visual-change="etapa3-modo-desarrollo" className="fixed bottom-0 left-0 right-0 z-[60] bg-primary text-on-primary text-center font-label text-[11px] font-semibold py-0.5 pointer-events-none">
    Modo desarrollo (navegador): sin seguridad ni cuentas · solo datos de demostración · no usar con datos institucionales
  </div>,
  document.body
  );
