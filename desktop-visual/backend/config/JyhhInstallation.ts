import * as nodeCrypto from 'node:crypto';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface JyhhInstallationIdentity {
  installationId: string;
  createdAt: string;
  created: boolean;
  previousId: string | null;
}

interface JyhhInstallationFile {
  format: 1;
  installationId: string;
  createdAt: string;
  binding: string;
}

export function jyhhMachineBinding(jyhhRoot: string): string {
  let jyhhUser = '';
  try {
    jyhhUser = os.userInfo().username;
  } catch {
    jyhhUser = process.env.USERNAME ?? '';
  }
  return createHash('sha256').update(`${os.hostname()}|${jyhhUser}|${path.resolve(jyhhRoot).toLowerCase()}`, 'utf8').digest('hex');
}

function jyhhWriteAtomic(jyhhFile: string, jyhhBody: JyhhInstallationFile): void {
  const jyhhTmp = `${jyhhFile}.tmp`;
  const jyhhFd = fs.openSync(jyhhTmp, 'w');
  try {
    fs.writeSync(jyhhFd, JSON.stringify(jyhhBody, null, 2), null, 'utf8');
    fs.fsyncSync(jyhhFd);
  } finally {
    fs.closeSync(jyhhFd);
  }
  fs.renameSync(jyhhTmp, jyhhFile);
}

const JYHH_UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function jyhhLoadInstallation(jyhhFile: string, jyhhRoot: string): JyhhInstallationIdentity {
  const jyhhBinding = jyhhMachineBinding(jyhhRoot);
  let jyhhPreviousId: string | null = null;
  if (fs.existsSync(jyhhFile)) {
    try {
      const jyhhParsed = JSON.parse(fs.readFileSync(jyhhFile, 'utf8')) as JyhhInstallationFile;
      if (jyhhParsed?.format === 1 && JYHH_UUID_V7.test(jyhhParsed.installationId)) {
        if (jyhhParsed.binding === jyhhBinding) {
          return { installationId: jyhhParsed.installationId, createdAt: jyhhParsed.createdAt, created: false, previousId: null };
        }
        jyhhPreviousId = jyhhParsed.installationId;
      }
    } catch {
    }
    try {
      fs.copyFileSync(jyhhFile, `${jyhhFile}.${Date.now()}.anterior`);
    } catch {
    }
  }
  const jyhhBody: JyhhInstallationFile = { format: 1, installationId: jyhhNewId(), createdAt: new Date().toISOString(), binding: jyhhBinding };
  jyhhWriteAtomic(jyhhFile, jyhhBody);
  return { installationId: jyhhBody.installationId, createdAt: jyhhBody.createdAt, created: true, previousId: jyhhPreviousId };
}

const jyhhUuidv7 = (nodeCrypto as unknown as { randomUUIDv7?: () => string }).randomUUIDv7;
export function jyhhNewId(): string {
  if (typeof jyhhUuidv7 !== 'function') throw new Error('Este entorno no ofrece crypto.randomUUIDv7 (se requiere Node ≥ 24).');
  return jyhhUuidv7();
}
