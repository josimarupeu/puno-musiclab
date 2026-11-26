// Etapa 4 (SEC-1) — Primitivas de cifrado: formato PMLE, claves, almacén de claves y archivos auxiliares.
// Solo datos FICTICIOS. Cada propiedad de seguridad tiene un control negativo (alteración, clave errónea, truncado).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  CHUNK_SIZE,
  CipherFileError,
  CipherFileReader,
  CipherFileWriter,
  decryptBuffer,
  encryptBuffer,
  isCipherFile,
  writeEncryptedFileAtomic,
} from '../../electron/backend/crypto/cipherFile.ts';
import { checkMatches, deriveKey, keyCheck, newRecoveryKey, normalizeRecoveryKey, recoveryGroups, unwrapKey, wrapKey } from '../../electron/backend/crypto/keys.ts';
import { KeyService, KeystoreError, type DpapiPort } from '../../electron/backend/crypto/keyService.ts';
import { activeKeyId, auxKey, clearActiveKey, dbKey, encryptionActive, setActiveKey } from '../../electron/backend/crypto/keyring.ts';
import { MissingKeyError, openLine, openText, sealLine, sealText } from '../../electron/backend/crypto/secureFiles.ts';
import { applyCipherKey, isPlainSqliteFile, openDatabase } from '../../electron/backend/database/connection.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pml-crypto-'));
const MARK = 'MARCA-FICTICIA-PML-E4';

/** Sustituto de DPAPI para pruebas: AES con una clave fija del «equipo». */
function fakeDpapi(machine = randomBytes(32), ok = true): DpapiPort & { machine: Buffer } {
  return {
    machine,
    available: async () => ok,
    encrypt: async (plain) => Buffer.from(wrapLike(machine, Buffer.from(plain, 'utf8')), 'base64url'),
    decrypt: async (blob) => unwrapLike(machine, blob.toString('base64url')).toString('utf8'),
  };
}
const wrapLike = (k: Buffer, data: Buffer) => encryptBuffer(data, k, 'dpapi').toString('base64url');
const unwrapLike = (k: Buffer, s: string) => decryptBuffer(Buffer.from(s, 'base64url'), k);

// ------------------------------------------------------------------ formato PMLE
test('PMLE: ida y vuelta con tamaños límite (0, 1, bloque-1, bloque, bloque+1, varios bloques)', () => {
  const key = randomBytes(32);
  for (const n of [0, 1, CHUNK_SIZE - 1, CHUNK_SIZE, CHUNK_SIZE + 1, 3 * CHUNK_SIZE + 17]) {
    const plain = randomBytes(n);
    const enc = encryptBuffer(plain, key, 'k1');
    assert.ok(decryptBuffer(enc, key).equals(plain), `tamaño ${n}`);
  }
});

test('PMLE: el contenido no aparece en claro y cada cifrado es distinto', () => {
  const key = randomBytes(32);
  const plain = Buffer.from(MARK.repeat(100));
  const a = encryptBuffer(plain, key, 'k1');
  const b = encryptBuffer(plain, key, 'k1');
  assert.equal(a.includes(Buffer.from(MARK)), false);
  assert.equal(a.equals(b), false);
  assert.ok(plain.includes(Buffer.from(MARK)), 'control negativo: la marca sí está en el original');
});

test('PMLE: clave errónea, bit alterado, truncado, alargado y bloques reordenados se rechazan', () => {
  const key = randomBytes(32);
  const plain = randomBytes(2 * CHUNK_SIZE + 5);
  const enc = encryptBuffer(plain, key, 'k1');
  assert.throws(() => decryptBuffer(enc, randomBytes(32)), CipherFileError);
  for (const pos of [10, 40, enc.length - 1, Math.floor(enc.length / 2)]) {
    const bad = Buffer.from(enc);
    bad[pos] ^= 1;
    assert.throws(() => decryptBuffer(bad, key), CipherFileError, `bit ${pos}`);
  }
  assert.throws(() => decryptBuffer(enc.subarray(0, enc.length - 1), key), CipherFileError);
  assert.throws(() => decryptBuffer(Buffer.concat([enc, Buffer.from([0])]), key), CipherFileError);
  // Truncado a frontera de bloque con el tamaño reescrito: el último bloque restante no lleva la marca de final
  const headerLen = enc.length - plain.length - 3 * 16;
  const cut = Buffer.from(enc.subarray(0, headerLen + 2 * (CHUNK_SIZE + 16)));
  cut.writeBigUInt64BE(BigInt(2 * CHUNK_SIZE), headerLen - 8);
  assert.throws(() => decryptBuffer(cut, key), CipherFileError, 'truncado en frontera');
  // Intercambio de los dos primeros bloques
  const sw = Buffer.from(enc);
  const s = CHUNK_SIZE + 16;
  enc.copy(sw, headerLen, headerLen + s, headerLen + 2 * s);
  enc.copy(sw, headerLen + s, headerLen, headerLen + s);
  assert.throws(() => decryptBuffer(sw, key), CipherFileError, 'reordenado');
});

test('PMLE: escritor en flujo + lector con acceso aleatorio (intervalos tipo Range)', () => {
  const dir = tmp();
  const key = randomBytes(32);
  const plain = randomBytes(5 * CHUNK_SIZE + 1234);
  const f = path.join(dir, 'a.pmle');
  const w = new CipherFileWriter(f, key, 'k1');
  for (let i = 0; i < plain.length; i += 7777) w.write(plain.subarray(i, i + 7777));
  assert.equal(w.close(), plain.length);
  assert.ok(isCipherFile(f));
  assert.ok(decryptBuffer(fs.readFileSync(f), key).equals(plain), 'compatible con decryptBuffer');
  const r = new CipherFileReader(f, key);
  assert.equal(r.size, plain.length);
  for (const [a, b] of [[0, 0], [0, 99], [CHUNK_SIZE - 3, CHUNK_SIZE + 3], [100, 3 * CHUNK_SIZE], [plain.length - 1, plain.length - 1], [0, plain.length - 1]]) {
    assert.ok(r.read(a, b).equals(plain.subarray(a, b + 1)), `intervalo ${a}-${b}`);
  }
  assert.throws(() => r.read(0, plain.length), CipherFileError);
  r.verifyAll();
  r.close();
  // Archivo vacío
  const e = path.join(dir, 'e.pmle');
  const we = new CipherFileWriter(e, key, 'k1');
  assert.equal(we.close(), 0);
  assert.equal(decryptBuffer(fs.readFileSync(e), key).length, 0);
  // Lector: truncado detectado al abrir; bloque alterado al leer
  const t = path.join(dir, 't.pmle');
  fs.writeFileSync(t, fs.readFileSync(f).subarray(0, 1000));
  assert.throws(() => new CipherFileReader(t, key), CipherFileError);
  const x = path.join(dir, 'x.pmle');
  const buf = fs.readFileSync(f);
  buf[buf.length - 100] ^= 0xff;
  fs.writeFileSync(x, buf);
  const rx = new CipherFileReader(x, key);
  assert.ok(rx.read(0, 10).equals(plain.subarray(0, 11)), 'los bloques intactos se leen');
  assert.throws(() => rx.read(plain.length - 10, plain.length - 1), CipherFileError);
  rx.close();
  // abort elimina el parcial
  const p = path.join(dir, 'p.pmle');
  const wp = new CipherFileWriter(p, key, 'k1');
  wp.write(randomBytes(1000));
  wp.abort();
  assert.equal(fs.existsSync(p), false);
});

test('PMLE: escritura atómica con .prev', () => {
  const dir = tmp();
  const key = randomBytes(32);
  const f = path.join(dir, 'j.json');
  writeEncryptedFileAtomic(f, Buffer.from('uno'), key, 'k1', true);
  writeEncryptedFileAtomic(f, Buffer.from('dos'), key, 'k1', true);
  assert.equal(decryptBuffer(fs.readFileSync(f), key).toString(), 'dos');
  assert.equal(decryptBuffer(fs.readFileSync(`${f}.prev`), key).toString(), 'uno');
  assert.equal(fs.existsSync(`${f}.tmp`), false);
});

// ------------------------------------------------------------------ claves
test('claves: derivación separada por finalidad, envoltura y comprobación', () => {
  const dek = randomBytes(32);
  const ks = (['db', 'aux', 'media-wrap', 'check'] as const).map((p) => deriveKey(dek, p).toString('hex'));
  assert.equal(new Set(ks).size, 4);
  assert.ok(!ks.includes(dek.toString('hex')));
  const kek = randomBytes(32);
  const w = wrapKey(kek, dek, 'aad');
  assert.ok(unwrapKey(kek, w, 'aad').equals(dek));
  assert.throws(() => unwrapKey(randomBytes(32), w, 'aad'));
  assert.throws(() => unwrapKey(kek, w, 'otro-aad'));
  assert.ok(checkMatches(dek, keyCheck(dek)));
  assert.equal(checkMatches(randomBytes(32), keyCheck(dek)), false);
});

test('clave de recuperación: 260 bits, formato en grupos y normalización tolerante', () => {
  const k = newRecoveryKey();
  assert.match(k, /^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(recoveryGroups(k).length, 13);
  assert.equal(normalizeRecoveryKey(k.toLowerCase().replace(/-/g, ' ')), k);
  assert.equal(normalizeRecoveryKey(k.slice(0, -1)), '');
  assert.equal(normalizeRecoveryKey('U'.repeat(52)), '', 'U no pertenece al alfabeto');
  assert.notEqual(newRecoveryKey(), k);
});

// ------------------------------------------------------------------ almacén de claves
test('almacén: alta, apertura con DPAPI, recuperación en otro equipo y sin puerta trasera', async () => {
  const dir = tmp();
  const dp = fakeDpapi();
  const ks = new KeyService(dir, dp);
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

  // Otro equipo / perfil: su DPAPI no puede abrir
  const other = new KeyService(dir, fakeDpapi());
  await assert.rejects(other.unlockWithDpapi(), (e: KeystoreError) => e.code === 'DPAPI_FAILED');
  await assert.rejects(other.recoverWithKey(newRecoveryKey(), 'inst-2'), (e: KeystoreError) => e.code === 'RECOVERY_FAILED');
  await assert.rejects(other.recoverWithKey('no-es-una-clave', 'inst-2'), (e: KeystoreError) => e.code === 'RECOVERY_FAILED');
  const rec = await other.recoverWithKey(fresh.recoveryKey.toLowerCase(), 'inst-2');
  assert.ok(rec.dek.equals(fresh.dek));
  assert.ok((await other.unlockWithDpapi()).dek.equals(fresh.dek), 'el equipo queda autorizado');
  assert.equal(other.read().authorizedInstallation, 'inst-2');
  await assert.rejects(ks.unlockWithDpapi(), 'el equipo anterior ya no tiene la envoltura vigente');

  // Nueva clave de recuperación: la anterior deja de servir
  const regen = await other.regenerateRecovery(fresh.dek);
  other.write(regen.body);
  await assert.rejects(other.recoverWithKey(fresh.recoveryKey, 'inst-2'), (e: KeystoreError) => e.code === 'RECOVERY_FAILED');
  assert.ok((await other.recoverWithKey(regen.recoveryKey, 'inst-2')).dek.equals(fresh.dek));
  await assert.rejects(other.regenerateRecovery(randomBytes(32)));
});

test('almacén: DPAPI no disponible, archivo dañado (usa .prev) y ambos dañados', async () => {
  const dir = tmp();
  await assert.rejects(new KeyService(dir, fakeDpapi(undefined, false)).prepareNew('i'), (e: KeystoreError) => e.code === 'DPAPI_UNAVAILABLE');
  const ks = new KeyService(dir, fakeDpapi());
  const fresh = await ks.prepareNew('i');
  ks.write(fresh.body);
  ks.write(fresh.body); // crea .prev
  const txt = fs.readFileSync(ks.file, 'utf8');
  fs.writeFileSync(ks.file, txt.replace('"check": "', '"check": "X'));
  assert.equal(ks.read().keyId, fresh.keyId, 'se usa .prev');
  fs.writeFileSync(`${ks.file}.prev`, '{');
  assert.throws(() => ks.read(), (e: KeystoreError) => e.code === 'DAMAGED');
  fs.rmSync(ks.file);
  fs.rmSync(`${ks.file}.prev`);
  assert.throws(() => ks.read(), (e: KeystoreError) => e.code === 'NO_KEYSTORE');
});

// ------------------------------------------------------------------ anillo y archivos auxiliares
test('archivos auxiliares: en claro sin cifrado; cifrados con clave; sin clave no se leen', () => {
  clearActiveKey();
  assert.equal(encryptionActive(), false);
  assert.equal(dbKey(), null);
  const plain = sealText(MARK);
  assert.equal(plain.toString(), MARK, 'modo heredado: en claro');
  assert.equal(sealLine(MARK), MARK);
  setActiveKey(randomBytes(32), 'k-test');
  try {
    assert.equal(activeKeyId(), 'k-test');
    const sealed = sealText(MARK);
    assert.equal(sealed.includes(Buffer.from(MARK)), false);
    assert.equal(openText(sealed), MARK);
    assert.equal(openText(plain), MARK, 'lee lo escrito antes de activar');
    const line = sealLine(MARK);
    assert.ok(!line.includes(MARK) && !line.includes('\n'));
    assert.equal(openLine(line), MARK);
    const k = auxKey()!.key;
    clearActiveKey();
    assert.ok(k.every((b) => b === 0), 'las claves se borran de la memoria');
    assert.throws(() => openText(sealed), MissingKeyError);
    assert.throws(() => openLine(line), MissingKeyError);
    setActiveKey(randomBytes(32), 'k-otra');
    assert.throws(() => openText(sealed), CipherFileError, 'otra clave: dañado, no se acepta');
  } finally {
    clearActiveKey();
  }
});

// ------------------------------------------------------------------ base SQLCipher
test('base cifrada: sin texto en claro en la base ni en el WAL; clave errónea o ausente fallan', () => {
  const dir = tmp();
  const f = path.join(dir, 'p.sqlite');
  const key = randomBytes(32);
  const db = openDatabase(f, { key });
  db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  const wal = fs.readFileSync(`${f}-wal`);
  assert.equal(wal.includes(Buffer.from(MARK)), false, 'WAL cifrado');
  db.close();
  assert.equal(isPlainSqliteFile(f), false);
  assert.equal(fs.readFileSync(f).includes(Buffer.from(MARK)), false);
  const again = openDatabase(f, { key, readonly: true });
  assert.equal((again.prepare('select v from t').get() as { v: string }).v, MARK);
  again.close();
  assert.throws(() => openDatabase(f, { key: randomBytes(32) }), /NOTADB|not a database/i);
  assert.throws(() => openDatabase(f, { key: null }), /NOTADB|not a database/i);
  // Control negativo: sin clave la base queda en claro
  const g = path.join(dir, 'c.sqlite');
  const c = openDatabase(g, { key: null });
  c.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  c.pragma('wal_checkpoint(TRUNCATE)');
  c.close();
  assert.ok(isPlainSqliteFile(g));
  assert.ok(fs.readFileSync(g).includes(Buffer.from(MARK)));
  assert.equal(typeof applyCipherKey, 'function');
});

test('base cifrada: la clave activa se usa por defecto y VACUUM INTO produce copias cifradas', () => {
  const dir = tmp();
  const dek = randomBytes(32);
  setActiveKey(dek, 'k-db');
  try {
    const f = path.join(dir, 'a.sqlite');
    const db = openDatabase(f);
    db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
    db.prepare('VACUUM INTO ?').run(path.join(dir, 'copia.sqlite'));
    db.close();
    assert.equal(isPlainSqliteFile(f), false);
    assert.equal(isPlainSqliteFile(path.join(dir, 'copia.sqlite')), false);
    assert.equal(fs.readFileSync(path.join(dir, 'copia.sqlite')).includes(Buffer.from(MARK)), false);
    const c = openDatabase(path.join(dir, 'copia.sqlite'), { readonly: true });
    assert.equal((c.prepare('select count(*) n from t').get() as { n: number }).n, 1);
    c.close();
  } finally {
    clearActiveKey();
  }
});
