import React, { createContext, useContext } from 'react';
import type { JyhhSessionUser } from '../../shared/JyhhAuth';
import type { JyhhPermissionKey } from '../../shared/JyhhPermissions';

export interface JyhhSessionContextValue {
  mode: 'electron' | 'browser';
  user: JyhhSessionUser | null;
  can: (permission: JyhhPermissionKey) => boolean;
  logout: () => Promise<void>;
  openChangePassword: () => void;
  openRecoveryCodes: () => void;
}

const JYHH_BROWSER_SESSION: JyhhSessionContextValue = {
  mode: 'browser',
  user: null,
  can: () => true,
  logout: async () => undefined,
  openChangePassword: () => undefined,
  openRecoveryCodes: () => undefined,
};

const JyhhSessionContext = createContext<JyhhSessionContextValue>(JYHH_BROWSER_SESSION);

export const JyhhSessionProvider: React.FC<{ value: JyhhSessionContextValue; children: React.ReactNode }> = ({ value: jyhhValue, children: jyhhChildren }) => (
  <JyhhSessionContext.Provider value={jyhhValue}>{jyhhChildren}</JyhhSessionContext.Provider>
);

export function jyhhUseSession(): JyhhSessionContextValue {
  return useContext(JyhhSessionContext);
}

export function jyhhUseCan(): (permission: JyhhPermissionKey) => boolean {
  return useContext(JyhhSessionContext).can;
}

export function jyhhMakeElectronSession(
  jyhhUser: JyhhSessionUser,
  jyhhActions: Pick<JyhhSessionContextValue, 'logout' | 'openChangePassword' | 'openRecoveryCodes'>
): JyhhSessionContextValue {
  const jyhhSet = new Set(jyhhUser.permissions);
  return { mode: 'electron', user: jyhhUser, can: (jyhhP) => jyhhSet.has(jyhhP), ...jyhhActions };
}
