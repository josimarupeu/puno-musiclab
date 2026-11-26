// Puno MusicLab · Autor: JYHH · 2026
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COLLECTIONS, type PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import { initialSnapshot, normalizeSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import { createContext } from '../../backend/services/context.ts';
import { importLegacy, LegacyImportError, sha256Text } from '../../backend/services/legacyImportService.ts';
import { bootstrap } from '../../backend/services/bootstrapService.ts';
import { loadSnapshot, isDataEmpty } from '../../backend/services/snapshotService.ts';
import { META_INITIALIZED } from '../../backend/services/seedService.ts';
import { clone, freshDb } from './helpers.ts';

function emptyCtx() {
  const { db, paths } = freshDb();
  return createContext(db, paths, 'test', { failNextWrites: 0, failImportAfterInsert: false, failResetAfterDelete: false });
}

/** Estado "real" de un aula tras usar la app en el navegador (datos ficticios). */
function legacyState(): PersistedSnapshot {
  const s = clone(initialSnapshot());
  s.instruments.unshift({ ...clone(s.instruments[0]), id: 'inst-1795', code: 'INST-013', name: 'Pinkillo del aula' });
  s.students.unshift({ ...clone(s.students[0]), id: 'est-1795', code: 'PML-2026-049', name: 'Estudiante Ficticio' });
  s.media = s.media.filter((m) => m.id !== s.media[1].id);
  s.notifications = s.notifications.map((n) => ({ ...n, unread: false }));
  s.activeRole = 'estudiante';
  return s;
}

test('importación: copia previa idéntica, datos iguales a lo que mostraba la interfaz y registro en legacy_imports', () => {
  const ctx = emptyCtx();
  const raw = JSON.stringify(legacyState());
  const result = importLegacy(ctx, raw, 'app://puno-musiclab');
  assert.equal(result.status, 'imported');
  assert.equal(result.rejected.length, 0);
  // Copia de seguridad: existe y es byte a byte el valor original
  assert.ok(result.backupFile && fs.existsSync(result.backupFile));
  assert.equal(fs.readFileSync(result.backupFile!, 'utf8'), raw);
  // Lo importado = lo que la interfaz mostraba (misma normalización)
  assert.deepEqual(loadSnapshot(ctx), normalizeSnapshot(JSON.parse(raw)));
  // Conteos
  for (const c of COLLECTIONS) assert.equal(result.importedCounts![c], legacyState()[c].length, c);
  // Registro
  const rows = ctx.legacy.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'imported');
  assert.equal(rows[0].snapshot_sha256, sha256Text(raw));
  assert.equal(rows[0].origin, 'app://puno-musiclab');
  assert.equal(ctx.system.meta(META_INITIALIZED), 'legacy-import');
  assert.equal((ctx.db.pragma('foreign_key_check') as unknown[]).length, 0);
  ctx.db.close();
});

test('importación duplicada: el mismo almacenamiento no se importa dos veces', () => {
  const ctx = emptyCtx();
  const raw = JSON.stringify(legacyState());
  const first = bootstrap(ctx, raw, 'app://puno-musiclab', 's1').response;
  assert.equal(first.source, 'legacy-import');
  assert.equal(importLegacy(ctx, raw, null).status, 'already-imported');
  const second = bootstrap(ctx, raw, 'app://puno-musiclab', 's2').response;
  assert.equal(second.source, 'database');
  assert.equal(second.legacyImport?.status, 'already-imported');
  assert.equal(ctx.legacy.list().length, 1);
  assert.equal(ctx.repos.instruments.countAll(), legacyState().instruments.length, 'sin filas duplicadas');
  ctx.db.close();
});

test('registros inválidos: van a cuarentena (con el registro completo) y el resto se importa', () => {
  const ctx = emptyCtx();
  const s = legacyState() as unknown as Record<string, Array<Record<string, unknown>>>;
  s.instruments.push({ ...clone(s.instruments[1]), id: 'inst-malo', code: 'INST-777', family: 'Electrónico' });
  s.instruments.push({ ...clone(s.instruments[2]) }); // id duplicado
  s.lessons.push({ ...clone(s.lessons[0]), id: 'lec-huerfana', courseId: 'cur-borrado' });
  s.courses.push({ ...clone(s.courses[0]), id: 'cur-dup-code' }); // código duplicado
  const raw = JSON.stringify(s);
  const result = importLegacy(ctx, raw, null);
  assert.equal(result.status, 'imported');
  const rejectedIds = result.rejected.map((r) => `${r.collection}:${r.id}`).sort();
  assert.deepEqual(rejectedIds, ['courses:cur-dup-code', `instruments:${s.instruments[2].id}`, 'instruments:inst-malo', 'lessons:lec-huerfana'].sort());
  assert.equal(ctx.repos.instruments.getById('inst-malo'), null);
  const stored = JSON.parse(String(ctx.legacy.list()[0].rejected_json)) as Array<{ id: string; record: unknown }>;
  assert.ok(stored.find((r) => r.id === 'inst-malo')?.record, 'el registro rechazado se conserva completo');
  ctx.db.close();
});

test('campos no previstos de versiones anteriores se conservan (extra_json)', () => {
  const ctx = emptyCtx();
  const s = legacyState() as unknown as Record<string, Array<Record<string, unknown>>>;
  s.courses[0].notaAntigua = 'dato de una versión previa';
  importLegacy(ctx, JSON.stringify(s), null);
  assert.equal((loadSnapshot(ctx).courses[0] as unknown as Record<string, unknown>).notaAntigua, 'dato de una versión previa');
  ctx.db.close();
});

test('fallo durante la importación: transacción revertida, base vacía, fallo registrado y copia conservada', () => {
  const ctx = emptyCtx();
  ctx.hooks!.failImportAfterInsert = true;
  const raw = JSON.stringify(legacyState());
  let backupFile: string | null = null;
  assert.throws(
    () => importLegacy(ctx, raw, null),
    (e: unknown) => {
      backupFile = (e as LegacyImportError).backupFile;
      return e instanceof LegacyImportError;
    }
  );
  assert.ok(isDataEmpty(ctx), 'nada quedó a medias');
  assert.equal(ctx.system.meta(META_INITIALIZED), null);
  const rows = ctx.legacy.list();
  assert.deepEqual(rows.map((r) => r.status), ['failed']);
  assert.ok(backupFile && fs.readFileSync(backupFile, 'utf8') === raw);
  // Reintento correcto después
  ctx.hooks!.failImportAfterInsert = false;
  assert.equal(importLegacy(ctx, raw, null).status, 'imported');
  ctx.db.close();
});

test('almacenamiento ilegible: se registra, se guarda copia y se usan los datos de demostración (como hacía la interfaz)', () => {
  const ctx = emptyCtx();
  const raw = '{"instruments": [ esto no es JSON';
  const { response, notices } = bootstrap(ctx, raw, null, 's1');
  assert.equal(response.source, 'demo-seed');
  assert.equal(response.legacyImport?.status, 'unreadable');
  assert.ok(notices.unreadableLegacy);
  assert.deepEqual(loadSnapshot(ctx), initialSnapshot());
  const backups = fs.readdirSync(ctx.paths.legacyBackupsDir);
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(ctx.paths.legacyBackupsDir, backups[0]), 'utf8'), raw);
  ctx.db.close();
});

test('sin almacenamiento anterior: datos de demostración', () => {
  const ctx = emptyCtx();
  const { response } = bootstrap(ctx, null, null, 's1');
  assert.equal(response.source, 'demo-seed');
  assert.deepEqual(response.snapshot, initialSnapshot());
  ctx.db.close();
});
