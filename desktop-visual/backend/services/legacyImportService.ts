// Puno MusicLab · Autor: JYHH · 2026
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { COLLECTIONS, type CollectionName, type PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import { normalizeSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import { fileStamp } from '../database/paths.ts';
import { ENTITY_SCHEMAS, activeRoleSchema, formatIssues } from '../validators/entities.ts';
import { DEFINITIONS } from '../repositories/definitions.ts';
import type { DbContext } from './context.ts';
import { META_INITIALIZED, META_INITIALIZED_AT, insertSnapshot } from './seedService.ts';
import { openText, sealText } from '../crypto/secureFiles.ts';
import { countActive, foreignKeyProblems } from './snapshotService.ts';

export interface RejectedRecord {
  collection: CollectionName | 'activeRole' | 'snapshot';
  index: number | null;
  id: string | null;
  reason: string[];
  /** El registro original completo, para no perderlo. */
  record: unknown;
}

export interface LegacyImportResult {
  status: 'imported' | 'already-imported' | 'unreadable';
  sha256: string;
  backupFile: string | null;
  importedCounts?: Record<CollectionName, number>;
  rejected: RejectedRecord[];
  unreadableReason?: string;
}

export class LegacyImportError extends Error {
  constructor(
    message: string,
    public readonly backupFile: string | null
  ) {
    super(message);
    this.name = 'LegacyImportError';
  }
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * 1) Escribe una copia EXACTA del valor original en backups/legacy y la verifica (antes de importar).
 * No toca el localStorage: el valor llega como texto desde el renderer.
 */
export function writeLegacyBackup(ctx: DbContext, raw: string, sha: string): string {
  fs.mkdirSync(ctx.paths.legacyBackupsDir, { recursive: true });
  const file = path.join(ctx.paths.legacyBackupsDir, `${fileStamp()}-localstorage-${sha.slice(0, 12)}.json`);
  const fd = fs.openSync(file, 'wx');
  try {
    fs.writeSync(fd, sealText(raw)); // etapa 4: cifrada si el cifrado está activo
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (sha256Text(openText(fs.readFileSync(file))) !== sha) {
    throw new Error('La copia del almacenamiento anterior no coincide con el original.');
  }
  return file;
}

/**
 * Prepara los datos a importar: misma normalización que la interfaz, validación por registro,
 * ids duplicados, códigos duplicados y referencias por id. Lo que no es válido va a cuarentena (no se pierde).
 */
export function prepareLegacySnapshot(parsed: unknown): { snapshot: PersistedSnapshot; rejected: RejectedRecord[] } {
  const rejected: RejectedRecord[] = [];
  const normalized = normalizeSnapshot(parsed as Partial<PersistedSnapshot>);
  const out = { activeRole: 'docente' } as PersistedSnapshot;

  for (const c of COLLECTIONS) {
    const value = (normalized as unknown as Record<string, unknown>)[c];
    const accepted: unknown[] = [];
    if (!Array.isArray(value)) {
      rejected.push({ collection: c, index: null, id: null, reason: ['la colección no es una lista'], record: value });
    } else {
      const ids = new Set<string>();
      const codes = new Set<string>();
      const hasCode = DEFINITIONS[c].fields.some((f) => f.key === 'code');
      value.forEach((item, index) => {
        const res = ENTITY_SCHEMAS[c].safeParse(item);
        const id = typeof (item as { id?: unknown })?.id === 'string' ? (item as { id: string }).id : null;
        if (!res.success) {
          rejected.push({ collection: c, index, id, reason: formatIssues(res.error), record: item });
          return;
        }
        if (id && ids.has(id)) {
          rejected.push({ collection: c, index, id, reason: ['id duplicado'], record: item });
          return;
        }
        const code = hasCode ? (item as { code?: unknown }).code : undefined;
        if (typeof code === 'string' && codes.has(code)) {
          rejected.push({ collection: c, index, id, reason: [`código duplicado "${code}"`], record: item });
          return;
        }
        if (id) ids.add(id);
        if (typeof code === 'string') codes.add(code);
        accepted.push(item);
      });
    }
    (out as unknown as Record<string, unknown>)[c] = accepted;
  }

  // Referencias por id (las 4 relaciones con clave foránea)
  const refFilter = <C extends CollectionName>(c: C, check: (item: Record<string, unknown>) => string | null) => {
    const list = (out as unknown as Record<C, Array<Record<string, unknown>>>)[c];
    (out as unknown as Record<C, unknown[]>)[c] = list.filter((item, index) => {
      const problem = check(item);
      if (problem) rejected.push({ collection: c, index, id: String(item.id), reason: [problem], record: item });
      return !problem;
    });
  };
  const courseIds = new Set(out.courses.map((x) => x.id));
  const assessmentIds = new Set(out.assessments.map((x) => x.id));
  const studentIds = new Set(out.students.map((x) => x.id));
  const collectionIds = new Set(out.collections.map((x) => x.id));
  refFilter('lessons', (l) => (courseIds.has(String(l.courseId)) ? null : `curso "${l.courseId}" inexistente`));
  refFilter('submissions', (s) =>
    !assessmentIds.has(String(s.assessmentId))
      ? `evaluación "${s.assessmentId}" inexistente`
      : !studentIds.has(String(s.studentId))
      ? `estudiante "${s.studentId}" inexistente`
      : null
  );
  refFilter('media', (m) =>
    m.collectionId === undefined || m.collectionId === null || collectionIds.has(String(m.collectionId))
      ? null
      : `colección "${m.collectionId}" inexistente`
  );

  const role = activeRoleSchema.safeParse(normalized.activeRole);
  if (role.success) out.activeRole = role.data;
  else rejected.push({ collection: 'activeRole', index: null, id: null, reason: ['rol no válido; se usa "docente"'], record: normalized.activeRole });

  return { snapshot: out, rejected };
}

/**
 * Importación controlada del almacenamiento anterior (fase 1.4).
 * - Copia de seguridad del valor original ANTES de importar.
 * - Detección de importaciones previas (SHA-256).
 * - Todo en UNA transacción, con verificación de conteos y relaciones antes de confirmar.
 * - Si falla: se revierte, se registra el fallo y se lanza LegacyImportError (nada se borra).
 */
export function importLegacy(ctx: DbContext, raw: string, origin: string | null): LegacyImportResult {
  const sha = sha256Text(raw);
  if (ctx.legacy.wasImported(sha)) {
    return { status: 'already-imported', sha256: sha, backupFile: null, rejected: [] };
  }
  const startedAt = ctx.now();
  const backupFile = writeLegacyBackup(ctx, raw, sha);
  const baseRow = {
    source: 'localStorage:puno_musiclab_state_v1',
    origin,
    snapshotSha256: sha,
    snapshotBytes: Buffer.byteLength(raw, 'utf8'),
    backupFile: path.basename(backupFile),
    startedAt,
  };

  // Mismo comportamiento que la interfaz: si no se podía leer, la app mostraba los datos de demostración.
  let parsed: unknown;
  let prepared: { snapshot: PersistedSnapshot; rejected: RejectedRecord[] };
  try {
    parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('el contenido no es un objeto');
    prepared = prepareLegacySnapshot(parsed);
  } catch (err) {
    const reason = (err as Error).message;
    ctx.legacy.insert({
      ...baseRow,
      status: 'failed',
      importedCounts: null,
      rejected: [{ collection: 'snapshot', index: null, id: null, reason: [reason], record: null }],
      error: `ilegible: ${reason}`,
      finishedAt: ctx.now(),
    });
    return { status: 'unreadable', sha256: sha, backupFile, rejected: [], unreadableReason: reason };
  }

  const now = ctx.now();
  let importedCounts!: Record<CollectionName, number>;
  try {
    ctx.db.transaction(() => {
      ctx.db.pragma('defer_foreign_keys = ON');
      importedCounts = insertSnapshot(ctx, prepared.snapshot, now);
      if (ctx.hooks?.failImportAfterInsert) throw new Error('Fallo simulado durante la importación (prueba)');
      // Verificación antes de confirmar: conteos y relaciones
      const counts = countActive(ctx);
      for (const c of COLLECTIONS) {
        if (counts[c] !== importedCounts[c]) {
          throw new Error(`Verificación fallida en ${c}: ${counts[c]} en la base frente a ${importedCounts[c]} esperados.`);
        }
      }
      const fk = foreignKeyProblems(ctx);
      if (fk.length) throw new Error(`Verificación de relaciones fallida: ${fk.length} referencia(s) inexistente(s).`);
      ctx.system.putMeta(META_INITIALIZED, 'legacy-import', now);
      ctx.system.putMeta(META_INITIALIZED_AT, now, now);
      ctx.legacy.insert({
        ...baseRow,
        status: 'imported',
        importedCounts,
        rejected: prepared.rejected,
        error: null,
        finishedAt: ctx.now(),
      });
    })();
  } catch (err) {
    const message = (err as Error).message;
    ctx.legacy.insert({ ...baseRow, status: 'failed', importedCounts: null, rejected: null, error: message, finishedAt: ctx.now() });
    throw new LegacyImportError(`La importación del almacenamiento anterior falló y se revirtió: ${message}`, backupFile);
  }
  ctx.dirty = true;
  return { status: 'imported', sha256: sha, backupFile, importedCounts, rejected: prepared.rejected };
}
