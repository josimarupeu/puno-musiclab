import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  JYHH_CHUNK_SIZE,
  JyhhCipherFileError,
  JyhhCipherFileReader,
  JyhhCipherFileWriter,
  jyhhDecryptBuffer,
  jyhhEncryptBuffer,
  jyhhIsCipherFile,
  jyhhWriteEncryptedFileAtomic,
} from '../../backend/seguridad/JyhhCipherFile.ts';
import { jyhhCheckMatches, jyhhDeriveKey, jyhhKeyCheck, jyhhNewRecoveryKey, jyhhNormalizeRecoveryKey, jyhhRecoveryGroups, jyhhUnwrapKey, jyhhWrapKey } from '../../backend/seguridad/JyhhKeys.ts';
import { JyhhKeyService, JyhhKeystoreError, type JyhhDpapiPort } from '../../backend/seguridad/JyhhKeyService.ts';
import { jyhhActiveKeyId, jyhhAuxKey, jyhhClearActiveKey, jyhhDbKey, jyhhEncryptionActive, jyhhSetActiveKey } from '../../backend/seguridad/JyhhKeyring.ts';
import { JyhhMissingKeyError, jyhhOpenLine, jyhhOpenText, jyhhSealLine, jyhhSealText } from '../../backend/seguridad/JyhhSecureFiles.ts';
import { jyhhApplyCipherKey, jyhhIsPlainSqliteFile, jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pml-crypto-'));
const MARK = 'MARCA-FICTICIA-PML-E4';

function fakeDpapi(machine = randomBytes(32), ok = true): JyhhDpapiPort & { machine: Buffer } {
  return {
    machine,
    available: async () => ok,
    encrypt: async (plain) => Buffer.from(wrapLike(machine, Buffer.from(plain, 'utf8')), 'base64url'),
    decrypt: async (blob) => unwrapLike(machine, blob.toString('base64url')).toString('utf8'),
  };
}
const wrapLike = (k: Buffer, data: Buffer) => jyhhEncryptBuffer(data, k, 'dpapi').toString('base64url');
const unwrapLike = (k: Buffer, s: string) => jyhhDecryptBuffer(Buffer.from(s, 'base64url'), k);

test('PMLE: ida y vuelta con tamaños límite (0, 1, bloque-1, bloque, bloque+1, varios bloques)', () => {
  const key = randomBytes(32);
  for (const n of [0, 1, JYHH_CHUNK_SIZE - 1, JYHH_CHUNK_SIZE, JYHH_CHUNK_SIZE + 1, 3 * JYHH_CHUNK_SIZE + 17]) {
    const plain = randomBytes(n);
    const enc = jyhhEncryptBuffer(plain, key, 'k1');
    assert.ok(jyhhDecryptBuffer(enc, key).equals(plain), `tamaño ${n}`);
  }
});

test('PMLE: el contenido no aparece en claro y cada cifrado es distinto', () => {
  const key = randomBytes(32);
  const plain = Buffer.from(MARK.repeat(100));
  const a = jyhhEncryptBuffer(plain, key, 'k1');
  const b = jyhhEncryptBuffer(plain, key, 'k1');
  assert.equal(a.includes(Buffer.from(MARK)), false);
  assert.equal(a.equals(b), false);
  assert.ok(plain.includes(Buffer.from(MARK)), 'control negativo: la marca sí está en el original');
});

test('PMLE: clave errónea, bit alterado, truncado, alargado y bloques reordenados se rechazan', () => {
  const key = randomBytes(32);
  const plain = randomBytes(2 * JYHH_CHUNK_SIZE + 5);
  const enc = jyhhEncryptBuffer(plain, key, 'k1');
  assert.throws(() => jyhhDecryptBuffer(enc, randomBytes(32)), JyhhCipherFileError);
  for (const pos of [10, 40, enc.length - 1, Math.floor(enc.length / 2)]) {
    const bad = Buffer.from(enc);
    bad[pos] ^= 1;
    assert.throws(() => jyhhDecryptBuffer(bad, key), JyhhCipherFileError, `bit ${pos}`);
  }
  assert.throws(() => jyhhDecryptBuffer(enc.subarray(0, enc.length - 1), key), JyhhCipherFileError);
  assert.throws(() => jyhhDecryptBuffer(Buffer.concat([enc, Buffer.from([0])]), key), JyhhCipherFileError);
  const headerLen = enc.length - plain.length - 3 * 16;
  const cut = Buffer.from(enc.subarray(0, headerLen + 2 * (JYHH_CHUNK_SIZE + 16)));
  cut.writeBigUInt64BE(BigInt(2 * JYHH_CHUNK_SIZE), headerLen - 8);
  assert.throws(() => jyhhDecryptBuffer(cut, key), JyhhCipherFileError, 'truncado en frontera');
  const sw = Buffer.from(enc);
  const s = JYHH_CHUNK_SIZE + 16;
  enc.copy(sw, headerLen, headerLen + s, headerLen + 2 * s);
  enc.copy(sw, headerLen + s, headerLen, headerLen + s);
  assert.throws(() => jyhhDecryptBuffer(sw, key), JyhhCipherFileError, 'reordenado');
});

test('PMLE: escritor en flujo + lector con acceso aleatorio (intervalos tipo Range)', () => {
  const dir = tmp();
  const key = randomBytes(32);
  const plain = randomBytes(5 * JYHH_CHUNK_SIZE + 1234);
  const f = path.join(dir, 'a.pmle');
  const w = new JyhhCipherFileWriter(f, key, 'k1');
  for (let i = 0; i < plain.length; i += 7777) w.write(plain.subarray(i, i + 7777));
  assert.equal(w.close(), plain.length);
  assert.ok(jyhhIsCipherFile(f));
  assert.ok(jyhhDecryptBuffer(fs.readFileSync(f), key).equals(plain), 'compatible con decryptBuffer');
  const r = new JyhhCipherFileReader(f, key);
  assert.equal(r.size, plain.length);
  for (const [a, b] of [[0, 0], [0, 99], [JYHH_CHUNK_SIZE - 3, JYHH_CHUNK_SIZE + 3], [100, 3 * JYHH_CHUNK_SIZE], [plain.length - 1, plain.length - 1], [0, plain.length - 1]]) {
    assert.ok(r.read(a, b).equals(plain.subarray(a, b + 1)), `intervalo ${a}-${b}`);
  }
  assert.throws(() => r.read(0, plain.length), JyhhCipherFileError);
  r.verifyAll();
  r.close();
  const e = path.join(dir, 'e.pmle');
  const we = new JyhhCipherFileWriter(e, key, 'k1');
  assert.equal(we.close(), 0);
  assert.equal(jyhhDecryptBuffer(fs.readFileSync(e), key).length, 0);
  const t = path.join(dir, 't.pmle');
  fs.writeFileSync(t, fs.readFileSync(f).subarray(0, 1000));
  assert.throws(() => new JyhhCipherFileReader(t, key), JyhhCipherFileError);
  const x = path.join(dir, 'x.pmle');
  const buf = fs.readFileSync(f);
  buf[buf.length - 100] ^= 0xff;
  fs.writeFileSync(x, buf);
  const rx = new JyhhCipherFileReader(x, key);
  assert.ok(rx.read(0, 10).equals(plain.subarray(0, 11)), 'los bloques intactos se leen');
  assert.throws(() => rx.read(plain.length - 10, plain.length - 1), JyhhCipherFileError);
  rx.close();
  const p = path.join(dir, 'p.pmle');
  const wp = new JyhhCipherFileWriter(p, key, 'k1');
  wp.write(randomBytes(1000));
  wp.abort();
  assert.equal(fs.existsSync(p), false);
});

test('PMLE: escritura atómica con .prev', () => {
  const dir = tmp();
  const key = randomBytes(32);
  const f = path.join(dir, 'j.json');
  jyhhWriteEncryptedFileAtomic(f, Buffer.from('uno'), key, 'k1', true);
  jyhhWriteEncryptedFileAtomic(f, Buffer.from('dos'), key, 'k1', true);
  assert.equal(jyhhDecryptBuffer(fs.readFileSync(f), key).toString(), 'dos');
  assert.equal(jyhhDecryptBuffer(fs.readFileSync(`${f}.prev`), key).toString(), 'uno');
  assert.equal(fs.existsSync(`${f}.tmp`), false);
});

test('claves: derivación separada por finalidad, envoltura y comprobación', () => {
  const dek = randomBytes(32);
  const ks = (['db', 'aux', 'media-wrap', 'check'] as const).map((p) => jyhhDeriveKey(dek, p).toString('hex'));
  assert.equal(new Set(ks).size, 4);
  assert.ok(!ks.includes(dek.toString('hex')));
  const kek = randomBytes(32);
  const w = jyhhWrapKey(kek, dek, 'aad');
  assert.ok(jyhhUnwrapKey(kek, w, 'aad').equals(dek));
  assert.throws(() => jyhhUnwrapKey(randomBytes(32), w, 'aad'));
  assert.throws(() => jyhhUnwrapKey(kek, w, 'otro-aad'));
  assert.ok(jyhhCheckMatches(dek, jyhhKeyCheck(dek)));
  assert.equal(jyhhCheckMatches(randomBytes(32), jyhhKeyCheck(dek)), false);
});

test('clave de recuperación: 260 bits, formato en grupos y normalización tolerante', () => {
  const k = jyhhNewRecoveryKey();
  assert.match(k, /^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(jyhhRecoveryGroups(k).length, 13);
  assert.equal(jyhhNormalizeRecoveryKey(k.toLowerCase().replace(/-/g, ' ')), k);
  assert.equal(jyhhNormalizeRecoveryKey(k.slice(0, -1)), '');
  assert.equal(jyhhNormalizeRecoveryKey('U'.repeat(52)), '', 'U no pertenece al alfabeto');
  assert.notEqual(jyhhNewRecoveryKey(), k);
});

test('almacén: alta, apertura con DPAPI, recuperación en otro equipo y sin puerta trasera', async () => {
  const dir = tmp();
  const dp = fakeDpapi();
  const ks = new JyhhKeyService(dir, dp);
  assert.equal(ks.exists(), false);
  const fresh = await ks.prepareNew('inst-1');
  assert.equal(ks.exists(), false, 'prepareNew no escribe nada');
  ks.write(fresh.body);
  const raw = fs.readFileSync(ks.file, 'utf8');
  assert.equal(raw.includes(fresh.dek.toString('hex')), false);
  assert.equal(raw.includes(fresh.dek.toString('base64')), false);
  assert.equal(raw.includes(fresh.recoveryKey), false);
  const a = await ks.unlockWithDpapi();
  assert.ok(a.dek.equals(fresh.dek));
  assert.equal(a.keyId, fresh.keyId);

  const other = new JyhhKeyService(dir, fakeDpapi());
  await assert.rejects(other.unlockWithDpapi(), (e: JyhhKeystoreError) => e.code === 'DPAPI_FAILED');
  await assert.rejects(other.recoverWithKey(jyhhNewRecoveryKey(), 'inst-2'), (e: JyhhKeystoreError) => e.code === 'RECOVERY_FAILED');
  await assert.rejects(other.recoverWithKey('no-es-una-clave', 'inst-2'), (e: JyhhKeystoreError) => e.code === 'RECOVERY_FAILED');
  const rec = await other.recoverWithKey(fresh.recoveryKey.toLowerCase(), 'inst-2');
  assert.ok(rec.dek.equals(fresh.dek));
  assert.ok((await other.unlockWithDpapi()).dek.equals(fresh.dek), 'el equipo queda autorizado');
  assert.equal(other.read().authorizedInstallation, 'inst-2');
  await assert.rejects(ks.unlockWithDpapi(), 'el equipo anterior ya no tiene la envoltura vigente');

  const regen = await other.regenerateRecovery(fresh.dek);
  other.write(regen.body);
  await assert.rejects(other.recoverWithKey(fresh.recoveryKey, 'inst-2'), (e: JyhhKeystoreError) => e.code === 'RECOVERY_FAILED');
  assert.ok((await other.recoverWithKey(regen.recoveryKey, 'inst-2')).dek.equals(fresh.dek));
  await assert.rejects(other.regenerateRecovery(randomBytes(32)));
});

test('almacén: DPAPI no disponible, archivo dañado (usa .prev) y ambos dañados', async () => {
  const dir = tmp();
  await assert.rejects(new JyhhKeyService(dir, fakeDpapi(undefined, false)).prepareNew('i'), (e: JyhhKeystoreError) => e.code === 'DPAPI_UNAVAILABLE');
  const ks = new JyhhKeyService(dir, fakeDpapi());
  const fresh = await ks.prepareNew('i');
  ks.write(fresh.body);
  ks.write(fresh.body);
  const txt = fs.readFileSync(ks.file, 'utf8');
  fs.writeFileSync(ks.file, txt.replace('"check": "', '"check": "X'));
  assert.equal(ks.read().keyId, fresh.keyId, 'se usa .prev');
  fs.writeFileSync(`${ks.file}.prev`, '{');
  assert.throws(() => ks.read(), (e: JyhhKeystoreError) => e.code === 'DAMAGED');
  fs.rmSync(ks.file);
  fs.rmSync(`${ks.file}.prev`);
  assert.throws(() => ks.read(), (e: JyhhKeystoreError) => e.code === 'NO_KEYSTORE');
});

test('archivos auxiliares: en claro sin cifrado; cifrados con clave; sin clave no se leen', () => {
  jyhhClearActiveKey();
  assert.equal(jyhhEncryptionActive(), false);
  assert.equal(jyhhDbKey(), null);
  const plain = jyhhSealText(MARK);
  assert.equal(plain.toString(), MARK, 'modo heredado: en claro');
  assert.equal(jyhhSealLine(MARK), MARK);
  jyhhSetActiveKey(randomBytes(32), 'k-test');
  try {
    assert.equal(jyhhActiveKeyId(), 'k-test');
    const sealed = jyhhSealText(MARK);
    assert.equal(sealed.includes(Buffer.from(MARK)), false);
    assert.equal(jyhhOpenText(sealed), MARK);
    assert.equal(jyhhOpenText(plain), MARK, 'lee lo escrito antes de activar');
    const line = jyhhSealLine(MARK);
    assert.ok(!line.includes(MARK) && !line.includes('\n'));
    assert.equal(jyhhOpenLine(line), MARK);
    const k = jyhhAuxKey()!.key;
    jyhhClearActiveKey();
    assert.ok(k.every((b) => b === 0), 'las claves se borran de la memoria');
    assert.throws(() => jyhhOpenText(sealed), JyhhMissingKeyError);
    assert.throws(() => jyhhOpenLine(line), JyhhMissingKeyError);
    jyhhSetActiveKey(randomBytes(32), 'k-otra');
    assert.throws(() => jyhhOpenText(sealed), JyhhCipherFileError, 'otra clave: dañado, no se acepta');
  } finally {
    jyhhClearActiveKey();
  }
});

test('base cifrada: sin texto en claro en la base ni en el WAL; clave errónea o ausente fallan', () => {
  const dir = tmp();
  const f = path.join(dir, 'p.sqlite');
  const key = randomBytes(32);
  const db = jyhhOpenDatabase(f, { key });
  db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  const wal = fs.readFileSync(`${f}-wal`);
  assert.equal(wal.includes(Buffer.from(MARK)), false, 'WAL cifrado');
  db.close();
  assert.equal(jyhhIsPlainSqliteFile(f), false);
  assert.equal(fs.readFileSync(f).includes(Buffer.from(MARK)), false);
  const again = jyhhOpenDatabase(f, { key, readonly: true });
  assert.equal((again.prepare('select v from t').get() as { v: string }).v, MARK);
  again.close();
  assert.throws(() => jyhhOpenDatabase(f, { key: randomBytes(32) }), /NOTADB|not a database/i);
  assert.throws(() => jyhhOpenDatabase(f, { key: null }), /NOTADB|not a database/i);
  const g = path.join(dir, 'c.sqlite');
  const c = jyhhOpenDatabase(g, { key: null });
  c.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  c.pragma('wal_checkpoint(TRUNCATE)');
  c.close();
  assert.ok(jyhhIsPlainSqliteFile(g));
  assert.ok(fs.readFileSync(g).includes(Buffer.from(MARK)));
  assert.equal(typeof jyhhApplyCipherKey, 'function');
});

test('base cifrada: la clave activa se usa por defecto y VACUUM INTO produce copias cifradas', () => {
  const dir = tmp();
  const dek = randomBytes(32);
  jyhhSetActiveKey(dek, 'k-db');
  try {
    const f = path.join(dir, 'a.sqlite');
    const db = jyhhOpenDatabase(f);
    db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
    db.prepare('VACUUM INTO ?').run(path.join(dir, 'copia.sqlite'));
    db.close();
    assert.equal(jyhhIsPlainSqliteFile(f), false);
    assert.equal(jyhhIsPlainSqliteFile(path.join(dir, 'copia.sqlite')), false);
    assert.equal(fs.readFileSync(path.join(dir, 'copia.sqlite')).includes(Buffer.from(MARK)), false);
    const c = jyhhOpenDatabase(path.join(dir, 'copia.sqlite'), { readonly: true });
    assert.equal((c.prepare('select count(*) n from t').get() as { n: number }).n, 1);
    c.close();
  } finally {
    jyhhClearActiveKey();
  }
});
