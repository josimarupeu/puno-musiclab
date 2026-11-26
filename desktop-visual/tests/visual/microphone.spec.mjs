// Puno MusicLab · Autor: JYHH · 2026
// Micrófono y seguridad del renderer en modo producción (app://).
// El diálogo nativo se sustituye SOLO dentro de la prueba para simular la respuesta del usuario.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function launch({ offline = true } = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pml-mic-'));
  const env = { ...process.env, PML_USER_DATA_DIR: userData };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  const args = offline ? [ROOT, '--prod', '--offline-check'] : [ROOT, '--prod'];
  const app = await electron.launch({ args, env });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.locator('aside').waitFor();
  return { app, page };
}

/** Sustituye dialog.showMessageBox: response 0 = Permitir, 1 = Rechazar. */
async function stubDialog(app, response) {
  await app.evaluate(({ dialog }, response) => {
    globalThis.__pmlDialogCalls = [];
    dialog.showMessageBox = async (...args) => {
      globalThis.__pmlDialogCalls.push(args.length > 1 ? args[1] : args[0]);
      return { response, checkboxChecked: false };
    };
  }, response);
}

const dialogCalls = (app) => app.evaluate(() => globalThis.__pmlDialogCalls ?? []);

const getUserMedia = (page, constraints) =>
  page.evaluate(
    (c) =>
      navigator.mediaDevices.getUserMedia(c).then(
        (stream) => {
          stream.getTracks().forEach((t) => t.stop());
          return 'concedido';
        },
        (err) => err.name
      ),
    constraints
  );

test('Rechazar: se deniega el micrófono y la decisión se respeta en la sesión', async () => {
  const { app, page } = await launch();
  await stubDialog(app, 1);
  expect(await getUserMedia(page, { audio: true })).toBe('NotAllowedError');
  const calls = await dialogCalls(app);
  expect(calls).toHaveLength(1);
  expect(calls[0].message).toBe('Puno MusicLab solicita acceso al micrófono');
  expect(calls[0].buttons).toEqual(['Permitir', 'Rechazar']);
  expect(calls[0].defaultId).toBe(1);
  // Segunda solicitud: no vuelve a preguntar y sigue denegado
  expect(await getUserMedia(page, { audio: true })).toBe('NotAllowedError');
  expect(await dialogCalls(app)).toHaveLength(1);
  await app.close();
});

test('Rechazar desde la interfaz: la vista de Grabación muestra su aviso existente', async () => {
  const { app, page } = await launch();
  await stubDialog(app, 1);
  await page.locator('aside').getByRole('button', { name: 'Aula de Música' }).click();
  await page.getByRole('navigation', { name: 'Herramientas del aula' }).getByRole('button', { name: 'Grabación' }).click();
  await page.getByRole('button', { name: 'Comenzar grabación' }).click();
  await expect(page.getByRole('status')).toContainText('Micrófono no detectado');
  expect(await dialogCalls(app)).toHaveLength(1);
  await app.close();
});

test('Permitir: se concede el micrófono sin volver a preguntar en la sesión', async () => {
  const { app, page } = await launch();
  await stubDialog(app, 0);
  const first = await getUserMedia(page, { audio: true });
  // Sin micrófono físico Chromium responde NotFoundError: el permiso se concedió igualmente
  expect(['concedido', 'NotFoundError', 'NotReadableError']).toContain(first);
  test.info().annotations.push({ type: 'resultado', description: `getUserMedia con permiso: ${first}` });
  expect(await dialogCalls(app)).toHaveLength(1);
  const second = await getUserMedia(page, { audio: true });
  expect(second).not.toBe('NotAllowedError');
  expect(await dialogCalls(app)).toHaveLength(1);
  await app.close();
});

test('Cámara: siempre denegada y sin preguntar', async () => {
  const { app, page } = await launch();
  await stubDialog(app, 0);
  expect(await getUserMedia(page, { video: true })).toBe('NotAllowedError');
  expect(await getUserMedia(page, { audio: true, video: true })).toBe('NotAllowedError');
  expect(await dialogCalls(app)).toHaveLength(0);
  await app.close();
});

test('Origen externo: se deniega sin preguntar aunque el usuario hubiera permitido', async () => {
  const { app } = await launch({ offline: false });
  await stubDialog(app, 0);
  // Ventana no creada por la app, con un origen distinto de app://puno-musiclab
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    await w.loadURL('http://localhost:3000/');
  });
  const external = app.windows().find((p) => p.url().startsWith('http://localhost:3000'));
  expect(external, 'ventana externa abierta').toBeTruthy();
  expect(await getUserMedia(external, { audio: true })).toBe('NotAllowedError');
  expect(await dialogCalls(app)).toHaveLength(0);
  await app.close();
});

test('Seguridad del renderer: sin Node.js, API mínima, CSP, navegación y rutas protegidas', async () => {
  const { app, page } = await launch();

  const globals = await page.evaluate(() => ({
    require: typeof globalThis.require,
    process: typeof globalThis.process,
    module: typeof globalThis.module,
    buffer: typeof globalThis.Buffer,
    bridge: Object.keys(window.punoDesktop ?? {}).sort(),
    dbApi: Object.keys(window.punoDesktop?.db ?? {}).sort(),
    authApi: Object.keys(window.punoDesktop?.auth ?? {}).sort(),
    adminApi: Object.keys(window.punoDesktop?.admin ?? {}).sort(),
    exportApi: Object.keys(window.punoDesktop?.export ?? {}).sort(),
    origin: location.origin,
  }));
  expect(globals).toEqual({
    require: 'undefined',
    process: 'undefined',
    module: 'undefined',
    buffer: 'undefined',
    // Etapa 1: se añade la API fija de base de datos (sin SQL ni rutas de archivos)
    // Etapa 3: API fija de autenticación, administración y exportación (sin secretos, rutas ni SQL)
    bridge: ['admin', 'auth', 'db', 'export', 'isElectron', 'platform', 'sqlite', 'windowControls'],
    dbApi: ['applyChanges', 'bootstrap', 'command', 'journal', 'resetDemo', 'setFlushHandler', 'status', 'validateRestore'],
    authApi: ['changePassword', 'login', 'logout', 'onEvent', 'park', 'recover', 'setLockHandler', 'setup', 'state', 'unlock'],
    adminApi: ['createUser', 'getRoles', 'getSecurity', 'heldOperations', 'listAudit', 'listUsers', 'regenerateRecoveryCodes', 'resetPassword', 'setPermission', 'setSecurity', 'setUserStatus', 'unlockUser', 'updateUser', 'verifyAudit'],
    exportApi: ['save'],
    origin: 'app://puno-musiclab',
  });

  const prefs = await app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return {
      nodeIntegration: p.nodeIntegration,
      contextIsolation: p.contextIsolation,
      sandbox: p.sandbox,
      webSecurity: p.webSecurity,
      webviewTag: p.webviewTag,
    };
  });
  expect(prefs).toEqual({ nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false });

  const http = await page.evaluate(async () => {
    const index = await fetch('/index.html');
    const api = await fetch('/api/ai/chat', { method: 'POST', body: '{}' });
    const traversal = await fetch('/..%2F..%2Fpackage.json');
    const missing = await fetch('/no-existe.js');
    return {
      csp: index.headers.get('content-security-policy'),
      api: api.status,
      apiError: (await api.json()).error,
      traversal: traversal.status,
      missing: missing.status,
    };
  });
  expect(http.csp).toContain("default-src 'self'");
  expect(http.csp).toContain("connect-src 'self'");
  expect(http.api).toBe(503);
  expect(http.apiError).toContain('Asistente IA');
  expect(http.traversal).toBe(403);
  expect(http.missing).toBe(404);

  // Navegación externa bloqueada
  await page.evaluate(() => { window.location.href = 'https://example.com/'; });
  await page.waitForTimeout(1000);
  expect(page.url().startsWith('app://puno-musiclab/')).toBe(true);
  // window.open denegado
  expect(await page.evaluate(() => window.open('https://example.com/') === null)).toBe(true);
  expect(app.windows()).toHaveLength(1);

  await app.close();
});
