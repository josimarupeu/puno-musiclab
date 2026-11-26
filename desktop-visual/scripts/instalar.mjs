import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^npm_config_allow[_-]scripts/i.test(k)) delete env[k];

const run = (cmd) => execSync(cmd, { cwd: ROOT, env, stdio: 'inherit' });
run('npm install');
run('node node_modules/electron/install.js');
console.log('\nListo. Ahora ejecuta: npm run electron:preview');
