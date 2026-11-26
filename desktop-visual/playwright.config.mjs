import { defineConfig } from '@playwright/test';

const routes = /routes\.spec\.mjs$/;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  timeout: 600_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
  projects: [
    { name: 'baseline-browser', testMatch: routes },
    { name: 'baseline-electron', testMatch: routes },
    { name: 'browser', testMatch: routes },
    { name: 'electron-dev', testMatch: routes },
    { name: 'electron-prod', testMatch: routes },
    { name: 'packaged', testMatch: routes },
    { name: 'microphone', testMatch: /microphone\.spec\.mjs$/ },
    { name: 'compat-sqlite', testMatch: /compat[\\/]sqlite-compat\.spec\.mjs$/ },
    { name: 'persistence', testMatch: /e2e[\\/]persistence\.spec\.mjs$/ },
    { name: 'modules', testMatch: /e2e[\\/]modules\.spec\.mjs$/ },
    { name: 'journal', testMatch: /e2e[\\/]journal\.spec\.mjs$/ },
    { name: 'operations', testMatch: /e2e[\\/]operations\.spec\.mjs$/ },
    { name: 'security', testMatch: /e2e[\\/]security\.spec\.mjs$/ },
  ],
});
