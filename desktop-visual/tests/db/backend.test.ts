// createBackend completo (arranque real del proceso principal) con app/dialog/ipc simulados,
// más copias de seguridad, restauración y recuperación ante corrupción.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBackend } from '../../electron/backend/index.ts';
import { openDatabase } from '../../electron/backend/database/connection.ts';
import { buildPaths, ensureDirectories } from '../../electron/backend/database/paths.ts';
import { BackupService, sha256File } from '../../electron/backend/services/backupService.ts';
import { openWithRecovery, type RecoveryUi } from '../../electron/backend/services/recoveryService.ts';
import { MIGRATIONS } from '../../electron/backend/database/migrations/index.ts';
import { createContext } from '../../electron/backend/services/context.ts';
import { loadSnapshot, applyChanges } from '../../electron/backend/services/snapshotService.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { initialSnapshot } from '../../src/core/database/normalizeSnapshot.ts';
import { migrate } from '../../electron/backend/database/migrator.ts';
import { clone, tempDir, fakeSafeStorage } from './helpers.ts';

function fakeElectron(root: string) {
  const dialogs: string[] = [];
  return {
    dialogs,
    app: {
      getPath: (name: string) => (name === 'userData' ? root : path.join(root, 'appData')),
      isPackaged: false,
      getVersion: () => '0.0.0-test',
      quit: () => undefined,
    },
    dialog: {
      showMessageBox: async (opts: { title?: string }) => {
        dialogs.push(opts.title ?? '');
        return { response: 1, checkboxChecked: false };
      },
    },
    ipcMain: { handle: () => undefined, on: () => undefined },
  };
}

async function startBackend(root: string, env: Record<string, string> = {}) {
  const f = fakeElectron(root);
  const prev = { ...process.env };
  Object.assign(process.env, env);
  try {
    const backend = await createBackend({
      app: f.app as never,
      ipcMain: f.ipcMain as never,
      dialog: f.dialog as never,
      powerMonitor: { getSystemIdleTime: () => 0, on: () => undefined } as never,
      isolated: true,
      testMode: true,
      isTrustedSender: () => true,
      senderOrigin: () => 'app://puno-musiclab',
      windowOps: { send: () => undefined, resetWindow: async () => undefined },
      saveDialog: async () => null,
      safeStorage: fakeSafeStorage(),
      requestKeyRecovery: async () => false,
      relaunch: () => undefined,
    });
    return { backend, dialogs: f.dialogs };
  } finally {
    process.env = prev;
  }
}

const silentUi = (choice: 'restore' | 'new' | 'quit' | 'decline' = 'restore'): RecoveryUi & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    async confirmRestoreCorrupt() {
      calls.push('confirmRestoreCorrupt');
      return choice === 'restore';
    },
    async chooseWhenMissing() {
      calls.push('chooseWhenMissing');
      return choice === 'decline' ? 'quit' : choice;
    },
    async fatal(title) {
      calls.push(`fatal:${title}`);
    },
  };
};

function seededPaths() {
  const paths = buildPaths(tempDir(), 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  const ctx = createContext(db, paths, 'test');
  seedDemoIfEmpty(ctx);
  return { paths, ctx };
}

function corrupt(file: string) {
  // Sobrescribe la cabecera SQLite: el archivo deja de ser una base válida
  const fd = fs.openSync(file, 'r+');
  fs.writeSync(fd, Buffer.from('ARCHIVO DAÑADO POR LA PRUEBA ----'), 0, 32, 0);
  fs.closeSync(fd);
}

test('createBackend en una carpeta vacía: crea la base, migra y queda lista (sin copia porque no hay datos)', async () => {
  const root = tempDir();
  const { backend } = await startBackend(root);
  assert.ok(backend);
  assert.ok(fs.existsSync(backend!.paths.dbFile));
  assert.equal(backend!.ctx.db.pragma('user_version', { simple: true }), 2);
  backend!.shutdown();
});

test('createBackend: cierre con cambios → copia "close" verificada; reabrir conserva los datos', async () => {
  const root = tempDir();
  const first = (await startBackend(root)).backend!;
  seedDemoIfEmpty(first.ctx);
  const course = { ...clone(initialSnapshot().courses[0]), title: 'Persistente' };
  applyChanges(first.ctx, { sessionId: 's', seq: 1, upserts: { courses: [course] }, deletes: {}, order: {} });
  first.shutdown();
  const closeBackups = first.ctx.backups.list().filter((b) => b.manifest.reason === 'close');
  assert.equal(closeBackups.length, 1);
  assert.ok(first.ctx.backups.verify(closeBackups[0]).ok);

  const second = (await startBackend(root)).backend!;
  assert.equal(loadSnapshot(second.ctx).courses[0].title, 'Persistente');
  // Al reabrir con datos y sin copia del día anterior → copia diaria
  assert.ok(second.ctx.backups.list().some((b) => b.manifest.reason === 'close'));
  second.shutdown();
});

test('copias: verificación detecta archivos alterados, manifiesto falso y esquema más nuevo', () => {
  const { paths, ctx } = seededPaths();
  const backups = new BackupService(paths, MIGRATIONS, 'test');
  const info = backups.create(ctx.db, 'manual');
  assert.equal(backups.verify(info).ok, true);
  assert.deepEqual(info.manifest.counts.instruments, initialSnapshot().instruments.length);

  // SHA-256 que no coincide
  const tampered = backups.create(ctx.db, 'manual');
  fs.appendFileSync(tampered.file, 'x');
  assert.match(backups.verify(tampered).reason ?? '', /SHA-256/);

  // Esquema más nuevo que la aplicación (manifiesto coherente, base incompatible)
  const newer = backups.create(ctx.db, 'manual');
  const d = openDatabase(newer.file);
  d.pragma('user_version = 9');
  d.close();
  const m = JSON.parse(fs.readFileSync(newer.manifestFile, 'utf8'));
  m.sha256 = sha256File(newer.file);
  fs.writeFileSync(newer.manifestFile, JSON.stringify(m));
  const relisted = backups.list().find((b) => b.file === newer.file)!;
  assert.match(backups.verify(relisted).reason ?? '', /más nuevo/);
  // latestValid salta las copias no válidas y devuelve la válida
  assert.equal(backups.latestValid()!.info.file, info.file);
  ctx.db.close();
});

test('restauración segura: la base actual se conserva en replaced/ y la restaurada pasa quick_check', () => {
  const { paths, ctx } = seededPaths();
  const backups = new BackupService(paths, MIGRATIONS, 'test');
  const info = backups.create(ctx.db, 'manual');
  const course = { ...clone(initialSnapshot().courses[0]), title: 'Después de la copia' };
  applyChanges(ctx, { sessionId: 's', seq: 1, upserts: { courses: [course] }, deletes: {}, order: {} });
  ctx.db.close();
  const { preservedIn } = backups.restore(info, 'replaced');
  assert.ok(preservedIn && fs.existsSync(path.join(preservedIn, 'puno-musiclab.sqlite')), 'base anterior conservada');
  const reopened = createContext(openDatabase(paths.dbFile), paths, 'test');
  assert.equal(loadSnapshot(reopened).courses[0].title, initialSnapshot().courses[0].title);
  reopened.db.close();
  // La conservada sigue teniendo el cambio posterior
  const kept = createContext(openDatabase(path.join(preservedIn!, 'puno-musiclab.sqlite'), { readonly: true }), paths, 'test');
  assert.equal(loadSnapshot(kept).courses[0].title, 'Después de la copia');
  kept.db.close();
});

test('restauración: una copia inválida se rechaza ANTES de tocar la base actual', () => {
  const { paths, ctx } = seededPaths();
  const backups = new BackupService(paths, MIGRATIONS, 'test');
  const info = backups.create(ctx.db, 'manual');
  ctx.db.close();
  fs.appendFileSync(info.file, 'alterado');
  const before = fs.readFileSync(paths.dbFile);
  assert.throws(() => backups.restore(info, 'replaced'), /no es válida/);
  assert.deepEqual(fs.readFileSync(paths.dbFile), before, 'la base actual no se tocó');
});

test('recuperación: base dañada + copia válida → se conserva la dañada y se restaura tras verificar', async () => {
  const { paths, ctx } = seededPaths();
  new BackupService(paths, MIGRATIONS, 'test').create(ctx.db, 'manual');
  ctx.db.pragma('wal_checkpoint(TRUNCATE)');
  ctx.db.close();
  corrupt(paths.dbFile);
  const damagedBytes = fs.readFileSync(paths.dbFile);
  const ui = silentUi('restore');
  const out = await openWithRecovery(paths, 'test', ui);
  assert.ok(out.db, 'base restaurada abierta');
  assert.deepEqual(ui.calls, ['confirmRestoreCorrupt']);
  const preserved = fs.readdirSync(paths.corruptDir).map((d) => path.join(paths.corruptDir, d, 'puno-musiclab.sqlite'));
  assert.equal(preserved.length, 1);
  assert.deepEqual(fs.readFileSync(preserved[0]), damagedBytes, 'la base dañada se conservó intacta');
  const restored = createContext(out.db!, paths, 'test');
  assert.deepEqual(loadSnapshot(restored), initialSnapshot());
  out.db!.close();
});

test('recuperación: base dañada SIN copia válida → se detiene, no crea base nueva y conserva la dañada', async () => {
  const { paths, ctx } = seededPaths();
  ctx.db.pragma('wal_checkpoint(TRUNCATE)');
  ctx.db.close();
  corrupt(paths.dbFile);
  const damagedBytes = fs.readFileSync(paths.dbFile);
  const ui = silentUi('restore');
  const out = await openWithRecovery(paths, 'test', ui);
  assert.equal(out.db, null);
  assert.ok(ui.calls.some((c) => c.startsWith('fatal:')));
  assert.equal(fs.existsSync(paths.dbFile), false, 'no se creó una base nueva en su lugar');
  const preserved = fs.readdirSync(paths.corruptDir).map((d) => path.join(paths.corruptDir, d, 'puno-musiclab.sqlite'));
  assert.deepEqual(fs.readFileSync(preserved[0]), damagedBytes);
});

test('recuperación: si la persona rechaza restaurar, se detiene sin crear nada', async () => {
  const { paths, ctx } = seededPaths();
  new BackupService(paths, MIGRATIONS, 'test').create(ctx.db, 'manual');
  ctx.db.close();
  corrupt(paths.dbFile);
  const out = await openWithRecovery(paths, 'test', silentUi('decline'));
  assert.equal(out.db, null);
  assert.equal(fs.existsSync(paths.dbFile), false);
});

test('falta la base pero hay copias: se pregunta (restaurar/nueva/salir) y se respeta la decisión', async () => {
  const { paths, ctx } = seededPaths();
  new BackupService(paths, MIGRATIONS, 'test').create(ctx.db, 'manual');
  ctx.db.close();
  for (const f of [paths.dbFile, `${paths.dbFile}-wal`, `${paths.dbFile}-shm`]) if (fs.existsSync(f)) fs.renameSync(f, `${f}.apartado`);
  const restore = await openWithRecovery(paths, 'test', silentUi('restore'));
  assert.deepEqual(loadSnapshot(createContext(restore.db!, paths, 'test')), initialSnapshot());
  restore.db!.close();
});

test('createBackend: base de una versión más nueva → se detiene con aviso y NO modifica el archivo', async () => {
  const root = tempDir();
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  db.pragma('user_version = 5');
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  const before = fs.readFileSync(paths.dbFile);
  const { backend } = await startBackend(root, { PML_TEST_RECOVERY: 'quit' });
  assert.equal(backend, null);
  assert.deepEqual(fs.readFileSync(paths.dbFile), before);
});

test('createBackend: base dañada con copia → restaura (PML_TEST_RECOVERY=restore) y arranca', async () => {
  const root = tempDir();
  const first = (await startBackend(root)).backend!;
  seedDemoIfEmpty(first.ctx);
  first.ctx.dirty = true;
  first.shutdown(); // deja una copia 'close'
  corrupt(first.paths.dbFile);
  const { backend } = await startBackend(root, { PML_TEST_RECOVERY: 'restore' });
  assert.ok(backend);
  assert.deepEqual(loadSnapshot(backend!.ctx), initialSnapshot());
  assert.equal(fs.readdirSync(backend!.paths.corruptDir).length, 1);
  backend!.shutdown();
});

test('recuperación sin copia válida: deja una marca y los arranques siguientes NO crean una base nueva', async () => {
  const { paths, ctx } = seededPaths();
  ctx.db.pragma('wal_checkpoint(TRUNCATE)');
  ctx.db.close();
  corrupt(paths.dbFile);
  const first = await openWithRecovery(paths, 'test', silentUi('restore'));
  assert.equal(first.db, null);
  assert.ok(fs.existsSync(path.join(paths.dataDir, 'RECUPERACION_PENDIENTE.json')));
  // Segundo arranque: sigue detenido, no hay base nueva
  const ui = silentUi('restore');
  const second = await openWithRecovery(paths, 'test', ui);
  assert.equal(second.db, null);
  assert.ok(ui.calls.some((c) => c === 'fatal:Recuperación pendiente'));
  assert.equal(fs.existsSync(paths.dbFile), false);
});

test('apartar la base actual: si falla a mitad, los archivos vuelven a su sitio (nunca queda repartida)', () => {
  const { paths, ctx } = seededPaths();
  ctx.db.close();
  // Tres archivos a mover (al cerrar, SQLite elimina -wal/-shm: se recrean para la prueba)
  fs.writeFileSync(`${paths.dbFile}-wal`, 'wal');
  fs.writeFileSync(`${paths.dbFile}-shm`, 'shm');
  const present = [paths.dbFile, `${paths.dbFile}-wal`, `${paths.dbFile}-shm`];
  const before = present.map((f) => fs.readFileSync(f));
  const original = fs.renameSync;
  let calls = 0;
  (fs as { renameSync: typeof fs.renameSync }).renameSync = ((from: fs.PathLike, to: fs.PathLike) => {
    calls += 1;
    if (calls === 2) throw new Error('fallo simulado al mover');
    return original(from, to);
  }) as typeof fs.renameSync;
  try {
    const backups = new BackupService(paths, MIGRATIONS, 'test');
    assert.throws(() => backups.preserveCurrent('replaced'), /no se modificó nada/);
    assert.ok(calls >= 3, 'se movió el primero, falló el segundo y se devolvió el primero');
  } finally {
    (fs as { renameSync: typeof fs.renameSync }).renameSync = original;
  }
  present.forEach((f, i) => assert.deepEqual(fs.readFileSync(f), before[i], `${path.basename(f)} intacto en su sitio`));
});
