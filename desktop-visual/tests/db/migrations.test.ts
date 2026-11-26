// Puno MusicLab · Autor: JYHH · 2026
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDatabase } from '../../backend/database/connection.ts';
import {
  checksumOf,
  getSchemaVersion,
  migrate,
  MigrationError,
  type Migration,
} from '../../backend/database/migrator.ts';
import { ALL_TABLES, DATA_TABLES, MIGRATIONS } from '../../backend/database/migrations/index.ts';
import { freshDb, tableNames, tempPaths } from './helpers.ts';

test('base nueva: crea las 26 tablas (20 de las etapas 1–2 + 6 de seguridad de la etapa 3), índices, FK y user_version 2', () => {
  const { db } = freshDb();
  const tables = tableNames(db);
  assert.deepEqual([...tables].sort(), [...ALL_TABLES].sort());
  assert.equal(tables.length, 26);
  assert.equal(getSchemaVersion(db), 2);
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal');
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.equal(db.pragma('synchronous', { simple: true }), 2);
  assert.equal(db.pragma('busy_timeout', { simple: true }), 5000);

  const rows = db.prepare('select version, name, checksum from schema_migrations').all() as Array<{ version: number; checksum: string }>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].checksum, checksumOf(MIGRATIONS[0]));
  assert.equal(rows[1].checksum, checksumOf(MIGRATIONS[1]));

  // Claves foráneas: las 4 relaciones por id de la etapa 1 + el dueño de las grabaciones (etapa 3)
  const fks: string[] = [];
  for (const t of DATA_TABLES) {
    for (const fk of db.pragma(`foreign_key_list(${t})`) as Array<{ from: string; table: string; to: string }>) {
      fks.push(`${t}.${fk.from}->${fk.table}.${fk.to}`);
    }
  }
  assert.deepEqual(fks.sort(), [
    'lessons.course_id->courses.id',
    'media.collection_id->collections.id',
    'recordings.owner_user_id->users.id',
    'submissions.assessment_id->assessments.id',
    'submissions.student_id->students.id',
  ]);

  // Columnas comunes en las 16 tablas de datos
  for (const t of DATA_TABLES) {
    const cols = (db.pragma(`table_info(${t})`) as Array<{ name: string }>).map((c) => c.name);
    for (const c of ['id', 'extra_json', 'position', 'created_at', 'updated_at', 'deleted_at']) {
      assert.ok(cols.includes(c), `${t}.${c}`);
    }
  }
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  db.close();
});

test('migrar dos veces no cambia nada', () => {
  const { db } = freshDb();
  const report = migrate(db, MIGRATIONS);
  assert.deepEqual(report.applied, []);
  assert.equal(getSchemaVersion(db), 2);
  db.close();
});

test('checksum alterado: se detiene sin modificar la base', () => {
  const { db } = freshDb();
  const tampered: Migration[] = [{ ...MIGRATIONS[0], sql: MIGRATIONS[0].sql + '\n-- cambio' }, MIGRATIONS[1]];
  assert.throws(() => migrate(db, tampered), (e: unknown) => e instanceof MigrationError && e.code === 'CHECKSUM_MISMATCH');
  assert.equal(getSchemaVersion(db), 2);
  // Igual con la migración 0002 alterada
  const tampered2: Migration[] = [MIGRATIONS[0], { ...MIGRATIONS[1], sql: MIGRATIONS[1].sql + '\n-- cambio' }];
  assert.throws(() => migrate(db, tampered2), (e: unknown) => e instanceof MigrationError && e.code === 'CHECKSUM_MISMATCH');
  assert.equal(getSchemaVersion(db), 2);
  db.close();
});

test('base más nueva que la aplicación: se rechaza', () => {
  const { db } = freshDb();
  db.pragma('user_version = 7');
  assert.throws(() => migrate(db, MIGRATIONS), (e: unknown) => e instanceof MigrationError && e.code === 'DB_NEWER');
  db.close();
});

test('migración que falla: se revierte y la versión no avanza', () => {
  const { db } = freshDb();
  const broken: Migration = { version: 3, name: 'rota', sql: 'CREATE TABLE nueva (id TEXT); INSERT INTO tabla_inexistente VALUES (1);' };
  let backupCalls = 0;
  assert.throws(
    () => migrate(db, [...MIGRATIONS, broken], { beforeMigrate: () => void backupCalls++ }),
    (e: unknown) => e instanceof MigrationError && e.code === 'FAILED' && e.version === 3
  );
  assert.equal(backupCalls, 1, 'se pidió copia antes de migrar una base existente');
  assert.equal(getSchemaVersion(db), 2);
  assert.ok(!tableNames(db).includes('nueva'), 'la tabla parcial se revirtió');
  db.close();
});

test('si la copia previa falla, no se migra', () => {
  const { db } = freshDb();
  const next: Migration = { version: 3, name: 'ok', sql: 'CREATE TABLE extra_tabla (id TEXT);' };
  assert.throws(
    () => migrate(db, [...MIGRATIONS, next], { beforeMigrate: () => { throw new Error('disco lleno'); } }),
    (e: unknown) => e instanceof MigrationError && e.code === 'BACKUP_FAILED'
  );
  assert.equal(getSchemaVersion(db), 2);
  db.close();
});

test('migración nueva correcta se aplica sobre una base existente', () => {
  const { db } = freshDb();
  const next: Migration = { version: 3, name: 'ok', sql: 'CREATE TABLE extra_tabla (id TEXT);' };
  const report = migrate(db, [...MIGRATIONS, next], { beforeMigrate: () => {} });
  assert.deepEqual(report, { from: 2, to: 3, applied: [3] });
  assert.equal(getSchemaVersion(db), 3);
  db.close();
});

test('archivo que no es SQLite: openDatabase falla (no crea nada encima)', () => {
  const paths = tempPaths();
  fs.writeFileSync(paths.dbFile, 'esto no es una base de datos '.repeat(200));
  const before = fs.readFileSync(paths.dbFile);
  assert.throws(() => openDatabase(paths.dbFile));
  assert.deepEqual(fs.readFileSync(paths.dbFile), before, 'el archivo original no se modificó');
});
