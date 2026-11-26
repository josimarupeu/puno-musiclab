import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { randomBase32 } from '../auth/passwords.ts';
import { cryptoPool } from '../auth/cryptoPool.ts';

export type KeyPurpose = 'db' | 'aux' | 'media-wrap' | 'check';

export function deriveKey(dek: Buffer, purpose: KeyPurpose): Buffer {
  return Buffer.from(hkdfSync('sha256', dek, Buffer.from('puno-musiclab-sec1'), Buffer.from(`pml:${purpose}:v1`), 32));
}

export function keyCheck(dek: Buffer): string {
  return createHmac('sha256', deriveKey(dek, 'check')).update('pml-key-check-v1').digest('base64url');
}

export function checkMatches(dek: Buffer, expected: string): boolean {
  const a = Buffer.from(keyCheck(dek));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function wrapKey(kek: Buffer, key: Buffer, aad = 'pml-wrap-v1'): string {
  const nonce = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', kek, nonce);
  c.setAAD(Buffer.from(aad));
  return Buffer.concat([nonce, c.update(key), c.final(), c.getAuthTag()]).toString('base64url');
}

export function unwrapKey(kek: Buffer, wrapped: string, aad = 'pml-wrap-v1'): Buffer {
  const b = Buffer.from(wrapped, 'base64url');
  if (b.length !== 12 + 32 + 16) throw new Error('Clave envuelta con formato no válido.');
  const d = createDecipheriv('aes-256-gcm', kek, b.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(44));
  try {
    return Buffer.concat([d.update(b.subarray(12, 44)), d.final()]);
  } catch {
    throw new Error('No se pudo desenvolver la clave (clave incorrecta o datos alterados).');
  }
}

export function newDek(): Buffer {
  return randomBytes(32);
}

export const RECOVERY_KEY_CHARS = 52;
export const RECOVERY_SCRYPT = { N: 2 ** 17, r: 8, p: 1 };
const SCRYPT_MAXMEM = 192 * 1024 * 1024;

export function newRecoveryKey(): string {
  return randomBase32(RECOVERY_KEY_CHARS).match(/.{4}/g)!.join('-');
}

export function normalizeRecoveryKey(input: string): string {
  const clean = String(input ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (!new RegExp(`^[0-9A-HJKMNP-TV-Z]{${RECOVERY_KEY_CHARS}}$`).test(clean)) return '';
  return clean.match(/.{4}/g)!.join('-');
}

export function recoveryGroups(key: string): string[] {
  return normalizeRecoveryKey(key).split('-');
}

export async function recoveryKek(recoveryKey: string, salt: Buffer, params = RECOVERY_SCRYPT): Promise<Buffer> {
  const norm = normalizeRecoveryKey(recoveryKey);
  if (!norm) throw new Error('La clave de recuperación no tiene un formato válido.');
  return cryptoPool.run(
    () =>
      new Promise<Buffer>((resolve, reject) =>
        scryptCb(norm, salt, 32, { ...params, maxmem: SCRYPT_MAXMEM }, (err, k) => (err ? reject(err) : resolve(k)))
      )
  );
}
