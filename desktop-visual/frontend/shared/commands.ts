// Puno MusicLab · Autor: JYHH · 2026
// Comandos de dominio (etapa 2): contrato compartido renderer ↔ proceso principal.
// Solo tipos y constantes (sin Zod ni Node).
import type {
  ActiveUserRole,
  ActivityItem,
  AiSavedMaterial,
  Assessment,
  Course,
  CulturalEntry,
  ExerciseItem,
  Instrument,
  LessonItem,
  MediaCollection,
  MediaResource,
  PracticeSubmission,
  RecordingTake,
  Student,
} from '../types/musiclab';
import type { CollectionName, EntityMap } from './ipc';

/** Carga útil de cada comando. Añadir aquí los comandos de cada módulo a medida que se migran. */
export interface CommandMap {
  /** Alta: id generado por el cliente; el código lo asigna el proceso principal (único). */
  'instruments.add': { instrument: Instrument; activityId: string };
  /** Modificación completa; el código es inmutable (lo conserva la base). */
  'instruments.update': { instrument: Instrument };
  /** Sustituye al antiguo toggle: establece el valor final explícito (idempotente). */
  'instruments.setArchived': { id: string; archived: boolean };

  // 2.3 — Estudiantes (código PML-2026-### único e inmutable)
  'students.add': { student: Student; activityId: string };
  'students.update': { student: Student };

  // 2.4 — Cursos y lecciones
  /** Alta (isNew) o modificación; en la modificación se envía el registro ya combinado como hace el store. */
  'courses.save': { course: Course; isNew: boolean; activityId: string | null };
  /** Alta al final o reemplazo (la lección exige que su curso exista). */
  'lessons.save': { lesson: LessonItem };

  // 2.5 — Evaluaciones
  'assessments.add': { assessment: Assessment; activityId: string };
  /** Calificación transaccional: entrega + contadores de la evaluación + actividad. */
  'submissions.grade': { submissionId: string; rubric: PracticeSubmission['rubric']; feedback: string; activityId: string };

  // 2.6 — Cultura
  'culture.save': { entry: CulturalEntry; isNew: boolean; activityId: string | null };

  // 2.7 — Multimedia
  'media.addMany': { items: MediaResource[]; activityId: string };
  'media.update': { item: MediaResource };
  'media.delete': { id: string };
  'media.setFavorite': { id: string; favorite: boolean };
  'collections.add': { collection: MediaCollection };

  // 2.8 — Aula
  'recordings.add': { recording: RecordingTake; activityId: string | null };
  'recordings.send': { id: string; activityId: string };
  'exercises.add': { exercise: ExerciseItem; activityId: string };
  'exercises.setStatus': { id: string; status: ExerciseItem['status'] };

  // 2.9 — IA y sistema
  'aiMaterials.save': { material: AiSavedMaterial };
  'aiMaterials.delete': { id: string };
  /** Lista explícita de ids (idempotente), en lugar de "conservar los 3 primeros". */
  'aiMaterials.deleteMany': { ids: string[] };
  'offlinePacks.setDownloaded': { id: string; downloaded: boolean; lastSynced: string };
  /** Lista explícita de ids que pasan a leídas. */
  'notifications.markAllRead': { ids: string[] };
  'settings.setRole': { role: ActiveUserRole };
  /** Restauración desde archivo: sustituye (en una transacción) las colecciones presentes. */
  'data.restore': { snapshot: RestoreSnapshot; activityId: string };
}

/** Colecciones que restoreBackupData puede sustituir (las mismas que el store). */
export interface RestoreSnapshot {
  courses?: Course[];
  lessons?: LessonItem[];
  students?: Student[];
  assessments?: Assessment[];
  culture?: CulturalEntry[];
  media?: MediaResource[];
}

export type CommandType = keyof CommandMap;

export type DomainCommand = { [K in CommandType]: { type: K; payload: CommandMap[K] } }[CommandType];

export interface CommandEnvelope {
  sessionId: string;
  /** Mismo contador creciente que los lotes de diferencias: un envío antiguo nunca pisa uno reciente. */
  seq: number;
  /** Identificador único del comando (repetirlo no vuelve a aplicarlo). */
  commandId: string;
  command: DomainCommand;
}

/** Resultado autoritativo: cómo quedaron en la base los registros afectados. */
export interface CommandResult {
  commandId: string;
  seq: number;
  upserts: Partial<{ [K in CollectionName]: EntityMap[K][] }>;
  deletes: Partial<Record<CollectionName, string[]>>;
  /** Orden completo (ids activos) de las colecciones cuyo orden cambió. */
  order: Partial<Record<CollectionName, string[]>>;
  /** Ajustes que cambió el comando (p. ej. el rol activo). */
  settings?: { activeRole?: ActiveUserRole };
  /** El comando ya estaba aplicado (repetición): no se cambió nada. */
  replayed: boolean;
  /** Avisos para la persona (p. ej. un código ajustado para evitar duplicados). */
  notices: string[];
}

/** Las 27 operaciones de datos del store (inventario de la etapa 2). */
export const STORE_OPERATIONS = [
  'setActiveRole',
  'addInstrument',
  'updateInstrument',
  'toggleArchiveInstrument',
  'saveCourse',
  'saveLesson',
  'addStudent',
  'updateStudent',
  'addAssessment',
  'gradeSubmission',
  'addRecording',
  'sendRecordingToTeacher',
  'updateExerciseStatus',
  'addExercise',
  'saveCultureEntry',
  'addMediaResources',
  'updateMediaResource',
  'deleteMediaResource',
  'toggleFavoriteMedia',
  'addCollection',
  'saveAiMaterial',
  'deleteAiMaterial',
  'clearOldAiMaterials',
  'toggleOfflinePack',
  'restoreBackupData',
  'markAllNotificationsRead',
  'resetDemoData',
] as const;

export type StoreOperation = (typeof STORE_OPERATIONS)[number];

/**
 * Cobertura: qué comando corresponde a cada operación y en qué subetapa se migra.
 * `migrated: true` significa que en Electron la operación ya se ejecuta como comando de dominio.
 * Una prueba verifica que esta tabla y el store están alineados.
 */
export const OPERATION_COVERAGE: Record<StoreOperation, { command: string; stage: string; migrated: boolean }> = {
  setActiveRole: { command: 'settings.setRole', stage: '2.9', migrated: true },
  addInstrument: { command: 'instruments.add', stage: '2.2', migrated: true },
  updateInstrument: { command: 'instruments.update', stage: '2.2', migrated: true },
  toggleArchiveInstrument: { command: 'instruments.setArchived', stage: '2.2', migrated: true },
  saveCourse: { command: 'courses.save', stage: '2.4', migrated: true },
  saveLesson: { command: 'lessons.save', stage: '2.4', migrated: true },
  addStudent: { command: 'students.add', stage: '2.3', migrated: true },
  updateStudent: { command: 'students.update', stage: '2.3', migrated: true },
  addAssessment: { command: 'assessments.add', stage: '2.5', migrated: true },
  gradeSubmission: { command: 'submissions.grade', stage: '2.5', migrated: true },
  addRecording: { command: 'recordings.add', stage: '2.8', migrated: true },
  sendRecordingToTeacher: { command: 'recordings.send', stage: '2.8', migrated: true },
  updateExerciseStatus: { command: 'exercises.setStatus', stage: '2.8', migrated: true },
  addExercise: { command: 'exercises.add', stage: '2.8', migrated: true },
  saveCultureEntry: { command: 'culture.save', stage: '2.6', migrated: true },
  addMediaResources: { command: 'media.addMany', stage: '2.7', migrated: true },
  updateMediaResource: { command: 'media.update', stage: '2.7', migrated: true },
  deleteMediaResource: { command: 'media.delete', stage: '2.7', migrated: true },
  toggleFavoriteMedia: { command: 'media.setFavorite', stage: '2.7', migrated: true },
  addCollection: { command: 'collections.add', stage: '2.7', migrated: true },
  saveAiMaterial: { command: 'aiMaterials.save', stage: '2.9', migrated: true },
  deleteAiMaterial: { command: 'aiMaterials.delete', stage: '2.9', migrated: true },
  clearOldAiMaterials: { command: 'aiMaterials.deleteMany', stage: '2.9', migrated: true },
  toggleOfflinePack: { command: 'offlinePacks.setDownloaded', stage: '2.9', migrated: true },
  restoreBackupData: { command: 'data.restore', stage: '2.9', migrated: true },
  markAllNotificationsRead: { command: 'notifications.markAllRead', stage: '2.9', migrated: true },
  resetDemoData: { command: 'data.resetDemo', stage: '2.9', migrated: true },
};

export type ActivityTemplate = Omit<ActivityItem, 'id'>;
