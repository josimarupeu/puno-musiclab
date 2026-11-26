import * as nodeCrypto from 'node:crypto';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface InstallationIdentity {
  installationId: string;
  createdAt: string;
  created: boolean;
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
        previousId = parsed.installationId;
      }
    } catch {
    }
    try {
      fs.copyFileSync(file, `${file}.${Date.now()}.anterior`);
    } catch {
    }
  }
  const body: InstallationFile = { format: 1, installationId: newId(), createdAt: new Date().toISOString(), binding };
  writeAtomic(file, body);
  return { installationId: body.installationId, createdAt: body.createdAt, created: true, previousId };
}

const uuidv7 = (nodeCrypto as unknown as { randomUUIDv7?: () => string }).randomUUIDv7;
export function newId(): string {
  if (typeof uuidv7 !== 'function') throw new Error('Este entorno no ofrece crypto.randomUUIDv7 (se requiere Node ≥ 24).');
  return uuidv7();
}
