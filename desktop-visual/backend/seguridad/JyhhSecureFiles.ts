import { jyhhAuxKey } from './JyhhKeyring.ts';
import { jyhhDecryptBuffer, jyhhEncryptBuffer, jyhhIsCipherBuffer } from './JyhhCipherFile.ts';

export class JyhhMissingKeyError extends Error {
  readonly code = 'MISSING_KEY';
  constructor() {
    super('El archivo está cifrado y la clave de datos no está disponible.');
    this.name = 'MissingKeyError';
  }
}

export function jyhhSealText(jyhhText: string): Buffer {
  const jyhhK = jyhhAuxKey();
  const jyhhPlain = Buffer.from(jyhhText, 'utf8');
  return jyhhK ? jyhhEncryptBuffer(jyhhPlain, jyhhK.key, jyhhK.keyId) : jyhhPlain;
}

export function jyhhOpenText(jyhhData: Buffer): string {
  if (!jyhhIsCipherBuffer(jyhhData)) return jyhhData.toString('utf8');
  const jyhhK = jyhhAuxKey();
  if (!jyhhK) throw new JyhhMissingKeyError();
  return jyhhDecryptBuffer(jyhhData, jyhhK.key).toString('utf8');
}

export function jyhhIsSealed(jyhhData: Buffer): boolean {
  return jyhhIsCipherBuffer(jyhhData);
}

const JYHH_LINE_PREFIX = 'PMLE1:';

export function jyhhSealLine(jyhhText: string): string {
  const jyhhK = jyhhAuxKey();
  return jyhhK ? JYHH_LINE_PREFIX + jyhhEncryptBuffer(Buffer.from(jyhhText, 'utf8'), jyhhK.key, jyhhK.keyId).toString('base64') : jyhhText;
}

export function jyhhOpenLine(jyhhLine: string): string {
  if (!jyhhLine.startsWith(JYHH_LINE_PREFIX)) return jyhhLine;
  const jyhhK = jyhhAuxKey();
  if (!jyhhK) throw new JyhhMissingKeyError();
  return jyhhDecryptBuffer(Buffer.from(jyhhLine.slice(JYHH_LINE_PREFIX.length), 'base64'), jyhhK.key).toString('utf8');
}
