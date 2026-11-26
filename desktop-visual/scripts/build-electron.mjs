// Puno MusicLab · Autor: JYHH · 2026
// Compila el backend del proceso principal (TypeScript) en dist-electron/backend.mjs.
// better-sqlite3-multiple-ciphers (motor SQLite con cifrado, etapa 4) y electron quedan fuera del bundle (módulo nativo / proporcionado por Electron).
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [path.join(ROOT, 'backend', 'index.ts')],
  outfile: path.join(ROOT, 'dist-electron', 'backend.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['electron', 'better-sqlite3-multiple-ciphers'],
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info',
});
