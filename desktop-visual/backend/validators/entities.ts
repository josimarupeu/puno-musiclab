// Puno MusicLab · Autor: JYHH · 2026
// Validación (Zod) de las 16 entidades. Cada forma se comprueba EN COMPILACIÓN contra
// src/types/musiclab.ts: si el tipo cambia y aquí no, `npm run lint` falla.
import { z } from 'zod';
import type {
  ActivityItem,
  AiSavedMaterial,
  AppRoute,
  Assessment,
  Course,
  CulturalEntry,
  ExerciseItem,
  Instrument,
  LessonItem,
  MediaCollection,
  MediaResource,
  NotificationItem,
  OfflinePack,
  PracticeSubmission,
  RecordingTake,
  RepertoirePiece,
  Student,
} from '../../frontend/types/musiclab.ts';
import type { CollectionName } from '../../frontend/shared/ipc.ts';

const MAX_TEXT = 200_000;
const MAX_LIST = 5_000;

const text = () => z.string().max(MAX_TEXT);
const id = () => z.string().min(1).max(200);
const num = () => z.number().finite();
const bool = () => z.boolean();
/** Campo opcional del tipo: se acepta ausente, undefined o null (null se guarda como ausente). */
const opt = <T extends z.ZodType>(s: T) => s.nullish();
const list = <T extends z.ZodType>(s: T) => z.array(s).max(MAX_LIST);
/** Objetos anidados en columnas JSON: se conservan campos adicionales. */
const nested = <S extends z.ZodRawShape>(shape: S) => z.looseObject(shape);

const LEVEL = ['Básico', 'Intermedio', 'Avanzado'] as const;
export const ACTIVE_ROLES = ['docente', 'estudiante'] as const;
const APP_ROUTES = [
  'dashboard', 'instruments', 'instrument-detail', 'courses', 'course-detail', 'course-editor', 'lessons',
  'classroom', 'culture', 'students', 'student-detail', 'assessments', 'ai', 'media', 'offline', 'admin', 'settings',
] as const satisfies readonly AppRoute[];
const CLASSROOM_TABS = ['principal', 'reproductor', 'metronomo', 'partituras', 'grabacion', 'ejercicios'] as const;

/** Exige exactamente las claves del tipo (ni más ni menos). */
type Shape<T> = { [K in keyof T]-?: z.ZodType };

const instrumentShape = {
  id: id(),
  code: text(),
  name: text(),
  family: z.enum(['Viento', 'Percusión', 'Cuerda']),
  region: text(),
  category: z.enum(['Tradicional', 'Académico']),
  tuning: text(),
  material: text(),
  partsSummary: text(),
  availableCount: num(),
  image: opt(text()),
  archived: opt(bool()),
  history: text(),
  parts: list(nested({ name: text(), detail: text() })),
  techniques: list(nested({ name: text(), detail: text() })),
  care: text(),
  timbre: z.enum(['zampona', 'quena', 'charango', 'bombo', 'saxofon']),
} satisfies Shape<Instrument>;

const lessonShape = {
  id: id(),
  courseId: id(),
  moduleTitle: text(),
  title: text(),
  description: text(),
  educationalText: text(),
  durationMin: num(),
  completed: opt(bool()),
  exercises: list(nested({ id: text(), title: text(), tag: text() })),
  resources: list(
    nested({ id: text(), type: z.enum(['imagen', 'audio', 'video', 'partitura', 'pdf']), label: text(), meta: text() })
  ),
  linkedEvaluation: text(),
} satisfies Shape<LessonItem>;

const courseShape = {
  id: id(),
  code: text(),
  title: text(),
  instrument: text(),
  level: z.enum(LEVEL),
  teacher: text(),
  duration: text(),
  description: text(),
  objectives: list(text()),
  studentsCount: num(),
  progress: num(),
  status: z.enum(['Activo', 'Borrador', 'Finalizado']),
  image: opt(text()),
} satisfies Shape<Course>;

const studentShape = {
  id: id(),
  code: text(),
  name: text(),
  instrument: text(),
  secondaryInstrument: opt(text()),
  course: text(),
  group: z.enum(['Grupo A', 'Grupo B', 'Grupo C']),
  level: z.enum(LEVEL),
  status: z.enum(['Activo', 'En pausa', 'Egresado']),
  email: text(),
  phone: text(),
  age: num(),
  dni: text(),
  address: text(),
  attendancePct: num(),
  attendanceSummary: text(),
  observations: text(),
  image: opt(text()),
} satisfies Shape<Student>;

const assessmentShape = {
  id: id(),
  title: text(),
  course: text(),
  instrument: text(),
  type: z.enum([
    'Entrega de grabaciones',
    'Práctica instrumental',
    'Prácticas instrumentales',
    'Ejercicios auditivos',
    'Teórico',
    'Opción múltiple',
    'Verdadero o falso',
    'Preguntas teóricas',
  ]),
  dueDate: text(),
  pendingCount: num(),
  totalCount: num(),
  status: z.enum(['Pendiente', 'Calificada', 'Borrador']),
  maxScore: num(),
  objectives: opt(text()),
  instructions: opt(text()),
  questions: opt(list(nested({ id: text(), title: text(), detail: text(), points: num() }))),
  criteria: opt(list(nested({ id: text(), label: text(), points: num() }))),
} satisfies Shape<Assessment>;

const submissionShape = {
  id: id(),
  assessmentId: id(),
  assessmentTitle: text(),
  studentId: id(),
  studentName: text(),
  instrument: text(),
  submittedAt: text(),
  duration: text(),
  trackId: text(),
  status: z.enum(['Pendiente', 'Calificada']),
  // Se guarda en 4 columnas: no se admiten claves adicionales (se perderían)
  rubric: z.strictObject({ afinacion: num(), ritmo: num(), tecnica: num(), expresion: num() }),
  feedback: text(),
} satisfies Shape<PracticeSubmission>;

const recordingShape = {
  id: id(),
  title: text(),
  status: z.enum(['Enviada al docente', 'Guardada']),
  duration: text(),
  createdAt: text(),
  audioUrl: opt(text()),
} satisfies Shape<RecordingTake>;

const exerciseShape = {
  id: id(),
  instrument: z.enum(['Zampoña', 'Charango', 'Bombo', 'Saxofón']),
  level: z.enum(LEVEL),
  status: z.enum(['Completado', 'En progreso', 'Pendiente']),
  title: text(),
  description: text(),
  material: text(),
  targetTab: z.enum(CLASSROOM_TABS),
} satisfies Shape<ExerciseItem>;

const mediaShape = {
  id: id(),
  title: text(),
  type: z.enum(['Audio', 'Video', 'Partitura', 'Imagen', 'PDF']),
  category: opt(text()),
  instrument: text(),
  course: text(),
  lesson: opt(text()),
  durationOrSize: text(),
  dateLabel: opt(text()),
  offlineReady: bool(),
  favorite: opt(bool()),
  tags: opt(list(text())),
  description: opt(text()),
  teacherNotes: opt(text()),
  localPath: opt(text()),
  trackId: opt(text()),
  collectionId: opt(id()),
} satisfies Shape<MediaResource>;

const collectionShape = {
  id: id(),
  title: text(),
  description: text(),
  fileCount: num(),
  featured: opt(bool()),
  categoryFilter: opt(text()),
} satisfies Shape<MediaCollection>;

const cultureShape = {
  id: id(),
  code: opt(text()),
  title: text(),
  region: opt(text()),
  province: text(),
  district: opt(text()),
  category: z.enum(['Danza y Música', 'Organología', 'Festividad', 'Conjunto musical']),
  level: opt(z.enum(LEVEL)),
  status: opt(z.enum(['Publicado', 'Borrador'])),
  summary: text(),
  details: text(),
  musicalTraits: opt(text()),
  sources: opt(text()),
  instrumentsUsed: list(text()),
  timbre: z.enum(['zampona', 'charango', 'bombo']),
  image: opt(text()),
  linkedCourse: opt(text()),
  linkedLesson: opt(text()),
} satisfies Shape<CulturalEntry>;

const repertoireShape = {
  id: id(),
  tradition: text(),
  level: z.enum(LEVEL),
  title: text(),
  description: text(),
  formats: list(text()),
  credit: text(),
  targetTab: z.enum(['partituras', 'reproductor']),
  trackId: opt(text()),
} satisfies Shape<RepertoirePiece>;

const aiMaterialShape = {
  id: id(),
  kind: z.enum(['Clase', 'Ejercicio', 'Evaluación', 'Cultura', 'Conversación']),
  title: text(),
  instrument: text(),
  level: text(),
  summary: text(),
  createdAt: text(),
  teacherStatus: opt(text()),
  sections: opt(z.record(z.string(), text())),
} satisfies Shape<AiSavedMaterial>;

const offlinePackShape = {
  id: id(),
  title: text(),
  description: text(),
  sizeMb: num(),
  lessonsCount: num(),
  downloaded: bool(),
  lastSynced: text(),
} satisfies Shape<OfflinePack>;

const activityShape = {
  id: id(),
  title: text(),
  subtitle: text(),
  timeAgo: text(),
  icon: z.enum(['mic', 'inventory', 'check', 'course']),
} satisfies Shape<ActivityItem>;

const notificationShape = {
  id: id(),
  title: text(),
  detail: text(),
  timeAgo: text(),
  unread: bool(),
  route: z.enum(APP_ROUTES),
} satisfies Shape<NotificationItem>;

// looseObject: los campos no previstos se conservan (van a extra_json)
export const ENTITY_SCHEMAS = {
  instruments: z.looseObject(instrumentShape),
  courses: z.looseObject(courseShape),
  lessons: z.looseObject(lessonShape),
  students: z.looseObject(studentShape),
  assessments: z.looseObject(assessmentShape),
  submissions: z.looseObject(submissionShape),
  recordings: z.looseObject(recordingShape),
  exercises: z.looseObject(exerciseShape),
  collections: z.looseObject(collectionShape),
  media: z.looseObject(mediaShape),
  culture: z.looseObject(cultureShape),
  repertoire: z.looseObject(repertoireShape),
  aiMaterials: z.looseObject(aiMaterialShape),
  offlinePacks: z.looseObject(offlinePackShape),
  activities: z.looseObject(activityShape),
  notifications: z.looseObject(notificationShape),
} as const satisfies Record<CollectionName, z.ZodType>;

// Comprobación en compilación: todo objeto válido según los tipos de la app es aceptado por la forma
// (se compara con la forma estricta: las interfaces no tienen firma de índice).
export const SHAPES = {
  instruments: instrumentShape,
  courses: courseShape,
  lessons: lessonShape,
  students: studentShape,
  assessments: assessmentShape,
  submissions: submissionShape,
  recordings: recordingShape,
  exercises: exerciseShape,
  collections: collectionShape,
  media: mediaShape,
  culture: cultureShape,
  repertoire: repertoireShape,
  aiMaterials: aiMaterialShape,
  offlinePacks: offlinePackShape,
  activities: activityShape,
  notifications: notificationShape,
};
type Accepts<Sh extends z.ZodRawShape, T> = [T] extends [z.input<z.ZodObject<Sh>>] ? true : never;
const _typeChecks: {
  [K in CollectionName]: Accepts<(typeof SHAPES)[K], import('../../frontend/shared/ipc.ts').EntityMap[K]>;
} = {
  instruments: true, courses: true, lessons: true, students: true, assessments: true, submissions: true,
  recordings: true, exercises: true, collections: true, media: true, culture: true, repertoire: true,
  aiMaterials: true, offlinePacks: true, activities: true, notifications: true,
};
void _typeChecks;

export const activeRoleSchema = z.enum(ACTIVE_ROLES);

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 10).map((i) => `${i.path.length ? i.path.join('.') : '(raíz)'}: ${i.message}`);
}
