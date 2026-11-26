// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Almacén de claves: <datos>/security/keystore.json
//
// La clave de datos (DEK) NUNCA se guarda en claro. Se guarda envuelta dos veces:
//  1) con DPAPI vía safeStorage de Electron (apertura automática con la cuenta de Windows);
//  2) con la CLAVE DE RECUPERACIÓN (scrypt N=2^17 + AES-256-GCM), que se muestra una sola vez.
// Un valor de comprobación (HMAC con clave derivada) detecta una DEK incorrecta sin revelarla.
//
// Límites (documentados): DPAPI protege frente a OTROS usuarios de Windows y frente a un disco extraído, pero
// NO frente a programas que se ejecutan con la MISMA cuenta de Windows (pueden pedir a DPAPI que descifre), ni
// frente a quien conozca la contraseña de esa cuenta o administre el equipo. Si se pierden el almacén DPAPI y la
// clave de recuperación, los datos son irrecuperables (no hay puerta trasera).
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkMatches, keyCheck, newDek, newRecoveryKey, RECOVERY_SCRYPT, recoveryKek, unwrapKey, wrapKey } from './keys.ts';
import { newId } from '../system/installation.ts';

/** Puerto DPAPI: en la aplicación, safeStorage asíncrono de Electron; en pruebas, un sustituto. */
export interface DpapiPort {
  available(): Promise<boolean>;
  encrypt(plain: string): Promise<Buffer>;
  decrypt(blob: Buffer): Promise<string>;
}

export interface KeystoreBody {
  format: 1;
  keyId: string;
  cipher: 'sqlcipher4';
  createdAt: string;
  check: string;
  dpapi: string | null; // base64 del blob de safeStorage
  recovery: { kdf: 'scrypt'; N: number; r: number; p: number; salt: string; wrapped: string; generation: number; createdAt: string };
  /** Instalación cuyo DPAPI envolvió la clave por última vez (equipo autorizado). */
  authorizedInstallation: string | null;
  /** Momento en que un Administrador confirmó haber anotado la clave de recuperación vigente (null: pendiente). */
  recoveryConfirmedAt: string | null;
}

interface KeystoreFile {
  body: KeystoreBody;
  checksum: string;
}

export class KeystoreError extends Error {
  constructor(
    readonly code: 'NO_KEYSTORE' | 'DAMAGED' | 'DPAPI_FAILED' | 'RECOVERY_FAILED' | 'DPAPI_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'KeystoreError';
  }
}

const sum = (b: KeystoreBody) => createHash('sha256').update(JSON.stringify(b), 'utf8').digest('hex');

export function keystorePath(securityDir: string): string {
  return path.join(securityDir, 'keystore.json');
}

export class KeyService {
  readonly file: string;

  constructor(
    securityDir: string,
    private readonly dpapi: DpapiPort,
  ) {
    this.file = keystorePath(securityDir);
  }

  exists(): boolean {
    return fs.existsSync(this.file) || fs.existsSync(`${this.file}.prev`);
  }

  /** Lee el almacén (actual o .prev) verificando su suma. */
  read(): KeystoreBody {
    let damaged = false;
    for (const f of [this.file, `${this.file}.prev`]) {
      if (!fs.existsSync(f)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(f, 'utf8')) as KeystoreFile;
        if (parsed?.body?.format === 1 && sum(parsed.body) === parsed.checksum) return parsed.body;
      } catch {
        /* dañado */
      }
      damaged = true;
    }
    if (damaged) throw new KeystoreError('DAMAGED', 'El almacén de claves está dañado.');
    throw new KeystoreError('NO_KEYSTORE', 'No hay almacén de claves.');
  }

  write(body: KeystoreBody): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, JSON.stringify({ body, checksum: sum(body) } satisfies KeystoreFile, null, 2), null, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.prev`);
    fs.renameSync(tmp, this.file);
  }

  /** Apertura automática con DPAPI. */
  async unlockWithDpapi(): Promise<{ dek: Buffer; keyId: string }> {
    const body = this.read();
    if (!body.dpapi) throw new KeystoreError('DPAPI_FAILED', 'Este equipo no está autorizado: falta la clave protegida por Windows.');
    if (!(await this.dpapi.available())) throw new KeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    let dek: Buffer;
    try {
      dek = Buffer.from(await this.dpapi.decrypt(Buffer.from(body.dpapi, 'base64')), 'base64');
    } catch {
      throw new KeystoreError('DPAPI_FAILED', 'Windows no pudo descifrar la clave (otro usuario, otro equipo o perfil restablecido).');
    }
    if (dek.length !== 32 || !checkMatches(dek, body.check)) throw new KeystoreError('DPAPI_FAILED', 'La clave protegida por Windows no corresponde a estos datos.');
    return { dek, keyId: body.keyId };
  }

  /**
   * Prepara claves NUEVAS (sin escribir nada todavía): DEK, clave de recuperación y el cuerpo del almacén.
   * Se confirma con commit() solo después de que la persona confirme que anotó la clave.
   */
  async prepareNew(installationId: string): Promise<{ dek: Buffer; keyId: string; recoveryKey: string; body: KeystoreBody }> {
    if (!(await this.dpapi.available())) throw new KeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    const dek = newDek();
    const keyId = newId();
    const recoveryKey = newRecoveryKey();
    const salt = randomBytes(16);
    const kek = await recoveryKek(recoveryKey, salt);
    const now = new Date().toISOString();
    const body: KeystoreBody = {
      format: 1,
      keyId,
      cipher: 'sqlcipher4',
      createdAt: now,
      check: keyCheck(dek),
      dpapi: (await this.dpapi.encrypt(dek.toString('base64'))).toString('base64'),
      recovery: { kdf: 'scrypt', ...RECOVERY_SCRYPT, salt: salt.toString('base64url'), wrapped: wrapKey(kek, dek, `pml-recovery:${keyId}`), generation: 1, createdAt: now },
      authorizedInstallation: installationId,
      recoveryConfirmedAt: null,
    };
    kek.fill(0);
    return { dek, keyId, recoveryKey, body };
  }

  /**
   * Recuperación con la clave de recuperación (almacén DPAPI perdido, perfil restablecido u otro equipo):
   * desenvuelve la DEK, la verifica y la vuelve a envolver con el DPAPI de ESTE equipo (lo autoriza).
   */
  async recoverWithKey(recoveryKey: string, installationId: string): Promise<{ dek: Buffer; keyId: string }> {
    const body = this.read();
    const r = body.recovery;
    let dek: Buffer;
    try {
      const kek = await recoveryKek(recoveryKey, Buffer.from(r.salt, 'base64url'), { N: r.N, r: r.r, p: r.p });
      dek = unwrapKey(kek, r.wrapped, `pml-recovery:${body.keyId}`);
      kek.fill(0);
    } catch {
      throw new KeystoreError('RECOVERY_FAILED', 'La clave de recuperación no es correcta.');
    }
    if (!checkMatches(dek, body.check)) throw new KeystoreError('RECOVERY_FAILED', 'La clave de recuperación no es correcta.');
    if (!(await this.dpapi.available())) throw new KeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    this.write({ ...body, dpapi: (await this.dpapi.encrypt(dek.toString('base64'))).toString('base64'), authorizedInstallation: installationId });
    return { dek, keyId: body.keyId };
  }

  /** Registra que la clave de recuperación vigente (generación indicada) se anotó y se comprobó. */
  confirmRecovery(generation: number): void {
    const body = this.read();
    if (body.recovery.generation !== generation) throw new KeystoreError('RECOVERY_FAILED', 'La clave de recuperación cambió; vuelve a mostrarla.');
    this.write({ ...body, recoveryConfirmedAt: new Date().toISOString() });
  }

  /** Nueva clave de recuperación (la anterior deja de servir). La DEK no cambia. */
  async regenerateRecovery(dek: Buffer): Promise<{ recoveryKey: string; body: KeystoreBody }> {
    const body = this.read();
    if (!checkMatches(dek, body.check)) throw new KeystoreError('RECOVERY_FAILED', 'La clave activa no corresponde al almacén.');
    const recoveryKey = newRecoveryKey();
    const salt = randomBytes(16);
    const kek = await recoveryKek(recoveryKey, salt);
    const now = new Date().toISOString();
    const next: KeystoreBody = {
      ...body,
      recovery: { kdf: 'scrypt', ...RECOVERY_SCRYPT, salt: salt.toString('base64url'), wrapped: wrapKey(kek, dek, `pml-recovery:${body.keyId}`), generation: body.recovery.generation + 1, createdAt: now },
      recoveryConfirmedAt: null,
    };
    kek.fill(0);
    return { recoveryKey, body: next };
  }
}
