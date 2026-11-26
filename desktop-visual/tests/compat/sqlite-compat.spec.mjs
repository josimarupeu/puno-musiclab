// Puno MusicLab · Autor: JYHH · 2026
// Etapa 1 · fase 1.0 — motor SQLite (better-sqlite3-multiple-ciphers desde la etapa 4) dentro del PROCESO PRINCIPAL real de Electron 45,
// en desarrollo y en el ejecutable empaquetado. No modifica la aplicación: la prueba
// se inyecta con Playwright (app.evaluate) y usa una base temporal en %TEMP%.
import { test, expect, _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PROBE_CORE = path.join(HERE, 'sqlite-probe-core.cjs');
const PACKAGED_DIR = path.join(ROOT, 'release', 'win-unpacked');
const PACKAGED_EXE = path.join(PACKAGED_DIR, 'Puno MusicLab.exe');
const require = createRequire(import.meta.url);

const TARGETS = [
  { name: 'Electron 45 (desarrollo)', launch: { args: [ROOT] } },
  { name: 'Ejecutable empaquetado', launch: { executablePath: PACKAGED_EXE, args: [] }, packaged: true },
];

/** Módulos .node realmente cargados por el proceso (Windows), vistos por el sistema operativo. */
function loadedNativeModules(pid) {
  const out = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).Modules | Where-Object { $_.FileName -like '*.node' } | ForEach-Object { $_.FileName }`],
    { encoding: 'utf8' }
  );
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

for (const target of TARGETS) {
  test(`motor SQLite (better-sqlite3-multiple-ciphers) en ${target.name}`, async () => {
    if (target.packaged && !fs.existsSync(PACKAGED_EXE)) {
      test.skip(true, 'Falta release/win-unpacked: ejecuta "npm run electron:pack".');
    }

    if (target.packaged) {
      // Contenido del asar y de la carpeta extraída
      const asar = require('@electron/asar');
      const files = asar.listPackage(path.join(PACKAGED_DIR, 'resources', 'app.asar')).map((f) => f.replace(/\\/g, '/'));
      const nm = files.filter((f) => f.startsWith('/node_modules/'));
      const foreign = nm.filter((f) => !f.startsWith('/node_modules/better-sqlite3-multiple-ciphers'));
      expect(foreign, 'node_modules ajenos dentro del asar').toEqual([]);
      expect(nm).toContain('/node_modules/better-sqlite3-multiple-ciphers/lib/index.js');
      expect(nm.filter((f) => f.endsWith('.node'))).toEqual(['/node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node']);
      expect(nm.some((f) => /\/(src|deps)\//.test(f)), 'fuentes C/C++ empaquetadas').toBe(false);
      const unpacked = path.join(PACKAGED_DIR, 'resources', 'app.asar.unpacked', 'node_modules', 'better-sqlite3-multiple-ciphers', 'prebuilds', 'win32-x64.node');
      expect(fs.existsSync(unpacked), 'binario extraído en app.asar.unpacked').toBe(true);
      const srcHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node'))).digest('hex');
      const outHash = require('node:crypto').createHash('sha256').update(fs.readFileSync(unpacked)).digest('hex');
      expect(outHash, 'binario extraído idéntico al de node_modules').toBe(srcHash);
      console.log(`[${target.name}] asar: ${files.length} archivos · node_modules: ${nm.length} (solo better-sqlite3-multiple-ciphers) · binario extraído OK (sha256 ${outHash.slice(0, 16)}…)`);
    }

    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pml-compat-'));
    const env = { ...process.env, PML_USER_DATA_DIR: userData };
    delete env.NODE_ENV;
    delete env.ELECTRON_RUN_AS_NODE;
    // En el empaquetado, la carpeta aislada solo se acepta con --offline-check (etapa 0)
    const args = target.packaged ? ['--offline-check'] : [...target.launch.args, '--prod', '--offline-check'];
    const app = await electron.launch({ executablePath: target.launch.executablePath, args, env });

    // La aplicación de la etapa 0 sigue abriendo normalmente
    const page = await app.firstWindow();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    // Etapa 3: el ejecutable empaquetado no tiene sesión de prueba; abrir «normalmente» es mostrar la
    // configuración inicial real (sin cuentas predeterminadas). Sin empaquetar, la sesión de prueba abre la app.
    if (target.packaged) await page.getByRole('heading', { name: 'Configuración inicial' }).waitFor({ timeout: 30_000 });
    else await page.locator('aside').waitFor();

    const result = await app.evaluate(async ({ app: electronApp }, probeCorePath) => {
      const { createRequire } = process.getBuiltinModule('node:module');
      const nodePath = process.getBuiltinModule('node:path');
      const appRequire = createRequire(nodePath.join(electronApp.getAppPath(), 'package.json'));
      const resolved = appRequire.resolve('better-sqlite3-multiple-ciphers');
      const Database = appRequire('better-sqlite3-multiple-ciphers');
      const { runProbe } = createRequire(probeCorePath)(probeCorePath);
      const probe = await runProbe(Database, null);
      return { ...probe, resolved, appPath: electronApp.getAppPath(), isPackaged: electronApp.isPackaged, mainPid: process.pid };
    }, PROBE_CORE);

    // PID del proceso principal real (app.process().pid de Playwright no lo es en Windows)
    const natives = loadedNativeModules(result.mainPid);
    await app.close();
    fs.rmSync(userData, { recursive: true, force: true });

    console.log(`[${target.name}] ${JSON.stringify({ ...result, nativeLoadedByOS: natives }, null, 2)}`);

    expect(result.error, 'error de la prueba').toBeUndefined();
    expect(result.runtime.electron).toBe('45.5.0');
    expect(result.runtime.modules).toBe('150');
    expect(result.isPackaged).toBe(Boolean(target.packaged));
    expect(result.ok, 'todas las comprobaciones de SQLite').toBe(true);
    expect(result.tempCleaned).toBe(true);
    expect(natives.filter((n) => /better-sqlite3-multiple-ciphers[\\/]prebuilds[\\/]win32-x64\.node$/i.test(n)), 'binario cargado por el proceso').toHaveLength(1);
    if (target.packaged) {
      expect(result.resolved).toContain(`app.asar${path.sep}node_modules${path.sep}better-sqlite3-multiple-ciphers`);
      expect(natives.some((n) => /app\.asar\.unpacked[\\/]node_modules[\\/]better-sqlite3-multiple-ciphers[\\/]/i.test(n)), 'cargado desde app.asar.unpacked').toBe(true);
    }
    expect(pageErrors).toEqual([]);
  });
}
