import { LEGACY_STORAGE_KEY, type BootstrapResponse, type DesktopDbApi, type PersistedSnapshot } from '../../shared/ipc';
import { SqlitePersistenceAdapter } from './sqliteRepository';

export type PersistenceState =
  | { mode: 'localStorage' }
  | {
      mode: 'sqlite';
      api: DesktopDbApi;
      adapter: SqlitePersistenceAdapter;
      initialSnapshot: PersistedSnapshot;
      bootstrap: Omit<BootstrapResponse, 'snapshot'>;
    };

let state: PersistenceState = { mode: 'localStorage' };

export function getPersistence(): PersistenceState {
  return state;
}

function readLegacyRaw(): string | null {
  try {
    return window.localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function initPersistence(): Promise<PersistenceState> {
  const api = typeof window !== 'undefined' ? window.punoDesktop?.db : undefined;
  if (!api) {
    state = { mode: 'localStorage' };
    return state;
  }
  const legacyRaw = readLegacyRaw();
  const res = await api.bootstrap({ legacyRaw });
  if (!res.ok) throw new Error(`No se pudo abrir la base de datos local: ${res.error.message}`);
  const { snapshot, ...bootstrapInfo } = res.value;
  const adapter = new SqlitePersistenceAdapter(api, res.value.sessionId, snapshot);
  api.setFlushHandler(() => adapter.flushForClose());
  state = { mode: 'sqlite', api, adapter, initialSnapshot: snapshot, bootstrap: bootstrapInfo };
  return state;
}
