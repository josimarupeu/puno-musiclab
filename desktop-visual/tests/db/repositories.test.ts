// Puno MusicLab · Autor: JYHH · 2026
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLECTIONS, type CollectionName } from '../../frontend/shared/ipc.ts';
import { initialSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import { createContext } from '../../backend/services/context.ts';
import { DEFINITIONS } from '../../backend/repositories/definitions.ts';
import { clone, count, freshDb } from './helpers.ts';

const seeds = initialSnapshot();

function ctxFresh() {
  const { db, paths } = freshDb();
  return createContext(db, paths, 'test');
}

test('cada definición coincide con las columnas de su tabla (NOT NULL incluido)', () => {
  const ctx = ctxFresh();
  for (const c of COLLECTIONS) {
    const def = DEFINITIONS[c];
    const info = ctx.db.pragma(`table_info(${def.table})`) as Array<{ name: string; notnull: number; pk: number }>;
    for (const f of def.fields) {
      const col = info.find((i) => i.name === f.column);
      assert.ok(col, `${def.table}.${f.column} existe`);
      if (f.column !== 'id') assert.equal(col!.notnull === 1, f.required, `${def.table}.${f.column} NOT NULL = ${f.required}`);
    }
  }
  ctx.db.close();
});

test('CRUD de las 16 colecciones: alta, lectura idéntica, cambio, borrado lógico y orden', () => {
  const ctx = ctxFresh();
  const now = '2026-11-24T00:00:00.000Z';
  ctx.db.pragma('foreign_keys = OFF'); // aquí se prueba cada colección por separado
  for (const c of COLLECTIONS) {
    const repo = ctx.repos[c] as unknown as {
      upsert(e: unknown, now: string, p?: number): number;
      listActive(): unknown[];
      getById(id: string): { entity: unknown; deleted: boolean } | null;
      softDelete(id: string, now: string): number;
      setOrder(ids: string[]): number;
      countActive(): number;
      countAll(): number;
    };
    const items = clone((seeds as unknown as Record<CollectionName, Array<Record<string, unknown>>>)[c]);
    assert.ok(items.length >= 2, `${c} tiene datos iniciales`);
    items.forEach((it, i) => repo.upsert(it, now, i));
    // Lectura: exactamente lo mismo que se escribió, en el mismo orden
    assert.deepEqual(repo.listActive(), items, `${c}: ida y vuelta idéntica`);

    // Actualización de un campo de texto
    const first = clone(items[0]);
    const textField = DEFINITIONS[c].fields.find((f) => f.kind === 'text' && f.required && f.key !== 'id' && !f.key.includes('.'))!;
    first[textField.key] = `${String(first[textField.key])} (editado)`;
    repo.upsert(first, now);
    assert.deepEqual(repo.getById(String(first.id))!.entity, first, `${c}: actualización`);

    // Orden invertido
    const reversed = items.map((x) => String(x.id)).reverse();
    repo.setOrder(reversed);
    assert.deepEqual((repo.listActive() as Array<{ id: string }>).map((x) => x.id), reversed, `${c}: orden`);

    // Borrado lógico: desaparece de la lectura pero se conserva
    assert.equal(repo.softDelete(String(items[1].id), now), 1);
    assert.equal(repo.countActive(), items.length - 1);
    assert.equal(repo.countAll(), items.length);
    assert.equal(repo.getById(String(items[1].id))!.deleted, true);
    // Volver a guardarlo lo reactiva
    repo.upsert(items[1], now);
    assert.equal(repo.countActive(), items.length);
  }
  ctx.db.pragma('foreign_keys = ON');
  ctx.db.close();
});

test('campos opcionales ausentes, null y campos no previstos se conservan sin pérdida', () => {
  const ctx = ctxFresh();
  const now = new Date().toISOString();
  const inst = clone(seeds.instruments[0]) as unknown as Record<string, unknown>;
  delete inst.image;
  inst.archived = null; // null en un opcional → se guarda como ausente
  inst.campoNuevoDeVersionAnterior = { nota: 'conservar', lista: [1, 2] };
  ctx.repos.instruments.upsert(inst as never, now);
  const back = ctx.repos.instruments.getById(String(inst.id))!.entity as unknown as Record<string, unknown>;
  assert.equal('image' in back, false);
  assert.equal('archived' in back, false);
  assert.deepEqual(back.campoNuevoDeVersionAnterior, { nota: 'conservar', lista: [1, 2] });
  const row = ctx.db.prepare('select extra_json from instruments where id = ?').get(inst.id) as { extra_json: string };
  assert.ok(JSON.parse(row.extra_json).campoNuevoDeVersionAnterior);
  ctx.db.close();
});

test('rúbrica de entregas: 4 columnas y vuelta a objeto anidado', () => {
  const ctx = ctxFresh();
  const now = new Date().toISOString();
  ctx.db.pragma('foreign_keys = OFF');
  const sub = clone(seeds.submissions[0]);
  sub.rubric = { afinacion: 4.5, ritmo: 3.25, tecnica: 5, expresion: 0 };
  ctx.repos.submissions.upsert(sub, now);
  const row = ctx.db.prepare('select rubric_afinacion a, rubric_ritmo r, rubric_tecnica t, rubric_expresion e from submissions where id = ?').get(sub.id);
  assert.deepEqual(row, { a: 4.5, r: 3.25, t: 5, e: 0 });
  assert.deepEqual(ctx.repos.submissions.getById(sub.id)!.entity.rubric, sub.rubric);
  ctx.db.close();
});

test('claves foráneas: una lección con un curso inexistente se rechaza', () => {
  const ctx = ctxFresh();
  const lesson = { ...clone(seeds.lessons[0]), courseId: 'curso-que-no-existe' };
  assert.throws(() => ctx.repos.lessons.upsert(lesson, new Date().toISOString()), /FOREIGN KEY/);
  assert.equal(count(ctx.db, 'lessons', ''), 0);
  ctx.db.close();
});

test('código único entre registros activos (y libre tras un borrado lógico)', () => {
  const ctx = ctxFresh();
  const now = new Date().toISOString();
  const a = clone(seeds.instruments[0]);
  const b = { ...clone(seeds.instruments[1]), code: a.code };
  ctx.repos.instruments.upsert(a, now);
  assert.throws(() => ctx.repos.instruments.upsert(b, now), /UNIQUE/);
  ctx.repos.instruments.softDelete(a.id, now);
  assert.doesNotThrow(() => ctx.repos.instruments.upsert(b, now));
  ctx.db.close();
});

test('inyección SQL: los valores se guardan como texto y las tablas siguen intactas', () => {
  const ctx = ctxFresh();
  const now = new Date().toISOString();
  const evil = "x'); DROP TABLE courses; --";
  const course = { ...clone(seeds.courses[0]), id: evil, title: evil, teacher: '" OR 1=1 --' };
  ctx.repos.courses.upsert(course, now);
  assert.deepEqual(ctx.repos.courses.getById(evil)!.entity, course);
  assert.equal(count(ctx.db, 'courses'), 1);
  assert.equal(ctx.db.pragma('integrity_check', { simple: true }), 'ok');
  ctx.db.close();
});
