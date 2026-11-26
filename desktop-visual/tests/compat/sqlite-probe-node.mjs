// Puno MusicLab · Autor: JYHH · 2026
// Fase 1.0 — better-sqlite3 en Node.js (node tests/compat/sqlite-probe-node.mjs)
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3-multiple-ciphers');
const { runProbe } = require('./sqlite-probe-core.cjs');

const binding = path.resolve(here, '../../node_modules/better-sqlite3/prebuilds', `${process.platform}-${process.arch}.node`);
const result = await runProbe(Database, binding);
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
