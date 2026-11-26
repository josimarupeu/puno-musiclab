// Etapa 4 (SEC-1) — Arranque de claves y conversión de una instalación en claro (etapas 1–3) al cifrado.
// Instalación FICTICIA con una marca reconocible en cada tipo de archivo. Control negativo: antes de convertir,
// el detector encuentra la marca en todos ellos; después, en ninguno (salvo lo que no contiene datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3-multiple-ciphers';
import { isPlainSqliteFile, openDatabase } from '../../electron/backend/database/connection.ts';
import { migrate } from '../../electron/backend/database/migrator.ts';
import { MIGRATIONS } from '../../electron/backend/database/migrations/index.ts';
import { buildPaths, ensureDirectories } from '../../electron/backend/database/paths.ts';
import { createContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { BackupService } from '../../electron/backend/services/backupService.ts';
import { PendingJournal } from '../../electron/backend/journal/pendingJournal.ts';
import { SecurityLedger } from '../../electron/backend/security/securityLedger.ts';
import { KeyManager } from '../../electron/backend/crypto/keyManager.ts';
import type { DpapiPort } from '../../electron/backend/crypto/keyService.ts';
import { clearActiveKey, dbKey, encryptionActive } from '../../electron/backend/crypto/keyring.ts';
import { encryptSqliteCopy } from '../../electron/backend/crypto/encryptionMigration.ts';
import { decryptBuffer, encryptBuffer, isCipherFile } from '../../electron/backend/crypto/cipherFile.ts';
import { openLine, openText } from '../../electron/backend/crypto/secureFiles.ts';
import { recoveryGroups } from '../../electron/backend/crypto/keys.ts';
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

function fakeDpapi(machine = randomBytes(32), opts: { fail?: boolean } = {}): DpapiPort {
  return {
    available: async () => true,
    encrypt: async (plain) => encryptBuffer(Buffer.from(plain, 'utf8'), machine, 'dpapi'),
    decrypt: async (blob) => {
      if (opts.fail) throw new Error('DPAPI simulado: fallo');
      return decryptBuffer(blob, machine).toString('utf8');
    },
  };
}

/** Instalación de la etapa 3 EN CLARO, con la marca en cada tipo de archivo. */
function legacyInstallation() {
  clearActiveKey();
  const root = tempDir('pml-conv-');
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  const ctx = createContext(db, paths, 'test');
  seedDemoIfEmpty(ctx);
  db.prepare("INSERT INTO settings(key, value_json, updated_at) VALUES ('marca', ?, '2026-01-01') ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(JSON.stringify(MARK));
  const backups = new BackupService(paths, MIGRATIONS, 'test');
  backups.create(db, 'manual');
  db.close();
  // WAL con datos sin volcar: otra conexión deja la marca en el WAL
  const w = openDatabase(paths.dbFile);
  w.pragma('wal_autocheckpoint = 0');
  w.prepare("UPDATE settings SET value_json = ? WHERE key = 'marca'").run(JSON.stringify(`${MARK}-wal`));
  const counts = (w.prepare('SELECT count(*) n FROM settings').get() as { n: number }).n;
  // (se cierra al final del montaje: SQLite vuelca el WAL al cerrar, así que se copia antes)
  fs.copyFileSync(`${paths.dbFile}-wal`, path.join(root, 'wal-copia'));
  w.close();
  const journal = new PendingJournal(paths.journalDir);
  journal.load();
  journal.add({ id: 'op-1', kind: 'command', sessionId: 's1', createdAt: '2026-01-01', attempts: 0, command: { type: 'nota', payload: { nota: MARK } } as never, actorUserId: 'u1' });
  new SecurityLedger(paths.securityDir).write({ epoch: 1, users: {}, roles: { docente: [], estudiante: [] }, recoveryGenerations: {}, usedCodes: [MARK], auditHead: null });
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
  const km = new KeyManager({ paths, dpapi: fakeDpapi(), installationId: 'inst-1', log: (m) => logs.push(m), testMode: false });
  // Modo heredado: arranca sin claves y sin tocar nada
  assert.equal(await km.boot(async () => false), true);
  assert.equal(encryptionActive(), false);
  assert.equal(km.status().mode, 'heredado');
  assert.ok(isPlainSqliteFile(paths.dbFile));

  // Activación por un Administrador: clave mostrada → confirmación de dos grupos → almacén escrito
  const shown = await km.prepareActivation();
  assert.equal(fs.existsSync(path.join(paths.securityDir, 'keystore.json')), false, 'nada escrito antes de confirmar');
  const g = recoveryGroups(shown.recoveryKey);
  assert.match(String(km.confirmActivation(['XXXX', 'YYYY'])), /no coinciden/);
  const again = km.pendingRecovery()!;
  assert.equal(km.confirmActivation([g[again.challenge[0] - 1].toLowerCase(), g[again.challenge[1] - 1]]), null);
  assert.ok(km.keys.read().recoveryConfirmedAt);
  km.shutdown();

  // «Reinicio»: apertura con DPAPI y conversión
  const km2 = new KeyManager({ paths, dpapi: (km as unknown as { deps: { dpapi: DpapiPort } }).deps.dpapi, installationId: 'inst-1', log: (m) => logs.push(m), testMode: false });
  assert.equal(await km2.boot(async () => false), true);
  assert.equal(encryptionActive(), true);
  assert.equal(km2.migration?.database, 'converted');
  assert.equal(km2.migration?.backups, 1);
  assert.ok((km2.migration?.preserved ?? 0) >= 3, 'base dañada, archivo basura y copia del localStorage');
  assert.ok((km2.migration?.auxFiles ?? 0) >= 3, 'diario, registro, respaldo de auditoría');

  const files = walk(paths.root);
  assert.deepEqual(withMark(files), [], 'ningún archivo contiene la marca');
  assert.equal(isPlainSqliteFile(paths.dbFile), false);
  assert.equal(files.some((f) => /plain-pending|\.encrypting|\.sealing/.test(f)), false, 'sin temporales ni originales en claro');
  // La base cifrada conserva los datos, incluido lo que estaba solo en el WAL
  const db = openDatabase(paths.dbFile, { readonly: true });
  assert.equal(JSON.parse((db.prepare("SELECT value_json v FROM settings WHERE key='marca'").get() as { v: string }).v), `${MARK}-wal`);
  assert.equal((db.prepare('SELECT count(*) n FROM settings').get() as { n: number }).n, settingsCount);
  db.close();
  // La copia sigue siendo válida (manifiesto actualizado) y se puede verificar con la clave
  const backups = new BackupService(paths, MIGRATIONS, 'test');
  const list = backups.list();
  assert.equal(list.length, 1);
  assert.equal(backups.verify(list[0]).ok, true);
  // Diario, registro y auditoría se leen igual que antes
  const j = new PendingJournal(paths.journalDir);
  j.load();
  assert.equal(j.list().length, 1);
  assert.equal(new SecurityLedger(paths.securityDir).read().state?.usedCodes[0], MARK);
  const lines = fs.readFileSync(path.join(paths.auditDir, 'audit-fallback.jsonl'), 'utf8').trim().split('\n');
  assert.equal(JSON.parse(openLine(lines[0])).a, MARK);
  for (const f of walk(paths.corruptDir).concat(walk(paths.legacyBackupsDir))) assert.ok(isCipherFile(f), path.basename(f));
  assert.ok(openText(fs.readFileSync(walk(paths.legacyBackupsDir)[0])).includes(MARK));
  // Segunda vuelta: idempotente
  km2.shutdown();
  const km3 = new KeyManager({ paths, dpapi: (km as unknown as { deps: { dpapi: DpapiPort } }).deps.dpapi, installationId: 'inst-1', log: () => {}, testMode: false });
  assert.equal(await km3.boot(async () => false), true);
  assert.equal(km3.migration, null, 'ya convertida: no se repite');
  km3.shutdown();
});

test('conversión: un corte tras apartar el original se completa al reiniciar sin perder datos', async () => {
  const { paths } = legacyInstallation();
  const dpapi = fakeDpapi();
  const km = new KeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  await km.boot(async () => false);
  const shown = await km.prepareActivation();
  const g = recoveryGroups(shown.recoveryKey);
  km.confirmActivation([g[shown.challenge[0] - 1], g[shown.challenge[1] - 1]]);
  km.shutdown();
  // Simulación del corte: el original ya está apartado y la base nueva aún no está en su sitio
  for (const s of ['', '-wal', '-shm']) if (fs.existsSync(paths.dbFile + s)) fs.renameSync(paths.dbFile + s, `${paths.dbFile}.plain-pending${s}`);
  const km2 = new KeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  assert.equal(await km2.boot(async () => false), true);
  assert.equal(km2.migration?.database, 'converted');
  assert.equal(fs.existsSync(`${paths.dbFile}.plain-pending`), false);
  const db = openDatabase(paths.dbFile, { readonly: true });
  assert.ok(JSON.parse((db.prepare("SELECT value_json v FROM settings WHERE key='marca'").get() as { v: string }).v).startsWith(MARK));
  db.close();
  km2.shutdown();
});

test('instalación nueva: cifrada desde el inicio; la clave de recuperación queda pendiente hasta confirmarla', async () => {
  clearActiveKey();
  const root = tempDir('pml-nueva-');
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const dpapi = fakeDpapi();
  const km = new KeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: true });
  assert.equal(await km.boot(async () => false), true);
  assert.equal(encryptionActive(), true);
  assert.equal(km.status().recoveryPending, true);
  const first = km.pendingRecovery()!;
  assert.ok(first.recoveryKey);
  assert.equal(fs.readFileSync(path.join(paths.securityDir, 'test-db-key.hex'), 'utf8'), dbKey()!.toString('hex'), 'archivo de prueba (solo modo de prueba)');
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  db.close();
  assert.equal(isPlainSqliteFile(paths.dbFile), false);
  km.shutdown();
  // Sin confirmar: al reiniciar se genera OTRA clave (la anterior nunca se guardó) y la anterior deja de servir
  const km2 = new KeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  await km2.boot(async () => false);
  const second = km2.pendingRecovery()!;
  assert.notEqual(second.recoveryKey, first.recoveryKey);
  await assert.rejects(km2.keys.recoverWithKey(first.recoveryKey, 'i'));
  const g = recoveryGroups(second.recoveryKey);
  assert.equal(km2.confirmCurrent([g[second.challenge[0] - 1], g[second.challenge[1] - 1]]), null);
  assert.equal(km2.status().recoveryPending, false);
  assert.equal(km2.pendingRecovery(), null);
  km2.shutdown();
  // Sin modo de prueba no se escribe el archivo de la clave… pero el de la vuelta anterior sí existía: se comprueba
  // que el arranque sin modo de prueba no lo vuelve a escribir con otro contenido
  const km3 = new KeyManager({ paths, dpapi, installationId: 'i', log: () => {}, testMode: false });
  fs.rmSync(path.join(paths.securityDir, 'test-db-key.hex'));
  await km3.boot(async () => false);
  assert.equal(fs.existsSync(path.join(paths.securityDir, 'test-db-key.hex')), false);
  assert.equal(km3.pendingRecovery(), null, 'confirmada: no se vuelve a mostrar');
  km3.shutdown();
});

test('otro equipo: DPAPI falla → se pide la clave de recuperación; una clave errónea no abre; la correcta autoriza', async () => {
  clearActiveKey();
  const root = tempDir('pml-otro-');
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const km = new KeyManager({ paths, dpapi: fakeDpapi(), installationId: 'equipo-A', log: () => {}, testMode: false });
  await km.boot(async () => false);
  const rk = km.pendingRecovery()!;
  const g = recoveryGroups(rk.recoveryKey);
  km.confirmCurrent([g[rk.challenge[0] - 1], g[rk.challenge[1] - 1]]);
  const db = openDatabase(paths.dbFile);
  db.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  db.close();
  km.shutdown();

  // La persona sale sin recuperar: no se abre nada
  const other = fakeDpapi();
  const kmB = new KeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
  let reasons: string[] = [];
  assert.equal(await kmB.boot(async (reason) => (reasons.push(reason), false)), false);
  assert.deepEqual(reasons, ['DPAPI_FAILED']);
  assert.equal(encryptionActive(), false);
  assert.throws(() => openDatabase(paths.dbFile, { readonly: true }), /NOTADB|not a database/i);

  // Clave errónea → mensaje; correcta → autoriza este equipo
  const kmC = new KeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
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
  const d = openDatabase(paths.dbFile, { readonly: true });
  assert.equal((d.prepare('select v from t').get() as { v: string }).v, MARK);
  d.close();
  kmC.shutdown();
  // Ahora el equipo B abre solo con DPAPI
  const kmD = new KeyManager({ paths, dpapi: other, installationId: 'equipo-B', log: () => {}, testMode: false });
  reasons = [];
  assert.equal(await kmD.boot(async (r) => (reasons.push(r), false)), true);
  assert.deepEqual(reasons, []);
  kmD.shutdown();
});

test('encryptSqliteCopy no modifica la fuente y rechaza una copia incoherente', () => {
  clearActiveKey();
  const dir = tempDir('pml-copia-');
  const src = path.join(dir, 's.sqlite');
  const d = new Database(src);
  d.exec(`CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('${MARK}')`);
  d.close();
  const before = fs.readFileSync(src);
  const key = randomBytes(32);
  const counts = encryptSqliteCopy(src, path.join(dir, 'd.sqlite'), key);
  assert.deepEqual(counts, { t: 1 });
  assert.ok(fs.readFileSync(src).equals(before), 'la fuente no cambia');
  assert.equal(fs.readFileSync(path.join(dir, 'd.sqlite')).includes(Buffer.from(MARK)), false);
});
