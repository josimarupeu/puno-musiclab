import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { jyhhCryptoPool } from './JyhhCryptoPool.ts';

export interface JyhhScryptParams {
  N: number;
  r: number;
  p: number;
}

export const JYHH_SCRYPT_PARAMS: JyhhScryptParams = { N: 2 ** 17, r: 8, p: 1 };
export const JYHH_SCRYPT_MAXMEM = 192 * 1024 * 1024;
const JYHH_KEY_LEN = 32;
const JYHH_SALT_LEN = 16;

const jyhhActiveParams: JyhhScryptParams = JYHH_SCRYPT_PARAMS;

function jyhhDerive(jyhhSecret: string, jyhhSalt: Buffer, jyhhParams: JyhhScryptParams): Promise<Buffer> {
  return jyhhCryptoPool.run(
    () =>
      new Promise<Buffer>((jyhhResolve, jyhhReject) => {
        scryptCb(jyhhSecret.normalize('NFC'), jyhhSalt, JYHH_KEY_LEN, { ...jyhhParams, maxmem: JYHH_SCRYPT_MAXMEM }, (jyhhErr, jyhhKey) => (jyhhErr ? jyhhReject(jyhhErr) : jyhhResolve(jyhhKey)));
      })
  );
}

export async function jyhhHashSecret(jyhhSecret: string): Promise<string> {
  const jyhhSalt = randomBytes(JYHH_SALT_LEN);
  const jyhhP = jyhhActiveParams;
  const jyhhKey = await jyhhDerive(jyhhSecret, jyhhSalt, jyhhP);
  return `scrypt$v=1$N=${jyhhP.N},r=${jyhhP.r},p=${jyhhP.p}$${jyhhSalt.toString('base64url')}$${jyhhKey.toString('base64url')}`;
}

export interface JyhhParsedHash {
  params: JyhhScryptParams;
  salt: Buffer;
  key: Buffer;
}

export function jyhhParseHash(jyhhStored: string): JyhhParsedHash | null {
  const jyhhM = /^scrypt\$v=1\$N=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(jyhhStored);
  if (!jyhhM) return null;
  const jyhhParams = { N: Number(jyhhM[1]), r: Number(jyhhM[2]), p: Number(jyhhM[3]) };
  if (!Number.isInteger(Math.log2(jyhhParams.N)) || jyhhParams.N < 2 ** 10 || jyhhParams.N > 2 ** 20 || jyhhParams.r < 1 || jyhhParams.r > 32 || jyhhParams.p < 1 || jyhhParams.p > 16) {
    return null;
  }
  return { params: jyhhParams, salt: Buffer.from(jyhhM[4], 'base64url'), key: Buffer.from(jyhhM[5], 'base64url') };
}

export async function jyhhVerifySecret(jyhhSecret: string, jyhhStored: string): Promise<{ ok: boolean; needsRehash: boolean }> {
  const jyhhParsed = jyhhParseHash(jyhhStored);
  if (!jyhhParsed) {
    await jyhhDummyVerify(jyhhSecret);
    return { ok: false, needsRehash: false };
  }
  const jyhhKey = await jyhhDerive(jyhhSecret, jyhhParsed.salt, jyhhParsed.params);
  const jyhhOk = jyhhKey.length === jyhhParsed.key.length && timingSafeEqual(jyhhKey, jyhhParsed.key);
  const jyhhP = jyhhActiveParams;
  return { ok: jyhhOk, needsRehash: jyhhOk && (jyhhParsed.params.N !== jyhhP.N || jyhhParsed.params.r !== jyhhP.r || jyhhParsed.params.p !== jyhhP.p) };
}

let jyhhDummy: string | null = null;
export async function jyhhDummyVerify(jyhhSecret: string): Promise<void> {
  if (!jyhhDummy) jyhhDummy = await jyhhHashSecret(randomBytes(24).toString('base64url'));
  const jyhhParsed = jyhhParseHash(jyhhDummy)!;
  await jyhhDerive(jyhhSecret, jyhhParsed.salt, jyhhParsed.params);
}

const JYHH_CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function jyhhRandomBase32(jyhhChars: number): string {
  const jyhhBytes = randomBytes(Math.ceil((jyhhChars * 5) / 8) + 1);
  let jyhhBits = 0;
  let jyhhValue = 0;
  let jyhhOut = '';
  for (const jyhhByte of jyhhBytes) {
    jyhhValue = (jyhhValue << 8) | jyhhByte;
    jyhhBits += 8;
    while (jyhhBits >= 5 && jyhhOut.length < jyhhChars) {
      jyhhOut += JYHH_CROCKFORD[(jyhhValue >>> (jyhhBits - 5)) & 31];
      jyhhBits -= 5;
    }
  }
  return jyhhOut.slice(0, jyhhChars);
}

export function jyhhTemporaryPassword(): string {
  return jyhhRandomBase32(24).match(/.{4}/g)!.join('-');
}

export function jyhhNewRecoveryCode(): { publicId: string; code: string } {
  const jyhhPublicId = jyhhRandomBase32(4);
  const jyhhSecret = jyhhRandomBase32(16);
  return { publicId: jyhhPublicId, code: `${jyhhPublicId}-${jyhhSecret.match(/.{4}/g)!.join('-')}` };
}

export function jyhhNormalizeRecoveryCode(jyhhInput: string): string {
  const jyhhClean = jyhhInput
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{20}$/.test(jyhhClean)) return '';
  return `${jyhhClean.slice(0, 4)}-${jyhhClean.slice(4).match(/.{4}/g)!.join('-')}`;
}
