import { z } from 'zod';
import type { JyhhCommandEnvelope, JyhhCommandMap, JyhhCommandType } from '../../frontend/shared/JyhhCommands.ts';
import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';
import { JYHH_ENTITY_SCHEMAS, jyhhActiveRoleSchema, jyhhFormatIssues } from './JyhhEntities.ts';
import { jyhhApproximateBytes, JYHH_LIMITS, JyhhRequestValidationError, jyhhValidateBatch as validateBatchForJournal } from './JyhhRequests.ts';

const jyhhId = () => z.string().min(1).max(200);

const JyhhE = JYHH_ENTITY_SCHEMAS;
const jyhhRubric = z.strictObject({ afinacion: z.number().finite(), ritmo: z.number().finite(), tecnica: z.number().finite(), expresion: z.number().finite() });
const jyhhIds = z.array(jyhhId()).max(JYHH_LIMITS.maxEntitiesPerBatch);
export const JYHH_COMMAND_PAYLOAD_SCHEMAS = {
  'instruments.add': z.strictObject({ instrument: JyhhE.instruments, activityId: jyhhId() }),
  'instruments.update': z.strictObject({ instrument: JyhhE.instruments }),
  'instruments.setArchived': z.strictObject({ id: jyhhId(), archived: z.boolean() }),
  'students.add': z.strictObject({ student: JyhhE.students, activityId: jyhhId() }),
  'students.update': z.strictObject({ student: JyhhE.students }),
  'courses.save': z.strictObject({ course: JyhhE.courses, isNew: z.boolean(), activityId: jyhhId().nullable() }),
  'lessons.save': z.strictObject({ lesson: JyhhE.lessons }),
  'assessments.add': z.strictObject({ assessment: JyhhE.assessments, activityId: jyhhId() }),
  'submissions.grade': z.strictObject({ submissionId: jyhhId(), rubric: jyhhRubric, feedback: z.string().max(200_000), activityId: jyhhId() }),
  'culture.save': z.strictObject({ entry: JyhhE.culture, isNew: z.boolean(), activityId: jyhhId().nullable() }),
  'media.addMany': z.strictObject({ items: z.array(JyhhE.media).max(JYHH_LIMITS.maxEntitiesPerBatch), activityId: jyhhId() }),
  'media.update': z.strictObject({ item: JyhhE.media }),
  'media.delete': z.strictObject({ id: jyhhId() }),
  'media.setFavorite': z.strictObject({ id: jyhhId(), favorite: z.boolean() }),
  'collections.add': z.strictObject({ collection: JyhhE.collections }),
  'recordings.add': z.strictObject({ recording: JyhhE.recordings, activityId: jyhhId().nullable() }),
  'recordings.send': z.strictObject({ id: jyhhId(), activityId: jyhhId() }),
  'exercises.add': z.strictObject({ exercise: JyhhE.exercises, activityId: jyhhId() }),
  'exercises.setStatus': z.strictObject({ id: jyhhId(), status: z.enum(['Completado', 'En progreso', 'Pendiente']) }),
  'aiMaterials.save': z.strictObject({ material: JyhhE.aiMaterials }),
  'aiMaterials.delete': z.strictObject({ id: jyhhId() }),
  'aiMaterials.deleteMany': z.strictObject({ ids: jyhhIds }),
  'offlinePacks.setDownloaded': z.strictObject({ id: jyhhId(), downloaded: z.boolean(), lastSynced: z.string().max(200) }),
  'notifications.markAllRead': z.strictObject({ ids: jyhhIds }),
  'settings.setRole': z.strictObject({ role: jyhhActiveRoleSchema }),
  'data.restore': z.strictObject({
    snapshot: z.strictObject({
      courses: z.array(JyhhE.courses).optional(),
      lessons: z.array(JyhhE.lessons).optional(),
      students: z.array(JyhhE.students).optional(),
      assessments: z.array(JyhhE.assessments).optional(),
      culture: z.array(JyhhE.culture).optional(),
      media: z.array(JyhhE.media).optional(),
    }),
    activityId: jyhhId(),
  }),
} as const satisfies { [K in JyhhCommandType]: z.ZodType };

type JyhhIndexable<T> = T extends (infer U)[] ? JyhhIndexable<U>[] : T extends object ? { [P in keyof T]: JyhhIndexable<T[P]> } : T;
type JyhhAccepts<S extends z.ZodType, T> = [JyhhIndexable<T>] extends [z.input<S>] ? true : never;
const _payloadChecks: { [K in JyhhCommandType]: JyhhAccepts<(typeof JYHH_COMMAND_PAYLOAD_SCHEMAS)[K], JyhhCommandMap[K]> } = {
  'instruments.add': true, 'instruments.update': true, 'instruments.setArchived': true,
  'students.add': true, 'students.update': true, 'courses.save': true, 'lessons.save': true,
  'assessments.add': true, 'submissions.grade': true, 'culture.save': true,
  'media.addMany': true, 'media.update': true, 'media.delete': true, 'media.setFavorite': true, 'collections.add': true,
  'recordings.add': true, 'recordings.send': true, 'exercises.add': true, 'exercises.setStatus': true,
  'aiMaterials.save': true, 'aiMaterials.delete': true, 'aiMaterials.deleteMany': true,
  'offlinePacks.setDownloaded': true, 'notifications.markAllRead': true, 'settings.setRole': true, 'data.restore': true,
};
void _payloadChecks;

const jyhhEnvelopeSchema = z.strictObject({
  sessionId: z.string().min(8).max(100),
  seq: z.number().int().positive(),
  commandId: z.string().min(8).max(100),
  command: z.strictObject({ type: z.string().max(100), payload: z.unknown() }),
});

export function jyhhValidateCommand(jyhhRaw: unknown): JyhhCommandEnvelope {
  if (jyhhApproximateBytes(jyhhRaw) > JYHH_LIMITS.maxBatchBytes) {
    throw new JyhhRequestValidationError('El comando supera el tamaño máximo permitido.', 'TOO_LARGE');
  }
  const jyhhEnv = jyhhEnvelopeSchema.safeParse(jyhhRaw);
  if (!jyhhEnv.success) {
    throw new JyhhRequestValidationError('El comando tiene un formato inválido.', 'VALIDATION', [
      { collection: 'batch', id: null, issues: jyhhFormatIssues(jyhhEnv.error) },
    ]);
  }
  const jyhhType = jyhhEnv.data.command.type as JyhhCommandType;
  const jyhhSchema = (JYHH_COMMAND_PAYLOAD_SCHEMAS as Record<string, z.ZodType>)[jyhhType];
  if (!jyhhSchema) {
    throw new JyhhRequestValidationError(`Comando desconocido: ${jyhhType}`, 'VALIDATION', [
      { collection: 'batch', id: null, issues: [`tipo de comando no admitido: ${jyhhType}`] },
    ]);
  }
  const jyhhPayload = jyhhSchema.safeParse(jyhhEnv.data.command.payload);
  if (!jyhhPayload.success) {
    const jyhhEntityId = jyhhPayloadEntityId(jyhhEnv.data.command.payload);
    throw new JyhhRequestValidationError('Los datos del comando no son válidos.', 'VALIDATION', [
      { collection: jyhhCommandCollection(jyhhType), id: jyhhEntityId, issues: jyhhFormatIssues(jyhhPayload.error) },
    ]);
  }
  return { ...jyhhEnv.data, command: { type: jyhhType, payload: jyhhEnv.data.command.payload } } as JyhhCommandEnvelope;
}

export function jyhhPayloadEntityId(jyhhPayload: unknown): string | null {
  if (!jyhhPayload || typeof jyhhPayload !== 'object') return null;
  const jyhhP = jyhhPayload as Record<string, unknown>;
  for (const jyhhK of ['id', 'submissionId']) if (typeof jyhhP[jyhhK] === 'string') return jyhhP[jyhhK] as string;
  for (const jyhhK of ['instrument', 'student', 'course', 'lesson', 'assessment', 'entry', 'item', 'collection', 'recording', 'exercise', 'material']) {
    const jyhhV = jyhhP[jyhhK] as { id?: unknown } | undefined;
    if (jyhhV && typeof jyhhV.id === 'string') return jyhhV.id;
  }
  return null;
}

export function jyhhCommandCollection(jyhhType: JyhhCommandType): JyhhCollectionName {
  return JYHH_COMMAND_COLLECTION[jyhhType];
}

const JYHH_COMMAND_COLLECTION: Record<JyhhCommandType, JyhhCollectionName> = {
  'instruments.add': 'instruments', 'instruments.update': 'instruments', 'instruments.setArchived': 'instruments',
  'students.add': 'students', 'students.update': 'students', 'courses.save': 'courses', 'lessons.save': 'lessons',
  'assessments.add': 'assessments', 'submissions.grade': 'submissions', 'culture.save': 'culture',
  'media.addMany': 'media', 'media.update': 'media', 'media.delete': 'media', 'media.setFavorite': 'media', 'collections.add': 'collections',
  'recordings.add': 'recordings', 'recordings.send': 'recordings', 'exercises.add': 'exercises', 'exercises.setStatus': 'exercises',
  'aiMaterials.save': 'aiMaterials', 'aiMaterials.delete': 'aiMaterials', 'aiMaterials.deleteMany': 'aiMaterials',
  'offlinePacks.setDownloaded': 'offlinePacks', 'notifications.markAllRead': 'notifications', 'settings.setRole': 'activities', 'data.restore': 'courses',
};

export type JyhhJournalInput =
  | { kind: 'command'; sessionId: string; commandId: string; command: JyhhCommandEnvelope['command'] }
  | { kind: 'batch'; sessionId: string; batch: import('../../frontend/shared/JyhhIpc.ts').JyhhChangeBatch };

export function jyhhValidateJournalInput(jyhhRaw: unknown): JyhhJournalInput {
  const jyhhKind = (jyhhRaw as { kind?: unknown })?.kind;
  if (jyhhKind === 'command') {
    const jyhhR = jyhhRaw as { sessionId?: unknown; commandId?: unknown; command?: unknown };
    const jyhhEnv = jyhhValidateCommand({ sessionId: jyhhR.sessionId, seq: 1, commandId: jyhhR.commandId, command: jyhhR.command });
    const jyhhExtra = Object.keys(jyhhRaw as object).filter((jyhhK) => !['kind', 'sessionId', 'commandId', 'command'].includes(jyhhK));
    if (jyhhExtra.length) throw new JyhhRequestValidationError('Entrada del diario con campos desconocidos.', 'VALIDATION');
    return { kind: 'command', sessionId: jyhhEnv.sessionId, commandId: jyhhEnv.commandId, command: jyhhEnv.command };
  }
  if (jyhhKind === 'batch') {
    const jyhhR = jyhhRaw as { batch?: unknown };
    const jyhhExtra = Object.keys(jyhhRaw as object).filter((jyhhK) => !['kind', 'batch'].includes(jyhhK));
    if (jyhhExtra.length) throw new JyhhRequestValidationError('Entrada del diario con campos desconocidos.', 'VALIDATION');
    const jyhhBatch = validateBatchForJournal(jyhhR.batch);
    return { kind: 'batch', sessionId: jyhhBatch.sessionId, batch: jyhhBatch };
  }
  throw new JyhhRequestValidationError('Tipo de entrada del diario no admitido.', 'VALIDATION');
}
