// Puno MusicLab · Autor: JYHH · 2026
// Recorre todas las pantallas, captura imágenes y compara con la línea base.
// Comprueba además imágenes cargadas, tipografías y ausencia de peticiones externas.
import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const BASELINE_DIR = path.join(HERE, '__baseline__');
const ACTUAL_DIR = path.join(HERE, '__actual__');
const DIFF_DIR = path.join(HERE, '__diff__');
const MAX_DIFF_RATIO = 0.001; // 0,1 % de píxeles por pantalla
const REQUIRED_FONTS = ['Instrument Sans', 'Mulish', 'Source Code Pro'];
const EXPECTED_IMAGES = [
  'teacher_carlos_portrait_1795560441074.jpg',
  'student_lucia_portrait_1795560441940.jpg',
  'instrument_zampona_siku_1795560441718.jpg',
  'instrument_charango_andino_1795560442568.jpg',
  'puno_sikuris_culture_1795560443682.jpg',
];

const MODES = {
  'baseline-browser': { group: 'browser', baseline: true, args: [path.join(HERE, 'host-browser.mjs')] },
  'baseline-electron': { group: 'electron', baseline: true, args: [path.join(HERE, 'host-electron.mjs')] },
  browser: { group: 'browser', args: [path.join(HERE, 'host-browser.mjs')] },
  'electron-dev': { group: 'electron', args: [ROOT] },
  'electron-prod': { group: 'electron', args: [ROOT, '--prod', '--offline-check'], offline: true },
  packaged: {
    group: 'electron',
    executablePath: path.join(ROOT, 'release', 'win-unpacked', 'Puno MusicLab.exe'),
    args: ['--offline-check'],
    offline: true,
    // Etapa 3: el ejecutable empaquetado NO tiene modo de prueba: se entra por la configuración inicial real.
    // Estas variables DEBEN ignorarse (si alguna actuara, la prueba fallaría).
    realAuth: true,
    hostileEnv: { PML_TEST_SESSION: 'admin.prueba', PML_TEST_ACCOUNTS: 'all', PML_TEST_FAIL_WRITES: '1000', PML_TEST_IDLE_MS: '1', PML_TEST_CLOSE_UNSAVED: '1' },
  },
};

const PACKAGED_ADMIN = { displayName: 'Prof. Carlos Mamani', username: 'admin.empaquetado', password: 'frase del administrador del ejecutable empaquetado' };

/** Flujo REAL de autenticación (configuración inicial con la interfaz) y comprobación de ausencia de mecanismos de prueba. */
async function realSetup(app, page) {
  // getLastWebPreferences() no informa «devTools» en el empaquetado: se comprueba de forma FUNCIONAL
  // (se intenta abrirlas y deben seguir cerradas).
  const probe = await app.evaluate(async ({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0].webContents;
    wc.openDevTools({ mode: 'detach' });
    await new Promise((r) => setTimeout(r, 1500));
    return {
      hooks: typeof globalThis.__pmlTestHooks,
      auth: typeof globalThis.__pmlAuth,
      journal: typeof globalThis.__pmlJournal,
      devToolsOpened: wc.isDevToolsOpened(),
    };
  });
  expect(probe, 'sin ganchos de prueba ni herramientas de desarrollo en el empaquetado').toEqual({ hooks: 'undefined', auth: 'undefined', journal: 'undefined', devToolsOpened: false });
  await expect(page.getByRole('heading', { name: 'Configuración inicial' }), 'sin cuentas de prueba: se pide la configuración inicial').toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Nombre completo').fill(PACKAGED_ADMIN.displayName);
  await page.getByLabel('Usuario').fill(PACKAGED_ADMIN.username);
  await page.getByLabel('Contraseña', { exact: true }).fill(PACKAGED_ADMIN.password);
  await page.getByLabel('Repite la contraseña').fill(PACKAGED_ADMIN.password);
  await page.getByRole('button', { name: 'Crear Administrador' }).click();
  await expect(page.getByRole('list', { name: 'Códigos de recuperación' }).getByRole('listitem')).toHaveCount(10, { timeout: 90_000 });
  await page.getByLabel('He guardado los códigos en un lugar seguro.').check();
  await page.getByRole('button', { name: 'Entrar a Puno MusicLab' }).click();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  expect(await page.evaluate(() => typeof window.__pmlTest), 'sin gancho __pmlTest').toBe('undefined');
}

const sidebar = (page, label) => page.locator('aside').getByRole('button', { name: label }).first();
const nav = async (page, label) => sidebar(page, label).click();
const tab = async (page, navName, label) =>
  page.getByRole('navigation', { name: navName }).getByRole('button', { name: label }).click();

const SCREENS = [
  ['01-panel-principal', (p) => nav(p, 'Panel principal')],
  ['02-instrumentos', (p) => nav(p, 'Instrumentos')],
  ['03-instrumento-detalle', async (p) => { await nav(p, 'Instrumentos'); await p.getByRole('button', { name: 'Ver detalles' }).first().click(); }],
  ['04-cursos', (p) => nav(p, 'Cursos')],
  ['05-curso-detalle', async (p) => { await nav(p, 'Cursos'); await p.getByRole('button', { name: 'Ver curso' }).first().click(); }],
  ['06-curso-editor', async (p) => { await nav(p, 'Cursos'); await p.getByRole('button', { name: 'Crear curso' }).first().click(); }],
  ['07-lecciones', (p) => nav(p, 'Lecciones')],
  ['08-aula-principal', async (p) => { await nav(p, 'Aula de Música'); await tab(p, 'Herramientas del aula', 'Aula principal'); }],
  ['09-aula-reproductor', (p) => tab(p, 'Herramientas del aula', 'Reproductor')],
  ['10-aula-metronomo', (p) => tab(p, 'Herramientas del aula', 'Metrónomo')],
  ['11-aula-partituras', (p) => tab(p, 'Herramientas del aula', 'Partituras')],
  ['12-aula-grabacion', (p) => tab(p, 'Herramientas del aula', 'Grabación')],
  ['13-aula-ejercicios', (p) => tab(p, 'Herramientas del aula', 'Ejercicios')],
  ['14-cultura-musical', (p) => nav(p, 'Cultura Musical')],
  ['15-estudiantes', (p) => nav(p, 'Estudiantes')],
  ['16-estudiante-detalle', async (p) => { await nav(p, 'Estudiantes'); await p.getByRole('button', { name: 'Ver detalle' }).first().click(); }],
  ['17-evaluaciones-panel', async (p) => { await nav(p, 'Evaluaciones'); await tab(p, 'Herramientas de evaluación', 'Panel general'); }],
  ['18-evaluaciones-crear', (p) => tab(p, 'Herramientas de evaluación', 'Crear evaluación')],
  ['19-evaluaciones-revision', (p) => tab(p, 'Herramientas de evaluación', 'Revisión de prácticas')],
  ['20-evaluaciones-resultados', (p) => tab(p, 'Herramientas de evaluación', 'Resultados y progreso')],
  ['21-asistente-ia', (p) => nav(p, 'Asistente IA')],
  ['22-biblioteca-multimedia', (p) => nav(p, 'Biblioteca Multimedia')],
  ['23-funcionamiento-offline', (p) => nav(p, 'Funcionamiento Offline')],
  ['24-administracion', (p) => nav(p, 'Administración')],
  ['25-configuracion', (p) => nav(p, 'Configuración')],
];

const isLocalUrl = (u) =>
  /^(app:|data:|blob:|devtools:|chrome-extension:|about:)/.test(u) ||
  /^(https?|wss?):\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u);

async function settle(page) {
  // Aparta el puntero (texto de la barra de título) para no capturar estados :hover
  await page.mouse.move(120, 18);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) =>
        img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })
      )
    );
  });
  await page.waitForTimeout(800);
}

/**
 * Etapa 3 — Cambios VISUALES autorizados (decisiones B y 12): la franja «Modo desarrollo» del navegador y la
 * cuenta de la sesión en la cabecera. Se excluye SOLO el rectángulo exacto de esos elementos (medido en el
 * DOM en el momento de la captura); el resto de la pantalla mantiene el umbral del 0,1 %. Se comprueba que
 * el elemento existe y que la zona excluida es pequeña.
 */
const MAX_MASK_RATIO = 0.025;

async function visualChangeRects(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-visual-change]')].map((el) => {
      const r = el.getBoundingClientRect();
      const fixed = getComputedStyle(el).position === 'fixed';
      const dpr = window.devicePixelRatio || 1;
      const sx = fixed ? 0 : window.scrollX;
      const sy = fixed ? 0 : window.scrollY;
      return { id: el.getAttribute('data-visual-change'), fixed, x: Math.floor((r.left + sx) * dpr), y: Math.floor((r.top + sy) * dpr), w: Math.ceil(r.width * dpr), h: Math.ceil(r.height * dpr), viewportH: Math.ceil(window.innerHeight * dpr) };
    })
  );
}

function compare(baselineFile, actualBuf, diffFile, masks = []) {
  if (!fs.existsSync(baselineFile)) return { ok: false, reason: 'sin línea base' };
  const base = PNG.sync.read(fs.readFileSync(baselineFile));
  const act = PNG.sync.read(actualBuf);
  if (base.width !== act.width || base.height !== act.height) {
    return { ok: false, reason: `tamaño distinto ${base.width}x${base.height} → ${act.width}x${act.height}` };
  }
  // La captura empieza en la posición 0: un elemento fijo aparece donde está en la ventana
  let masked = 0;
  for (const m of masks) {
    const y0 = m.y;
    for (let y = Math.max(0, y0); y < Math.min(act.height, y0 + m.h); y++) {
      for (let x = Math.max(0, m.x); x < Math.min(act.width, m.x + m.w); x++) {
        const i = (y * act.width + x) * 4;
        for (let k = 0; k < 4; k++) base.data[i + k] = act.data[i + k];
        masked += 1;
      }
    }
  }
  const maskedRatio = masked / (base.width * base.height);
  if (maskedRatio > MAX_MASK_RATIO) return { ok: false, reason: `zona excluida demasiado grande (${(maskedRatio * 100).toFixed(2)} %)` };
  const diff = new PNG({ width: base.width, height: base.height });
  const pixels = pixelmatch(base.data, act.data, diff.data, base.width, base.height, { threshold: 0.1 });
  const ratio = pixels / (base.width * base.height);
  if (pixels > 0) fs.writeFileSync(diffFile, PNG.sync.write(diff));
  return { ok: ratio <= MAX_DIFF_RATIO, pixels, ratio, masked: masks.map((m) => m.id), maskedRatio };
}

test('pantallas, imágenes, tipografías y red', async ({}, testInfo) => {
  const modeName = testInfo.project.name;
  const mode = MODES[modeName];
  if (mode.executablePath && !fs.existsSync(mode.executablePath)) {
    test.skip(true, `No existe ${mode.executablePath}; ejecuta antes "npm run electron:pack".`);
  }

  const userData = fs.mkdtempSync(path.join(os.tmpdir(), `pml-${modeName}-`));
  const env = { ...process.env, PML_USER_DATA_DIR: userData, ...(mode.hostileEnv ?? {}) };
  delete env.NODE_ENV;
  delete env.ELECTRON_RUN_AS_NODE;

  const app = await electron.launch({ executablePath: mode.executablePath, args: mode.args, env });
  const page = await app.firstWindow();

  const external = new Set();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('request', (r) => { if (!isLocalUrl(r.url())) external.add(r.url()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  if (mode.realAuth) await realSetup(app, page);
  await page.locator('aside').waitFor();
  await settle(page);

  const groupBase = path.join(BASELINE_DIR, mode.group);
  const outDir = mode.baseline ? groupBase : path.join(ACTUAL_DIR, modeName);
  const diffDir = path.join(DIFF_DIR, modeName);
  fs.mkdirSync(outDir, { recursive: true });
  if (!mode.baseline) fs.mkdirSync(diffDir, { recursive: true });

  const baseMetaFile = path.join(groupBase, 'meta.json');
  const baseMeta = !mode.baseline && fs.existsSync(baseMetaFile) ? JSON.parse(fs.readFileSync(baseMetaFile, 'utf8')) : {};
  const meta = { screens: {} };
  const results = [];
  const loadedImages = new Set();

  for (const [name, go] of SCREENS) {
    try {
      await go(page);
      await settle(page);
    } catch (err) {
      // Diagnóstico de fallos intermitentes: paso, sección visible, captura y errores de consola
      const diagDir = path.join(ROOT, 'test-results', 'diagnostico', modeName);
      fs.mkdirSync(diagDir, { recursive: true });
      await page.screenshot({ path: path.join(diagDir, `${name}.png`) }).catch(() => undefined);
      const header = await page.locator('header h1').first().textContent().catch(() => '(sin cabecera)');
      fs.writeFileSync(
        path.join(diagDir, `${name}.json`),
        JSON.stringify({ paso: name, error: String(err), seccionVisible: header, pageErrors, consoleErrors }, null, 2)
      );
      console.log(`[diagnóstico] falló el paso ${name} (sección visible: ${header}); detalles en ${diagDir}`);
      throw err;
    }
    const images = await page.evaluate(() =>
      [...document.images].map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0 }))
    );
    images.filter((i) => i.ok).forEach((i) => loadedImages.add(path.basename(new URL(i.src).pathname)));
    const brokenImages = images.filter((i) => !i.ok).map((i) => i.src);
    const masks = await visualChangeRects(page);
    const buf = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
    fs.writeFileSync(path.join(outDir, `${name}.png`), buf);
    meta.screens[name] = { imageCount: images.length };

    if (!mode.baseline) {
      // Los elementos nuevos autorizados DEBEN estar presentes (navegador: franja; Electron: cuenta de la sesión)
      const expectedChange = mode.group === 'browser' ? 'etapa3-modo-desarrollo' : 'etapa3-cuenta-de-sesion';
      const present = masks.some((m) => m.id === expectedChange && m.w > 0 && m.h > 0);
      const cmp = present
        ? compare(path.join(groupBase, `${name}.png`), buf, path.join(diffDir, `${name}.png`), masks)
        : { ok: false, reason: `falta el elemento ${expectedChange}` };
      const expectedImgs = baseMeta.screens?.[name]?.imageCount;
      const imagesOk = brokenImages.length === 0 && (expectedImgs === undefined || images.length === expectedImgs);
      results.push({ name, ...cmp, images: `${images.length}/${expectedImgs ?? '?'}`, brokenImages, ok: cmp.ok && imagesOk });
    }
  }

  const fonts = await page.evaluate(() =>
    [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/["']/g, '')} ${f.weight}`))].sort()
  );
  const blockedByMain = mode.offline ? await app.evaluate(() => globalThis.__pmlBlockedRequests ?? null) : null;
  await app.close();

  meta.fonts = fonts;
  meta.externalRequests = [...external];
  meta.pageErrors = pageErrors;
  meta.consoleErrors = consoleErrors;
  meta.loadedImages = [...loadedImages].sort();

  if (mode.baseline) {
    fs.writeFileSync(baseMetaFile, JSON.stringify(meta, null, 2));
    console.log(`Línea base "${mode.group}": ${SCREENS.length} pantallas · imágenes ${meta.loadedImages.length}/5 · fuentes ${fonts.length} · peticiones externas ${external.size}`);
    expect(pageErrors, 'errores de JavaScript en la línea base').toEqual([]);
    return;
  }

  const report = {
    mode: modeName,
    maxDiffRatio: MAX_DIFF_RATIO,
    screens: results,
    fonts,
    loadedImages: meta.loadedImages,
    externalRequests: meta.externalRequests,
    blockedByMain,
    pageErrors,
    consoleErrors,
  };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  for (const r of results) {
    const pct = r.ratio === undefined ? r.reason : `${(r.ratio * 100).toFixed(4)} %`;
    const mk = r.masked?.length ? `  excluido ${(r.maskedRatio * 100).toFixed(2)} % (${r.masked.join(",")})` : "";
    console.log(`${r.ok ? "OK " : "ERR"} ${r.name.padEnd(28)} dif ${pct}  img ${r.images}${mk}`);
  }
  console.log(`Fuentes cargadas: ${fonts.join(', ')}`);
  console.log(`Imágenes cargadas: ${meta.loadedImages.length}/5 · externas: ${external.size} · bloqueadas por main: ${blockedByMain ? blockedByMain.length : 'n/a'}`);

  expect(results.filter((r) => !r.ok), 'pantallas fuera de umbral o con imágenes rotas').toEqual([]);
  expect(meta.loadedImages, 'las 5 imágenes de la app').toEqual([...EXPECTED_IMAGES].sort());
  for (const family of REQUIRED_FONTS) {
    expect(fonts.some((f) => f.startsWith(family)), `fuente ${family} cargada`).toBe(true);
  }
  expect(pageErrors, 'errores de JavaScript').toEqual([]);
  // Tras la etapa 0 ningún modo debe pedir recursos a Internet (localhost del servidor de desarrollo no cuenta)
  expect(meta.externalRequests, 'peticiones externas').toEqual([]);
  if (mode.offline) {
    expect(blockedByMain, 'el modo --offline-check debe estar activo').not.toBeNull();
    expect(blockedByMain, 'peticiones http(s) bloqueadas por main').toEqual([]);
  }
});
