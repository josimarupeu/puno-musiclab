import { z } from 'zod';
import { JYHH_COLLECTIONS, type JyhhChangeBatch, type JyhhCollectionName, type JyhhInvalidItem } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhActiveRoleSchema, JYHH_ENTITY_SCHEMAS, jyhhFormatIssues } from './JyhhEntities.ts';

export const JYHH_LIMITS = {
  maxBatchBytes: 8 * 1024 * 1024,
  maxEntitiesPerBatch: 20_000,
  maxLegacyBytes: 50 * 1024 * 1024,
};

const jyhhIdList = z.array(z.string().min(1).max(200)).max(JYHH_LIMITS.maxEntitiesPerBatch);
const jyhhCollectionKeys = z.enum(JYHH_COLLECTIONS);

const jyhhBatchEnvelope = z.strictObject({
  sessionId: z.string().min(8).max(100),
  seq: z.number().int().positive(),
  upserts: z.partialRecord(jyhhCollectionKeys, z.array(z.unknown()).max(JYHH_LIMITS.maxEntitiesPerBatch)).optional().default({}),
  deletes: z.partialRecord(jyhhCollectionKeys, jyhhIdList).optional().default({}),
  order: z.partialRecord(jyhhCollectionKeys, jyhhIdList).optional().default({}),
  settings: z.strictObject({ activeRole: jyhhActiveRoleSchema.optional() }).optional(),
});

export class JyhhRequestValidationError extends Error {
  constructor(
    jyhhMessage: string,
    public readonly code: 'VALIDATION' | 'TOO_LARGE',
    public readonly invalid: JyhhInvalidItem[] = []
  ) {
    super(jyhhMessage);
    this.name = 'RequestValidationError';
  }
}

export function jyhhApproximateBytes(jyhhValue: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(jyhhValue) ?? '', 'utf8');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function jyhhValidateBatch(jyhhRaw: unknown): JyhhChangeBatch {
  if (jyhhApproximateBytes(jyhhRaw) > JYHH_LIMITS.maxBatchBytes) {
    throw new JyhhRequestValidationError('El lote de cambios supera el tamaño máximo permitido.', 'TOO_LARGE');
  }
  const jyhhEnvelope = jyhhBatchEnvelope.safeParse(jyhhRaw);
  if (!jyhhEnvelope.success) {
    throw new JyhhRequestValidationError('El lote de cambios tiene un formato inválido.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: jyhhFormatIssues(jyhhEnvelope.error) },
    ]);
  }
  const jyhhB = jyhhEnvelope.data;
  const jyhhInvalid: JyhhInvalidItem[] = [];
  let jyhhTotal = 0;
  for (const [jyhhCollection, jyhhItems] of Object.entries(jyhhB.upserts) as Array<[JyhhCollectionName, unknown[]]>) {
    jyhhTotal += jyhhItems.length;
    const jyhhSchema = JYHH_ENTITY_SCHEMAS[jyhhCollection];
    const jyhhSeen = new Set<string>();
    jyhhItems.forEach((jyhhItem) => {
      const jyhhRes = jyhhSchema.safeParse(jyhhItem);
      const jyhhItemId = typeof (jyhhItem as { id?: unknown })?.id === 'string' ? ((jyhhItem as { id: string }).id) : null;
      if (!jyhhRes.success) {
        jyhhInvalid.push({ collection: jyhhCollection, id: jyhhItemId, issues: jyhhFormatIssues(jyhhRes.error) });
      } else if (jyhhItemId && jyhhSeen.has(jyhhItemId)) {
        jyhhInvalid.push({ collection: jyhhCollection, id: jyhhItemId, issues: ['id duplicado en el mismo lote'] });
      } else if (jyhhItemId) {
        jyhhSeen.add(jyhhItemId);
      }
    });
  }
  for (const jyhhIds of Object.values(jyhhB.deletes)) jyhhTotal += jyhhIds?.length ?? 0;
  if (jyhhTotal > JYHH_LIMITS.maxEntitiesPerBatch) {
    throw new JyhhRequestValidationError('El lote contiene demasiados cambios.', 'TOO_LARGE');
  }
  if (jyhhInvalid.length) {
    throw new JyhhRequestValidationError(`${jyhhInvalid.length} registro(s) no superaron la validación.`, 'VALIDATION', jyhhInvalid);
  }
  return jyhhB as JyhhChangeBatch;
}

const jyhhBootstrapSchema = z.strictObject({
  legacyRaw: z.string().max(JYHH_LIMITS.maxLegacyBytes).nullable(),
});

export function jyhhValidateBootstrapRequest(jyhhRaw: unknown): { legacyRaw: string | null } {
  const jyhhRes = jyhhBootstrapSchema.safeParse(jyhhRaw);
  if (!jyhhRes.success) {
    throw new JyhhRequestValidationError('Solicitud de inicio inválida.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: jyhhFormatIssues(jyhhRes.error) },
    ]);
  }
  return jyhhRes.data;
}

export const JYHH_RESTORABLE = ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'] as const;

export function jyhhValidateRestoreSnapshot(jyhhRaw: unknown): JyhhInvalidItem[] {
  if (jyhhApproximateBytes(jyhhRaw) > JYHH_LIMITS.maxBatchBytes) {
    return [{ collection: 'batch', id: null, issues: ['El archivo supera el tamaño máximo permitido.'] }];
  }
  if (jyhhRaw === null || typeof jyhhRaw !== 'object' || Array.isArray(jyhhRaw)) {
    return [{ collection: 'batch', id: null, issues: ['El contenido no es un objeto de copia de seguridad.'] }];
  }
  const jyhhInvalid: JyhhInvalidItem[] = [];
  const jyhhObj = jyhhRaw as Record<string, unknown>;
  for (const jyhhCollection of JYHH_RESTORABLE) {
    const jyhhValue = jyhhObj[jyhhCollection];
    if (jyhhValue === undefined) continue;
    if (!Array.isArray(jyhhValue)) {
      jyhhInvalid.push({ collection: jyhhCollection, id: null, issues: ['debe ser una lista'] });
      continue;
    }
    const jyhhSeen = new Set<string>();
    for (const jyhhItem of jyhhValue) {
      const jyhhRes = JYHH_ENTITY_SCHEMAS[jyhhCollection].safeParse(jyhhItem);
      const jyhhItemId = typeof (jyhhItem as { id?: unknown })?.id === 'string' ? (jyhhItem as { id: string }).id : null;
      if (!jyhhRes.success) jyhhInvalid.push({ collection: jyhhCollection, id: jyhhItemId, issues: jyhhFormatIssues(jyhhRes.error) });
      else if (jyhhItemId && jyhhSeen.has(jyhhItemId)) jyhhInvalid.push({ collection: jyhhCollection, id: jyhhItemId, issues: ['id duplicado'] });
      else if (jyhhItemId) jyhhSeen.add(jyhhItemId);
    }
  }
  if (Array.isArray(jyhhObj.lessons) && Array.isArray(jyhhObj.courses) && !jyhhInvalid.length) {
    const jyhhCourseIds = new Set((jyhhObj.courses as Array<{ id: string }>).map((jyhhC) => jyhhC.id));
    for (const jyhhL of jyhhObj.lessons as Array<{ id: string; courseId: string }>) {
      if (!jyhhCourseIds.has(jyhhL.courseId)) jyhhInvalid.push({ collection: 'lessons', id: jyhhL.id, issues: [`courseId "${jyhhL.courseId}" no existe en la copia`] });
    }
  }
  return jyhhInvalid;
}
