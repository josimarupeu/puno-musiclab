// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Identidad de la instalación (fuera de la base de datos).
//
// <datos>/installation.json = { format, installationId (UUIDv7), createdAt, binding }
// binding = SHA-256(equipo | usuario de Windows | ruta de datos): si la carpeta se copia a otro equipo o
// a otro usuario, deja de coincidir y se genera un identificador NUEVO (dos instalaciones no comparten id).
// La base guarda en app_metadata.device_id la instalación que la abrió por última vez: si no coincide
// (copia restaurada o traída de otro equipo), la instalación ADOPTA la base y lo registra en la auditoría.
//
// Límite conocido: dos clones idénticos de disco/máquina virtual (mismo equipo, usuario y ruta) no se
// distinguen sin conexión; lo resolverá el registro de equipos de la etapa 9.
import * as nodeCrypto from 'node:crypto';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface InstallationIdentity {
  installationId: string;
  createdAt: string;
  /** El archivo no existía o no correspondía a este equipo: se creó uno nuevo. */
  created: boolean;
  /** Identificador anterior cuando la carpeta venía de otro equipo/usuario. */
  previousId: string | null;
}

interface InstallationFile {
  format: 1;
  installationId: string;
  createdAt: string;
  binding: string;
}

export function machineBinding(root: string): string {
  let user = '';
  try {
    user = os.userInfo().username;
  } catch {
    user = process.env.USERNAME ?? '';
  }
  return createHash('sha256').update(`${os.hostname()}|${user}|${path.resolve(root).toLowerCase()}`, 'utf8').digest('hex');
}

function writeAtomic(file: string, body: InstallationFile): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(body, null, 2), null, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function loadInstallation(file: string, root: string): InstallationIdentity {
  const binding = machineBinding(root);
  let previousId: string | null = null;
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as InstallationFile;
      if (parsed?.format === 1 && UUID_V7.test(parsed.installationId)) {
        if (parsed.binding === binding) {
          return { installationId: parsed.installationId, createdAt: parsed.createdAt, created: false, previousId: null };
        }
        previousId = parsed.installationId; // carpeta copiada a otro equipo/usuario
      }
    } catch {
      /* dañado: se conserva una copia y se crea uno nuevo */
    }
    try {
      fs.copyFileSync(file, `${file}.${Date.now()}.anterior`);
    } catch {
      /* ignorar */
    }
  }
  const body: InstallationFile = { format: 1, installationId: newId(), createdAt: new Date().toISOString(), binding };
  writeAtomic(file, body);
  return { installationId: body.installationId, createdAt: body.createdAt, created: true, previousId };
}

/**
 * UUIDv7 nativo de Node (verificado en Node 24.22.3 de Electron 45.5.0 y en el Node del sistema):
 * ordenable por tiempo, sin dependencias. Los tipos instalados de @types/node aún no lo declaran.
 * Si el entorno no lo ofrece, se detiene el arranque (no hay sustituto silencioso).
 */
const uuidv7 = (nodeCrypto as unknown as { randomUUIDv7?: () => string }).randomUUIDv7;
export function newId(): string {
  if (typeof uuidv7 !== 'function') throw new Error('Este entorno no ofrece crypto.randomUUIDv7 (se requiere Node ≥ 24).');
  return uuidv7();
}
