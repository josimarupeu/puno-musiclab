// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Contraseñas y códigos: hash scrypt (NUNCA cifrado reversible).
//
// Parámetros autorizados (OWASP, mínimo recomendado): N=2^17, r=8, p=1; maxmem 192 MiB (necesita 128 MiB).
// Formato guardado: scrypt$v=1$N=131072,r=8,p=1$<sal base64url>$<hash base64url>
// Los parámetros viajan con cada hash: si se suben, el hash se recalcula al iniciar sesión.
// Medido en Electron 45.5.0 (BoringSSL) en Ryzen 7 7445HS: ≈500 ms por hash.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { cryptoPool } from './cryptoPool.ts';

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

export const SCRYPT_PARAMS: ScryptParams = { N: 2 ** 17, r: 8, p: 1 };
export const SCRYPT_MAXMEM = 192 * 1024 * 1024;
const KEY_LEN = 32;
const SALT_LEN = 16;

// Sin variantes "rápidas" para pruebas: las pruebas usan exactamente estos parámetros.
const activeParams: ScryptParams = SCRYPT_PARAMS;

function derive(secret: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  return cryptoPool.run(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        scryptCb(secret.normalize('NFC'), salt, KEY_LEN, { ...params, maxmem: SCRYPT_MAXMEM }, (err, key) => (err ? reject(err) : resolve(key)));
      })
  );
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const p = activeParams;
  const key = await derive(secret, salt, p);
  return `scrypt$v=1$N=${p.N},r=${p.r},p=${p.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export interface ParsedHash {
  params: ScryptParams;
  salt: Buffer;
  key: Buffer;
}

export function parseHash(stored: string): ParsedHash | null {
  const m = /^scrypt\$v=1\$N=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(stored);
  if (!m) return null;
  const params = { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  if (!Number.isInteger(Math.log2(params.N)) || params.N < 2 ** 10 || params.N > 2 ** 20 || params.r < 1 || params.r > 32 || params.p < 1 || params.p > 16) {
    return null;
  }
  return { params, salt: Buffer.from(m[4], 'base64url'), key: Buffer.from(m[5], 'base64url') };
}

/** Verifica en tiempo constante. needsRehash si el hash usa parámetros distintos de los actuales. */
export async function verifySecret(secret: string, stored: string): Promise<{ ok: boolean; needsRehash: boolean }> {
  const parsed = parseHash(stored);
  if (!parsed) {
    await dummyVerify(secret);
    return { ok: false, needsRehash: false };
  }
  const key = await derive(secret, parsed.salt, parsed.params);
  const ok = key.length === parsed.key.length && timingSafeEqual(key, parsed.key);
  const p = activeParams;
  return { ok, needsRehash: ok && (parsed.params.N !== p.N || parsed.params.r !== p.r || parsed.params.p !== p.p) };
}

let dummy: string | null = null;
/** Mismo coste que una verificación real: el tiempo de respuesta no revela si el usuario existe. */
export async function dummyVerify(secret: string): Promise<void> {
  if (!dummy) dummy = await hashSecret(randomBytes(24).toString('base64url'));
  const parsed = parseHash(dummy)!;
  await derive(secret, parsed.salt, parsed.params);
}

// ------------------------------------------------------------------ generación de secretos
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Base32 Crockford de `bits` bits aleatorios (randomBytes, criptográficamente seguro). */
export function randomBase32(chars: number): string {
  const bytes = randomBytes(Math.ceil((chars * 5) / 8) + 1);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < chars) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.slice(0, chars);
}

/** Contraseña temporal: 24 caracteres Base32 (120 bits), en grupos de 4 para dictarla. */
export function temporaryPassword(): string {
  return randomBase32(24).match(/.{4}/g)!.join('-');
}

/**
 * Código de recuperación: PPPP-XXXX-XXXX-XXXX-XXXX
 * PPPP = identificador público (20 bits, para localizar el código sin recorrer todos los hashes);
 * XXXX… = secreto de 80 bits (Base32 Crockford). Solo se guarda el hash scrypt del código completo.
 */
export function newRecoveryCode(): { publicId: string; code: string } {
  const publicId = randomBase32(4);
  const secret = randomBase32(16);
  return { publicId, code: `${publicId}-${secret.match(/.{4}/g)!.join('-')}` };
}

/** Normaliza lo que escribe la persona (minúsculas, espacios, O→0, I/L→1 según Crockford). */
export function normalizeRecoveryCode(input: string): string {
  const clean = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{20}$/.test(clean)) return '';
  return `${clean.slice(0, 4)}-${clean.slice(4).match(/.{4}/g)!.join('-')}`;
}
