import { jyhhDesktopBridge } from '../platform/JyhhDesktopBridge';

export const JYHH_LOCAL_STORAGE_KEY = 'puno_musiclab_state_v1';

export interface JyhhLocalStorageDiagnostics {
  engine: 'sqlite-ipc' | 'browser-local-storage';
  offlineReady: boolean;
  storageKey: string;
}

export interface JyhhLocalDatabaseRepository<TSnapshot> {
  loadSnapshot(): TSnapshot | null;
  saveSnapshot(snapshot: TSnapshot): void;
  clearSnapshot(): void;
  getDiagnostics(): JyhhLocalStorageDiagnostics;
}

export function jyhhCreateLocalRepository<TSnapshot>(
  jyhhStorageKey = JYHH_LOCAL_STORAGE_KEY
): JyhhLocalDatabaseRepository<TSnapshot> {
  return {
    loadSnapshot(): TSnapshot | null {
      try {
        const jyhhRaw = localStorage.getItem(jyhhStorageKey);
        if (!jyhhRaw) return null;
        return JSON.parse(jyhhRaw) as TSnapshot;
      } catch {
        return null;
      }
    },

    saveSnapshot(jyhhSnapshot: TSnapshot): void {
      try {
        localStorage.setItem(jyhhStorageKey, JSON.stringify(jyhhSnapshot));
      } catch {
      }
    },

    clearSnapshot(): void {
      try {
        localStorage.removeItem(jyhhStorageKey);
      } catch {
      }
    },

    getDiagnostics(): JyhhLocalStorageDiagnostics {
      return {
        engine: jyhhDesktopBridge.isElectronRuntime() ? 'sqlite-ipc' : 'browser-local-storage',
        offlineReady: true,
        storageKey: jyhhStorageKey,
      };
    },
  };
}
