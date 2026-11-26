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
