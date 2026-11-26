import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';

export const JYHH_MAGIC = Buffer.from('PMLE', 'ascii');
export const JYHH_CHUNK_SIZE = 64 * 1024;
const JYHH_TAG = 16;

export class JyhhCipherFileError extends Error {
  readonly code = 'CIPHER_FILE';
  constructor(jyhhMessage: string) {
    super(jyhhMessage);
    this.name = 'CipherFileError';
  }
}

export interface JyhhCipherHeader {
  keyId: string;
  noncePrefix: Buffer;
  chunkSize: number;
  plainSize: number;
  headerBytes: Buffer;
  aadBase: Buffer;
}

function jyhhFixedPart(jyhhKeyId: string, jyhhNoncePrefix: Buffer, jyhhChunkSize: number): Buffer {
  const jyhhId = Buffer.from(jyhhKeyId, 'ascii');
  if (jyhhId.length === 0 || jyhhId.length > 255) throw new JyhhCipherFileError('keyId no válido');
  const jyhhCs = Buffer.alloc(4);
  jyhhCs.writeUInt32BE(jyhhChunkSize);
  return Buffer.concat([JYHH_MAGIC, Buffer.from([1, jyhhId.length]), jyhhId, jyhhNoncePrefix, jyhhCs]);
}

function jyhhSizeField(jyhhPlainSize: number): Buffer {
  const jyhhB = Buffer.alloc(8);
  jyhhB.writeBigUInt64BE(BigInt(jyhhPlainSize));
  return jyhhB;
}

export function jyhhIsCipherFile(jyhhFile: string): boolean {
  try {
    const jyhhFd = fs.openSync(jyhhFile, 'r');
    try {
      const jyhhB = Buffer.alloc(4);
      return fs.readSync(jyhhFd, jyhhB, 0, 4, 0) === 4 && jyhhB.equals(JYHH_MAGIC);
    } finally {
      fs.closeSync(jyhhFd);
    }
  } catch {
    return false;
  }
}

export function jyhhIsCipherBuffer(jyhhBuf: Buffer): boolean {
  return jyhhBuf.length >= 4 && jyhhBuf.subarray(0, 4).equals(JYHH_MAGIC);
}

export function jyhhParseHeader(jyhhBuf: Buffer): JyhhCipherHeader {
  if (jyhhBuf.length < 6 || !jyhhBuf.subarray(0, 4).equals(JYHH_MAGIC)) throw new JyhhCipherFileError('No es un archivo cifrado de Puno MusicLab.');
  if (jyhhBuf[4] !== 1) throw new JyhhCipherFileError(`Versión de formato cifrado no admitida (${jyhhBuf[4]}).`);
  const jyhhIdLen = jyhhBuf[5];
  const jyhhFixedEnd = 6 + jyhhIdLen + 8 + 4;
  const jyhhEnd = jyhhFixedEnd + 8;
  if (jyhhIdLen === 0 || jyhhBuf.length < jyhhEnd) throw new JyhhCipherFileError('Cabecera cifrada incompleta.');
  const jyhhChunkSize = jyhhBuf.readUInt32BE(14 + jyhhIdLen);
  if (jyhhChunkSize < 1024 || jyhhChunkSize > 16 * 1024 * 1024) throw new JyhhCipherFileError('Tamaño de bloque no válido.');
  return {
    keyId: jyhhBuf.subarray(6, 6 + jyhhIdLen).toString('ascii'),
    noncePrefix: jyhhBuf.subarray(6 + jyhhIdLen, 14 + jyhhIdLen),
    chunkSize: jyhhChunkSize,
    plainSize: Number(jyhhBuf.readBigUInt64BE(jyhhFixedEnd)),
    headerBytes: jyhhBuf.subarray(0, jyhhEnd),
    aadBase: jyhhBuf.subarray(0, jyhhFixedEnd),
  };
}

function jyhhNonceFor(jyhhPrefix: Buffer, jyhhIndex: number): Buffer {
  const jyhhN = Buffer.alloc(12);
  jyhhPrefix.copy(jyhhN, 0);
  jyhhN.writeUInt32BE(jyhhIndex, 8);
  return jyhhN;
}

function jyhhAadFor(jyhhBase: Buffer, jyhhIndex: number, jyhhLast: boolean): Buffer {
  const jyhhI = Buffer.alloc(5);
  jyhhI.writeUInt32BE(jyhhIndex, 0);
  jyhhI[4] = jyhhLast ? 1 : 0;
  return Buffer.concat([jyhhBase, jyhhI]);
}

export function jyhhChunkCount(jyhhPlainSize: number, jyhhChunkSize: number): number {
  return Math.max(1, Math.ceil(jyhhPlainSize / jyhhChunkSize));
}

export function jyhhExpectedFileSize(jyhhH: JyhhCipherHeader): number {
  return jyhhH.headerBytes.length + jyhhH.plainSize + jyhhChunkCount(jyhhH.plainSize, jyhhH.chunkSize) * JYHH_TAG;
}

function jyhhSealChunk(jyhhKey: Buffer, jyhhPrefix: Buffer, jyhhBase: Buffer, jyhhIndex: number, jyhhLast: boolean, jyhhPlain: Buffer): Buffer {
  const jyhhC = createCipheriv('aes-256-gcm', jyhhKey, jyhhNonceFor(jyhhPrefix, jyhhIndex));
  jyhhC.setAAD(jyhhAadFor(jyhhBase, jyhhIndex, jyhhLast));
  return Buffer.concat([jyhhC.update(jyhhPlain), jyhhC.final(), jyhhC.getAuthTag()]);
}

function jyhhOpenChunk(jyhhKey: Buffer, jyhhH: JyhhCipherHeader, jyhhIndex: number, jyhhSealed: Buffer): Buffer {
  const jyhhN = jyhhChunkCount(jyhhH.plainSize, jyhhH.chunkSize);
  const jyhhD = createDecipheriv('aes-256-gcm', jyhhKey, jyhhNonceFor(jyhhH.noncePrefix, jyhhIndex));
  jyhhD.setAAD(jyhhAadFor(jyhhH.aadBase, jyhhIndex, jyhhIndex === jyhhN - 1));
  jyhhD.setAuthTag(jyhhSealed.subarray(jyhhSealed.length - JYHH_TAG));
  try {
    return Buffer.concat([jyhhD.update(jyhhSealed.subarray(0, jyhhSealed.length - JYHH_TAG)), jyhhD.final()]);
  } catch {
    throw new JyhhCipherFileError('El archivo cifrado está dañado o la clave no corresponde.');
  }
}

export function jyhhEncryptBuffer(jyhhPlain: Buffer, jyhhKey: Buffer, jyhhKeyId: string, jyhhChunkSize = JYHH_CHUNK_SIZE): Buffer {
  if (jyhhKey.length !== 32) throw new JyhhCipherFileError('La clave debe tener 32 bytes.');
  const jyhhPrefix = randomBytes(8);
  const jyhhBase = jyhhFixedPart(jyhhKeyId, jyhhPrefix, jyhhChunkSize);
  const jyhhN = jyhhChunkCount(jyhhPlain.length, jyhhChunkSize);
  const jyhhParts: Buffer[] = [jyhhBase, jyhhSizeField(jyhhPlain.length)];
  for (let jyhhI = 0; jyhhI < jyhhN; jyhhI++) jyhhParts.push(jyhhSealChunk(jyhhKey, jyhhPrefix, jyhhBase, jyhhI, jyhhI === jyhhN - 1, jyhhPlain.subarray(jyhhI * jyhhChunkSize, (jyhhI + 1) * jyhhChunkSize)));
  return Buffer.concat(jyhhParts);
}

export function jyhhDecryptBuffer(jyhhData: Buffer, jyhhKey: Buffer): Buffer {
  const jyhhH = jyhhParseHeader(jyhhData);
  if (jyhhData.length !== jyhhExpectedFileSize(jyhhH)) throw new JyhhCipherFileError('Tamaño del archivo cifrado incoherente (truncado o alterado).');
  const jyhhOut: Buffer[] = [];
  let jyhhPos = jyhhH.headerBytes.length;
  for (let jyhhI = 0; jyhhI < jyhhChunkCount(jyhhH.plainSize, jyhhH.chunkSize); jyhhI++) {
    const jyhhLen = Math.max(0, Math.min(jyhhH.chunkSize, jyhhH.plainSize - jyhhI * jyhhH.chunkSize));
    jyhhOut.push(jyhhOpenChunk(jyhhKey, jyhhH, jyhhI, jyhhData.subarray(jyhhPos, jyhhPos + jyhhLen + JYHH_TAG)));
    jyhhPos += jyhhLen + JYHH_TAG;
  }
  return Buffer.concat(jyhhOut);
}

export function jyhhWriteEncryptedFileAtomic(jyhhFile: string, jyhhPlain: Buffer, jyhhKey: Buffer, jyhhKeyId: string, jyhhKeepPrevious = false): void {
  const jyhhTmp = `${jyhhFile}.tmp`;
  const jyhhFd = fs.openSync(jyhhTmp, 'w');
  try {
    fs.writeSync(jyhhFd, jyhhEncryptBuffer(jyhhPlain, jyhhKey, jyhhKeyId));
    fs.fsyncSync(jyhhFd);
  } finally {
    fs.closeSync(jyhhFd);
  }
  if (jyhhKeepPrevious && fs.existsSync(jyhhFile)) fs.renameSync(jyhhFile, `${jyhhFile}.prev`);
  fs.renameSync(jyhhTmp, jyhhFile);
}

export class JyhhCipherFileWriter {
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
    jyhhKeyId: string,
    private readonly chunkSize = JYHH_CHUNK_SIZE,
  ) {
    if (key.length !== 32) throw new JyhhCipherFileError('La clave debe tener 32 bytes.');
    this.base = jyhhFixedPart(jyhhKeyId, this.prefix, chunkSize);
    this.fd = fs.openSync(file, 'wx');
    fs.writeSync(this.fd, Buffer.concat([this.base, jyhhSizeField(0)]));
  }

  get bytesWritten(): number {
    return this.total;
  }

  write(jyhhData: Buffer): void {
    if (this.done) throw new JyhhCipherFileError('Escritor cerrado.');
    this.pending = this.pending.length ? Buffer.concat([this.pending, jyhhData]) : Buffer.from(jyhhData);
    this.total += jyhhData.length;
    while (this.pending.length > this.chunkSize) {
      fs.writeSync(this.fd, jyhhSealChunk(this.key, this.prefix, this.base, this.index, false, this.pending.subarray(0, this.chunkSize)));
      this.index += 1;
      this.pending = this.pending.subarray(this.chunkSize);
    }
  }

  close(): number {
    if (this.done) return this.total;
    this.done = true;
    try {
      fs.writeSync(this.fd, jyhhSealChunk(this.key, this.prefix, this.base, this.index, true, this.pending));
      fs.writeSync(this.fd, jyhhSizeField(this.total), 0, 8, this.base.length);
      fs.fsyncSync(this.fd);
    } finally {
      fs.closeSync(this.fd);
    }
    return this.total;
  }

  abort(): void {
    if (!this.done) {
      this.done = true;
      try {
        fs.closeSync(this.fd);
      } catch {
      }
    }
    fs.rmSync(this.file, { force: true });
  }
}

export class JyhhCipherFileReader {
  readonly header: JyhhCipherHeader;
  private readonly fd: number;

  constructor(
    readonly file: string,
    private readonly key: Buffer,
  ) {
    this.fd = fs.openSync(file, 'r');
    try {
      const jyhhProbe = Buffer.alloc(6 + 255 + 20);
      const jyhhRead = fs.readSync(this.fd, jyhhProbe, 0, jyhhProbe.length, 0);
      this.header = jyhhParseHeader(jyhhProbe.subarray(0, jyhhRead));
      if (fs.fstatSync(this.fd).size !== jyhhExpectedFileSize(this.header)) throw new JyhhCipherFileError('Tamaño del archivo cifrado incoherente (truncado o alterado).');
    } catch (jyhhErr) {
      fs.closeSync(this.fd);
      throw jyhhErr;
    }
  }

  get size(): number {
    return this.header.plainSize;
  }

  private readChunk(jyhhI: number): Buffer {
    const { chunkSize: jyhhChunkSize, plainSize: jyhhPlainSize, headerBytes: jyhhHeaderBytes } = this.header;
    const jyhhLen = Math.max(0, Math.min(jyhhChunkSize, jyhhPlainSize - jyhhI * jyhhChunkSize));
    const jyhhBuf = Buffer.alloc(jyhhLen + JYHH_TAG);
    fs.readSync(this.fd, jyhhBuf, 0, jyhhLen + JYHH_TAG, jyhhHeaderBytes.length + jyhhI * (jyhhChunkSize + JYHH_TAG));
    return jyhhOpenChunk(this.key, this.header, jyhhI, jyhhBuf);
  }

  read(jyhhStart: number, jyhhEnd: number): Buffer {
    if (this.size === 0) return Buffer.alloc(0);
    if (jyhhStart < 0 || jyhhEnd >= this.size || jyhhStart > jyhhEnd) throw new JyhhCipherFileError('Intervalo fuera del archivo.');
    const jyhhCs = this.header.chunkSize;
    const jyhhFirst = Math.floor(jyhhStart / jyhhCs);
    const jyhhLastIdx = Math.floor(jyhhEnd / jyhhCs);
    const jyhhParts: Buffer[] = [];
    for (let jyhhI = jyhhFirst; jyhhI <= jyhhLastIdx; jyhhI++) {
      const jyhhChunk = this.readChunk(jyhhI);
      jyhhParts.push(jyhhChunk.subarray(jyhhI === jyhhFirst ? jyhhStart - jyhhI * jyhhCs : 0, jyhhI === jyhhLastIdx ? jyhhEnd - jyhhI * jyhhCs + 1 : jyhhChunk.length));
    }
    return Buffer.concat(jyhhParts);
  }

  verifyAll(): void {
    for (let jyhhI = 0; jyhhI < jyhhChunkCount(this.size, this.header.chunkSize); jyhhI++) this.readChunk(jyhhI);
  }

  close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
    }
  }
}
