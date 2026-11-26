import { app, BrowserWindow, dialog, ipcMain, net, powerMonitor, protocol, safeStorage, session, webContents } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createBackend } from '../dist-electron/backend.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_SCHEME = 'app';
const APP_HOST = 'puno-musiclab';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const DIST_DIR = path.resolve(__dirname, '../dist');

const forceProd = process.argv.includes('--prod');
const offlineCheck = process.argv.includes('--offline-check');
const isDev = !app.isPackaged && !forceProd;
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
const TRUSTED_ORIGIN = isDev ? originOf(DEV_URL) : APP_ORIGIN;

const usingIsolatedUserData = Boolean(process.env.PML_USER_DATA_DIR && (!app.isPackaged || offlineCheck));
if (usingIsolatedUserData) {
  app.setPath('userData', process.env.PML_USER_DATA_DIR);
}
const testMode = usingIsolatedUserData && !app.isPackaged;

let backend = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
]);

function originOf(value) {
  try {
    const u = new URL(value);
    return `${u.protocol}//${u.host}`;
  } catch {
    return '';
  }
}

function isTrustedUrl(value) {
  return Boolean(value) && originOf(value) === TRUSTED_ORIGIN;
}

const appWindows = new Set();

function isAppWebContents(contents) {
  for (const win of appWindows) {
    if (!win.isDestroyed() && win.webContents === contents) return true;
  }
  return false;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function handleAppRequest(request) {
  const url = new URL(request.url);
  if (url.host !== APP_HOST) return new Response('No encontrado', { status: 404 });

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response('Solicitud inválida', { status: 400 });
  }

  if (pathname.startsWith('/api/')) {
    return jsonResponse(503, {
      error:
        'El Asistente IA todavía no está disponible en la versión de escritorio. Se habilitará en una etapa posterior; en el modo navegador sigue funcionando.',
    });
  }

  if (pathname === '/') pathname = '/index.html';
  let filePath = path.resolve(DIST_DIR, `.${pathname}`);

  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    return new Response('Prohibido', { status: 403 });
  }

  let stat = await fs.stat(filePath).catch(() => null);
  if (!stat || stat.isDirectory()) {
    if (path.extname(pathname)) return new Response('No encontrado', { status: 404 });
    filePath = path.join(DIST_DIR, 'index.html');
    stat = await fs.stat(filePath).catch(() => null);
    if (!stat) return new Response('Falta compilar la interfaz (npm run build).', { status: 500 });
  }

  const response = await net.fetch(pathToFileURL(filePath).toString());
  const headers = new Headers(response.headers);
  const ext = path.extname(filePath).toLowerCase();
  if (MIME_TYPES[ext]) headers.set('content-type', MIME_TYPES[ext]);
  headers.set('x-content-type-options', 'nosniff');
  if (ext === '.html') headers.set('content-security-policy', CONTENT_SECURITY_POLICY);
  return new Response(response.body, { status: response.status, headers });
}

let microphoneDecision = null;
let microphonePrompt = null;

async function askMicrophonePermission(parent) {
  const options = {
    type: 'question',
    buttons: ['Permitir', 'Rechazar'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: 'Permiso de micrófono',
    message: 'Puno MusicLab solicita acceso al micrófono',
    detail:
      'Se usará únicamente para grabar tus prácticas en el Aula de Música. Tu decisión se recordará hasta que cierres la aplicación.',
  };
  const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
  return result.response === 0;
}

function configurePermissions(ses) {
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || webContents.getURL();
    const trusted = isTrustedUrl(requestingUrl) && isAppWebContents(webContents);
    const mediaTypes = details?.mediaTypes ?? [];
    const audioOnly = mediaTypes.length > 0 && mediaTypes.every((t) => t === 'audio');

    if (permission !== 'media' || !trusted || !audioOnly) {
      callback(false);
      return;
    }
    if (!backend?.canUseMicrophone(webContents.id)) {
      callback(false);
      return;
    }
    if (microphoneDecision) {
      callback(microphoneDecision === 'granted');
      return;
    }
    if (!microphonePrompt) {
      microphonePrompt = askMicrophonePermission(BrowserWindow.fromWebContents(webContents))
        .then((granted) => {
          microphoneDecision = granted ? 'granted' : 'denied';
          return granted;
        })
        .catch(() => false)
        .finally(() => {
          microphonePrompt = null;
        });
    }
    microphonePrompt.then(callback);
  });

  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (permission !== 'media') return false;
    if (!isTrustedUrl(requestingOrigin) || (webContents && !isAppWebContents(webContents))) return false;
    if (details?.mediaType && details.mediaType !== 'audio') return false;
    if (!webContents || !backend?.canUseMicrophone(webContents.id)) return false;
    return microphoneDecision === 'granted';
  });

  ses.setDevicePermissionHandler(() => false);

  ses.on('will-download', (event, item) => {
    event.preventDefault();
    console.warn(`[seguridad] descarga bloqueada: ${item.getFilename()}`);
  });
}

async function resetWindow(wcId) {
  const contents = webContents.fromId(wcId);
  if (!contents || contents.isDestroyed()) return;
  microphoneDecision = null;
  try {
    await contents.executeJavaScript('try { sessionStorage.clear() } catch (e) {}', true);
  } catch {
  }
  try {
    await contents.session.clearCache();
    await contents.session.clearStorageData({ storages: ['cachestorage', 'serviceworkers', 'shadercache', 'indexdb', 'websql', 'filesystem', 'cookies'] });
  } catch (err) {
    console.warn('[seguridad] limpieza parcial al cerrar sesión:', err && err.message);
  }
  if (!contents.isDestroyed()) contents.reloadIgnoringCache();
}

const windowOps = {
  send(wcId, channel, payload) {
    const contents = webContents.fromId(wcId);
    if (contents && !contents.isDestroyed()) contents.send(channel, payload);
  },
  resetWindow,
};

async function saveDialog(wcId, { defaultName, filters }) {
  const contents = webContents.fromId(wcId);
  const parent = contents ? BrowserWindow.fromWebContents(contents) : null;
  const options = { title: 'Guardar exportación', defaultPath: path.join(app.getPath('documents'), defaultName), filters };
  const r = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  return r.canceled || !r.filePath ? null : r.filePath;
}

function configureOfflineCheck(ses) {
  const blocked = [];
  globalThis.__pmlBlockedRequests = blocked;
  ses.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, callback) => {
      blocked.push(details.url);
      console.warn(`[offline-check] petición bloqueada: ${details.url}`);
      callback({ cancel: true });
    }
  );
  console.log('[offline-check] Toda petición http(s)/ws(s) será bloqueada y registrada.');
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#151515',
    frame: false,
    title: 'Puno MusicLab Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });

  appWindows.add(win);
  win.on('closed', () => appWindows.delete(win));
  backend?.attachWindow(win);

  if (isDev) {
    win.loadURL(DEV_URL);
  } else {
    win.loadURL(`${APP_ORIGIN}/index.html`);
  }
  return win;
}

function senderWindow(event) {
  const frameUrl = event.senderFrame?.url ?? '';
  if (!isTrustedUrl(frameUrl) || !isAppWebContents(event.sender)) return null;
  return BrowserWindow.fromWebContents(event.sender);
}

function registerIpcHandlers() {
  ipcMain.handle('window:minimize', (event) => senderWindow(event)?.minimize());
  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = senderWindow(event);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.handle('window:close', (event) => senderWindow(event)?.close());

  ipcMain.handle('sqlite:status', (event) => {
    if (!senderWindow(event)) throw new Error('Origen no autorizado');
    backend?.requireSession(event);
    return {
      engine: backend ? 'better-sqlite3-multiple-ciphers' : 'no-disponible',
      offlineCapable: true,
      userDataPath: app.getPath('userData'),
    };
  });
}

function senderOrigin(event) {
  return originOf(event.senderFrame?.url ?? '') || null;
}

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault();
  });
  contents.on('will-redirect', (event, url) => {
    if (!isTrustedUrl(url)) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = appWindows;
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    const ses = session.defaultSession;
    protocol.handle(APP_SCHEME, handleAppRequest);
    configurePermissions(ses);
    if (offlineCheck) configureOfflineCheck(ses);

    try {
      backend = await createBackend({
        app,
        ipcMain,
        dialog,
        powerMonitor,
        isolated: usingIsolatedUserData,
        testMode,
        windowOps,
        saveDialog,
        isTrustedSender: (event) => Boolean(senderWindow(event)),
        senderOrigin,
        safeStorage,
        requestKeyRecovery: async () => {
          await dialog.showMessageBox({
            type: 'error',
            buttons: ['Salir'],
            noLink: true,
            title: 'Cifrado de datos',
            message: 'Este equipo no puede abrir los datos cifrados automáticamente.',
            detail: 'La recuperación con clave aún no está disponible en esta versión. No se modificó ningún dato.',
          });
          return false;
        },
        relaunch: () => {
          app.relaunch();
          app.exit(0);
        },
      });
    } catch (err) {
      console.error('[db] error inesperado al iniciar la base de datos:', err);
      if (!testMode) {
        await dialog.showMessageBox({
          type: 'error',
          buttons: ['Salir'],
          title: 'Puno MusicLab',
          message: 'No se pudo iniciar la base de datos local.',
          detail: `${err && err.message ? err.message : String(err)}\n\nNo se modificó ningún dato.`,
          noLink: true,
        });
      }
      backend = null;
    }
    if (!backend) {
      app.quit();
      return;
    }

    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    backend?.shutdown();
  });
}
