// Puno MusicLab · Autor: JYHH · 2026
// Etapa 1 · fase 1.6 — Persistencia real en Electron (modo producción app://, red bloqueada).
// Cada prueba usa una carpeta de datos TEMPORAL (PML_USER_DATA_DIR); nunca %APPDATA%.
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

/** Aplicaciones abiertas por la prueba en curso: se cierran (o se terminan) siempre al acabar. */
const launched = [];

async function launch(userData, { dev = false, env = {} } = {}) {
  const e = { ...process.env, PML_USER_DATA_DIR: userData, ...env };
  delete e.NODE_ENV;
  delete e.ELECTRON_RUN_AS_NODE;
  const args = dev ? [ROOT] : [ROOT, '--prod', '--offline-check'];
  const app = await electron.launch({ args, env: e });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  return { app, page };
}

test.setTimeout(120_000);

test.afterEach(async () => {
  while (launched.length) {
    const app = launched.pop();
    let pid = null;
    try {
      pid = await Promise.race([app.evaluate(() => process.pid), new Promise((r) => setTimeout(() => r(null), 2_000))]);
    } catch {
      /* ya cerrada */
    }
    const closed = await Promise.race([
      app.close().then(() => true, () => true),
      new Promise((r) => setTimeout(() => r(false), 10_000)),
    ]);
    if (!closed && pid) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* ignorar */
      }
    }
  }
});

/** Cierra con el botón de la barra de título (pasa por el vaciado de cambios y la copia al salir). */
async function closeFromUi(app, page) {
  const closed = app.waitForEvent('close');
  await page.getByRole('button', { name: 'Cerrar vista actual' }).click();
  await closed;
}

function readDb(userData, fn) {
  const db = new Database(dbFileOf(userData), { readonly: true, fileMustExist: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

async function waitForDb(userData, predicate, timeout = 10_000) {
  const start = Date.now();
  for (;;) {
    try {
      if (readDb(userData, predicate)) return;
    } catch {
      /* base ocupada un instante: se reintenta */
    }
    if (Date.now() - start > timeout) throw new Error('La base no reflejó el cambio a tiempo');
    await new Promise((r) => setTimeout(r, 150));
  }
}

const nav = (page, label) => page.locator('aside').getByRole('button', { name: label }).first().click();

/** Administración → pestaña Licencias → botón Restaurar datos iniciales (ubicación real en la vista). */
async function setIdleMinutes(page, minutes) {
  await nav(page, 'Configuración');
  await page.getByLabel('Bloquear la sesión tras (minutos de inactividad)').fill(String(minutes));
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(`Bloqueo por inactividad: ${minutes} minutos.`);
}

async function openReset(page) {
  await nav(page, 'Administración');
  await page.getByRole('button', { name: 'Licencias' }).first().click();
  await page.getByRole('button', { name: 'Restaurar datos iniciales' }).click();
}

// Sin modo serial: cada prueba usa su propia carpeta y un fallo no impide ejecutar las demás.

test('persistencia: cambios desde la interfaz sobreviven a cerrar y abrir la aplicación', async () => {
  const userData = tmp('pml-e2e-persist-');
  let { app, page } = await launch(userData);

  // 1) Archivar el primer instrumento (actualización de un registro)
  await nav(page, 'Instrumentos');
  await page.getByRole('button', { name: 'Ver detalles' }).first().click();
  await page.getByRole('button', { name: 'Archivar' }).first().click();
  // 2) Marcar notificaciones como leídas (actualiza varias filas)
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  // 3) Cambiar un ajuste (etapa 3: el rol ya no se elige en la interfaz; se guarda el tiempo de inactividad)
  await page.keyboard.press('Escape');
  await setIdleMinutes(page, 20);

  await waitForDb(userData, (db) => db.prepare("select value_json from settings where key = 'security.idleMinutes'").get()?.value_json === '20');
  await closeFromUi(app, page);

  // En disco: los tres cambios, una copia "close" verificada y nada borrado físicamente
  readDb(userData, (db) => {
    expect(db.prepare('select archived from instruments order by position limit 1').get().archived).toBe(1);
    expect(db.prepare('select count(*) n from notifications where unread = 1 and deleted_at is null').get().n).toBe(0);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  });
  const closeBackups = fs.readdirSync(path.join(userData, 'backups', 'db')).filter((f) => f.endsWith('-close.sqlite'));
  expect(closeBackups.length).toBe(1);

  // Reabrir: la interfaz muestra lo guardado
  ({ app, page } = await launch(userData));
  await expect(page.getByRole('button', { name: /Notificaciones: 0 sin leer/ })).toBeVisible();
  await nav(page, 'Configuración');
  await expect(page.getByLabel('Bloquear la sesión tras (minutos de inactividad)')).toHaveValue('20');
  // El instrumento archivado aparece en la pestaña "Archivados" (la lista principal los oculta)
  const archivedName = readDb(userData, (db) => db.prepare('select name from instruments where archived = 1').get().name);
  await nav(page, 'Instrumentos');
  await page.getByRole('tab', { name: /^Archivados/ }).click();
  await expect(page.getByRole('button', { name: `Restaurar ${archivedName}` })).toBeVisible();
  await closeFromUi(app, page);
});

test('cierre brusco (proceso terminado) tras guardar: la base queda íntegra y conserva el cambio', async () => {
  const userData = tmp('pml-e2e-kill-');
  const { app, page } = await launch(userData);
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await waitForDb(userData, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n === 0);
  const mainPid = await app.evaluate(() => process.pid);
  process.kill(mainPid, 'SIGKILL');
  await app.waitForEvent('close').catch(() => undefined);

  const again = await launch(userData);
  await expect(again.page.getByRole('button', { name: /Notificaciones: 0 sin leer/ })).toBeVisible();
  readDb(userData, (db) => expect(db.pragma('quick_check', { simple: true })).toBe('ok'));
  await closeFromUi(again.app, again.page);
});

test('error de escritura: el cambio no se pierde, se avisa y Ctrl+S lo guarda', async () => {
  const userData = tmp('pml-e2e-ioerr-');
  const { app, page } = await launch(userData);
  await app.evaluate(() => {
    // Las escrituras fallan hasta que el disco «vuelve» (sin carrera con el reintento automático)
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await expect(page.getByRole('status')).toContainText('No se pudieron guardar los últimos cambios');
  // En pantalla el cambio sigue aplicado
  await expect(page.getByRole('button', { name: /Notificaciones: 0 sin leer/ })).toBeVisible();
  readDb(userData, (db) => expect(db.prepare('select count(*) n from notifications where unread = 1').get().n).toBeGreaterThan(0));
  // Más cambios mientras hay un fallo pendiente
  await page.keyboard.press('Escape');
  // Archivar un instrumento mientras hay un fallo pendiente
  const archivedBefore = readDb(userData, (db) => db.prepare('select count(*) n from instruments where archived = 1').get().n);
  await nav(page, 'Instrumentos');
  await page.getByRole('button', { name: 'Ver detalles' }).first().click();
  await page.getByRole('button', { name: 'Archivar' }).first().click();
  // Ninguno de los dos cambios se guardó todavía
  readDb(userData, (db) => expect(db.prepare('select count(*) n from instruments where archived = 1').get().n).toBe(archivedBefore));
  // El disco vuelve: reintento manual
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0;
  });
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status')).toContainText('Los cambios pendientes se guardaron correctamente');
  await waitForDb(
    userData,
    (db) =>
      db.prepare('select count(*) n from notifications where unread = 1').get().n === 0 &&
      db.prepare('select count(*) n from instruments where archived = 1').get().n === archivedBefore + 1
  );
  await closeFromUi(app, page);
});

test('restaurar datos iniciales: copia previa + sustitución transaccional; el localStorage no se toca', async () => {
  const userData = tmp('pml-e2e-reset-');
  const { app, page } = await launch(userData);
  await page.evaluate((k) => localStorage.setItem(k, '{"marca":"no-tocar"}'), LEGACY_KEY);
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await waitForDb(userData, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n === 0);
  await page.keyboard.press('Escape');

  await openReset(page);
  await expect(page.getByRole('status')).toContainText('Datos académicos restaurados al estado inicial');
  await expect(page.getByRole('button', { name: /Notificaciones: [1-9]\d* sin leer/ })).toBeVisible();
  expect(fs.readdirSync(path.join(userData, 'backups', 'db')).some((f) => f.endsWith('-pre-reset.sqlite'))).toBe(true);
  expect(await page.evaluate((k) => localStorage.getItem(k), LEGACY_KEY)).toBe('{"marca":"no-tocar"}');
  await closeFromUi(app, page);
});

test('restauración desde archivo: un JSON inválido se rechaza sin cambios; uno válido se aplica y persiste', async () => {
  const userData = tmp('pml-e2e-restore-');
  const { app, page } = await launch(userData);
  await nav(page, 'Funcionamiento Offline');
  await page.getByRole('button', { name: 'Copias de seguridad' }).first().click();
  const input = page.locator('input[type="file"][accept=".pmlbak,.json"]');
  expect(await input.count()).toBe(1);

  const dir = tmp('pml-e2e-files-');
  const invalid = path.join(dir, 'invalida.json');
  fs.writeFileSync(invalid, JSON.stringify({ courses: [{ id: 'x', title: 'incompleto' }] }));
  const before = readDb(userData, (db) => db.prepare('select count(*) n from courses where deleted_at is null').get().n);
  await input.setInputFiles(invalid);
  await expect(page.getByRole('status')).toContainText('no tiene un formato válido');
  readDb(userData, (db) => expect(db.prepare('select count(*) n from courses where deleted_at is null').get().n).toBe(before));

  // Válido: los cursos actuales (leídos de la base) con un título cambiado y uno menos (borrado lógico)
  const courses = readDb(userData, (db) => db.prepare('select id from courses where deleted_at is null order by position').all());
  const valid = path.join(dir, 'valida.json');
  const exported = readDb(userData, (db) =>
    db.prepare('select * from courses where deleted_at is null order by position').all()
  );
  const asEntities = exported.map((r) => ({
    id: r.id, code: r.code, title: r.title, instrument: r.instrument, level: r.level, teacher: r.teacher,
    duration: r.duration, description: r.description, objectives: JSON.parse(r.objectives_json),
    studentsCount: r.students_count, progress: r.progress, status: r.status, ...(r.image ? { image: r.image } : {}),
  }));
  asEntities[0].title = 'Curso restaurado desde archivo';
  const removedId = asEntities[asEntities.length - 1].id;
  fs.writeFileSync(valid, JSON.stringify({ courses: asEntities.slice(0, -1) }));
  await input.setInputFiles(valid);
  await expect(page.getByRole('status')).toContainText('Datos restaurados desde la copia de seguridad');
  await waitForDb(userData, (db) => db.prepare('select title from courses where id = ?').get(asEntities[0].id).title === 'Curso restaurado desde archivo');
  readDb(userData, (db) => {
    expect(db.prepare('select deleted_at from courses where id = ?').get(removedId).deleted_at).not.toBeNull();
    expect(db.prepare('select count(*) n from courses where deleted_at is null').get().n).toBe(courses.length - 1);
  });
  await closeFromUi(app, page);
});

test('importación del localStorage anterior: copia, importación única y localStorage intacto', async () => {
  const userData = tmp('pml-e2e-legacy-');
  // 1) Primer arranque solo para escribir el valor "anterior" en el localStorage del origen app://
  let { app, page } = await launch(userData);
  const seed = await page.evaluate(async () => {
    const r = await window.punoDesktop.db.resetDemo();
    return r.ok ? r.value : null;
  });
  const legacy = {
    ...seed,
    instruments: [{ ...seed.instruments[0], id: 'inst-legacy', code: 'INST-500', name: 'Pinkillo del aula (anterior)' }, ...seed.instruments],
    activeRole: 'estudiante',
  };
  const raw = JSON.stringify(legacy);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [LEGACY_KEY, raw]);
  await closeFromUi(app, page);
  // Se elimina SOLO la base de esta carpeta temporal de prueba para simular la primera ejecución con SQLite
  fs.rmSync(path.join(userData, 'data'), { recursive: true, force: true });
  fs.rmSync(path.join(userData, 'backups'), { recursive: true, force: true });

  // 2) Arranque con SQLite: importa
  ({ app, page } = await launch(userData));
  await nav(page, 'Instrumentos');
  await expect(page.getByText('Pinkillo del aula (anterior)').first()).toBeVisible();
  // Etapa 3: el rol del almacenamiento anterior se conserva en la base, pero la vista la decide la sesión
  await expect(page.getByRole('button', { name: /Prof\. Carlos Mamani/ }).first()).toBeVisible();
  readDb(userData, (db) => expect(db.prepare("select value_json from settings where key = 'activeRole'").get().value_json).toBe('"estudiante"'));
  expect(await page.evaluate((k) => localStorage.getItem(k), LEGACY_KEY)).toBe(raw);
  const legacyFiles = fs.readdirSync(path.join(userData, 'backups', 'legacy'));
  expect(legacyFiles.length).toBe(1);
  expect(fs.readFileSync(path.join(userData, 'backups', 'legacy', legacyFiles[0]), 'utf8')).toBe(raw);
  await closeFromUi(app, page);
  readDb(userData, (db) => {
    const rows = db.prepare('select status, imported_counts_json from legacy_imports').all();
    expect(rows.map((r) => r.status)).toEqual(['imported']);
    expect(JSON.parse(rows[0].imported_counts_json).instruments).toBe(legacy.instruments.length);
    expect(db.prepare("select value from app_metadata where key = 'data_initialized'").get().value).toBe('legacy-import');
  });

  // 3) Tercer arranque: no reimporta
  ({ app, page } = await launch(userData));
  await closeFromUi(app, page);
  readDb(userData, (db) => expect(db.prepare('select count(*) n from legacy_imports').get().n).toBe(1));
  expect(fs.readdirSync(path.join(userData, 'backups', 'legacy')).length).toBe(1);
});

test('importación fallida: se revierte, se registra y la app se cierra sin borrar nada', async () => {
  const userData = tmp('pml-e2e-legacyfail-');
  let { app, page } = await launch(userData);
  const raw = JSON.stringify({ activeRole: 'estudiante' });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [LEGACY_KEY, raw]);
  await closeFromUi(app, page);
  fs.rmSync(path.join(userData, 'data'), { recursive: true, force: true });
  fs.rmSync(path.join(userData, 'backups'), { recursive: true, force: true });

  const e = { ...process.env, PML_USER_DATA_DIR: userData, PML_TEST_FAIL_IMPORT: '1', PML_TEST_IMPORT_FAILURE: 'quit' };
  delete e.NODE_ENV;
  delete e.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: [ROOT, '--prod', '--offline-check'], env: e });
  await app.waitForEvent('close', { timeout: 30_000 });
  readDb(userData, (db) => {
    expect(db.prepare('select status from legacy_imports').all().map((r) => r.status)).toEqual(['failed']);
    expect(db.prepare('select count(*) n from instruments').get().n).toBe(0);
  });
  expect(fs.readdirSync(path.join(userData, 'backups', 'legacy')).length).toBe(1);

  // Al arrancar de nuevo sin el fallo simulado, se importa correctamente
  ({ app, page } = await launch(userData));
  await expect(page.getByRole('button', { name: /Prof\. Carlos Mamani/ }).first()).toBeVisible();
  readDb(userData, (db) => {
    expect(db.prepare('select status from legacy_imports order by id').all().map((r) => r.status)).toEqual(['failed', 'imported']);
    expect(db.prepare("select value_json from settings where key = 'activeRole'").get().value_json).toBe('"estudiante"');
  });
  expect(await page.evaluate((k) => localStorage.getItem(k), LEGACY_KEY)).toBe(raw);
  await closeFromUi(app, page);
});

test('base dañada al arrancar: se conserva el archivo dañado y se restaura una copia verificada', async () => {
  const userData = tmp('pml-e2e-corrupt-');
  let { app, page } = await launch(userData);
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await waitForDb(userData, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n === 0);
  await closeFromUi(app, page); // copia "close"
  const fd = fs.openSync(dbFileOf(userData), 'r+');
  fs.writeSync(fd, Buffer.from('DANADO-POR-LA-PRUEBA-E2E--------'), 0, 32, 0);
  fs.closeSync(fd);
  const damaged = fs.readFileSync(dbFileOf(userData));

  ({ app, page } = await launch(userData, { env: { PML_TEST_RECOVERY: 'restore' } }));
  await expect(page.getByRole('button', { name: /Notificaciones: 0 sin leer/ })).toBeVisible();
  const corruptDirs = fs.readdirSync(path.join(userData, 'backups', 'corrupt'));
  expect(corruptDirs.length).toBe(1);
  expect(fs.readFileSync(path.join(userData, 'backups', 'corrupt', corruptDirs[0], 'puno-musiclab.sqlite'))).toEqual(damaged);
  await closeFromUi(app, page);
});

test('base dañada SIN copia válida: la app se detiene y no crea una base nueva', async () => {
  const userData = tmp('pml-e2e-corrupt-nobackup-');
  fs.mkdirSync(path.join(userData, 'data'), { recursive: true });
  fs.writeFileSync(dbFileOf(userData), 'esto no es una base de datos '.repeat(500));
  const original = fs.readFileSync(dbFileOf(userData));
  const e = { ...process.env, PML_USER_DATA_DIR: userData, PML_TEST_RECOVERY: 'restore' };
  delete e.NODE_ENV;
  delete e.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [ROOT, '--prod', '--offline-check'], env: e });
  await app.waitForEvent('close', { timeout: 30_000 });
  expect(fs.existsSync(dbFileOf(userData))).toBe(false);
  const corruptDirs = fs.readdirSync(path.join(userData, 'backups', 'corrupt'));
  expect(fs.readFileSync(path.join(userData, 'backups', 'corrupt', corruptDirs[0], 'puno-musiclab.sqlite'))).toEqual(original);
});

// ---------------------------------------------------------------- auditoría: puntos 1 a 4

/** Registra en la página cualquier escritura real en localStorage/sessionStorage. */
const STORAGE_MONITOR = () => {
  window.__storageWrites = [];
  const proto = Storage.prototype;
  for (const m of ['setItem', 'removeItem', 'clear']) {
    const orig = proto[m];
    proto[m] = function (...args) {
      window.__storageWrites.push(`${this === window.localStorage ? 'localStorage' : 'sessionStorage'}.${m}(${String(args[0] ?? '')})`);
      return orig.apply(this, args);
    };
  }
};

test('Electron: ninguna operación escribe en localStorage y el valor anterior queda intacto (puntos 2, 3 y 5)', async () => {
  const userData = tmp('pml-e2e-nols-');
  const { app, page } = await launch(userData);
  const legacyValue = JSON.stringify({ marca: 'valor-anterior-no-tocar', activeRole: 'docente' });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [LEGACY_KEY, legacyValue]); // preparación de la prueba
  await page.addInitScript(STORAGE_MONITOR);
  await page.reload(); // nuevo arranque del renderer: lee el localStorage, bootstrap, montaje
  await page.locator('aside').waitFor();

  // Operaciones que antes escribían el snapshot completo en localStorage
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await page.keyboard.press('Escape');
  await nav(page, 'Instrumentos');
  await page.getByRole('button', { name: 'Ver detalles' }).first().click();
  await page.getByRole('button', { name: 'Archivar' }).first().click();
  await openReset(page);
  await expect(page.getByRole('status')).toContainText('Datos académicos restaurados');
  await waitForDb(userData, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n > 0);

  expect(await page.evaluate(() => window.__storageWrites)).toEqual([]);
  expect(await page.evaluate((k) => localStorage.getItem(k), LEGACY_KEY)).toBe(legacyValue);
  // Punto 1: una sola instancia de la interfaz montada
  expect(await page.evaluate(() => [document.getElementById('root').childElementCount, document.querySelectorAll('aside').length])).toEqual([1, 1]);
  await closeFromUi(app, page);
});

test('Navegador (sin Electron): se conserva localStorage como almacenamiento y la interfaz se monta una vez', async () => {
  const userData = tmp('pml-e2e-browser-');
  const e = { ...process.env, PML_USER_DATA_DIR: userData };
  delete e.NODE_ENV;
  delete e.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ args: [path.join(ROOT, 'tests', 'visual', 'host-browser.mjs')], env: e });
  launched.push(app);
  const page = await app.firstWindow();
  await page.locator('aside').waitFor({ timeout: 30_000 });
  expect(await page.evaluate(() => typeof window.punoDesktop)).toBe('undefined');
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await expect
    .poll(async () => page.evaluate((k) => {
      const v = JSON.parse(localStorage.getItem(k) ?? 'null');
      return v ? v.notifications.every((n) => n.unread === false) : false;
    }, LEGACY_KEY))
    .toBe(true);
  expect(await page.evaluate(() => [document.getElementById('root').childElementCount, document.querySelectorAll('aside').length])).toEqual([1, 1]);
  // No se creó ninguna base SQLite en el modo navegador
  expect(fs.existsSync(dbFileOf(userData))).toBe(false);
});

test('cierre con un guardado pendiente que falla una vez: la ventana espera, guarda y después cierra (punto 4)', async () => {
  const userData = tmp('pml-e2e-closewait-');
  const { app, page } = await launch(userData);
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1;
  });
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await expect(page.getByRole('status')).toContainText('No se pudieron guardar');
  readDb(userData, (db) => expect(db.prepare('select count(*) n from notifications where unread = 1').get().n).toBeGreaterThan(0));
  // Cerrar inmediatamente: el cierre reintenta el guardado ANTES de cerrar SQLite
  await page.keyboard.press('Escape');
  await closeFromUi(app, page);
  readDb(userData, (db) => {
    expect(db.prepare('select count(*) n from notifications where unread = 1').get().n).toBe(0);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  });
  // La copia al cerrar se hizo DESPUÉS de guardar: también contiene el cambio
  const closeCopy = fs.readdirSync(path.join(userData, 'backups', 'db')).find((f) => f.endsWith('-close.sqlite'));
  const copy = new Database(path.join(userData, 'backups', 'db', closeCopy), { readonly: true });
  expect(copy.prepare('select count(*) n from notifications where unread = 1').get().n).toBe(0);
  copy.close();
});

test('cierre con un guardado imposible: "Cancelar" mantiene la app abierta y no se pierde nada (punto 4)', async () => {
  const userData = tmp('pml-e2e-closecancel-');
  const { app, page } = await launch(userData, { env: { PML_TEST_CLOSE_UNSAVED: '2' } });
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 1000;
  });
  await page.getByRole('button', { name: /Notificaciones: \d+ sin leer/ }).click();
  await page.getByRole('button', { name: 'Marcar leídas' }).click();
  await page.keyboard.press('Escape');
  let closed = false;
  app.once('close', () => (closed = true));
  await page.getByRole('button', { name: 'Cerrar vista actual' }).click();
  await page.waitForTimeout(6_000);
  expect(closed, 'la ventana sigue abierta').toBe(false);
  await expect(page.getByRole('button', { name: /Notificaciones: 0 sin leer/ })).toBeVisible();
  // Se resuelve el problema y se reintenta
  await app.evaluate(() => {
    globalThis.__pmlTestHooks.failNextWrites = 0;
  });
  await page.keyboard.press('Control+s');
  await waitForDb(userData, (db) => db.prepare('select count(*) n from notifications where unread = 1').get().n === 0);
  await closeFromUi(app, page);
});
