// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Archivos auxiliares cifrados con la clave «aux» (derivada de la DEK).
// Con el cifrado activo, todo se escribe cifrado (formato PMLE). La lectura acepta también el formato en claro
// de las etapas 1–3, para poder leer y migrar lo escrito antes de activar el cifrado.
import { auxKey } from './keyring.ts';
import { decryptBuffer, encryptBuffer, isCipherBuffer } from './cipherFile.ts';

export class MissingKeyError extends Error {
  readonly code = 'MISSING_KEY';
  constructor() {
    super('El archivo está cifrado y la clave de datos no está disponible.');
    this.name = 'MissingKeyError';
  }
}

/** Texto → bytes a guardar (cifrados si el cifrado está activo). */
export function sealText(text: string): Buffer {
  const k = auxKey();
  const plain = Buffer.from(text, 'utf8');
  return k ? encryptBuffer(plain, k.key, k.keyId) : plain;
}

/** Bytes leídos → texto (descifra y autentica si está cifrado). */
export function openText(data: Buffer): string {
  if (!isCipherBuffer(data)) return data.toString('utf8');
  const k = auxKey();
  if (!k) throw new MissingKeyError();
  return decryptBuffer(data, k.key).toString('utf8');
}

/** ¿Está cifrado este contenido? */
export function isSealed(data: Buffer): boolean {
  return isCipherBuffer(data);
}

const LINE_PREFIX = 'PMLE1:';

/** Línea de un archivo de solo-añadir (JSONL): cifrada por separado si el cifrado está activo. */
export function sealLine(text: string): string {
  const k = auxKey();
  return k ? LINE_PREFIX + encryptBuffer(Buffer.from(text, 'utf8'), k.key, k.keyId).toString('base64') : text;
}

export function openLine(line: string): string {
  if (!line.startsWith(LINE_PREFIX)) return line;
  const k = auxKey();
  if (!k) throw new MissingKeyError();
  return decryptBuffer(Buffer.from(line.slice(LINE_PREFIX.length), 'base64'), k.key).toString('utf8');
}
