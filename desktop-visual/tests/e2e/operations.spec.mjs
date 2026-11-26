// Puno MusicLab · Autor: JYHH · 2026
// Etapa 2 — Las 27 operaciones del store ejecutadas con las ACCIONES REALES (gancho de prueba __pmlTest)
// en el navegador (localStorage) y en Electron (comandos en SQLite): equivalencia, cero lotes de diferencias,
// persistencia al reabrir y aviso de "guardado" solo tras la confirmación. Carpetas de datos TEMPORALES.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const LEGACY_KEY = 'puno_musiclab_state_v1';
const COLLECTIONS = [
  'courses', 'lessons', 'students', 'instruments', 'assessments', 'submissions', 'culture', 'media', 'collections',
  'recordings', 'exercises', 'aiMaterials', 'offlinePacks', 'activities', 'notifications',
];

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const launched = [];

async function launchApp(userData, { browserMode = false, env: extra = {} } = {}) {
  const env = { ...process.env, PML_USER_DATA_DIR: userData, ...extra };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  if (browserMode) env.PML_BROWSER_QUERY = '?pmlTest=1';
  const args = browserMode ? [path.join(ROOT, 'tests', 'visual', 'host-browser.mjs')] : [ROOT, '--prod', '--offline-check'];
  const app = await electron.launch({ args, env });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => Boolean(window.__pmlTest), null, { timeout: 10_000 });
  return { app, page };
}

test.setTimeout(240_000);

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

const omit = `(o, ...k) => { const c = { ...o }; for (const x of k) delete c[x]; return c; }`;

/** Las 27 operaciones, en el orden en que se ejecutan (cada una lee el estado vigente tras la anterior). */
const STEPS = [
  ['resetDemoData', `(t) => t.actions.resetDemoData()`],
  ['setActiveRole', `(t) => t.actions.setActiveRole('estudiante')`],
  ['setActiveRole (vuelta)', `(t) => t.actions.setActiveRole('docente')`],
  ['addInstrument', `(t, omit) => t.actions.addInstrument({ ...omit(t.state.instruments[0], 'id', 'code'), name: 'Pinkillo E2E' })`],
  ['updateInstrument', `(t) => t.actions.updateInstrument({ ...t.state.instruments[0], name: 'Pinkillo E2E editado' })`],
  ['toggleArchiveInstrument', `(t) => t.actions.toggleArchiveInstrument(t.state.instruments[0].id)`],
  ['saveCourse (alta)', `(t, omit) => t.actions.saveCourse({ ...omit(t.state.courses[0], 'id', 'code'), title: 'Curso E2E' })`],
  ['saveCourse (cambio)', `(t) => t.actions.saveCourse({ ...t.state.courses[0], title: 'Curso E2E editado' })`],
  ['saveLesson', `(t) => t.actions.saveLesson({ ...t.state.lessons[0], id: 'lec-e2e', title: 'Lección E2E' })`],
  ['addStudent', `(t, omit) => t.actions.addStudent({ ...omit(t.state.students[0], 'id', 'code'), name: 'Estudiante Ficticio E2E' })`],
  ['updateStudent', `(t) => t.actions.updateStudent({ ...t.state.students[0], observations: 'Observación E2E' })`],
  ['addAssessment', `(t, omit) => t.actions.addAssessment({ ...omit(t.state.assessments[0], 'id'), title: 'Evaluación E2E' })`],
  ['gradeSubmission', `(t) => t.actions.gradeSubmission(t.state.submissions.find((s) => s.status === 'Pendiente').id, { afinacion: 4.5, ritmo: 4, tecnica: 4, expresion: 3.5 }, 'Comentario E2E')`],
  ['addRecording', `(t, omit) => t.actions.addRecording({ ...omit(t.state.recordings[0], 'id'), title: 'Toma E2E', status: 'Enviada al docente' })`],
  ['sendRecordingToTeacher', `(t) => t.actions.sendRecordingToTeacher((t.state.recordings.find((r) => r.status !== 'Enviada al docente') ?? t.state.recordings[1]).id)`],
  ['updateExerciseStatus', `(t) => t.actions.updateExerciseStatus(t.state.exercises[1].id, 'Completado')`],
  ['addExercise', `(t, omit) => t.actions.addExercise({ ...omit(t.state.exercises[0], 'id'), title: 'Ejercicio E2E' })`],
  ['saveCultureEntry (alta)', `(t, omit) => t.actions.saveCultureEntry({ ...omit(t.state.culture[0], 'id', 'code'), title: 'Tradición E2E' })`],
  ['saveCultureEntry (cambio)', `(t) => t.actions.saveCultureEntry({ ...t.state.culture[0], title: 'Tradición E2E editada' })`],
  ['addMediaResources', `(t, omit) => t.actions.addMediaResources([{ ...omit(t.state.media[0], 'id'), title: 'Archivo E2E 1' }, { ...omit(t.state.media[0], 'id'), title: 'Archivo E2E 2' }])`],
  ['updateMediaResource', `(t) => t.actions.updateMediaResource({ ...t.state.media[0], title: 'Archivo E2E editado' })`],
  ['toggleFavoriteMedia', `(t) => t.actions.toggleFavoriteMedia(t.state.media[2].id)`],
  ['deleteMediaResource', `(t) => t.actions.deleteMediaResource(t.state.media[3].id)`],
  ['addCollection', `(t, omit) => t.actions.addCollection({ ...omit(t.state.collections[0], 'id'), title: 'Colección E2E' })`],
  ['saveAiMaterial', `(t, omit) => t.actions.saveAiMaterial({ ...omit(t.state.aiMaterials[0], 'id', 'createdAt'), title: 'Borrador E2E' })`],
  ['deleteAiMaterial', `(t) => t.actions.deleteAiMaterial(t.state.aiMaterials[1].id)`],
  ['clearOldAiMaterials', `(t) => t.actions.clearOldAiMaterials()`],
  ['toggleOfflinePack', `(t) => t.actions.toggleOfflinePack(t.state.offlinePacks[0].id)`],
  ['markAllNotificationsRead', `(t) => t.actions.markAllNotificationsRead()`],
  ['restoreBackupData', `(t) => t.actions.restoreBackupData({ courses: [...t.state.courses].reverse() })`],
];

const STORE_OPERATIONS = new Set(STEPS.map(([n]) => n.replace(/ \(.*\)$/, '')));

/** Ejecuta las operaciones una a una, esperando a que la interfaz (y en Electron, la cola) se estabilice. */
async function runAll(page) {
  for (const [name, src] of STEPS) {
    await page.evaluate(() => {
      window.__pmlPrev = window.__pmlTest.state;
    });
    await page.evaluate(`(${src})(window.__pmlTest, ${omit})`);
    // Esperar el nuevo render (en Electron el reinicio y la restauración son asíncronos: validan en el proceso principal)
    // Etapa 3 (decisión B): en Electron setActiveRole no cambia nada (el rol lo determina la sesión)
    const roleNoop = name.startsWith('setActiveRole') && (await page.evaluate(() => window.__pmlTest.mode)) === 'sqlite';
    if (roleNoop) {
      await expect(page.getByRole('status')).toContainText('El rol lo determina la cuenta con la que iniciaste sesión.');
      expect(await page.evaluate(() => window.__pmlTest.state === window.__pmlPrev), 'sin cambios en pantalla').toBe(true);
    } else {
      await page.waitForFunction(() => window.__pmlTest.state !== window.__pmlPrev, null, { timeout: 15_000 });
    }
    await page.waitForTimeout(60);
    await expect.poll(() => page.evaluate(() => window.__pmlTest.pending()), { timeout: 15_000, message: name }).toBe(0);
  }
}

/** Sustituye los ids generados con la hora por marcadores en orden de aparición. */
/**
 * Etapa 3: la actividad de una grabación lleva el nombre de la cuenta de la sesión (en el navegador,
 * de desarrollo y sin cuentas, sigue siendo «Lucía Condori»). Es la ÚNICA diferencia admitida.
 */
const SESSION_NAME = /"(Prof\. Carlos Mamani|Lucía Condori) envió grabación"/g;

function canonical(value) {
  const map = new Map();
  const json = JSON.stringify(value)
    .replace(SESSION_NAME, '"<cuenta de la sesión> envió grabación"').replace(/\b(inst|act|est|cur|eva|rec|ej|cul|med|col|aim)-\d{12,}(-\d+)?\b/g, (m, prefix) => {
    if (!map.has(m)) map.set(m, `${prefix}-#${map.size + 1}`);
    return map.get(m);
  });
  return JSON.parse(json);
}

async function electronState(page) {
  return page.evaluate(async () => {
    const r = await window.punoDesktop.db.bootstrap({ legacyRaw: null });
    return r.ok ? r.value.snapshot : null;
  });
}

test('inventario: el recorrido cubre las 27 operaciones del store', () => {
  const store = fs.readFileSync(path.join(ROOT, 'frontend', 'shared', 'commands.ts'), 'utf8');
  const block = store.slice(store.indexOf('export const STORE_OPERATIONS'), store.indexOf('] as const;'));
  const listed = [...block.matchAll(/'(\w+)',/g)].map((m) => m[1]);
  expect(listed.length).toBe(27);
  for (const op of listed) expect(STORE_OPERATIONS.has(op), op).toBe(true);
});

test('27 operaciones: navegador ↔ Electron equivalentes, cero lotes de diferencias y persistencia al reabrir', async () => {
  // Navegador (localStorage)
  const browser = await launchApp(tmp('pml-ops-br-'), { browserMode: true });
  expect(await browser.page.evaluate(() => window.__pmlTest.mode)).toBe('localStorage');
  await runAll(browser.page);
  await browser.page.waitForTimeout(1_000);
  const fromBrowser = await browser.page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), LEGACY_KEY);
  const browserScreen = await browser.page.evaluate(() => window.__pmlTest.state);

  // Electron (comandos de dominio en SQLite)
  const userData = tmp('pml-ops-el-');
  let desktop = await launchApp(userData);
  expect(await desktop.page.evaluate(() => window.__pmlTest.mode)).toBe('sqlite');
  await desktop.app.evaluate(() => {
    globalThis.__pmlTestHooks.stats.commands = 0;
    globalThis.__pmlTestHooks.stats.applyChanges = 0;
  });
  await runAll(desktop.page);
  await desktop.page.waitForTimeout(1_000);
  const stats = await desktop.app.evaluate(() => ({ ...globalThis.__pmlTestHooks.stats }));
  expect(stats.applyChanges, 'CERO lotes de diferencias: todas las operaciones van por comandos').toBe(0);
  // 27 llamadas: los 2 cambios de rol ya no se envían (decisión B); el reinicio va por su canal
  expect(stats.commands, '27 llamadas (25 tipos de comando)').toBe(27);
  const fromElectron = await electronState(desktop.page);
  const electronScreen = await desktop.page.evaluate(() => window.__pmlTest.state);

  for (const c of COLLECTIONS) {
    expect(canonical(fromElectron[c]), `equivalencia de ${c} (SQLite ↔ localStorage)`).toEqual(canonical(fromBrowser[c]));
    expect(canonical(electronScreen[c]), `pantalla Electron = SQLite en ${c}`).toEqual(canonical(fromElectron[c]));
    expect(canonical(browserScreen[c]), `pantalla navegador = localStorage en ${c}`).toEqual(canonical(fromBrowser[c]));
  }
  expect(fromElectron.activeRole).toBe(fromBrowser.activeRole);
  // Algunos resultados concretos
  expect(fromElectron.students[0]).toMatchObject({ name: 'Estudiante Ficticio E2E', code: 'PML-2026-049' });
  expect(fromElectron.instruments[0]).toMatchObject({ name: 'Pinkillo E2E editado', code: 'INST-013', archived: true });
  expect(fromElectron.aiMaterials.length).toBe(3);
  expect(fromElectron.notifications.every((n) => !n.unread)).toBe(true);

  // Reabrir: mismo estado (nada perdido, nada duplicado)
  await desktop.app.close();
  launched.splice(launched.indexOf(desktop.app), 1);
  desktop = await launchApp(userData);
  expect(canonical(await electronState(desktop.page))).toEqual(canonical(fromElectron));
  const journal = path.join(userData, 'journal', 'pending-operations.json');
  const pending = fs.existsSync(journal) ? JSON.parse(fs.readFileSync(journal, 'utf8')).entries?.length ?? 0 : 0;
  expect(pending, 'diario vacío: todo confirmado').toBe(0);
});

test('condición 3: el aviso de "guardado" aparece SOLO tras la confirmación del proceso principal', async () => {
  const userData = tmp('pml-ops-toast-');
  const { app, page } = await launchApp(userData);
  const addCollection = (title) =>
    page.evaluate(`((t, omit) => t.actions.addCollection({ ...omit(t.state.collections[0], 'id'), title: ${JSON.stringify(title)} }))(window.__pmlTest, ${omit})`);
  // Registrar TODOS los avisos mostrados, en orden
  await page.evaluate(() => {
    window.__pmlToasts = [];
    const seen = () => {
      for (const el of document.querySelectorAll('[role="status"]')) {
        const t = el.textContent?.trim();
        if (t && window.__pmlToasts.at(-1) !== t) window.__pmlToasts.push(t);
      }
    };
    new MutationObserver(seen).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  // a) Sin fallos: el aviso de guardado llega tras la confirmación (el comando ya está en SQLite)
  await addCollection('Colección A');
  await expect(page.getByRole('status')).toContainText('Colección "Colección A" creada.');
  expect((await electronState(page)).collections.some((c) => c.title === 'Colección A')).toBe(true);

  // b) SQLite falla: la colección se ve, queda protegida en el diario, y NUNCA se anuncia como guardada
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await addCollection('Colección B');
  await expect(page.getByRole('status')).toContainText('diario local', { timeout: 15_000 });
  expect(await page.evaluate(() => window.__pmlTest.pending())).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__pmlToasts.some((t) => t.includes('Colección "Colección B" creada.')))).toBe(false);
  const journalFile = path.join(userData, 'journal', 'pending-operations.json');
  expect(JSON.stringify(JSON.parse(fs.readFileSync(journalFile, 'utf8'))), 'la operación está en el diario en disco').toContain('Colección B');

  // c) El disco vuelve: se guarda y el último aviso dice que TODO lo pendiente quedó guardado
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0;
  });
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toContainText('Los cambios pendientes se guardaron correctamente.', { timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => window.__pmlTest.pending())).toBe(0);
  const state = await electronState(page);
  expect(state.collections.filter((c) => c.title === 'Colección B').length, 'una sola vez').toBe(1);
});

test('seguridad: el gancho de prueba NO existe en el navegador sin ?pmlTest=1', async () => {
  const env = { ...process.env, PML_USER_DATA_DIR: tmp('pml-ops-nohook-') };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.PML_BROWSER_QUERY;
  const app = await electron.launch({ args: [path.join(ROOT, 'tests', 'visual', 'host-browser.mjs')], env });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => typeof window.__pmlTest)).toBe('undefined');
});
