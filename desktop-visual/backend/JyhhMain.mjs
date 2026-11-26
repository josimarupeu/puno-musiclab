import { app, BrowserWindow, dialog, ipcMain, net, powerMonitor, protocol, safeStorage, session, webContents } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { jyhhCreateBackend } from '../dist-electron/backend.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JYHH_APP_SCHEME = 'app';
const JYHH_APP_HOST = 'puno-musiclab';
const JYHH_APP_ORIGIN = `${JYHH_APP_SCHEME}://${JYHH_APP_HOST}`;
const JYHH_DIST_DIR = path.resolve(__dirname, '../dist');

const jyhhForceProd = process.argv.includes('--prod');
const jyhhOfflineCheck = process.argv.includes('--offline-check');
const jyhhIsDev = !app.isPackaged && !jyhhForceProd;
const JYHH_DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
const JYHH_TRUSTED_ORIGIN = jyhhIsDev ? jyhhOriginOf(JYHH_DEV_URL) : JYHH_APP_ORIGIN;

const jyhhUsingIsolatedUserData = Boolean(process.env.PML_USER_DATA_DIR && (!app.isPackaged || jyhhOfflineCheck));
if (jyhhUsingIsolatedUserData) {
  app.setPath('userData', process.env.PML_USER_DATA_DIR);
}
const jyhhTestMode = jyhhUsingIsolatedUserData && !app.isPackaged;

let jyhhBackend = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: JYHH_APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
]);

function jyhhOriginOf(jyhhValue) {
  try {
    const jyhhU = new URL(jyhhValue);
    return `${jyhhU.protocol}//${jyhhU.host}`;
  } catch {
    return '';
  }
}

function jyhhIsTrustedUrl(jyhhValue) {
  return Boolean(jyhhValue) && jyhhOriginOf(jyhhValue) === JYHH_TRUSTED_ORIGIN;
}

const jyhhAppWindows = new Set();

function jyhhIsAppWebContents(jyhhContents) {
  for (const jyhhWin of jyhhAppWindows) {
    if (!jyhhWin.isDestroyed() && jyhhWin.webContents === jyhhContents) return true;
  }
  return false;
}

const JYHH_MIME_TYPES = {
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

const JYHH_CONTENT_SECURITY_POLICY = [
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

function jyhhJsonResponse(jyhhStatus, jyhhBody) {
  return new Response(JSON.stringify(jyhhBody), {
    status: jyhhStatus,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function jyhhHandleAppRequest(jyhhRequest) {
  const jyhhUrl = new URL(jyhhRequest.url);
  if (jyhhUrl.host !== JYHH_APP_HOST) return new Response('No encontrado', { status: 404 });

  let jyhhPathname;
  try {
    jyhhPathname = decodeURIComponent(jyhhUrl.pathname);
  } catch {
    return new Response('Solicitud inválida', { status: 400 });
  }

  if (jyhhPathname.startsWith('/api/')) {
    return jyhhJsonResponse(503, {
      error:
        'El Asistente IA todavía no está disponible en la versión de escritorio. Se habilitará en una etapa posterior; en el modo navegador sigue funcionando.',
    });
  }

  if (jyhhPathname === '/') jyhhPathname = '/index.html';
  let jyhhFilePath = path.resolve(JYHH_DIST_DIR, `.${jyhhPathname}`);

  if (jyhhFilePath !== JYHH_DIST_DIR && !jyhhFilePath.startsWith(JYHH_DIST_DIR + path.sep)) {
    return new Response('Prohibido', { status: 403 });
  }

  let jyhhStat = await fs.stat(jyhhFilePath).catch(() => null);
  if (!jyhhStat || jyhhStat.isDirectory()) {
    if (path.extname(jyhhPathname)) return new Response('No encontrado', { status: 404 });
    jyhhFilePath = path.join(JYHH_DIST_DIR, 'index.html');
    jyhhStat = await fs.stat(jyhhFilePath).catch(() => null);
    if (!jyhhStat) return new Response('Falta compilar la interfaz (npm run build).', { status: 500 });
  }

  const jyhhResponse = await net.fetch(pathToFileURL(jyhhFilePath).toString());
  const jyhhHeaders = new Headers(jyhhResponse.headers);
  const jyhhExt = path.extname(jyhhFilePath).toLowerCase();
  if (JYHH_MIME_TYPES[jyhhExt]) jyhhHeaders.set('content-type', JYHH_MIME_TYPES[jyhhExt]);
  jyhhHeaders.set('x-content-type-options', 'nosniff');
  if (jyhhExt === '.html') jyhhHeaders.set('content-security-policy', JYHH_CONTENT_SECURITY_POLICY);
  return new Response(jyhhResponse.body, { status: jyhhResponse.status, headers: jyhhHeaders });
}

let jyhhMicrophoneDecision = null;
let jyhhMicrophonePrompt = null;

async function jyhhAskMicrophonePermission(jyhhParent) {
  const jyhhOptions = {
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
  const jyhhResult = jyhhParent ? await dialog.showMessageBox(jyhhParent, jyhhOptions) : await dialog.showMessageBox(jyhhOptions);
  return jyhhResult.response === 0;
}

function jyhhConfigurePermissions(jyhhSes) {
  jyhhSes.setPermissionRequestHandler((jyhhWebContents, jyhhPermission, jyhhCallback, jyhhDetails) => {
    const jyhhRequestingUrl = jyhhDetails?.requestingUrl || jyhhWebContents.getURL();
    const jyhhTrusted = jyhhIsTrustedUrl(jyhhRequestingUrl) && jyhhIsAppWebContents(jyhhWebContents);
    const jyhhMediaTypes = jyhhDetails?.mediaTypes ?? [];
    const jyhhAudioOnly = jyhhMediaTypes.length > 0 && jyhhMediaTypes.every((jyhhT) => jyhhT === 'audio');

    if (jyhhPermission !== 'media' || !jyhhTrusted || !jyhhAudioOnly) {
      jyhhCallback(false);
      return;
    }
    if (!jyhhBackend?.canUseMicrophone(jyhhWebContents.id)) {
      jyhhCallback(false);
      return;
    }
    if (jyhhMicrophoneDecision) {
      jyhhCallback(jyhhMicrophoneDecision === 'granted');
      return;
    }
    if (!jyhhMicrophonePrompt) {
      jyhhMicrophonePrompt = jyhhAskMicrophonePermission(BrowserWindow.fromWebContents(jyhhWebContents))
        .then((jyhhGranted) => {
          jyhhMicrophoneDecision = jyhhGranted ? 'granted' : 'denied';
          return jyhhGranted;
        })
        .catch(() => false)
        .finally(() => {
          jyhhMicrophonePrompt = null;
        });
    }
    jyhhMicrophonePrompt.then(jyhhCallback);
  });

  jyhhSes.setPermissionCheckHandler((jyhhWebContents, jyhhPermission, jyhhRequestingOrigin, jyhhDetails) => {
    if (jyhhPermission !== 'media') return false;
    if (!jyhhIsTrustedUrl(jyhhRequestingOrigin) || (jyhhWebContents && !jyhhIsAppWebContents(jyhhWebContents))) return false;
    if (jyhhDetails?.mediaType && jyhhDetails.mediaType !== 'audio') return false;
    if (!jyhhWebContents || !jyhhBackend?.canUseMicrophone(jyhhWebContents.id)) return false;
    return jyhhMicrophoneDecision === 'granted';
  });

  jyhhSes.setDevicePermissionHandler(() => false);

  jyhhSes.on('will-download', (jyhhEvent, jyhhItem) => {
    jyhhEvent.preventDefault();
    console.warn(`[seguridad] descarga bloqueada: ${jyhhItem.getFilename()}`);
  });
}

async function jyhhResetWindow(jyhhWcId) {
  const jyhhContents = webContents.fromId(jyhhWcId);
  if (!jyhhContents || jyhhContents.isDestroyed()) return;
  jyhhMicrophoneDecision = null;
  try {
    await jyhhContents.executeJavaScript('try { sessionStorage.clear() } catch (e) {}', true);
  } catch {
  }
  try {
    await jyhhContents.session.clearCache();
    await jyhhContents.session.clearStorageData({ storages: ['cachestorage', 'serviceworkers', 'shadercache', 'indexdb', 'websql', 'filesystem', 'cookies'] });
  } catch (jyhhErr) {
    console.warn('[seguridad] limpieza parcial al cerrar sesión:', jyhhErr && jyhhErr.message);
  }
  if (!jyhhContents.isDestroyed()) jyhhContents.reloadIgnoringCache();
}

const jyhhWindowOps = {
  send(jyhhWcId, jyhhChannel, jyhhPayload) {
    const jyhhContents = webContents.fromId(jyhhWcId);
    if (jyhhContents && !jyhhContents.isDestroyed()) jyhhContents.send(jyhhChannel, jyhhPayload);
  },
  resetWindow: jyhhResetWindow,
};

async function jyhhSaveDialog(jyhhWcId, { defaultName: jyhhDefaultName, filters: jyhhFilters }) {
  const jyhhContents = webContents.fromId(jyhhWcId);
  const jyhhParent = jyhhContents ? BrowserWindow.fromWebContents(jyhhContents) : null;
  const jyhhOptions = { title: 'Guardar exportación', defaultPath: path.join(app.getPath('documents'), jyhhDefaultName), filters: jyhhFilters };
  const jyhhR = jyhhParent ? await dialog.showSaveDialog(jyhhParent, jyhhOptions) : await dialog.showSaveDialog(jyhhOptions);
  return jyhhR.canceled || !jyhhR.filePath ? null : jyhhR.filePath;
}

function jyhhConfigureOfflineCheck(jyhhSes) {
  const jyhhBlocked = [];
  globalThis.__pmlBlockedRequests = jyhhBlocked;
  jyhhSes.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (jyhhDetails, jyhhCallback) => {
      jyhhBlocked.push(jyhhDetails.url);
      console.warn(`[offline-check] petición bloqueada: ${jyhhDetails.url}`);
      jyhhCallback({ cancel: true });
    }
  );
  console.log('[offline-check] Toda petición http(s)/ws(s) será bloqueada y registrada.');
}

function jyhhCreateMainWindow() {
  const jyhhWin = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#151515',
    frame: false,
    title: 'Puno MusicLab Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'JyhhPreload.cjs'),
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

  jyhhAppWindows.add(jyhhWin);
  jyhhWin.on('closed', () => jyhhAppWindows.delete(jyhhWin));
  jyhhBackend?.attachWindow(jyhhWin);

  if (jyhhIsDev) {
    jyhhWin.loadURL(JYHH_DEV_URL);
  } else {
    jyhhWin.loadURL(`${JYHH_APP_ORIGIN}/index.html`);
  }
  return jyhhWin;
}

function jyhhSenderWindow(jyhhEvent) {
  const jyhhFrameUrl = jyhhEvent.senderFrame?.url ?? '';
  if (!jyhhIsTrustedUrl(jyhhFrameUrl) || !jyhhIsAppWebContents(jyhhEvent.sender)) return null;
  return BrowserWindow.fromWebContents(jyhhEvent.sender);
}

function jyhhRegisterIpcHandlers() {
  ipcMain.handle('window:minimize', (jyhhEvent) => jyhhSenderWindow(jyhhEvent)?.minimize());
  ipcMain.handle('window:toggle-maximize', (jyhhEvent) => {
    const jyhhWin = jyhhSenderWindow(jyhhEvent);
    if (!jyhhWin) return;
    if (jyhhWin.isMaximized()) jyhhWin.unmaximize();
    else jyhhWin.maximize();
  });
  ipcMain.handle('window:close', (jyhhEvent) => jyhhSenderWindow(jyhhEvent)?.close());

  ipcMain.handle('sqlite:status', (jyhhEvent) => {
    if (!jyhhSenderWindow(jyhhEvent)) throw new Error('Origen no autorizado');
    jyhhBackend?.requireSession(jyhhEvent);
    return {
      engine: jyhhBackend ? 'better-sqlite3-multiple-ciphers' : 'no-disponible',
      offlineCapable: true,
      userDataPath: app.getPath('userData'),
    };
  });
}

function jyhhSenderOrigin(jyhhEvent) {
  return jyhhOriginOf(jyhhEvent.senderFrame?.url ?? '') || null;
}

app.on('web-contents-created', (_event, jyhhContents) => {
  jyhhContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  jyhhContents.on('will-navigate', (jyhhEvent, jyhhUrl) => {
    if (!jyhhIsTrustedUrl(jyhhUrl)) jyhhEvent.preventDefault();
  });
  jyhhContents.on('will-redirect', (jyhhEvent, jyhhUrl) => {
    if (!jyhhIsTrustedUrl(jyhhUrl)) jyhhEvent.preventDefault();
  });
  jyhhContents.on('will-attach-webview', (jyhhEvent) => jyhhEvent.preventDefault());
});

const jyhhGotSingleInstanceLock = app.requestSingleInstanceLock();

if (!jyhhGotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [jyhhWin] = jyhhAppWindows;
    if (jyhhWin && !jyhhWin.isDestroyed()) {
      if (jyhhWin.isMinimized()) jyhhWin.restore();
      jyhhWin.focus();
    }
  });

  app.whenReady().then(async () => {
    const jyhhSes = session.defaultSession;
    protocol.handle(JYHH_APP_SCHEME, jyhhHandleAppRequest);
    jyhhConfigurePermissions(jyhhSes);
    if (jyhhOfflineCheck) jyhhConfigureOfflineCheck(jyhhSes);

    try {
      jyhhBackend = await jyhhCreateBackend({
        app,
        ipcMain,
        dialog,
        powerMonitor,
        isolated: jyhhUsingIsolatedUserData,
        testMode: jyhhTestMode,
        windowOps: jyhhWindowOps,
        saveDialog: jyhhSaveDialog,
        isTrustedSender: (jyhhEvent) => Boolean(jyhhSenderWindow(jyhhEvent)),
        senderOrigin: jyhhSenderOrigin,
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
    } catch (jyhhErr) {
      console.error('[db] error inesperado al iniciar la base de datos:', jyhhErr);
      if (!jyhhTestMode) {
        await dialog.showMessageBox({
          type: 'error',
          buttons: ['Salir'],
          title: 'Puno MusicLab',
          message: 'No se pudo iniciar la base de datos local.',
          detail: `${jyhhErr && jyhhErr.message ? jyhhErr.message : String(jyhhErr)}\n\nNo se modificó ningún dato.`,
          noLink: true,
        });
      }
      jyhhBackend = null;
    }
    if (!jyhhBackend) {
      app.quit();
      return;
    }

    jyhhRegisterIpcHandlers();
    jyhhCreateMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) jyhhCreateMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    jyhhBackend?.shutdown();
  });
}
