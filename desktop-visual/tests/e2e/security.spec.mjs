// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Flujos reales de seguridad en Electron (sin empaquetar, carpetas TEMPORALES, sin red):
// configuración inicial, inicio de sesión, roles, acceso directo por IPC, cambio de usuario con operaciones
// pendientes, bloqueo (inactividad, Windows, foco), micrófono bloqueado y funcionamiento sin conexión.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3-multiple-ciphers');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const TEST_PW = 'clave de prueba aislada 2026';
const launched = [];
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const dbFileOf = (ud) => path.join(ud, 'data', 'puno-musiclab.sqlite');

function readDb(ud, fn) {
  const db = new Database(dbFileOf(ud), { readonly: true, fileMustExist: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

async function launch(userData, extra = {}) {
  const env = { ...process.env, PML_USER_DATA_DIR: userData, ...extra };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [ROOT, '--prod', '--offline-check'], env });
  launched.push(app);
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  return { app, page };
}

async function login(page, username, password = TEST_PW) {
  await page.getByLabel('Usuario').fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
}

async function logout(page) {
  await page.locator('[data-visual-change="etapa3-cuenta-de-sesion"] > button').click();
  await page.getByRole('button', { name: /Cerrar sesión/ }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
}

const nav = (page, label) => page.locator('aside').getByRole('button', { name: label }).first().click();

test.setTimeout(180_000);

test.afterEach(async () => {
  while (launched.length) {
    const app = launched.pop();
    const closed = await Promise.race([app.close().then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 10_000))]);
    if (!closed) {
      try {
        process.kill(app.process().pid, 'SIGKILL');
      } catch {
        /* ignorar */
      }
    }
  }
});

test('configuración inicial real: sin cuentas predeterminadas, códigos una vez, cierre e inicio de sesión (mensaje genérico)', async () => {
  const ud = tmp('pml-sec-setup-');
  const { app, page } = await launch(ud, { PML_TEST_ACCOUNTS: '0', PML_TEST_SESSION: 'none' });
  await expect(page.getByRole('heading', { name: 'Configuración inicial' })).toBeVisible();
  await page.getByLabel('Nombre completo').fill('Directora de Prueba');
  await page.getByLabel('Usuario').fill('directora');
  await page.getByLabel('Contraseña', { exact: true }).fill('corta');
  await page.getByLabel('Repite la contraseña').fill('corta');
  await page.getByRole('button', { name: 'Crear Administrador' }).click();
  await expect(page.getByRole('alert')).toContainText('al menos 15 caracteres');
  await page.getByLabel('Contraseña', { exact: true }).fill('una frase larga para la directora');
  await page.getByLabel('Repite la contraseña').fill('una frase larga para la directora');
  await page.getByRole('button', { name: 'Crear Administrador' }).click();
  const codes = page.getByRole('list', { name: 'Códigos de recuperación' }).getByRole('listitem');
  await expect(codes).toHaveCount(10, { timeout: 60_000 });
  const firstCode = (await codes.first().textContent()).trim();
  await expect(page.getByRole('button', { name: 'Entrar a Puno MusicLab' })).toBeDisabled();
  await page.getByLabel('He guardado los códigos en un lugar seguro.').check();
  await page.getByRole('button', { name: 'Entrar a Puno MusicLab' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  await expect(page.getByText('Rol activo: Administrador')).toBeVisible();
  await logout(page);
  await page.getByLabel('Usuario').fill('directora');
  await page.getByLabel('Contraseña', { exact: true }).fill('no es la contraseña correcta');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Usuario o contraseña incorrectos.');
  await page.waitForTimeout(1100);
  await login(page, 'directora', 'una frase larga para la directora');
  readDb(ud, (db) => {
    expect(db.prepare('select count(*) n from users').get().n).toBe(1);
    const codesRows = db.prepare('select code_hash from recovery_codes').all();
    expect(codesRows.length).toBe(10);
    expect(codesRows.some((r) => r.code_hash.includes(firstCode))).toBe(false);
    expect(db.prepare("select count(*) n from audit_log where action = 'auth.login' and outcome = 'denied'").get().n).toBe(1);
  });
  expect(await app.evaluate(() => globalThis.__pmlBlockedRequests ?? [])).toEqual([]);
});

test('estudiante: navegación y controles según permisos; IPC directo, administración y exportaciones rechazados y auditados', async () => {
  const ud = tmp('pml-sec-student-');
  const { page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  await login(page, 'estudiante.prueba');
  const side = page.locator('aside');
  await expect(side.getByRole('button', { name: 'Instrumentos' })).toBeVisible();
  await expect(side.getByRole('button', { name: 'Estudiantes' })).toHaveCount(0);
  await expect(side.getByRole('button', { name: 'Administración' })).toHaveCount(0);
  await nav(page, 'Instrumentos');
  await expect(page.getByRole('button', { name: 'Registrar instrumento' })).toHaveCount(0);
  const probe = await page.evaluate(async () => {
    const d = window.punoDesktop;
    const boot = await d.db.bootstrap({ legacyRaw: null });
    const snap = boot.value.snapshot;
    const inst = snap.instruments[0];
    const cmd = await d.db.command({ sessionId: boot.value.sessionId, seq: 1, commandId: 'ataque-directo-ipc-1', command: { type: 'instruments.update', payload: { instrument: { ...inst, name: 'X' } } } });
    const batch = await d.db.applyChanges({ sessionId: boot.value.sessionId, seq: 2, upserts: { courses: [snap.courses[0]] } });
    const role = await d.db.applyChanges({ sessionId: boot.value.sessionId, seq: 3, upserts: {}, settings: { activeRole: 'docente' } });
    const users = await d.admin.listUsers();
    const perm = await d.admin.setPermission({ role: 'estudiante', permission: 'users.manage', granted: true });
    const exp = await d.export.save({ kind: 'institutional' });
    const reset = await d.db.resetDemo();
    return {
      students: snap.students.map((s) => [s.id, s.dni]),
      otherSubs: snap.submissions.filter((s) => s.studentId !== 'est-1').length,
      recordings: snap.recordings.length,
      activities: snap.activities.length,
      codes: [cmd, batch, role, users, perm, exp, reset].map((r) => (r.ok ? 'ok' : r.error.code)),
    };
  });
  expect(probe.students).toEqual([['est-1', 'Restringido']]);
  expect(probe.otherSubs).toBe(0);
  expect(probe.recordings).toBe(0);
  expect(probe.activities).toBe(0);
  expect(probe.codes).toEqual(['FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN']);
  readDb(ud, (db) => {
    expect(db.prepare("select name from instruments where name = 'X'").all()).toEqual([]);
    expect(db.prepare("select count(*) n from audit_log where outcome = 'denied'").get().n).toBeGreaterThanOrEqual(6);
  });
});

test('cambio de usuario con operaciones pendientes: no se ejecutan con la sesión de otro; se aplican al volver su autor', async () => {
  const ud = tmp('pml-sec-switch-');
  const { app, page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  await login(page, 'admin.prueba');
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  const before = readDb(ud, (db) => db.prepare('select count(*) n from instruments where archived = 1').get().n);
  await nav(page, 'Instrumentos');
  await page.getByRole('button', { name: 'Ver detalles' }).first().click();
  await page.getByRole('button', { name: 'Archivar' }).first().click();
  await expect(page.getByRole('status')).toContainText(/no se pudieron guardar|diario/i);
  await logout(page); // la ventana se limpia y recarga: nada del Administrador queda en memoria
  const journalOwners = () => JSON.parse(fs.readFileSync(path.join(ud, 'journal', 'pending-operations.json'), 'utf8')).entries.map((e) => e.actorUserId);
  expect(journalOwners().length).toBeGreaterThan(0);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0;
  });
  await page.waitForTimeout(1100);
  await login(page, 'docente.prueba');
  await page.waitForTimeout(1500);
  expect(readDb(ud, (db) => db.prepare('select count(*) n from instruments where archived = 1').get().n), 'la docente no ejecuta lo del Administrador').toBe(before);
  expect(journalOwners().length).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__pmlTest?.state?.activeRole)).toBe('docente');
  await logout(page);
  await page.waitForTimeout(1100);
  await login(page, 'admin.prueba');
  await expect.poll(() => readDb(ud, (db) => db.prepare('select count(*) n from instruments where archived = 1').get().n), { timeout: 15_000 }).toBe(before + 1);
  expect(journalOwners()).toEqual([]);
});

test('bloqueo de Windows: la ventana se recarga sin datos, lo pendiente se conserva y el micrófono queda denegado', async () => {
  const ud = tmp('pml-sec-oslock-');
  const { app, page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  await login(page, 'admin.prueba');
  await app.evaluate(({ dialog }) => {
    globalThis.__micDialogs = 0;
    dialog.showMessageBox = async () => {
      globalThis.__micDialogs += 1;
      return { response: 0 };
    };
  });
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000; // el cambio queda pendiente en pantalla
  });
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('lock-screen'));
  await expect(page.getByRole('heading', { name: 'Sesión bloqueada' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Se bloqueó porque se bloqueó Windows.')).toBeVisible();
  // La página es otra (recargada): no hay datos privados ni el estado anterior en memoria
  expect(await page.evaluate(() => [Boolean(window.__pmlTest), document.querySelectorAll('aside').length])).toEqual([false, 0]);
  const blocked = await page.evaluate(async () => (await window.punoDesktop.db.bootstrap({ legacyRaw: null })).error?.code);
  expect(blocked).toBe('AUTH_LOCKED');
  const mic = await page.evaluate(async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      return 'concedido';
    } catch (e) {
      return e.name;
    }
  });
  expect(mic).not.toBe('concedido');
  expect(await app.evaluate(() => globalThis.__micDialogs)).toBe(0);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0;
  });
  await page.getByLabel('Contraseña', { exact: true }).fill(TEST_PW);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  await expect.poll(() => readDb(ud, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n), { timeout: 15_000 }).toBe(0);
  readDb(ud, (db) => {
    const reasons = db.prepare("select details_json d from audit_log where action = 'auth.lock'").all().map((r) => JSON.parse(r.d).motivo);
    expect(reasons).toContain('os-lock');
    expect(db.prepare("select count(*) n from audit_log where action = 'auth.park' and outcome = 'ok'").get().n).toBe(1);
  });
});

test('inactividad del sistema, suspensión y pérdida de foco: bloqueo medido por el proceso principal', async () => {
  const ud = tmp('pml-sec-idle-');
  const { app, page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none', PML_TEST_IDLE_MS: '1500' });
  // powerMonitor real de Electron en Windows: devuelve un número de segundos. Durante la prueba nadie usa el
  // teclado (la inactividad REAL del sistema ya supera 1,5 s), así que se controla el valor.
  expect(await app.evaluate(({ powerMonitor }) => typeof powerMonitor.getSystemIdleTime())).toBe('number');
  await app.evaluate(({ powerMonitor }) => {
    globalThis.__realIdle = powerMonitor.getSystemIdleTime;
    globalThis.__idle = 0;
    powerMonitor.getSystemIdleTime = () => globalThis.__idle;
  });
  await login(page, 'docente.prueba');
  await page.waitForTimeout(1000);
  await expect(page.locator('aside')).toBeVisible();
  await app.evaluate(() => {
    globalThis.__idle = 3600;
  });
  await expect(page.getByRole('heading', { name: 'Sesión bloqueada' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/inactividad/)).toBeVisible();
  await app.evaluate(() => {
    globalThis.__idle = 0;
  });
  await page.getByLabel('Contraseña', { exact: true }).fill(TEST_PW);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  // Pérdida de foco durante el tiempo configurado (aunque el sistema no esté inactivo)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('blur'));
  await expect(page.getByRole('heading', { name: 'Sesión bloqueada' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/fuera de la aplicación/)).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('focus'));
  await page.getByLabel('Contraseña', { exact: true }).fill(TEST_PW);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  // Suspensión del equipo
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('suspend'));
  await expect(page.getByText('Se bloqueó porque el equipo entró en suspensión.')).toBeVisible({ timeout: 20_000 });
  // «Cambiar de usuario» desde el bloqueo
  await page.getByRole('button', { name: 'Cambiar de usuario' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  readDb(ud, (db) => {
    const reasons = db.prepare("select details_json d from audit_log where action = 'auth.lock'").all().map((r) => JSON.parse(r.d).motivo);
    expect(reasons).toEqual(['idle', 'blur', 'suspend']);
  });
});

test('cuenta nueva desde Administración: contraseña temporal una vez, cambio obligatorio antes de usar la aplicación', async () => {
  const ud = tmp('pml-sec-newacct-');
  const { page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  await login(page, 'admin.prueba');
  await nav(page, 'Administración');
  await page.getByRole('button', { name: 'Usuarios' }).first().click();
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  const form = page.getByRole('form', { name: 'Nuevo usuario' });
  await form.getByLabel('Nombre completo').fill('Docente Nueva');
  await form.getByLabel('Usuario').fill('docente.nueva');
  await form.getByRole('button', { name: 'Crear usuario' }).click();
  const temp = (await page.getByRole('dialog', { name: 'Contraseña temporal' }).locator('p[aria-label]').textContent()).trim();
  expect(temp).toMatch(/^([0-9A-Z]{4}-){5}[0-9A-Z]{4}$/);
  await page.getByRole('button', { name: 'Entendido' }).click();
  await logout(page);
  await page.waitForTimeout(1100);
  await page.getByLabel('Usuario').fill('docente.nueva');
  await page.getByLabel('Contraseña', { exact: true }).fill(temp);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Cambia tu contraseña' })).toBeVisible();
  expect(await page.evaluate(async () => (await window.punoDesktop.db.bootstrap({ legacyRaw: null })).error?.code)).toBe('PASSWORD_CHANGE_REQUIRED');
  await page.waitForTimeout(1100); // freno global: 1 intento de autenticación por segundo
  await page.getByLabel('Contraseña temporal').fill(temp);
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('mi nueva frase de docente segura');
  await page.getByLabel('Repite la nueva contraseña').fill('mi nueva frase de docente segura');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  await expect(page.getByText('Rol activo: Docente')).toBeVisible();
});

// ------------------------------------------------------------------ C1: notificaciones
test('C1 · notificaciones: el estudiante no ve actividad de otros estudiantes; el docente las ve todas', async () => {
  const ud = tmp('pml-sec-notif-');
  const { page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  await login(page, 'estudiante.prueba'); // ficha est-1 (Lucía Condori)
  const bell = page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ });
  await expect(bell).toHaveAccessibleName('Notificaciones: 3 sin leer');
  await bell.click();
  await expect(page.getByText('Lucía Condori subió Toma 4 de Sikuri de Taquile.')).toBeVisible();
  await expect(page.getByText(/Mateo Apaza/)).toHaveCount(0);
  // Ni siquiera llegan al renderer (no es solo ocultar la campana)
  const inRenderer = await page.evaluate(() => JSON.stringify(window.__pmlTest.state.notifications));
  expect(inRenderer).not.toContain('Mateo');
  await page.keyboard.press('Escape');
  await logout(page);
  await page.waitForTimeout(1100);
  await login(page, 'docente.prueba');
  await expect(page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ })).toHaveAccessibleName('Notificaciones: 4 sin leer');
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await expect(page.getByText(/Mateo Apaza envió/)).toBeVisible();
});

// ------------------------------------------------------------------ I1: historial del Asistente IA
test('I1 · exportar historial IA: el docente guarda un archivo sin conversaciones; el estudiante es rechazado sin aviso de éxito; todo auditado', async () => {
  const ud = tmp('pml-sec-aiexp-');
  const outDir = tmp('pml-sec-aiexp-out-');
  const { app, page } = await launch(ud, { PML_TEST_ACCOUNTS: 'all', PML_TEST_SESSION: 'none' });
  // Diálogo nativo de guardar → carpeta temporal de la prueba
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (a, b) => {
      const opts = b ?? a;
      const name = String(opts.defaultPath).split(/[\\/]/).pop();
      return { canceled: false, filePath: `${dir}/${name}` };
    };
  }, outDir);
  const openAiConfig = async () => {
    await nav(page, 'Asistente IA');
    await page.locator('main').getByRole('button', { name: 'Configuración', exact: true }).click();
    await page.getByRole('button', { name: 'Exportar respaldo' }).click();
  };
  // Docente: exporta
  await login(page, 'docente.prueba');
  await openAiConfig();
  await expect(page.getByRole('status')).toContainText('Respaldo del historial IA exportado (puno-musiclab-historial-ia.json).');
  const file = path.join(outDir, 'puno-musiclab-historial-ia.json');
  const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(exported.format).toBe('pml-ai-history-v1');
  expect('conversations' in exported).toBe(false);
  expect(exported.materials.length).toBe(exported.totalMaterials);
  expect(exported.materials.length).toBe(readDb(ud, (db) => db.prepare('select count(*) n from ai_materials where deleted_at is null').get().n));
  fs.rmSync(file);
  await logout(page);
  await page.waitForTimeout(1100);
  // Estudiante: rechazado, sin archivo y sin aviso de éxito
  await login(page, 'estudiante.prueba');
  await openAiConfig();
  await expect(page.getByRole('status')).toContainText('No tienes permiso para esta exportación.');
  await expect(page.getByRole('status')).not.toContainText('exportado');
  expect(fs.existsSync(file)).toBe(false);
  readDb(ud, (db) => {
    const rows = db.prepare("select outcome, actor_username a from audit_log where action = 'export.aiHistory' order by rowid").all();
    expect(rows.map((r) => [r.outcome, r.a])).toEqual([['ok', 'docente.prueba'], ['denied', 'estudiante.prueba']]);
  });
});
