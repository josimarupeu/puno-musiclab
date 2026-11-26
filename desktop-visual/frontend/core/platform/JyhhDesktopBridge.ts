import type { JyhhDesktopDbApi } from '../../shared/JyhhIpc';
import type { JyhhDesktopAdminApi, JyhhDesktopAuthApi, JyhhDesktopExportApi } from '../../shared/JyhhAuth';

export interface JyhhElectronDesktopApi {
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
  db?: JyhhDesktopDbApi;
  auth?: JyhhDesktopAuthApi;
  admin?: JyhhDesktopAdminApi;
  export?: JyhhDesktopExportApi;
}

declare global {
  interface Window {
    punoDesktop?: JyhhElectronDesktopApi;
  }
}

export const jyhhDesktopBridge = {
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
