// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Formato de archivo cifrado «PMLE».
//
// AES-256-GCM por bloques de 64 KiB: acceso aleatorio (avance en audio/vídeo con peticiones Range) y
// autenticación de cada bloque. Nonce del bloque i = prefijo aleatorio(8) ‖ i(4). Datos asociados (AAD) =
// campos fijos de la cabecera ‖ i ‖ «es el último bloque». Así se detecta reordenar, mezclar, truncar o alargar:
// el tamaño en claro (no secreto) se comprueba contra la estructura y el bloque final lleva su propia marca.
//
// Cabecera (en claro, sin datos personales):
//   "PMLE" | versión(1)=1 | longitud keyId(1) | keyId (ASCII) | prefijo del nonce(8) | tamaño de bloque(4) | tamaño en claro(8)
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';

export const MAGIC = Buffer.from('PMLE', 'ascii');
export const CHUNK_SIZE = 64 * 1024;
const TAG = 16;

export class CipherFileError extends Error {
  readonly code = 'CIPHER_FILE';
  constructor(message: string) {
    super(message);
    this.name = 'CipherFileError';
  }
}

export interface CipherHeader {
  keyId: string;
  noncePrefix: Buffer;
  chunkSize: number;
  plainSize: number;
  /** Cabecera completa (incluye el tamaño). */
  headerBytes: Buffer;
  /** Parte fija autenticada (sin el tamaño). */
  aadBase: Buffer;
}

function fixedPart(keyId: string, noncePrefix: Buffer, chunkSize: number): Buffer {
  const id = Buffer.from(keyId, 'ascii');
  if (id.length === 0 || id.length > 255) throw new CipherFileError('keyId no válido');
  const cs = Buffer.alloc(4);
  cs.writeUInt32BE(chunkSize);
  return Buffer.concat([MAGIC, Buffer.from([1, id.length]), id, noncePrefix, cs]);
}

function sizeField(plainSize: number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(plainSize));
  return b;
}

export function isCipherFile(file: string): boolean {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const b = Buffer.alloc(4);
      return fs.readSync(fd, b, 0, 4, 0) === 4 && b.equals(MAGIC);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function isCipherBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf.subarray(0, 4).equals(MAGIC);
}

export function parseHeader(buf: Buffer): CipherHeader {
  if (buf.length < 6 || !buf.subarray(0, 4).equals(MAGIC)) throw new CipherFileError('No es un archivo cifrado de Puno MusicLab.');
  if (buf[4] !== 1) throw new CipherFileError(`Versión de formato cifrado no admitida (${buf[4]}).`);
  const idLen = buf[5];
  const fixedEnd = 6 + idLen + 8 + 4;
  const end = fixedEnd + 8;
  if (idLen === 0 || buf.length < end) throw new CipherFileError('Cabecera cifrada incompleta.');
  const chunkSize = buf.readUInt32BE(14 + idLen);
  if (chunkSize < 1024 || chunkSize > 16 * 1024 * 1024) throw new CipherFileError('Tamaño de bloque no válido.');
  return {
    keyId: buf.subarray(6, 6 + idLen).toString('ascii'),
    noncePrefix: buf.subarray(6 + idLen, 14 + idLen),
    chunkSize,
    plainSize: Number(buf.readBigUInt64BE(fixedEnd)),
    headerBytes: buf.subarray(0, end),
    aadBase: buf.subarray(0, fixedEnd),
  };
}

function nonceFor(prefix: Buffer, index: number): Buffer {
  const n = Buffer.alloc(12);
  prefix.copy(n, 0);
  n.writeUInt32BE(index, 8);
  return n;
}

function aadFor(base: Buffer, index: number, last: boolean): Buffer {
  const i = Buffer.alloc(5);
  i.writeUInt32BE(index, 0);
  i[4] = last ? 1 : 0;
  return Buffer.concat([base, i]);
}

export function chunkCount(plainSize: number, chunkSize: number): number {
  return Math.max(1, Math.ceil(plainSize / chunkSize));
}

/** Tamaño exacto que debe tener en disco un archivo con esa cabecera. */
export function expectedFileSize(h: CipherHeader): number {
  return h.headerBytes.length + h.plainSize + chunkCount(h.plainSize, h.chunkSize) * TAG;
}

function sealChunk(key: Buffer, prefix: Buffer, base: Buffer, index: number, last: boolean, plain: Buffer): Buffer {
  const c = createCipheriv('aes-256-gcm', key, nonceFor(prefix, index));
  c.setAAD(aadFor(base, index, last));
  return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
}

function openChunk(key: Buffer, h: CipherHeader, index: number, sealed: Buffer): Buffer {
  const n = chunkCount(h.plainSize, h.chunkSize);
  const d = createDecipheriv('aes-256-gcm', key, nonceFor(h.noncePrefix, index));
  d.setAAD(aadFor(h.aadBase, index, index === n - 1));
  d.setAuthTag(sealed.subarray(sealed.length - TAG));
  try {
    return Buffer.concat([d.update(sealed.subarray(0, sealed.length - TAG)), d.final()]);
  } catch {
    throw new CipherFileError('El archivo cifrado está dañado o la clave no corresponde.');
  }
}

/** Cifra un búfer completo (archivos pequeños: diario, registro de seguridad, JSON). */
export function encryptBuffer(plain: Buffer, key: Buffer, keyId: string, chunkSize = CHUNK_SIZE): Buffer {
  if (key.length !== 32) throw new CipherFileError('La clave debe tener 32 bytes.');
  const prefix = randomBytes(8);
  const base = fixedPart(keyId, prefix, chunkSize);
  const n = chunkCount(plain.length, chunkSize);
  const parts: Buffer[] = [base, sizeField(plain.length)];
  for (let i = 0; i < n; i++) parts.push(sealChunk(key, prefix, base, i, i === n - 1, plain.subarray(i * chunkSize, (i + 1) * chunkSize)));
  return Buffer.concat(parts);
}

/** Descifra y AUTENTICA un búfer completo. Cualquier alteración lanza CipherFileError. */
export function decryptBuffer(data: Buffer, key: Buffer): Buffer {
  const h = parseHeader(data);
  if (data.length !== expectedFileSize(h)) throw new CipherFileError('Tamaño del archivo cifrado incoherente (truncado o alterado).');
  const out: Buffer[] = [];
  let pos = h.headerBytes.length;
  for (let i = 0; i < chunkCount(h.plainSize, h.chunkSize); i++) {
    const len = Math.max(0, Math.min(h.chunkSize, h.plainSize - i * h.chunkSize));
    out.push(openChunk(key, h, i, data.subarray(pos, pos + len + TAG)));
    pos += len + TAG;
  }
  return Buffer.concat(out);
}

/** Escritura atómica de un archivo cifrado (temporal + fsync + renombrado; opcionalmente conserva .prev). */
export function writeEncryptedFileAtomic(file: string, plain: Buffer, key: Buffer, keyId: string, keepPrevious = false): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, encryptBuffer(plain, key, keyId));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (keepPrevious && fs.existsSync(file)) fs.renameSync(file, `${file}.prev`);
  fs.renameSync(tmp, file);
}

// ------------------------------------------------------------------ archivos grandes (multimedia)

/** Escritor en flujo. Retiene el último bloque hasta cerrar (para marcarlo como final) y escribe el tamaño al final. */
export class CipherFileWriter {
  private readonly fd: number;
  private readonly prefix = randomBytes(8);
  private readonly base: Buffer;
  private pending = Buffer.alloc(0);
  private index = 0;
  private total = 0;
  private done = false;

  constructor(
    readonly file: string,
    private readonly key: Buffer,
    keyId: string,
    private readonly chunkSize = CHUNK_SIZE,
  ) {
    if (key.length !== 32) throw new CipherFileError('La clave debe tener 32 bytes.');
    this.base = fixedPart(keyId, this.prefix, chunkSize);
    this.fd = fs.openSync(file, 'wx');
    fs.writeSync(this.fd, Buffer.concat([this.base, sizeField(0)]));
  }

  get bytesWritten(): number {
    return this.total;
  }

  write(data: Buffer): void {
    if (this.done) throw new CipherFileError('Escritor cerrado.');
    this.pending = this.pending.length ? Buffer.concat([this.pending, data]) : Buffer.from(data);
    this.total += data.length;
    while (this.pending.length > this.chunkSize) {
      fs.writeSync(this.fd, sealChunk(this.key, this.prefix, this.base, this.index, false, this.pending.subarray(0, this.chunkSize)));
      this.index += 1;
      this.pending = this.pending.subarray(this.chunkSize);
    }
  }

  /** Cierra (último bloque marcado como final + tamaño en la cabecera + fsync) y devuelve el tamaño en claro. */
  close(): number {
    if (this.done) return this.total;
    this.done = true;
    try {
      fs.writeSync(this.fd, sealChunk(this.key, this.prefix, this.base, this.index, true, this.pending));
      fs.writeSync(this.fd, sizeField(this.total), 0, 8, this.base.length);
      fs.fsyncSync(this.fd);
    } finally {
      fs.closeSync(this.fd);
    }
    return this.total;
  }

  /** Abandona la escritura y elimina el archivo parcial. */
  abort(): void {
    if (!this.done) {
      this.done = true;
      try {
        fs.closeSync(this.fd);
      } catch {
        /* ignorar */
      }
    }
    fs.rmSync(this.file, { force: true });
  }
}

/** Lector con acceso aleatorio: devuelve [start, end] en claro, autenticando cada bloque leído. */
export class CipherFileReader {
  readonly header: CipherHeader;
  private readonly fd: number;

  constructor(
    readonly file: string,
    private readonly key: Buffer,
  ) {
    this.fd = fs.openSync(file, 'r');
    try {
      const probe = Buffer.alloc(6 + 255 + 20);
      const read = fs.readSync(this.fd, probe, 0, probe.length, 0);
      this.header = parseHeader(probe.subarray(0, read));
      if (fs.fstatSync(this.fd).size !== expectedFileSize(this.header)) throw new CipherFileError('Tamaño del archivo cifrado incoherente (truncado o alterado).');
    } catch (err) {
      fs.closeSync(this.fd);
      throw err;
    }
  }

  get size(): number {
    return this.header.plainSize;
  }

  private readChunk(i: number): Buffer {
    const { chunkSize, plainSize, headerBytes } = this.header;
    const len = Math.max(0, Math.min(chunkSize, plainSize - i * chunkSize));
    const buf = Buffer.alloc(len + TAG);
    fs.readSync(this.fd, buf, 0, len + TAG, headerBytes.length + i * (chunkSize + TAG));
    return openChunk(this.key, this.header, i, buf);
  }

  /** Bytes en claro del intervalo [start, end] (ambos incluidos). */
  read(start: number, end: number): Buffer {
    if (this.size === 0) return Buffer.alloc(0);
    if (start < 0 || end >= this.size || start > end) throw new CipherFileError('Intervalo fuera del archivo.');
    const cs = this.header.chunkSize;
    const first = Math.floor(start / cs);
    const lastIdx = Math.floor(end / cs);
    const parts: Buffer[] = [];
    for (let i = first; i <= lastIdx; i++) {
      const chunk = this.readChunk(i);
      parts.push(chunk.subarray(i === first ? start - i * cs : 0, i === lastIdx ? end - i * cs + 1 : chunk.length));
    }
    return Buffer.concat(parts);
  }

  /** Verifica TODOS los bloques (integridad completa del archivo). */
  verifyAll(): void {
    for (let i = 0; i < chunkCount(this.size, this.header.chunkSize); i++) this.readChunk(i);
  }

  close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
      /* ignorar */
    }
  }
}
