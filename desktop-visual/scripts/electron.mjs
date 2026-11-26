// Puno MusicLab · Autor: JYHH · 2026
// Lanzador multiplataforma de Electron para Puno MusicLab (funciona en cmd, PowerShell y bash).
//   node scripts/electron.mjs dev            → servidor de desarrollo (tsx server.ts) + Electron
//   node scripts/electron.mjs prod           → Electron sirviendo dist/ por app:// (requiere build)
//   node scripts/electron.mjs offline-check  → como prod, bloqueando toda petición http(s)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
const mode = process.argv[2] ?? 'dev';

function runElectron(args, env = {}) {
  const childEnv = { ...process.env, ...env };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronPath, [ROOT, ...args], { stdio: 'inherit', env: childEnv, windowsHide: false });
  return new Promise((resolve) => child.on('exit', (code) => resolve(code ?? 0)));
}

async function waitForServer(url, timeoutMs = 120_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // aún no responde
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`El servidor de desarrollo no respondió en ${url}`);
}

async function main() {
  if (mode === 'dev') {
    const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const server = spawn(process.execPath, [tsxCli, 'server.ts'], { cwd: ROOT, stdio: 'inherit' });
    const stopServer = () => {
      if (!server.killed) server.kill();
    };
    process.on('SIGINT', stopServer);
    process.on('SIGTERM', stopServer);
    try {
      await waitForServer(DEV_URL);
      const code = await runElectron([], { VITE_DEV_SERVER_URL: DEV_URL });
      stopServer();
      process.exit(code);
    } catch (err) {
      stopServer();
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    }
  }

  if (mode === 'prod' || mode === 'offline-check') {
    if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
      console.error('No existe dist/index.html. Ejecuta antes "npm run build".');
      process.exit(1);
    }
    const args = mode === 'offline-check' ? ['--prod', '--offline-check'] : ['--prod'];
    process.exit(await runElectron(args));
  }

  console.error(`Modo desconocido: ${mode}. Usa dev, prod u offline-check.`);
  process.exit(1);
}

main();
