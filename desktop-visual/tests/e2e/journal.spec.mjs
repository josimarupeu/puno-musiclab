// Puno MusicLab · Autor: JYHH · 2026
// Etapa 2 — Diario local de operaciones pendientes, en Electron con la interfaz y procesos reales.
// Carpetas de datos TEMPORALES. El cierre inesperado se simula matando el proceso principal.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3-multiple-ciphers');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const dbFileOf = (ud) => path.join(ud, 'data', 'puno-musiclab.sqlite');
const journalFileOf = (ud) => path.join(ud, 'journal', 'pending-operations.json');
const launched = [];

async function launch(ud, env = {}) {
  const e = { ...process.env, PML_USER_DATA_DIR: ud, ...env };
  delete e.NODE_ENV;
  delete e.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [ROOT, '--prod', '--offline-check'], env: e });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  return { app, page };
}
async function crash(app) {
  const pid = await app.evaluate(() => process.pid);
  process.kill(pid, 'SIGKILL');
  await app.waitForEvent('close').catch(() => undefined);
}
async function closeUi(app, page) {
  const closed = app.waitForEvent('close');
  await page.getByRole('button', { name: 'Cerrar vista actual' }).click();
  await closed;
}
const readDb = (ud, fn) => {
  const db = new Database(dbFileOf(ud), { readonly: true, fileMustExist: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
};
const journalEntries = (ud) => (fs.existsSync(journalFileOf(ud)) ? JSON.parse(fs.readFileSync(journalFileOf(ud), 'utf8')).entries : []);
const nav = (page, label) => page.locator('aside').getByRole('button', { name: label }).first().click();
async function addInstrument(page, name) {
  await nav(page, 'Instrumentos');
  await page.getByRole('button', { name: 'Registrar instrumento' }).click();
  await page.getByPlaceholder("Ej. Siku Ch'uli").fill(name);
  await page.getByRole('button', { name: 'Guardar instrumento' }).click();
}
const countInstrument = (ud, name) =>
  readDb(ud, (db) => ({
    instrumentos: db.prepare('select count(*) n from instruments where name = ?').get(name).n,
    actividades: db.prepare('select count(*) n from activities where title = ?').get(`${name} registrado`).n,
  }));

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

test('caída con la escritura fallando: el cambio está en el diario, se avisa como PENDIENTE y se recupera al reiniciar', async () => {
  const ud = tmp('pml-jr-1-');
  let { app, page } = await launch(ud);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await addInstrument(page, 'Pendiente del diario');
  await expect(page.getByRole('status')).toContainText('Quedaron registrados en el diario local');
  await expect(page.getByRole('status')).toContainText('pendientes, aún no guardados');
  expect(journalEntries(ud).map((e) => e.kind)).toEqual(['command']);
  expect(countInstrument(ud, 'Pendiente del diario').instrumentos).toBe(0);
  await crash(app);

  ({ app, page } = await launch(ud));
  await expect(page.getByRole('status')).toContainText('Se recuperaron y guardaron 1 cambio(s) pendiente(s) de la sesión anterior.');
  expect(countInstrument(ud, 'Pendiente del diario')).toEqual({ instrumentos: 1, actividades: 1 });
  expect(journalEntries(ud)).toEqual([]);
  await nav(page, 'Instrumentos');
  await expect(page.getByText('Pendiente del diario').first()).toBeVisible();
  await closeUi(app, page);
});

test('caída con una operación por diferencias (aún no migrada) y un comando posteriores al fallo: se recuperan ambos', async () => {
  const ud = tmp('pml-jr-2-');
  let { app, page } = await launch(ud);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status')).toContainText('diario local');
  await addInstrument(page, 'Tras el fallo'); // llega mientras falla: se registra igualmente
  await expect.poll(() => journalEntries(ud).length).toBe(2);
  await crash(app);

  ({ app, page } = await launch(ud));
  await expect(page.getByRole('status')).toContainText('Se recuperaron y guardaron 2 cambio(s)');
  readDb(ud, (db) => expect(db.prepare('select count(*) n from notifications where unread = 1').get().n).toBe(0));
  expect(countInstrument(ud, 'Tras el fallo')).toEqual({ instrumentos: 1, actividades: 1 });
  await closeUi(app, page);
});

test('reinicio con la escritura AÚN fallando: se avisa que NO están guardados y se aplican solos cuando la escritura vuelve', async () => {
  const ud = tmp('pml-jr-3-');
  let { app, page } = await launch(ud);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await addInstrument(page, 'Espera al disco');
  await expect.poll(() => journalEntries(ud).length).toBe(1);
  await crash(app);

  ({ app, page } = await launch(ud, { PML_TEST_FAIL_WRITES: '1000', PML_TEST_JOURNAL_RETRY_MS: '500' }));
  await expect(page.getByRole('status')).toContainText('AÚN NO se guardaron');
  expect(journalEntries(ud).length).toBe(1);
  expect(countInstrument(ud, 'Espera al disco').instrumentos).toBe(0);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0; // el disco vuelve a estar disponible
  });
  await expect.poll(() => journalEntries(ud).length, { timeout: 10_000 }).toBe(0);
  expect(countInstrument(ud, 'Espera al disco')).toEqual({ instrumentos: 1, actividades: 1 });
  await closeUi(app, page);
});

test('diario dañado al iniciar: se conserva una copia, se usa la última versión válida y se recupera el cambio', async () => {
  const ud = tmp('pml-jr-4-');
  let { app, page } = await launch(ud);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await addInstrument(page, 'Diario dañado');
  await expect.poll(() => journalEntries(ud).length).toBe(1);
  await crash(app);
  const original = fs.readFileSync(journalFileOf(ud), 'utf8');
  fs.writeFileSync(journalFileOf(ud), original.slice(0, 40)); // escritura incompleta / dañada

  ({ app, page } = await launch(ud));
  await expect(page.getByRole('status')).toContainText('El diario de cambios pendientes estaba dañado; se usó su última versión válida');
  expect(countInstrument(ud, 'Diario dañado')).toEqual({ instrumentos: 1, actividades: 1 });
  const copies = fs.readdirSync(path.join(ud, 'journal', 'corrupt'));
  expect(copies.length).toBe(1);
  expect(fs.readFileSync(path.join(ud, 'journal', 'corrupt', copies[0]), 'utf8')).toBe(original.slice(0, 40));
  await closeUi(app, page);
});

test('si el diario no se puede escribir, se avisa que los cambios NO están guardados y Ctrl+S los guarda después', async () => {
  const ud = tmp('pml-jr-5-');
  const { app, page } = await launch(ud);
  await app.evaluate(() => {
    globalThis.__pmlJournal.failNextWrites = 1;
  });
  await addInstrument(page, 'Sin diario');
  await expect(page.getByRole('status')).toContainText('NO están guardados');
  expect(countInstrument(ud, 'Sin diario').instrumentos).toBe(0);
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toContainText('Los cambios pendientes se guardaron correctamente.');
  expect(countInstrument(ud, 'Sin diario')).toEqual({ instrumentos: 1, actividades: 1 });
  expect(journalEntries(ud)).toEqual([]);
  await closeUi(app, page);
});

test('cierre brusco inmediato tras guardar y dos reinicios: nunca hay registros duplicados', async () => {
  const ud = tmp('pml-jr-6-');
  let { app, page } = await launch(ud);
  await addInstrument(page, 'Sin duplicar');
  await crash(app);
  for (let i = 0; i < 2; i++) {
    ({ app, page } = await launch(ud));
    await closeUi(app, page);
  }
  expect(countInstrument(ud, 'Sin duplicar').instrumentos).toBeLessThanOrEqual(1);
  expect(countInstrument(ud, 'Sin duplicar').actividades).toBeLessThanOrEqual(1);
  expect(journalEntries(ud)).toEqual([]);
  readDb(ud, (db) => expect(db.pragma('integrity_check', { simple: true })).toBe('ok'));
});
