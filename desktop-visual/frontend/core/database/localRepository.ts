import { desktopBridge } from '../platform/desktopBridge';

export const LOCAL_STORAGE_KEY = 'puno_musiclab_state_v1';

export interface LocalStorageDiagnostics {
  engine: 'sqlite-ipc' | 'browser-local-storage';
  offlineReady: boolean;
  storageKey: string;
}

export interface LocalDatabaseRepository<TSnapshot> {
  loadSnapshot(): TSnapshot | null;
  saveSnapshot(snapshot: TSnapshot): void;
  clearSnapshot(): void;
  getDiagnostics(): LocalStorageDiagnostics;
}

export function createLocalRepository<TSnapshot>(
  storageKey = LOCAL_STORAGE_KEY
): LocalDatabaseRepository<TSnapshot> {
  return {
    loadSnapshot(): TSnapshot | null {
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return null;
        return JSON.parse(raw) as TSnapshot;
      } catch {
        return null;
      }
    },

    saveSnapshot(snapshot: TSnapshot): void {
      try {
        localStorage.setItem(storageKey, JSON.stringify(snapshot));
      } catch {
      }
    },

    clearSnapshot(): void {
      try {
        localStorage.removeItem(storageKey);
      } catch {
      }
    },

    getDiagnostics(): LocalStorageDiagnostics {
      return {
        engine: desktopBridge.isElectronRuntime() ? 'sqlite-ipc' : 'browser-local-storage',
        offlineReady: true,
        storageKey,
      };
    },
  };
}
