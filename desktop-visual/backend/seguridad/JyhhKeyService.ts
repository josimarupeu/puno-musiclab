import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { jyhhCheckMatches, jyhhKeyCheck, jyhhNewDek, jyhhNewRecoveryKey, JYHH_RECOVERY_SCRYPT, jyhhRecoveryKek, jyhhUnwrapKey, jyhhWrapKey } from './JyhhKeys.ts';
import { jyhhNewId } from '../config/JyhhInstallation.ts';

export interface JyhhDpapiPort {
  available(): Promise<boolean>;
  encrypt(plain: string): Promise<Buffer>;
  decrypt(blob: Buffer): Promise<string>;
}

export interface JyhhKeystoreBody {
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

interface JyhhKeystoreFile {
  body: JyhhKeystoreBody;
  checksum: string;
}

export class JyhhKeystoreError extends Error {
  constructor(
    readonly code: 'NO_KEYSTORE' | 'DAMAGED' | 'DPAPI_FAILED' | 'RECOVERY_FAILED' | 'DPAPI_UNAVAILABLE',
    jyhhMessage: string,
  ) {
    super(jyhhMessage);
    this.name = 'KeystoreError';
  }
}

const jyhhSum = (jyhhB: JyhhKeystoreBody) => createHash('sha256').update(JSON.stringify(jyhhB), 'utf8').digest('hex');

export function jyhhKeystorePath(jyhhSecurityDir: string): string {
  return path.join(jyhhSecurityDir, 'keystore.json');
}

export class JyhhKeyService {
  readonly file: string;

  constructor(
    jyhhSecurityDir: string,
    private readonly dpapi: JyhhDpapiPort,
  ) {
    this.file = jyhhKeystorePath(jyhhSecurityDir);
  }

  exists(): boolean {
    return fs.existsSync(this.file) || fs.existsSync(`${this.file}.prev`);
  }

  read(): JyhhKeystoreBody {
    let jyhhDamaged = false;
    for (const jyhhF of [this.file, `${this.file}.prev`]) {
      if (!fs.existsSync(jyhhF)) continue;
      try {
        const jyhhParsed = JSON.parse(fs.readFileSync(jyhhF, 'utf8')) as JyhhKeystoreFile;
        if (jyhhParsed?.body?.format === 1 && jyhhSum(jyhhParsed.body) === jyhhParsed.checksum) return jyhhParsed.body;
      } catch {
      }
      jyhhDamaged = true;
    }
    if (jyhhDamaged) throw new JyhhKeystoreError('DAMAGED', 'El almacén de claves está dañado.');
    throw new JyhhKeystoreError('NO_KEYSTORE', 'No hay almacén de claves.');
  }

  write(jyhhBody: JyhhKeystoreBody): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const jyhhTmp = `${this.file}.tmp`;
    const jyhhFd = fs.openSync(jyhhTmp, 'w');
    try {
      fs.writeSync(jyhhFd, JSON.stringify({ body: jyhhBody, checksum: jyhhSum(jyhhBody) } satisfies JyhhKeystoreFile, null, 2), null, 'utf8');
      fs.fsyncSync(jyhhFd);
    } finally {
      fs.closeSync(jyhhFd);
    }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.prev`);
    fs.renameSync(jyhhTmp, this.file);
  }

  async unlockWithDpapi(): Promise<{ dek: Buffer; keyId: string }> {
    const jyhhBody = this.read();
    if (!jyhhBody.dpapi) throw new JyhhKeystoreError('DPAPI_FAILED', 'Este equipo no está autorizado: falta la clave protegida por Windows.');
    if (!(await this.dpapi.available())) throw new JyhhKeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    let jyhhDek: Buffer;
    try {
      jyhhDek = Buffer.from(await this.dpapi.decrypt(Buffer.from(jyhhBody.dpapi, 'base64')), 'base64');
    } catch {
      throw new JyhhKeystoreError('DPAPI_FAILED', 'Windows no pudo descifrar la clave (otro usuario, otro equipo o perfil restablecido).');
    }
    if (jyhhDek.length !== 32 || !jyhhCheckMatches(jyhhDek, jyhhBody.check)) throw new JyhhKeystoreError('DPAPI_FAILED', 'La clave protegida por Windows no corresponde a estos datos.');
    return { dek: jyhhDek, keyId: jyhhBody.keyId };
  }

  async prepareNew(jyhhInstallationId: string): Promise<{ dek: Buffer; keyId: string; recoveryKey: string; body: JyhhKeystoreBody }> {
    if (!(await this.dpapi.available())) throw new JyhhKeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    const jyhhDek = jyhhNewDek();
    const jyhhKeyId = jyhhNewId();
    const jyhhRecoveryKey = jyhhNewRecoveryKey();
    const jyhhSalt = randomBytes(16);
    const jyhhKek = await jyhhRecoveryKek(jyhhRecoveryKey, jyhhSalt);
    const jyhhNow = new Date().toISOString();
    const jyhhBody: JyhhKeystoreBody = {
      format: 1,
      keyId: jyhhKeyId,
      cipher: 'sqlcipher4',
      createdAt: jyhhNow,
      check: jyhhKeyCheck(jyhhDek),
      dpapi: (await this.dpapi.encrypt(jyhhDek.toString('base64'))).toString('base64'),
      recovery: { kdf: 'scrypt', ...JYHH_RECOVERY_SCRYPT, salt: jyhhSalt.toString('base64url'), wrapped: jyhhWrapKey(jyhhKek, jyhhDek, `pml-recovery:${jyhhKeyId}`), generation: 1, createdAt: jyhhNow },
      authorizedInstallation: jyhhInstallationId,
      recoveryConfirmedAt: null,
    };
    jyhhKek.fill(0);
    return { dek: jyhhDek, keyId: jyhhKeyId, recoveryKey: jyhhRecoveryKey, body: jyhhBody };
  }

  async recoverWithKey(jyhhRecoveryKey: string, jyhhInstallationId: string): Promise<{ dek: Buffer; keyId: string }> {
    const jyhhBody = this.read();
    const jyhhR = jyhhBody.recovery;
    let jyhhDek: Buffer;
    try {
      const jyhhKek = await jyhhRecoveryKek(jyhhRecoveryKey, Buffer.from(jyhhR.salt, 'base64url'), { N: jyhhR.N, r: jyhhR.r, p: jyhhR.p });
      jyhhDek = jyhhUnwrapKey(jyhhKek, jyhhR.wrapped, `pml-recovery:${jyhhBody.keyId}`);
      jyhhKek.fill(0);
    } catch {
      throw new JyhhKeystoreError('RECOVERY_FAILED', 'La clave de recuperación no es correcta.');
    }
    if (!jyhhCheckMatches(jyhhDek, jyhhBody.check)) throw new JyhhKeystoreError('RECOVERY_FAILED', 'La clave de recuperación no es correcta.');
    if (!(await this.dpapi.available())) throw new JyhhKeystoreError('DPAPI_UNAVAILABLE', 'La protección de Windows (DPAPI) no está disponible.');
    this.write({ ...jyhhBody, dpapi: (await this.dpapi.encrypt(jyhhDek.toString('base64'))).toString('base64'), authorizedInstallation: jyhhInstallationId });
    return { dek: jyhhDek, keyId: jyhhBody.keyId };
  }

  confirmRecovery(jyhhGeneration: number): void {
    const jyhhBody = this.read();
    if (jyhhBody.recovery.generation !== jyhhGeneration) throw new JyhhKeystoreError('RECOVERY_FAILED', 'La clave de recuperación cambió; vuelve a mostrarla.');
    this.write({ ...jyhhBody, recoveryConfirmedAt: new Date().toISOString() });
  }

  async regenerateRecovery(jyhhDek: Buffer): Promise<{ recoveryKey: string; body: JyhhKeystoreBody }> {
    const jyhhBody = this.read();
    if (!jyhhCheckMatches(jyhhDek, jyhhBody.check)) throw new JyhhKeystoreError('RECOVERY_FAILED', 'La clave activa no corresponde al almacén.');
    const jyhhRecoveryKey = jyhhNewRecoveryKey();
    const jyhhSalt = randomBytes(16);
    const jyhhKek = await jyhhRecoveryKek(jyhhRecoveryKey, jyhhSalt);
    const jyhhNow = new Date().toISOString();
    const jyhhNext: JyhhKeystoreBody = {
      ...jyhhBody,
      recovery: { kdf: 'scrypt', ...JYHH_RECOVERY_SCRYPT, salt: jyhhSalt.toString('base64url'), wrapped: jyhhWrapKey(jyhhKek, jyhhDek, `pml-recovery:${jyhhBody.keyId}`), generation: jyhhBody.recovery.generation + 1, createdAt: jyhhNow },
      recoveryConfirmedAt: null,
    };
    jyhhKek.fill(0);
    return { recoveryKey: jyhhRecoveryKey, body: jyhhNext };
  }
}
