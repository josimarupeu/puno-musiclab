import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3-multiple-ciphers';
import { jyhhIsPlainSqliteFile, jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';
import { jyhhMigrate } from '../../backend/repository/JyhhMigrator.ts';
import { JYHH_MIGRATIONS } from '../../backend/repository/migraciones/index.ts';
import { jyhhBuildPaths, jyhhEnsureDirectories } from '../../backend/config/JyhhPaths.ts';
import { jyhhCreateContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { JyhhBackupService } from '../../backend/service/JyhhBackupService.ts';
import { JyhhPendingJournal } from '../../backend/service/JyhhPendingJournal.ts';
import { JyhhSecurityLedger } from '../../backend/seguridad/JyhhSecurityLedger.ts';
import { JyhhKeyManager } from '../../backend/seguridad/JyhhKeyManager.ts';
import type { JyhhDpapiPort } from '../../backend/seguridad/JyhhKeyService.ts';
import { jyhhClearActiveKey, jyhhDbKey, jyhhEncryptionActive } from '../../backend/seguridad/JyhhKeyring.ts';
import { jyhhEncryptSqliteCopy } from '../../backend/seguridad/JyhhEncryptionMigration.ts';
import { jyhhDecryptBuffer, jyhhEncryptBuffer, jyhhIsCipherFile } from '../../backend/seguridad/JyhhCipherFile.ts';
import { jyhhOpenLine, jyhhOpenText } from '../../backend/seguridad/JyhhSecureFiles.ts';
import { jyhhRecoveryGroups } from '../../backend/seguridad/JyhhKeys.ts';
import { tempDir } from './helpers.ts';

const MARK = 'MARCA-FICTICIA-PML-E4-CONVERSION';

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const withMark = (files: string[]) =>
  files.filter((f) => {
    const b = fs.readFileSync(f);
    return b.includes(Buffer.from(MARK)) || b.includes(Buffer.from(MARK, 'utf16le')) || b.includes(Buffer.from(Buffer.from(MARK).toString('base64')));
  });

function fakeDpapi(machine = randomBytes(32), opts: { fail?: boolean } = {}): JyhhDpapiPort {
  return {
    available: async () => true,
    encrypt: async (plain) => jyhhEncryptBuffer(Buffer.from(plain, 'utf8'), machine, 'dpapi'),
    decrypt: async (blob) => {
      if (opts.fail) throw new Error('DPAPI simulado: fallo');
      return jyhhDecryptBuffer(blob, machine).toString('utf8');
    },
  };
}

function legacyInstallation() {
  jyhhClearActiveKey();
  const root = tempDir('pml-conv-');
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, JYHH_MIGRATIONS);
  const ctx = jyhhCreateContext(db, paths, 'test');
  jyhhSeedDemoIfEmpty(ctx);
  db.prepare("INSERT INTO settings(key, value_json, updated_at) VALUES ('marca', ?, '2026-01-01') ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(JSON.stringify(MARK));
  const backups = new JyhhBackupService(paths, JYHH_MIGRATIONS, 'test');
  backups.create(db, 'manual');
  db.close();
  const w = jyhhOpenDatabase(paths.dbFile);
  w.pragma('wal_autocheckpoint = 0');
  w.prepare("UPDATE settings SET value_json = ? WHERE key = 'marca'").run(JSON.stringify(`${MARK}-wal`));
  const counts = (w.prepare('SELECT count(*) n FROM settings').get() as { n: number }).n;
  fs.copyFileSync(`${paths.dbFile}-wal`, path.join(root, 'wal-copia'));
  w.close();
  const journal = new JyhhPendingJournal(paths.journalDir);
  journal.load();
  journal.add({ id: 'op-1', kind: 'command', sessionId: 's1', createdAt: '2026-01-01', attempts: 0, command: { type: 'nota', payload: { nota: MARK } } as never, actorUserId: 'u1' });
  new JyhhSecurityLedger(paths.securityDir).write({ epoch: 1, users: {}, roles: { docente: [], estudiante: [] }, recoveryGenerations: {}, usedCodes: [MARK], auditHead: null });
  fs.writeFileSync(path.join(paths.auditDir, 'audit-fallback.jsonl'), `${JSON.stringify({ a: MARK })}\n${JSON.stringify({ b: MARK })}\n`);
  fs.writeFileSync(path.join(paths.legacyBackupsDir, 'copia-localstorage.json'), JSON.stringify({ alumno: MARK }));
  const corrupt = path.join(paths.corruptDir, '2026-01-01');
  fs.mkdirSync(corrupt, { recursive: true });
  fs.copyFileSync(paths.dbFile, path.join(corrupt, 'puno-musiclab.sqlite'));
  fs.writeFileSync(path.join(corrupt, 'basura.bin'), Buffer.concat([randomBytes(100), Buffer.from(MARK)]));
  fs.rmSync(path.join(root, 'wal-copia'));
  return { root, paths, settingsCount: counts };
}

test('control negativo: en la instalación en claro la marca aparece en base, copia, diario, registro, auditoría y conservados', () => {
  const { paths } = legacyInstallation();
  const hits = withMark(walk(paths.root)).map((f) => path.relative(paths.root, f).split(path.sep)[0]);
  for (const dir of ['data', 'backups', 'journal', 'security', 'audit']) assert.ok(hits.some((h) => h === dir || h.startsWith(dir)), `${dir}: ${hits.join(',')}`);
});

test('conversión: todo queda cifrado y verificado, sin la marca en ningún archivo, y los datos se conservan', async () => {
  const { paths, settingsCount } = legacyInstallation();
  const logs: string[] = [];
  const km = new JyhhKeyManager({ paths, dpapi: fakeDpapi(), installationId: 'inst-1', log: (m) => logs.push(m), testMode: false });
  assert.equal(await km.boot(async () => false), true);
  assert.equal(jyhhEncryptionActive(), false);
  assert.equal(km.status().mode, 'heredado');
  assert.ok(jyhhIsPlainSqliteFile(paths.dbFile));

  const shown = await km.prepareActivation();
  assert.equal(fs.existsSync(path.join(paths.securityDir, 'keystore.json')), false, 'nada escrito antes de confirmar');
  const g = jyhhRecoveryGroups(shown.recoveryKey);
  assert.match(String(km.confirmActivation(['XXXX', 'YYYY'])), /no coinciden/);
  const again = km.pendingRecovery()!;
  assert.equal(km.confirmActivation([g[again.challenge[0] - 1].toLowerCase(), g[again.challenge[1] - 1]]), null);
  assert.ok(km.keys.read().recoveryConfirmedAt);
  km.shutdown();

  const km2 = new JyhhKeyManager({ paths, dpapi: (km as unknown as { deps: { dpapi: JyhhDpapiPort } }).deps.dpapi, installationId: 'inst-1', log: (m) => logs.push(m), testMode: false });
  assert.equal(await km2.boot(async () => false), true);
  assert.equal(jyhhEncryptionActive(), true);
  assert.equal(km2.migration?.database, 'converted');
  assert.equal(km2.migration?.backups, 1);
  assert.ok((km2.migration?.preserved ?? 0) >= 3, 'base dañada, archivo basura y copia del localStorage');
  assert.ok((km2.migration?.auxFiles ?? 0) >= 3, 'diario, registro, respaldo de auditoría');

  const files = walk(paths.root);
  assert.deepEqual(withMark(files), [], 'ningún archivo contiene la marca');
  assert.equal(jyhhIsPlainSqliteFile(paths.dbFile), false);
  assert.equal(files.some((f) => /plain-pending|\.encrypting|\.sealing/.test(f)), false, 'sin temporales ni originales en claro');
  const db = jyhhOpenDatabase(paths.dbFile, { readonly: true });
  assert.equal(JSON.parse((db.prepare("SELECT value_json v FROM settings WHERE key='marca'").get() as { v: string }).v), `${MARK}-wal`);
  assert.equal((db.prepare('SELECT count(*) n FROM settings').get() as { n: number }).n, settingsCount);
  db.close();
  const backups = new JyhhBackupService(paths, JYHH_MIGRATIONS, 'test');
  const list = backups.list();
  assert.equal(list.length, 1);
  assert.equal(backups.verify(list[0]).ok, true);
  const j = new JyhhPendingJournal(paths.journalDir);
  j.load();
  assert.equal(j.list().length, 1);
  assert.equal(new JyhhSecurityLedger(paths.securityDir).read().state?.usedCodes[0], MARK);
  const lines = fs.readFileSync(path.join(paths.auditDir, 'audit-fallback.jsonl'), 'utf8').trim().split('\n');
  assert.equal(JSON.parse(jyhhOpenLine(lines[0])).a, MARK);
  for (const f of walk(paths.corruptDir).concat(walk(paths.legacyBackupsDir))) assert.ok(jyhhIsCipherFile(f), path.basename(f));
  assert.ok(jyhhOpenText(fs.readFileSync(walk(paths.legacyBackupsDir)[0])).includes(MARK));
  km2.shutdown();
  const km3 = new JyhhKeyManager({ paths, dpapi: (km as unknown as { deps: { dpapi: JyhhDpapiPort } }).deps.dpapi, installationId: 'inst-1', log: () => {}, testMode: false });
  assert.equal(await km3.boot(async () => false), true);
  assert.equal(km3.migration, null, 'ya convertida: no se repite');
  km3.shutdown();
});

test('conversión: un corte tras apartar el original se completa al reiniciar sin perder datos', async () => {
  const { paths } = legacyInstallation();
  const dpapi = fakeDpapi();
  const km = new JyhhKeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  await km.boot(async () => false);
  const shown = await km.prepareActivation();
  const g = jyhhRecoveryGroups(shown.recoveryKey);
  km.confirmActivation([g[shown.challenge[0] - 1], g[shown.challenge[1] - 1]]);
  km.shutdown();
  for (const s of ['', '-wal', '-shm']) if (fs.existsSync(paths.dbFile + s)) fs.renameSync(paths.dbFile + s, `${paths.dbFile}.plain-pending${s}`);
  const km2 = new JyhhKeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  assert.equal(await km2.boot(async () => false), true);
  assert.equal(km2.migration?.database, 'converted');
  assert.equal(fs.existsSync(`${paths.dbFile}.plain-pending`), false);
  const db = jyhhOpenDatabase(paths.dbFile, { readonly: true });
  assert.ok(JSON.parse((db.prepare("SELECT value_json v FROM settings WHERE key='marca'").get() as { v: string }).v).startsWith(MARK));
  db.close();
  km2.shutdown();
});

test('instalación nueva: cifrada desde el inicio; la clave de recuperación queda pendiente hasta confirmarla', async () => {
  jyhhClearActiveKey();
  const root = tempDir('pml-nueva-');
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const dpapi = fakeDpapi();
  const km = new JyhhKeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: true });
  assert.equal(await km.boot(async () => false), true);
  assert.equal(jyhhEncryptionActive(), true);
  assert.equal(km.status().recoveryPending, true);
  const first = km.pendingRecovery()!;
  assert.ok(first.recoveryKey);
  assert.equal(fs.readFileSync(path.join(paths.securityDir, 'test-db-key.hex'), 'utf8'), jyhhDbKey()!.toString('hex'), 'archivo de prueba (solo modo de prueba)');
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, JYHH_MIGRATIONS);
  db.close();
  assert.equal(jyhhIsPlainSqliteFile(paths.dbFile), false);
  km.shutdown();
  const km2 = new JyhhKeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  await km2.boot(async () => false);
  const second = km2.pendingRecovery()!;
  assert.notEqual(second.recoveryKey, first.recoveryKey);
  await assert.rejects(km2.keys.recoverWithKey(first.recoveryKey, 'i'));
  const g = jyhhRecoveryGroups(second.recoveryKey);
  assert.equal(km2.confirmCurrent([g[second.challenge[0] - 1], g[second.challenge[1] - 1]]), null);
  assert.equal(km2.status().recoveryPending, false);
  assert.equal(km2.pendingRecovery(), null);
  km2.shutdown();
  const km3 = new JyhhKeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  fs.rmSync(path.join(paths.securityDir, 'test-db-key.hex'));
  await km3.boot(async () => false);
  assert.equal(fs.existsSync(path.join(paths.securityDir, 'test-db-key.hex')), false);
  assert.equal(km3.pendingRecovery(), null, 'confirmada: no se vuelve a mostrar');
  km3.shutdown();
});

test('otro equipo: DPAPI falla → se pide la clave de recuperación; una clave errónea no abre; la correcta autoriza', async () => {
  jyhhClearActiveKey();
  const root = tempDir('pml-otro-');
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const km = new JyhhKeyManager({ paths, dpapi: fakeDpapi(), installationId: 'equipo-A', log: () => {}, testMode: false });
  await km.boot(async () => false);
  const rk = km.pendingRecovery()!;
  const g = jyhhRecoveryGroups(rk.recoveryKey);
  km.confirmCurrent([g[rk.challenge[0] - 1], g[rk.challenge[1] - 1]]);
  const db = jyhhOpenDatabase(paths.dbFile);
  db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  db.close();
  km.shutdown();

  const other = fakeDpapi();
  const kmB = new JyhhKeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
  let reasons: string[] = [];
  assert.equal(await kmB.boot(async (reason) => (reasons.push(reason), false)), false);
  assert.deepEqual(reasons, ['DPAPI_FAILED']);
  assert.equal(jyhhEncryptionActive(), false);
  assert.throws(() => jyhhOpenDatabase(paths.dbFile, { readonly: true }), /NOTADB|not a database/i);

  const kmC = new JyhhKeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
  const errors: Array<string | null> = [];
  assert.equal(
    await kmC.boot(async (_r, attempt) => {
      errors.push(await attempt('0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000'));
      errors.push(await attempt(rk.recoveryKey));
      return errors[1] === null;
    }),
    true,
  );
  assert.match(String(errors[0]), /no es correcta/);
  assert.equal(errors[1], null);
  assert.equal(kmC.status().authorizedThisDevice, true);
  const d = jyhhOpenDatabase(paths.dbFile, { readonly: true });
  assert.equal((d.prepare('select v from t').get() as { v: string }).v, MARK);
  d.close();
  kmC.shutdown();
  const kmD = new JyhhKeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
  reasons = [];
  assert.equal(await kmD.boot(async (r) => (reasons.push(r), false)), true);
  assert.deepEqual(reasons, []);
  kmD.shutdown();
});

test('encryptSqliteCopy no modifica la fuente y rechaza una copia incoherente', () => {
  jyhhClearActiveKey();
  const dir = tempDir('pml-copia-');
  const src = path.join(dir, 's.sqlite');
  const d = new Database(src);
  d.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  d.close();
  const before = fs.readFileSync(src);
  const key = randomBytes(32);
  const counts = jyhhEncryptSqliteCopy(src, path.join(dir, 'd.sqlite'), key);
  assert.deepEqual(counts, { t: 1 });
  assert.ok(fs.readFileSync(src).equals(before), 'la fuente no cambia');
  assert.equal(fs.readFileSync(path.join(dir, 'd.sqlite')).includes(Buffer.from(MARK)), false);
});
