// Puno MusicLab · Autor: JYHH · 2026
import { z } from 'zod';
import type { CommandEnvelope, CommandMap, CommandType } from '../../frontend/shared/commands.ts';
import type { CollectionName } from '../../frontend/shared/ipc.ts';
import { ENTITY_SCHEMAS, activeRoleSchema, formatIssues } from './entities.ts';
import { approximateBytes, LIMITS, RequestValidationError, validateBatch as validateBatchForJournal } from './requests.ts';

const id = () => z.string().min(1).max(200);

/** Esquema de la carga útil de cada comando (estricto: sin campos desconocidos en el sobre). */
const E = ENTITY_SCHEMAS;
const rubric = z.strictObject({ afinacion: z.number().finite(), ritmo: z.number().finite(), tecnica: z.number().finite(), expresion: z.number().finite() });
const ids = z.array(id()).max(LIMITS.maxEntitiesPerBatch);
export const COMMAND_PAYLOAD_SCHEMAS = {
  'instruments.add': z.strictObject({ instrument: E.instruments, activityId: id() }),
  'instruments.update': z.strictObject({ instrument: E.instruments }),
  'instruments.setArchived': z.strictObject({ id: id(), archived: z.boolean() }),
  'students.add': z.strictObject({ student: E.students, activityId: id() }),
  'students.update': z.strictObject({ student: E.students }),
  'courses.save': z.strictObject({ course: E.courses, isNew: z.boolean(), activityId: id().nullable() }),
  'lessons.save': z.strictObject({ lesson: E.lessons }),
  'assessments.add': z.strictObject({ assessment: E.assessments, activityId: id() }),
  'submissions.grade': z.strictObject({ submissionId: id(), rubric, feedback: z.string().max(200_000), activityId: id() }),
  'culture.save': z.strictObject({ entry: E.culture, isNew: z.boolean(), activityId: id().nullable() }),
  'media.addMany': z.strictObject({ items: z.array(E.media).max(LIMITS.maxEntitiesPerBatch), activityId: id() }),
  'media.update': z.strictObject({ item: E.media }),
  'media.delete': z.strictObject({ id: id() }),
  'media.setFavorite': z.strictObject({ id: id(), favorite: z.boolean() }),
  'collections.add': z.strictObject({ collection: E.collections }),
  'recordings.add': z.strictObject({ recording: E.recordings, activityId: id().nullable() }),
  'recordings.send': z.strictObject({ id: id(), activityId: id() }),
  'exercises.add': z.strictObject({ exercise: E.exercises, activityId: id() }),
  'exercises.setStatus': z.strictObject({ id: id(), status: z.enum(['Completado', 'En progreso', 'Pendiente']) }),
  'aiMaterials.save': z.strictObject({ material: E.aiMaterials }),
  'aiMaterials.delete': z.strictObject({ id: id() }),
  'aiMaterials.deleteMany': z.strictObject({ ids }),
  'offlinePacks.setDownloaded': z.strictObject({ id: id(), downloaded: z.boolean(), lastSynced: z.string().max(200) }),
  'notifications.markAllRead': z.strictObject({ ids }),
  'settings.setRole': z.strictObject({ role: activeRoleSchema }),
  'data.restore': z.strictObject({
    snapshot: z.strictObject({
      courses: z.array(E.courses).optional(),
      lessons: z.array(E.lessons).optional(),
      students: z.array(E.students).optional(),
      assessments: z.array(E.assessments).optional(),
      culture: z.array(E.culture).optional(),
      media: z.array(E.media).optional(),
    }),
    activityId: id(),
  }),
} as const satisfies { [K in CommandType]: z.ZodType };

// Comprobación en compilación: la carga útil tipada de cada comando es aceptada por su esquema.
// Las interfaces se convierten en tipos de objeto equivalentes (las interfaces no admiten firma de índice).
type Indexable<T> = T extends (infer U)[] ? Indexable<U>[] : T extends object ? { [P in keyof T]: Indexable<T[P]> } : T;
type Accepts<S extends z.ZodType, T> = [Indexable<T>] extends [z.input<S>] ? true : never;
const _payloadChecks: { [K in CommandType]: Accepts<(typeof COMMAND_PAYLOAD_SCHEMAS)[K], CommandMap[K]> } = {
  'instruments.add': true, 'instruments.update': true, 'instruments.setArchived': true,
  'students.add': true, 'students.update': true, 'courses.save': true, 'lessons.save': true,
  'assessments.add': true, 'submissions.grade': true, 'culture.save': true,
  'media.addMany': true, 'media.update': true, 'media.delete': true, 'media.setFavorite': true, 'collections.add': true,
  'recordings.add': true, 'recordings.send': true, 'exercises.add': true, 'exercises.setStatus': true,
  'aiMaterials.save': true, 'aiMaterials.delete': true, 'aiMaterials.deleteMany': true,
  'offlinePacks.setDownloaded': true, 'notifications.markAllRead': true, 'settings.setRole': true, 'data.restore': true,
};
void _payloadChecks;

const envelopeSchema = z.strictObject({
  sessionId: z.string().min(8).max(100),
  seq: z.number().int().positive(),
  commandId: z.string().min(8).max(100),
  command: z.strictObject({ type: z.string().max(100), payload: z.unknown() }),
});

/** Valida el sobre y la carga útil del comando. */
export function validateCommand(raw: unknown): CommandEnvelope {
  if (approximateBytes(raw) > LIMITS.maxBatchBytes) {
    throw new RequestValidationError('El comando supera el tamaño máximo permitido.', 'TOO_LARGE');
  }
  const env = envelopeSchema.safeParse(raw);
  if (!env.success) {
    throw new RequestValidationError('El comando tiene un formato inválido.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: formatIssues(env.error) },
    ]);
  }
  const type = env.data.command.type as CommandType;
  const schema = (COMMAND_PAYLOAD_SCHEMAS as Record<string, z.ZodType>)[type];
  if (!schema) {
    throw new RequestValidationError(`Comando desconocido: ${type}`, 'VALIDATION', [
      { collection: 'batch', id: null, issues: [`tipo de comando no admitido: ${type}`] },
    ]);
  }
  const payload = schema.safeParse(env.data.command.payload);
  if (!payload.success) {
    const entityId = payloadEntityId(env.data.command.payload);
    throw new RequestValidationError('Los datos del comando no son válidos.', 'VALIDATION', [
      { collection: commandCollection(type), id: entityId, issues: formatIssues(payload.error) },
    ]);
  }
  return { ...env.data, command: { type, payload: env.data.command.payload } } as CommandEnvelope;
}

/** Id de la entidad principal de una carga útil (para informar errores). */
export function payloadEntityId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  for (const k of ['id', 'submissionId']) if (typeof p[k] === 'string') return p[k] as string;
  for (const k of ['instrument', 'student', 'course', 'lesson', 'assessment', 'entry', 'item', 'collection', 'recording', 'exercise', 'material']) {
    const v = p[k] as { id?: unknown } | undefined;
    if (v && typeof v.id === 'string') return v.id;
  }
  return null;
}

/** Colección principal de cada comando (para informar errores). */
export function commandCollection(type: CommandType): CollectionName {
  return COMMAND_COLLECTION[type];
}

const COMMAND_COLLECTION: Record<CommandType, CollectionName> = {
  'instruments.add': 'instruments', 'instruments.update': 'instruments', 'instruments.setArchived': 'instruments',
  'students.add': 'students', 'students.update': 'students', 'courses.save': 'courses', 'lessons.save': 'lessons',
  'assessments.add': 'assessments', 'submissions.grade': 'submissions', 'culture.save': 'culture',
  'media.addMany': 'media', 'media.update': 'media', 'media.delete': 'media', 'media.setFavorite': 'media', 'collections.add': 'collections',
  'recordings.add': 'recordings', 'recordings.send': 'recordings', 'exercises.add': 'exercises', 'exercises.setStatus': 'exercises',
  'aiMaterials.save': 'aiMaterials', 'aiMaterials.delete': 'aiMaterials', 'aiMaterials.deleteMany': 'aiMaterials',
  'offlinePacks.setDownloaded': 'offlinePacks', 'notifications.markAllRead': 'notifications', 'settings.setRole': 'activities', 'data.restore': 'courses',
};

export type JournalInput =
  | { kind: 'command'; sessionId: string; commandId: string; command: CommandEnvelope['command'] }
  | { kind: 'batch'; sessionId: string; batch: import('../../frontend/shared/ipc.ts').ChangeBatch };

/** Valida una entrada de "solo registrar en el diario" con los mismos esquemas que su envío real. */
export function validateJournalInput(raw: unknown): JournalInput {
  const kind = (raw as { kind?: unknown })?.kind;
  if (kind === 'command') {
    const r = raw as { sessionId?: unknown; commandId?: unknown; command?: unknown };
    // Se reutiliza la validación completa del sobre de comandos (seq ficticio: no se usa al registrar)
    const env = validateCommand({ sessionId: r.sessionId, seq: 1, commandId: r.commandId, command: r.command });
    const extra = Object.keys(raw as object).filter((k) => !['kind', 'sessionId', 'commandId', 'command'].includes(k));
    if (extra.length) throw new RequestValidationError('Entrada del diario con campos desconocidos.', 'VALIDATION');
    return { kind: 'command', sessionId: env.sessionId, commandId: env.commandId, command: env.command };
  }
  if (kind === 'batch') {
    const r = raw as { batch?: unknown };
    const extra = Object.keys(raw as object).filter((k) => !['kind', 'batch'].includes(k));
    if (extra.length) throw new RequestValidationError('Entrada del diario con campos desconocidos.', 'VALIDATION');
    const batch = validateBatchForJournal(r.batch);
    return { kind: 'batch', sessionId: batch.sessionId, batch };
  }
  throw new RequestValidationError('Tipo de entrada del diario no admitido.', 'VALIDATION');
}
