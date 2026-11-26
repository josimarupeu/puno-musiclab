// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Sesión en la interfaz (solo descripción pública: nombre, rol y permisos).
// can() es COMODIDAD de interfaz (ocultar lo que no se puede usar); la autoridad es el proceso principal.
// Modo navegador (solo desarrollo, sin seguridad): todo habilitado, como antes de la etapa 3.
import React, { createContext, useContext } from 'react';
import type { SessionUser } from '../../shared/auth';
import type { PermissionKey } from '../../shared/permissions';

export interface SessionContextValue {
  mode: 'electron' | 'browser';
  user: SessionUser | null;
  can: (permission: PermissionKey) => boolean;
  logout: () => Promise<void>;
  openChangePassword: () => void;
  openRecoveryCodes: () => void;
}

const BROWSER_SESSION: SessionContextValue = {
  mode: 'browser',
  user: null,
  can: () => true,
  logout: async () => undefined,
  openChangePassword: () => undefined,
  openRecoveryCodes: () => undefined,
};

const SessionContext = createContext<SessionContextValue>(BROWSER_SESSION);

export const SessionProvider: React.FC<{ value: SessionContextValue; children: React.ReactNode }> = ({ value, children }) => (
  <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
);

export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}

export function useCan(): (permission: PermissionKey) => boolean {
  return useContext(SessionContext).can;
}

export function makeElectronSession(
  user: SessionUser,
  actions: Pick<SessionContextValue, 'logout' | 'openChangePassword' | 'openRecoveryCodes'>
): SessionContextValue {
  const set = new Set(user.permissions);
  return { mode: 'electron', user, can: (p) => set.has(p), ...actions };
}
