import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { jyhhRandomBase32 } from '../service/JyhhPasswords.ts';
import { jyhhCryptoPool } from '../service/JyhhCryptoPool.ts';

export type JyhhKeyPurpose = 'db' | 'aux' | 'media-wrap' | 'check';

export function jyhhDeriveKey(jyhhDek: Buffer, jyhhPurpose: JyhhKeyPurpose): Buffer {
  return Buffer.from(hkdfSync('sha256', jyhhDek, Buffer.from('puno-musiclab-sec1'), Buffer.from(`pml:${jyhhPurpose}:v1`), 32));
}

export function jyhhKeyCheck(jyhhDek: Buffer): string {
  return createHmac('sha256', jyhhDeriveKey(jyhhDek, 'check')).update('pml-key-check-v1').digest('base64url');
}

export function jyhhCheckMatches(jyhhDek: Buffer, jyhhExpected: string): boolean {
  const jyhhA = Buffer.from(jyhhKeyCheck(jyhhDek));
  const jyhhB = Buffer.from(jyhhExpected);
  return jyhhA.length === jyhhB.length && timingSafeEqual(jyhhA, jyhhB);
}

export function jyhhWrapKey(jyhhKek: Buffer, jyhhKey: Buffer, jyhhAad = 'pml-wrap-v1'): string {
  const jyhhNonce = randomBytes(12);
  const jyhhC = createCipheriv('aes-256-gcm', jyhhKek, jyhhNonce);
  jyhhC.setAAD(Buffer.from(jyhhAad));
  return Buffer.concat([jyhhNonce, jyhhC.update(jyhhKey), jyhhC.final(), jyhhC.getAuthTag()]).toString('base64url');
}

export function jyhhUnwrapKey(jyhhKek: Buffer, jyhhWrapped: string, jyhhAad = 'pml-wrap-v1'): Buffer {
  const jyhhB = Buffer.from(jyhhWrapped, 'base64url');
  if (jyhhB.length !== 12 + 32 + 16) throw new Error('Clave envuelta con formato no válido.');
  const jyhhD = createDecipheriv('aes-256-gcm', jyhhKek, jyhhB.subarray(0, 12));
  jyhhD.setAAD(Buffer.from(jyhhAad));
  jyhhD.setAuthTag(jyhhB.subarray(44));
  try {
    return Buffer.concat([jyhhD.update(jyhhB.subarray(12, 44)), jyhhD.final()]);
  } catch {
    throw new Error('No se pudo desenvolver la clave (clave incorrecta o datos alterados).');
  }
}

export function jyhhNewDek(): Buffer {
  return randomBytes(32);
}

export const JYHH_RECOVERY_KEY_CHARS = 52;
export const JYHH_RECOVERY_SCRYPT = { N: 2 ** 17, r: 8, p: 1 };
const JYHH_SCRYPT_MAXMEM = 192 * 1024 * 1024;

export function jyhhNewRecoveryKey(): string {
  return jyhhRandomBase32(JYHH_RECOVERY_KEY_CHARS).match(/.{4}/g)!.join('-');
}

export function jyhhNormalizeRecoveryKey(jyhhInput: string): string {
  const jyhhClean = String(jyhhInput ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (!new RegExp(`^[0-9A-HJKMNP-TV-Z]{${JYHH_RECOVERY_KEY_CHARS}}$`).test(jyhhClean)) return '';
  return jyhhClean.match(/.{4}/g)!.join('-');
}

export function jyhhRecoveryGroups(jyhhKey: string): string[] {
  return jyhhNormalizeRecoveryKey(jyhhKey).split('-');
}

export async function jyhhRecoveryKek(jyhhRecoveryKey: string, jyhhSalt: Buffer, jyhhParams = JYHH_RECOVERY_SCRYPT): Promise<Buffer> {
  const jyhhNorm = jyhhNormalizeRecoveryKey(jyhhRecoveryKey);
  if (!jyhhNorm) throw new Error('La clave de recuperación no tiene un formato válido.');
  return jyhhCryptoPool.run(
    () =>
      new Promise<Buffer>((jyhhResolve, jyhhReject) =>
        scryptCb(jyhhNorm, jyhhSalt, 32, { ...jyhhParams, maxmem: JYHH_SCRYPT_MAXMEM }, (jyhhErr, jyhhK) => (jyhhErr ? jyhhReject(jyhhErr) : jyhhResolve(jyhhK)))
      )
  );
}
