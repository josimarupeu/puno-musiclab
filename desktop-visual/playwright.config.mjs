// Puno MusicLab · Autor: JYHH · 2026
// Configuración de las pruebas visuales, offline y de micrófono (etapa 0).
// Se ejecutan con el propio Electron (Chromium incluido): no se descargan navegadores.
import { defineConfig } from '@playwright/test';

const routes = /routes\.spec\.mjs$/;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 600_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  // Servidor de desarrollo actual (tsx server.ts → Vite en http://localhost:3000)
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
  projects: [
    // Línea base: se captura con el código sin modificar
    { name: 'baseline-browser', testMatch: routes },
    { name: 'baseline-electron', testMatch: routes },
    // Comprobaciones posteriores a los cambios
    { name: 'browser', testMatch: routes },
    { name: 'electron-dev', testMatch: routes },
    { name: 'electron-prod', testMatch: routes },
    { name: 'packaged', testMatch: routes },
    { name: 'microphone', testMatch: /microphone\.spec\.mjs$/ },
    // Etapa 1 · fase 1.0: compatibilidad de better-sqlite3 (Electron dev y empaquetado)
    { name: 'compat-sqlite', testMatch: /compat[\\/]sqlite-compat\.spec\.mjs$/ },
    // Etapa 1 · fase 1.6: persistencia, importación, errores y recuperación en Electron
    { name: 'persistence', testMatch: /e2e[\\/]persistence\.spec\.mjs$/ },
    // Etapa 2: flujos por módulo con comandos de dominio y equivalencia navegador ↔ Electron
    { name: 'modules', testMatch: /e2e[\\/]modules\.spec\.mjs$/ },
    // Etapa 2: diario local de operaciones pendientes (caídas, reinicios, corrupción)
    { name: 'journal', testMatch: /e2e[\\/]journal\.spec\.mjs$/ },
    { name: 'operations', testMatch: /e2e[\\/]operations\.spec\.mjs$/ },
    { name: 'security', testMatch: /e2e[\\/]security\.spec\.mjs$/ },
  ],
});
