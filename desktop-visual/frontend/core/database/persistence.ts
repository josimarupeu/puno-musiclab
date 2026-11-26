// Puno MusicLab · Autor: JYHH · 2026
// Selección del almacenamiento al arrancar el renderer.
// - Navegador (sin Electron): localStorage, exactamente como antes.
// - Electron: SQLite en el proceso principal. El valor anterior de localStorage se LEE (nunca se
//   escribe ni se borra) antes del bootstrap, para que main pueda importarlo una sola vez.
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

/** Debe completarse ANTES de montar React (main.tsx). */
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
