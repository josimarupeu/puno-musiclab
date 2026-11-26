import { JYHH_LEGACY_STORAGE_KEY, type JyhhBootstrapResponse, type JyhhDesktopDbApi, type JyhhPersistedSnapshot } from '../../shared/JyhhIpc';
import { JyhhSqlitePersistenceAdapter } from './JyhhSqliteRepository';

export type JyhhPersistenceState =
  | { mode: 'localStorage' }
  | {
      mode: 'sqlite';
      api: JyhhDesktopDbApi;
      adapter: JyhhSqlitePersistenceAdapter;
      initialSnapshot: JyhhPersistedSnapshot;
      bootstrap: Omit<JyhhBootstrapResponse, 'snapshot'>;
    };

let jyhhState: JyhhPersistenceState = { mode: 'localStorage' };

export function jyhhGetPersistence(): JyhhPersistenceState {
  return jyhhState;
}

function jyhhReadLegacyRaw(): string | null {
  try {
    return window.localStorage.getItem(JYHH_LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function jyhhInitPersistence(): Promise<JyhhPersistenceState> {
  const jyhhApi = typeof window !== 'undefined' ? window.punoDesktop?.db : undefined;
  if (!jyhhApi) {
    jyhhState = { mode: 'localStorage' };
    return jyhhState;
  }
  const jyhhLegacyRaw = jyhhReadLegacyRaw();
  const jyhhRes = await jyhhApi.bootstrap({ legacyRaw: jyhhLegacyRaw });
  if (!jyhhRes.ok) throw new Error(`No se pudo abrir la base de datos local: ${jyhhRes.error.message}`);
  const { snapshot: jyhhSnapshot, ...jyhhBootstrapInfo } = jyhhRes.value;
  const jyhhAdapter = new JyhhSqlitePersistenceAdapter(jyhhApi, jyhhRes.value.sessionId, jyhhSnapshot);
  jyhhApi.setFlushHandler(() => jyhhAdapter.flushForClose());
  jyhhState = { mode: 'sqlite', api: jyhhApi, adapter: jyhhAdapter, initialSnapshot: jyhhSnapshot, bootstrap: jyhhBootstrapInfo };
  return jyhhState;
}
