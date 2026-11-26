import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import type { JyhhDataPaths } from '../config/JyhhPaths.ts';
import { JyhhKeyService, JyhhKeystoreError, type JyhhDpapiPort, type JyhhKeystoreBody } from './JyhhKeyService.ts';
import { jyhhActiveKeyId, jyhhClearActiveKey, jyhhDbKey, jyhhAuxKey, jyhhEncryptionActive, jyhhSetActiveKey } from './JyhhKeyring.ts';
import { jyhhMarkFreshEncrypted, jyhhMigrateToEncrypted, jyhhMigrationComplete, type JyhhMigrationReport } from './JyhhEncryptionMigration.ts';
import { jyhhRecoveryGroups } from './JyhhKeys.ts';

export function jyhhElectronDpapi(
  jyhhSafeStorage: {
    isAsyncEncryptionAvailable(): Promise<boolean>;
    encryptStringAsync(s: string): Promise<Buffer>;
    decryptStringAsync(b: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
  },
  jyhhOpts: { failDecryptForTest?: boolean } = {},
): JyhhDpapiPort {
  return {
    available: () => jyhhSafeStorage.isAsyncEncryptionAvailable(),
    encrypt: (jyhhPlain) => jyhhSafeStorage.encryptStringAsync(jyhhPlain),
    async decrypt(jyhhBlob) {
      if (jyhhOpts.failDecryptForTest) throw new Error('DPAPI simulado: fallo (solo pruebas)');
      return (await jyhhSafeStorage.decryptStringAsync(jyhhBlob)).result;
    },
  };
}

export type JyhhKeyBootReason = 'DPAPI_FAILED' | 'DPAPI_UNAVAILABLE' | 'DAMAGED';

export interface JyhhKeyBootDeps {
  paths: JyhhDataPaths;
  dpapi: JyhhDpapiPort;
  installationId: string;
  log: (m: string) => void;
  testMode: boolean;
  requestRecovery: (reason: JyhhKeyBootReason, attempt: (recoveryKey: string) => Promise<string | null>) => Promise<boolean>;
}

export interface JyhhKeyStatus {
  encrypted: boolean;
  mode: 'cifrado' | 'heredado';
  keyId: string | null;
  recoveryPending: boolean;
  recoveryGeneration: number | null;
  recoveryCreatedAt: string | null;
  authorizedThisDevice: boolean;
  activationPending: boolean;
}

export interface JyhhRecoveryDisplay {
  recoveryKey: string;
  generation: number;
  challenge: [number, number];
}

function jyhhHasExistingData(jyhhPaths: JyhhDataPaths): boolean {
  if (fs.existsSync(jyhhPaths.dbFile)) return true;
  if (fs.existsSync(jyhhPaths.dbBackupsDir) && fs.readdirSync(jyhhPaths.dbBackupsDir).some((jyhhN) => jyhhN.endsWith('.sqlite'))) return true;
  return false;
}

function jyhhPickChallenge(): [number, number] {
  const jyhhA = randomInt(1, 14);
  let jyhhB = randomInt(1, 14);
  while (jyhhB === jyhhA) jyhhB = randomInt(1, 14);
  return jyhhA < jyhhB ? [jyhhA, jyhhB] : [jyhhB, jyhhA];
}

export class JyhhKeyManager {
  readonly keys: JyhhKeyService;
  private pending: (JyhhRecoveryDisplay & { mode: 'current' | 'activation'; body?: JyhhKeystoreBody; dek?: Buffer; keyId?: string }) | null = null;
  migration: JyhhMigrationReport | null = null;

  constructor(private readonly deps: Omit<JyhhKeyBootDeps, 'requestRecovery'>) {
    this.keys = new JyhhKeyService(deps.paths.securityDir, deps.dpapi);
  }

  async boot(jyhhRequestRecovery: JyhhKeyBootDeps['requestRecovery']): Promise<boolean> {
    const { paths: jyhhPaths, log: jyhhLog, installationId: jyhhInstallationId } = this.deps;
    if (this.keys.exists()) {
      let jyhhUnlocked: { dek: Buffer; keyId: string } | null = null;
      try {
        jyhhUnlocked = await this.keys.unlockWithDpapi();
      } catch (jyhhErr) {
        const jyhhReason: JyhhKeyBootReason = jyhhErr instanceof JyhhKeystoreError && (jyhhErr.code === 'DPAPI_UNAVAILABLE' || jyhhErr.code === 'DAMAGED') ? jyhhErr.code : 'DPAPI_FAILED';
        jyhhLog(`[claves] apertura automática no disponible (${jyhhReason}): se pide la clave de recuperación`);
        if (jyhhReason === 'DAMAGED') {
          return jyhhRequestRecovery(jyhhReason, async () => 'El almacén de claves está dañado: la clave de recuperación no puede usarse sin él. Restaura la carpeta «security» desde una copia del equipo.');
        }
        const jyhhOk = await jyhhRequestRecovery(jyhhReason, async (jyhhRk) => {
          try {
            jyhhUnlocked = await this.keys.recoverWithKey(jyhhRk, jyhhInstallationId);
            jyhhLog('[claves] acceso recuperado con la clave de recuperación: este equipo queda autorizado');
            return null;
          } catch (jyhhE) {
            return (jyhhE as Error).message;
          }
        });
        if (!jyhhOk || !jyhhUnlocked) return false;
      }
      const jyhhU = jyhhUnlocked as { dek: Buffer; keyId: string };
      jyhhSetActiveKey(jyhhU.dek, jyhhU.keyId);
      jyhhU.dek.fill(0);
      if (this.keys.read().recoveryConfirmedAt === null) await this.prepareCurrentRecovery();
    } else if (!jyhhHasExistingData(jyhhPaths)) {
      const jyhhFresh = await this.keys.prepareNew(jyhhInstallationId);
      this.keys.write(jyhhFresh.body);
      jyhhSetActiveKey(jyhhFresh.dek, jyhhFresh.keyId);
      jyhhMarkFreshEncrypted(jyhhPaths, jyhhFresh.keyId);
      this.pending = { recoveryKey: jyhhFresh.recoveryKey, generation: jyhhFresh.body.recovery.generation, challenge: jyhhPickChallenge(), mode: 'current' };
      jyhhFresh.dek.fill(0);
      jyhhLog('[claves] instalación nueva: datos cifrados desde el inicio');
    } else {
      jyhhLog('[claves] instalación de las etapas 1–3 sin cifrar (modo heredado, solo datos ficticios)');
      return true;
    }
    const jyhhK = jyhhActiveKeyId()!;
    if (!jyhhMigrationComplete(jyhhPaths, jyhhK) || fs.existsSync(jyhhPaths.dbFile + '.plain-pending')) {
      this.migration = jyhhMigrateToEncrypted(jyhhPaths, { dbKey: jyhhDbKey()!, auxKey: jyhhAuxKey()!.key, keyId: jyhhK });
      this.migration.events.forEach((jyhhE) => jyhhLog(`[claves] ${jyhhE}`));
    }
    if (this.deps.testMode) {
      fs.writeFileSync(path.join(jyhhPaths.securityDir, 'test-db-key.hex'), jyhhDbKey()!.toString('hex'), 'utf8');
    }
    return true;
  }

  private async prepareCurrentRecovery(): Promise<void> {
    const jyhhDekCopy = Buffer.from((await this.keys.unlockWithDpapi()).dek);
    try {
      const jyhhR = await this.keys.regenerateRecovery(jyhhDekCopy);
      this.keys.write(jyhhR.body);
      this.pending = { recoveryKey: jyhhR.recoveryKey, generation: jyhhR.body.recovery.generation, challenge: jyhhPickChallenge(), mode: 'current' };
    } finally {
      jyhhDekCopy.fill(0);
    }
  }

  status(): JyhhKeyStatus {
    const jyhhEnc = jyhhEncryptionActive();
    let jyhhBody: JyhhKeystoreBody | null = null;
    try {
      jyhhBody = this.keys.exists() ? this.keys.read() : null;
    } catch {
      jyhhBody = null;
    }
    return {
      encrypted: jyhhEnc,
      mode: jyhhEnc ? 'cifrado' : 'heredado',
      keyId: jyhhActiveKeyId(),
      recoveryPending: jyhhEnc && (jyhhBody?.recoveryConfirmedAt ?? null) === null,
      recoveryGeneration: jyhhBody?.recovery.generation ?? null,
      recoveryCreatedAt: jyhhBody?.recovery.createdAt ?? null,
      authorizedThisDevice: Boolean(jyhhBody && jyhhBody.authorizedInstallation === this.deps.installationId),
      activationPending: this.pending?.mode === 'activation',
    };
  }

  pendingRecovery(): JyhhRecoveryDisplay | null {
    if (!this.pending) return null;
    const { recoveryKey: jyhhRecoveryKey, generation: jyhhGeneration, challenge: jyhhChallenge } = this.pending;
    return { recoveryKey: jyhhRecoveryKey, generation: jyhhGeneration, challenge: jyhhChallenge };
  }

  private checkChallenge(jyhhAnswers: [string, string]): string | null {
    const jyhhP = this.pending;
    if (!jyhhP) return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const jyhhGroups = jyhhRecoveryGroups(jyhhP.recoveryKey);
    const jyhhNorm = (jyhhS: string) => String(jyhhS ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    const jyhhOk = jyhhAnswers.length === 2 && jyhhNorm(jyhhAnswers[0]) === jyhhGroups[jyhhP.challenge[0] - 1] && jyhhNorm(jyhhAnswers[1]) === jyhhGroups[jyhhP.challenge[1] - 1];
    if (!jyhhOk) {
      jyhhP.challenge = jyhhPickChallenge();
      return 'Los grupos no coinciden. Revisa lo que anotaste (se piden ahora otros dos grupos).';
    }
    return null;
  }

  confirmCurrent(jyhhAnswers: [string, string]): string | null {
    if (this.pending?.mode !== 'current') return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const jyhhErr = this.checkChallenge(jyhhAnswers);
    if (jyhhErr) return jyhhErr;
    this.keys.confirmRecovery(this.pending.generation);
    this.pending = null;
    return null;
  }

  async regenerate(): Promise<JyhhRecoveryDisplay> {
    if (!jyhhEncryptionActive()) throw new Error('El cifrado no está activado.');
    if (this.pending?.mode === 'activation') throw new Error('Hay una activación del cifrado en curso.');
    await this.prepareCurrentRecovery();
    return this.pendingRecovery()!;
  }

  async prepareActivation(): Promise<JyhhRecoveryDisplay> {
    if (jyhhEncryptionActive() || this.keys.exists()) throw new Error('El cifrado ya está activado en esta instalación.');
    const jyhhFresh = await this.keys.prepareNew(this.deps.installationId);
    this.pending?.dek?.fill(0);
    this.pending = { recoveryKey: jyhhFresh.recoveryKey, generation: jyhhFresh.body.recovery.generation, challenge: jyhhPickChallenge(), mode: 'activation', body: jyhhFresh.body, dek: jyhhFresh.dek, keyId: jyhhFresh.keyId };
    return this.pendingRecovery()!;
  }

  confirmActivation(jyhhAnswers: [string, string]): string | null {
    if (this.pending?.mode !== 'activation' || !this.pending.body) return 'No hay ninguna activación pendiente.';
    const jyhhErr = this.checkChallenge(jyhhAnswers);
    if (jyhhErr) return jyhhErr;
    this.keys.write({ ...this.pending.body, recoveryConfirmedAt: new Date().toISOString() });
    this.pending.dek?.fill(0);
    this.pending = null;
    return null;
  }

  cancelActivation(): void {
    if (this.pending?.mode === 'activation') {
      this.pending.dek?.fill(0);
      this.pending = null;
    }
  }

  shutdown(): void {
    this.pending?.dek?.fill(0);
    this.pending = null;
    jyhhClearActiveKey();
  }
}
