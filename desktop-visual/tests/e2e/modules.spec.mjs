// Puno MusicLab · Autor: JYHH · 2026
// Etapa 2 — Flujos reales de cada módulo desde la interfaz, en Electron (comandos de dominio) y en el
// navegador (localStorage), con comparación de equivalencia. Carpetas de datos TEMPORALES.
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
const LEGACY_KEY = 'puno_musiclab_state_v1';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const dbFileOf = (userData) => path.join(userData, 'data', 'puno-musiclab.sqlite');
const launched = [];

async function launchApp(userData, { browserMode = false } = {}) {
  const env = { ...process.env, PML_USER_DATA_DIR: userData };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  const args = browserMode ? [path.join(ROOT, 'tests', 'visual', 'host-browser.mjs')] : [ROOT, '--prod', '--offline-check'];
  const app = await electron.launch({ args, env });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  return { app, page };
}

async function closeFromUi(app, page) {
  const closed = app.waitForEvent('close');
  await page.getByRole('button', { name: 'Cerrar vista actual' }).click();
  await closed;
}

test.setTimeout(150_000);

test.afterEach(async () => {
  while (launched.length) {
    const app = launched.pop();
    let pid = null;
    try {
      pid = await Promise.race([app.evaluate(() => process.pid), new Promise((r) => setTimeout(() => r(null), 2_000))]);
    } catch {
      /* ya cerrada */
    }
    const closed = await Promise.race([app.close().then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 10_000))]);
    if (!closed && pid) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* ignorar */
      }
    }
  }
});

const nav = (page, label) => page.locator('aside').getByRole('button', { name: label }).first().click();

/** Estado completo según la base (Electron): la API de bootstrap devuelve el snapshot actual sin modificar nada. */
async function electronState(page) {
  return page.evaluate(async () => {
    const r = await window.punoDesktop.db.bootstrap({ legacyRaw: null });
    return r.ok ? r.value.snapshot : null;
  });
}

/** Estado completo según localStorage (navegador). */
async function browserState(page, key) {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
}

/** Sustituye los ids generados con la hora (inst-1764…, act-1764…) por marcadores en orden de aparición. */
function canonical(value) {
  const map = new Map();
  const json = JSON.stringify(value).replace(/\b(inst|act)-\d{12,}\b/g, (m, prefix) => {
    if (!map.has(m)) map.set(m, `${prefix}-#${map.size + 1}`);
    return map.get(m);
  });
  return JSON.parse(json);
}

// ------------------------------------------------------------------ 2.2 Instrumentos
async function instrumentsFlow(page) {
  await nav(page, 'Instrumentos');
  // Alta
  await page.getByRole('button', { name: 'Registrar instrumento' }).click();
  await page.getByPlaceholder("Ej. Siku Ch'uli").fill('Pinkillo de prueba');
  await page.getByRole('button', { name: 'Guardar instrumento' }).click();
  await expect(page.getByRole('status')).toContainText('Instrumento "Pinkillo de prueba" registrado correctamente.');
  // Modificación
  await page.getByRole('button', { name: 'Editar Pinkillo de prueba' }).click();
  await page.getByPlaceholder("Ej. Siku Ch'uli").fill('Pinkillo de Conima');
  await page.getByRole('button', { name: 'Guardar instrumento' }).click();
  await expect(page.getByRole('status')).toContainText('Ficha de "Pinkillo de Conima" actualizada.');
  // Archivar → restaurar → archivar (valores explícitos)
  await page.getByRole('button', { name: 'Archivar Pinkillo de Conima' }).click();
  await page.getByRole('tab', { name: /^Archivados/ }).click();
  await page.getByRole('button', { name: 'Restaurar Pinkillo de Conima' }).click();
  await page.getByRole('tab', { name: /^Todos/ }).click();
  await page.getByRole('button', { name: 'Archivar Pinkillo de Conima' }).click();
  await expect(page.getByRole('status')).toContainText('"Pinkillo de Conima" archivado.');
}

test('2.2 Instrumentos en Electron: comandos de dominio, sin escrituras dobles y persistencia al reabrir', async () => {
  const userData = tmp('pml-mod-inst-');
  let { app, page } = await launchApp(userData);
  await instrumentsFlow(page);

  // Esperar a que la cola termine (comandos confirmados)
  await expect.poll(async () => app.evaluate(() => globalThis.__pmlTestHooks.stats.commands), { timeout: 10_000 }).toBeGreaterThanOrEqual(5);
  await page.waitForTimeout(500);
  const stats = await app.evaluate(() => ({ ...globalThis.__pmlTestHooks.stats }));
  expect(stats.commands, 'alta + modificación + 3 archivados').toBe(5);
  expect(stats.applyChanges, 'ningún lote de diferencias: sin escrituras dobles').toBe(0);

  const state = await electronState(page);
  const created = state.instruments[0];
  expect(created).toMatchObject({ name: 'Pinkillo de Conima', code: 'INST-013', archived: true });
  expect(state.activities[0]).toMatchObject({ title: 'Pinkillo de prueba registrado', subtitle: 'Inventario · Código INST-013', timeAgo: 'Ahora', icon: 'inventory' });
  await closeFromUi(app, page);

  // En disco
  const db = new Database(dbFileOf(userData), { readonly: true });
  expect(db.prepare('select code, name, archived from instruments where id = ?').get(created.id)).toEqual({ code: 'INST-013', name: 'Pinkillo de Conima', archived: 1 });
  expect(db.prepare('select count(*) n from instruments where deleted_at is null').get().n).toBe(13);
  db.close();

  // Reabrir: la interfaz lo muestra archivado
  ({ app, page } = await launchApp(userData));
  await nav(page, 'Instrumentos');
  await page.getByRole('tab', { name: /^Archivados/ }).click();
  await expect(page.getByRole('button', { name: 'Restaurar Pinkillo de Conima' })).toBeVisible();
  await closeFromUi(app, page);
});

test('2.2 Instrumentos: equivalencia navegador (localStorage) ↔ Electron (comandos en SQLite)', async () => {
  const browser = await launchApp(tmp('pml-mod-inst-br-'), { browserMode: true });
  await instrumentsFlow(browser.page);
  await expect.poll(async () => (await browserState(browser.page, LEGACY_KEY))?.instruments?.[0]?.archived).toBe(true);
  const fromBrowser = await browserState(browser.page, LEGACY_KEY);

  const desktop = await launchApp(tmp('pml-mod-inst-el-'));
  await instrumentsFlow(desktop.page);
  await expect.poll(async () => desktop.app.evaluate(() => globalThis.__pmlTestHooks.stats.commands), { timeout: 10_000 }).toBe(5);
  const fromElectron = await electronState(desktop.page);

  for (const collection of ['instruments', 'activities']) {
    expect(canonical(fromElectron[collection]), `equivalencia de ${collection}`).toEqual(canonical(fromBrowser[collection]));
  }
});
