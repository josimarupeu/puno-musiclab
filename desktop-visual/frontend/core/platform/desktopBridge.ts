// Puno MusicLab · Autor: JYHH · 2026
import type { DesktopDbApi } from '../../shared/ipc';
import type { DesktopAdminApi, DesktopAuthApi, DesktopExportApi } from '../../shared/auth';

export interface ElectronDesktopApi {
  isElectron: boolean;
  platform: string;
  windowControls: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<void>;
    close: () => Promise<void>;
  };
  sqlite: {
    getStatus: () => Promise<{
      engine: string;
      offlineCapable: boolean;
      userDataPath: string;
    }>;
  };
  /** Base de datos SQLite local (etapa 1). Ausente en el modo navegador. */
  db?: DesktopDbApi;
  /** Etapa 3: autenticación, administración y exportaciones (solo Electron). */
  auth?: DesktopAuthApi;
  admin?: DesktopAdminApi;
  export?: DesktopExportApi;
}

declare global {
  interface Window {
    punoDesktop?: ElectronDesktopApi;
  }
}

export const desktopBridge = {
  isElectronRuntime(): boolean {
    return typeof window !== 'undefined' && Boolean(window.punoDesktop?.isElectron);
  },

  getRuntimeLabel(): string {
    return this.isElectronRuntime() ? 'Electron Desktop · SQLite Local' : 'Modo Web Local · Offline';
  },

  async minimizeWindow(): Promise<boolean> {
    if (window.punoDesktop?.windowControls) {
      await window.punoDesktop.windowControls.minimize();
      return true;
    }
    return false;
  },

  async toggleMaximizeWindow(): Promise<boolean> {
    if (window.punoDesktop?.windowControls) {
      await window.punoDesktop.windowControls.toggleMaximize();
      return true;
    }
    return false;
  },

  async closeWindow(): Promise<boolean> {
    if (window.punoDesktop?.windowControls) {
      await window.punoDesktop.windowControls.close();
      return true;
    }
    return false;
  },
};
