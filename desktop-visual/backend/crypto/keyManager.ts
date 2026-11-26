import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import type { DataPaths } from '../database/paths.ts';
import { KeyService, KeystoreError, type DpapiPort, type KeystoreBody } from './keyService.ts';
import { activeKeyId, clearActiveKey, dbKey, auxKey, encryptionActive, setActiveKey } from './keyring.ts';
import { markFreshEncrypted, migrateToEncrypted, migrationComplete, type MigrationReport } from './encryptionMigration.ts';
import { recoveryGroups } from './keys.ts';

export function electronDpapi(
  safeStorage: {
    isAsyncEncryptionAvailable(): Promise<boolean>;
    encryptStringAsync(s: string): Promise<Buffer>;
    decryptStringAsync(b: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
  },
  opts: { failDecryptForTest?: boolean } = {},
): DpapiPort {
  return {
    available: () => safeStorage.isAsyncEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptStringAsync(plain),
    async decrypt(blob) {
      if (opts.failDecryptForTest) throw new Error('DPAPI simulado: fallo (solo pruebas)');
      return (await safeStorage.decryptStringAsync(blob)).result;
    },
  };
}

export type KeyBootReason = 'DPAPI_FAILED' | 'DPAPI_UNAVAILABLE' | 'DAMAGED';

export interface KeyBootDeps {
  paths: DataPaths;
  dpapi: DpapiPort;
  installationId: string;
  log: (m: string) => void;
  testMode: boolean;
  requestRecovery: (reason: KeyBootReason, attempt: (recoveryKey: string) => Promise<string | null>) => Promise<boolean>;
}

export interface KeyStatus {
  encrypted: boolean;
  mode: 'cifrado' | 'heredado';
  keyId: string | null;
  recoveryPending: boolean;
  recoveryGeneration: number | null;
  recoveryCreatedAt: string | null;
  authorizedThisDevice: boolean;
  activationPending: boolean;
}

export interface RecoveryDisplay {
  recoveryKey: string;
  generation: number;
  challenge: [number, number];
}

function hasExistingData(paths: DataPaths): boolean {
  if (fs.existsSync(paths.dbFile)) return true;
  if (fs.existsSync(paths.dbBackupsDir) && fs.readdirSync(paths.dbBackupsDir).some((n) => n.endsWith('.sqlite'))) return true;
  return false;
}

function pickChallenge(): [number, number] {
  const a = randomInt(1, 14);
  let b = randomInt(1, 14);
  while (b === a) b = randomInt(1, 14);
  return a < b ? [a, b] : [b, a];
}

export class KeyManager {
  readonly keys: KeyService;
  private pending: (RecoveryDisplay & { mode: 'current' | 'activation'; body?: KeystoreBody; dek?: Buffer; keyId?: string }) | null = null;
  migration: MigrationReport | null = null;

  constructor(private readonly deps: Omit<KeyBootDeps, 'requestRecovery'>) {
    this.keys = new KeyService(deps.paths.securityDir, deps.dpapi);
  }

  async boot(requestRecovery: KeyBootDeps['requestRecovery']): Promise<boolean> {
    const { paths, log, installationId } = this.deps;
    if (this.keys.exists()) {
      let unlocked: { dek: Buffer; keyId: string } | null = null;
      try {
        unlocked = await this.keys.unlockWithDpapi();
      } catch (err) {
        const reason: KeyBootReason = err instanceof KeystoreError && (err.code === 'DPAPI_UNAVAILABLE' || err.code === 'DAMAGED') ? err.code : 'DPAPI_FAILED';
        log(`[claves] apertura automática no disponible (${reason}): se pide la clave de recuperación`);
        if (reason === 'DAMAGED') {
          return requestRecovery(reason, async () => 'El almacén de claves está dañado: la clave de recuperación no puede usarse sin él. Restaura la carpeta «security» desde una copia del equipo.');
        }
        const ok = await requestRecovery(reason, async (rk) => {
          try {
            unlocked = await this.keys.recoverWithKey(rk, installationId);
            log('[claves] acceso recuperado con la clave de recuperación: este equipo queda autorizado');
            return null;
          } catch (e) {
            return (e as Error).message;
          }
        });
        if (!ok || !unlocked) return false;
      }
      const u = unlocked as { dek: Buffer; keyId: string };
      setActiveKey(u.dek, u.keyId);
      u.dek.fill(0);
      if (this.keys.read().recoveryConfirmedAt === null) await this.prepareCurrentRecovery();
    } else if (!hasExistingData(paths)) {
      const fresh = await this.keys.prepareNew(installationId);
      this.keys.write(fresh.body);
      setActiveKey(fresh.dek, fresh.keyId);
      markFreshEncrypted(paths, fresh.keyId);
      this.pending = { recoveryKey: fresh.recoveryKey, generation: fresh.body.recovery.generation, challenge: pickChallenge(), mode: 'current' };
      fresh.dek.fill(0);
      log('[claves] instalación nueva: datos cifrados desde el inicio');
    } else {
      log('[claves] instalación de las etapas 1–3 sin cifrar (modo heredado, solo datos ficticios)');
      return true;
    }
    const k = activeKeyId()!;
    if (!migrationComplete(paths, k) || fs.existsSync(paths.dbFile + '.plain-pending')) {
      this.migration = migrateToEncrypted(paths, { dbKey: dbKey()!, auxKey: auxKey()!.key, keyId: k });
      this.migration.events.forEach((e) => log(`[claves] ${e}`));
    }
    if (this.deps.testMode) {
      fs.writeFileSync(path.join(paths.securityDir, 'test-db-key.hex'), dbKey()!.toString('hex'), 'utf8');
    }
    return true;
  }

  private async prepareCurrentRecovery(): Promise<void> {
    const dekCopy = Buffer.from((await this.keys.unlockWithDpapi()).dek);
    try {
      const r = await this.keys.regenerateRecovery(dekCopy);
      this.keys.write(r.body);
      this.pending = { recoveryKey: r.recoveryKey, generation: r.body.recovery.generation, challenge: pickChallenge(), mode: 'current' };
    } finally {
      dekCopy.fill(0);
    }
  }

  status(): KeyStatus {
    const enc = encryptionActive();
    let body: KeystoreBody | null = null;
    try {
      body = this.keys.exists() ? this.keys.read() : null;
    } catch {
      body = null;
    }
    return {
      encrypted: enc,
      mode: enc ? 'cifrado' : 'heredado',
      keyId: activeKeyId(),
      recoveryPending: enc && (body?.recoveryConfirmedAt ?? null) === null,
      recoveryGeneration: body?.recovery.generation ?? null,
      recoveryCreatedAt: body?.recovery.createdAt ?? null,
      authorizedThisDevice: Boolean(body && body.authorizedInstallation === this.deps.installationId),
      activationPending: this.pending?.mode === 'activation',
    };
  }

  pendingRecovery(): RecoveryDisplay | null {
    if (!this.pending) return null;
    const { recoveryKey, generation, challenge } = this.pending;
    return { recoveryKey, generation, challenge };
  }

  private checkChallenge(answers: [string, string]): string | null {
    const p = this.pending;
    if (!p) return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const groups = recoveryGroups(p.recoveryKey);
    const norm = (s: string) => String(s ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    const ok = answers.length === 2 && norm(answers[0]) === groups[p.challenge[0] - 1] && norm(answers[1]) === groups[p.challenge[1] - 1];
    if (!ok) {
      p.challenge = pickChallenge();
      return 'Los grupos no coinciden. Revisa lo que anotaste (se piden ahora otros dos grupos).';
    }
    return null;
  }

  confirmCurrent(answers: [string, string]): string | null {
    if (this.pending?.mode !== 'current') return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const err = this.checkChallenge(answers);
    if (err) return err;
    this.keys.confirmRecovery(this.pending.generation);
    this.pending = null;
    return null;
  }

  async regenerate(): Promise<RecoveryDisplay> {
    if (!encryptionActive()) throw new Error('El cifrado no está activado.');
    if (this.pending?.mode === 'activation') throw new Error('Hay una activación del cifrado en curso.');
    await this.prepareCurrentRecovery();
    return this.pendingRecovery()!;
  }

  async prepareActivation(): Promise<RecoveryDisplay> {
    if (encryptionActive() || this.keys.exists()) throw new Error('El cifrado ya está activado en esta instalación.');
    const fresh = await this.keys.prepareNew(this.deps.installationId);
    this.pending?.dek?.fill(0);
    this.pending = { recoveryKey: fresh.recoveryKey, generation: fresh.body.recovery.generation, challenge: pickChallenge(), mode: 'activation', body: fresh.body, dek: fresh.dek, keyId: fresh.keyId };
    return this.pendingRecovery()!;
  }

  confirmActivation(answers: [string, string]): string | null {
    if (this.pending?.mode !== 'activation' || !this.pending.body) return 'No hay ninguna activación pendiente.';
    const err = this.checkChallenge(answers);
    if (err) return err;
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
    clearActiveKey();
  }
}
