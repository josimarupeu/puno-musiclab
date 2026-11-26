import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkMatches, keyCheck, newDek, newRecoveryKey, RECOVERY_SCRYPT, recoveryKek, unwrapKey, wrapKey } from './keys.ts';
import { newId } from '../system/installation.ts';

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
  dpapi: string | null;
  recovery: { kdf: 'scrypt'; N: number; r: number; p: number; salt: string; wrapped: string; generation: number; createdAt: string };
  authorizedInstallation: string | null;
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

  read(): KeystoreBody {
    let damaged = false;
    for (const f of [this.file, `${this.file}.prev`]) {
      if (!fs.existsSync(f)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(f, 'utf8')) as KeystoreFile;
        if (parsed?.body?.format === 1 && sum(parsed.body) === parsed.checksum) return parsed.body;
      } catch {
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

  confirmRecovery(generation: number): void {
    const body = this.read();
    if (body.recovery.generation !== generation) throw new KeystoreError('RECOVERY_FAILED', 'La clave de recuperación cambió; vuelve a mostrarla.');
    this.write({ ...body, recoveryConfirmedAt: new Date().toISOString() });
  }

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
