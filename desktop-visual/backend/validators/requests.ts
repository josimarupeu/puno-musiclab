// Puno MusicLab · Autor: JYHH · 2026
import { z } from 'zod';
import { COLLECTIONS, type ChangeBatch, type CollectionName, type InvalidItem } from '../../frontend/shared/ipc.ts';
import { activeRoleSchema, ENTITY_SCHEMAS, formatIssues } from './entities.ts';

/** Límites de una petición (protegen al proceso principal de cargas excesivas). */
export const LIMITS = {
  maxBatchBytes: 8 * 1024 * 1024,
  maxEntitiesPerBatch: 20_000,
  maxLegacyBytes: 50 * 1024 * 1024,
};

const idList = z.array(z.string().min(1).max(200)).max(LIMITS.maxEntitiesPerBatch);
const collectionKeys = z.enum(COLLECTIONS);

const batchEnvelope = z.strictObject({
  sessionId: z.string().min(8).max(100),
  seq: z.number().int().positive(),
  upserts: z.partialRecord(collectionKeys, z.array(z.unknown()).max(LIMITS.maxEntitiesPerBatch)).optional().default({}),
  deletes: z.partialRecord(collectionKeys, idList).optional().default({}),
  order: z.partialRecord(collectionKeys, idList).optional().default({}),
  settings: z.strictObject({ activeRole: activeRoleSchema.optional() }).optional(),
});

export class RequestValidationError extends Error {
  constructor(
    message: string,
    public readonly code: 'VALIDATION' | 'TOO_LARGE',
    public readonly invalid: InvalidItem[] = []
  ) {
    super(message);
    this.name = 'RequestValidationError';
  }
}

export function approximateBytes(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Valida un lote completo. Si algo no es válido, NO se aplica nada y se devuelve la lista de problemas. */
export function validateBatch(raw: unknown): ChangeBatch {
  if (approximateBytes(raw) > LIMITS.maxBatchBytes) {
    throw new RequestValidationError('El lote de cambios supera el tamaño máximo permitido.', 'TOO_LARGE');
  }
  const envelope = batchEnvelope.safeParse(raw);
  if (!envelope.success) {
    throw new RequestValidationError('El lote de cambios tiene un formato inválido.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: formatIssues(envelope.error) },
    ]);
  }
  const b = envelope.data;
  const invalid: InvalidItem[] = [];
  let total = 0;
  for (const [collection, items] of Object.entries(b.upserts) as Array<[CollectionName, unknown[]]>) {
    total += items.length;
    const schema = ENTITY_SCHEMAS[collection];
    const seen = new Set<string>();
    items.forEach((item) => {
      const res = schema.safeParse(item);
      const itemId = typeof (item as { id?: unknown })?.id === 'string' ? ((item as { id: string }).id) : null;
      if (!res.success) {
        invalid.push({ collection, id: itemId, issues: formatIssues(res.error) });
      } else if (itemId && seen.has(itemId)) {
        invalid.push({ collection, id: itemId, issues: ['id duplicado en el mismo lote'] });
      } else if (itemId) {
        seen.add(itemId);
      }
    });
  }
  for (const ids of Object.values(b.deletes)) total += ids?.length ?? 0;
  if (total > LIMITS.maxEntitiesPerBatch) {
    throw new RequestValidationError('El lote contiene demasiados cambios.', 'TOO_LARGE');
  }
  if (invalid.length) {
    throw new RequestValidationError(`${invalid.length} registro(s) no superaron la validación.`, 'VALIDATION', invalid);
  }
  return b as ChangeBatch;
}

const bootstrapSchema = z.strictObject({
  legacyRaw: z.string().max(LIMITS.maxLegacyBytes).nullable(),
});

export function validateBootstrapRequest(raw: unknown): { legacyRaw: string | null } {
  const res = bootstrapSchema.safeParse(raw);
  if (!res.success) {
    throw new RequestValidationError('Solicitud de inicio inválida.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: formatIssues(res.error) },
    ]);
  }
  return res.data;
}

/** Colecciones que restoreBackupData puede reemplazar (mismas que el store). */
export const RESTORABLE = ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'] as const;

/**
 * Valida un snapshot de restauración ANTES de que el store lo aplique.
 * Cada colección presente debe ser una lista de entidades válidas.
 */
export function validateRestoreSnapshot(raw: unknown): InvalidItem[] {
  if (approximateBytes(raw) > LIMITS.maxBatchBytes) {
    return [{ collection: 'batch', id: null, issues: ['El archivo supera el tamaño máximo permitido.'] }];
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ collection: 'batch', id: null, issues: ['El contenido no es un objeto de copia de seguridad.'] }];
  }
  const invalid: InvalidItem[] = [];
  const obj = raw as Record<string, unknown>;
  for (const collection of RESTORABLE) {
    const value = obj[collection];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      invalid.push({ collection, id: null, issues: ['debe ser una lista'] });
      continue;
    }
    const seen = new Set<string>();
    for (const item of value) {
      const res = ENTITY_SCHEMAS[collection].safeParse(item);
      const itemId = typeof (item as { id?: unknown })?.id === 'string' ? (item as { id: string }).id : null;
      if (!res.success) invalid.push({ collection, id: itemId, issues: formatIssues(res.error) });
      else if (itemId && seen.has(itemId)) invalid.push({ collection, id: itemId, issues: ['id duplicado'] });
      else if (itemId) seen.add(itemId);
    }
  }
  // Relaciones por id dentro de la restauración (lecciones → cursos)
  if (Array.isArray(obj.lessons) && Array.isArray(obj.courses) && !invalid.length) {
    const courseIds = new Set((obj.courses as Array<{ id: string }>).map((c) => c.id));
    for (const l of obj.lessons as Array<{ id: string; courseId: string }>) {
      if (!courseIds.has(l.courseId)) invalid.push({ collection: 'lessons', id: l.id, issues: [`courseId "${l.courseId}" no existe en la copia`] });
    }
  }
  return invalid;
}
