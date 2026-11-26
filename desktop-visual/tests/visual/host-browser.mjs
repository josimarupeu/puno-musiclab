// Puno MusicLab · Autor: JYHH · 2026
// Ventana de prueba SIN preload: equivale al modo navegador (sin window.punoDesktop).
// Solo se usa en las pruebas visuales; no forma parte de la aplicación.
import { app, BrowserWindow } from 'electron';

if (process.env.PML_USER_DATA_DIR) {
  app.setPath('userData', process.env.PML_USER_DATA_DIR);
}

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    frame: false,
    backgroundColor: '#151515',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // PML_BROWSER_QUERY (solo pruebas): p. ej. "?pmlTest=1" para habilitar los ganchos de prueba del store
  win.loadURL((process.env.PML_DEV_URL || 'http://localhost:3000') + (process.env.PML_BROWSER_QUERY || ''));
});

app.on('window-all-closed', () => app.quit());
