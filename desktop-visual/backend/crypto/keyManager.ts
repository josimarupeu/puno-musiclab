// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Arranque de claves y gestión (proceso principal).
//
// Orden al iniciar (ANTES de abrir la base):
//  1) Hay almacén de claves → apertura con DPAPI. Si falla (otro equipo, perfil restablecido, otro usuario):
//     pantalla «Recuperar acceso a los datos» con la clave de recuperación (autoriza este equipo).
//  2) No hay almacén y es una instalación NUEVA (sin base ni copias) → claves nuevas; la base nace cifrada.
//     La clave de recuperación se muestra en la configuración inicial y debe confirmarse.
//  3) No hay almacén y hay datos de las etapas 1–3 → modo heredado EN CLARO (solo datos ficticios; «Datos
//     reales» sigue bloqueado). Un Administrador activa el cifrado desde Seguridad.
// Con clave activa y datos en claro pendientes → conversión verificada (encryptionMigration).
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import type { DataPaths } from '../database/paths.ts';
import { KeyService, KeystoreError, type DpapiPort, type KeystoreBody } from './keyService.ts';
import { activeKeyId, clearActiveKey, dbKey, auxKey, encryptionActive, setActiveKey } from './keyring.ts';
import { markFreshEncrypted, migrateToEncrypted, migrationComplete, type MigrationReport } from './encryptionMigration.ts';
import { recoveryGroups } from './keys.ts';

/** Puerto DPAPI sobre la API asíncrona de safeStorage (la síncrona está en desuso en Electron 45). */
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
  /**
   * La apertura automática falló: se pide la clave de recuperación. `attempt` devuelve null si fue correcta o
   * un mensaje de error. La promesa se resuelve con false si la persona sale sin recuperar.
   */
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
  /** Índices (base 1) de los dos grupos que se pedirán para confirmar. */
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

  /** Paso 0 del arranque. false = no se puede continuar (la persona salió de la recuperación). */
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
          // Sin almacén legible no hay recuperación posible desde aquí (ni siquiera con la clave): no hay puerta trasera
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
      // SOLO pruebas (nunca en el ejecutable empaquetado): las pruebas E2E leen la base cifrada con esta clave
      fs.writeFileSync(path.join(paths.securityDir, 'test-db-key.hex'), dbKey()!.toString('hex'), 'utf8');
    }
    return true;
  }

  private async prepareCurrentRecovery(): Promise<void> {
    // La clave vigente nunca se guardó en claro: si no se confirmó, se genera otra y se muestra de nuevo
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

  /** Clave pendiente de confirmar (solo en memoria; nunca se guarda en claro). */
  pendingRecovery(): RecoveryDisplay | null {
    if (!this.pending) return null;
    const { recoveryKey, generation, challenge } = this.pending;
    return { recoveryKey, generation, challenge };
  }

  /** Comprueba los dos grupos pedidos. Devuelve null si son correctos. */
  private checkChallenge(answers: [string, string]): string | null {
    const p = this.pending;
    if (!p) return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const groups = recoveryGroups(p.recoveryKey);
    // Misma tolerancia que la clave completa: mayúsculas/minúsculas, espacios, guiones, O→0, I/L→1
    const norm = (s: string) => String(s ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    const ok = answers.length === 2 && norm(answers[0]) === groups[p.challenge[0] - 1] && norm(answers[1]) === groups[p.challenge[1] - 1];
    if (!ok) {
      p.challenge = pickChallenge();
      return 'Los grupos no coinciden. Revisa lo que anotaste (se piden ahora otros dos grupos).';
    }
    return null;
  }

  /** Confirmación de la clave vigente (instalación nueva o clave regenerada). */
  confirmCurrent(answers: [string, string]): string | null {
    if (this.pending?.mode !== 'current') return 'No hay ninguna clave de recuperación pendiente de confirmar.';
    const err = this.checkChallenge(answers);
    if (err) return err;
    this.keys.confirmRecovery(this.pending.generation);
    this.pending = null;
    return null;
  }

  /** Nueva clave de recuperación a petición de un Administrador (la anterior deja de servir al confirmarla). */
  async regenerate(): Promise<RecoveryDisplay> {
    if (!encryptionActive()) throw new Error('El cifrado no está activado.');
    if (this.pending?.mode === 'activation') throw new Error('Hay una activación del cifrado en curso.');
    await this.prepareCurrentRecovery();
    return this.pendingRecovery()!;
  }

  /** Instalación heredada: prepara claves (sin escribir nada) y devuelve la clave a anotar. */
  async prepareActivation(): Promise<RecoveryDisplay> {
    if (encryptionActive() || this.keys.exists()) throw new Error('El cifrado ya está activado en esta instalación.');
    const fresh = await this.keys.prepareNew(this.deps.installationId);
    this.pending?.dek?.fill(0);
    this.pending = { recoveryKey: fresh.recoveryKey, generation: fresh.body.recovery.generation, challenge: pickChallenge(), mode: 'activation', body: fresh.body, dek: fresh.dek, keyId: fresh.keyId };
    return this.pendingRecovery()!;
  }

  /** Confirma la activación: escribe el almacén (clave ya confirmada). La conversión se hace al reiniciar. */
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
