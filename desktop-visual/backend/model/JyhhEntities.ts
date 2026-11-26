import { z } from 'zod';
import type {
  JyhhActivityItem,
  JyhhAiSavedMaterial,
  JyhhAppRoute,
  JyhhAssessment,
  JyhhCourse,
  JyhhCulturalEntry,
  JyhhExerciseItem,
  JyhhInstrument,
  JyhhLessonItem,
  JyhhMediaCollection,
  JyhhMediaResource,
  JyhhNotificationItem,
  JyhhOfflinePack,
  JyhhPracticeSubmission,
  JyhhRecordingTake,
  JyhhRepertoirePiece,
  JyhhStudent,
} from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';

const JYHH_MAX_TEXT = 200_000;
const JYHH_MAX_LIST = 5_000;

const jyhhText = () => z.string().max(JYHH_MAX_TEXT);
const jyhhId = () => z.string().min(1).max(200);
const jyhhNum = () => z.number().finite();
const jyhhBool = () => z.boolean();
const jyhhOpt = <T extends z.ZodType>(jyhhS: T) => jyhhS.nullish();
const jyhhList = <T extends z.ZodType>(jyhhS: T) => z.array(jyhhS).max(JYHH_MAX_LIST);
const jyhhNested = <S extends z.ZodRawShape>(jyhhShape: S) => z.looseObject(jyhhShape);

const JYHH_LEVEL = ['Básico', 'Intermedio', 'Avanzado'] as const;
export const JYHH_ACTIVE_ROLES = ['docente', 'estudiante'] as const;
const JYHH_APP_ROUTES = [
  'dashboard', 'instruments', 'instrument-detail', 'courses', 'course-detail', 'course-editor', 'lessons',
  'classroom', 'culture', 'students', 'student-detail', 'assessments', 'ai', 'media', 'offline', 'admin', 'settings',
] as const satisfies readonly JyhhAppRoute[];
const JYHH_CLASSROOM_TABS = ['principal', 'reproductor', 'metronomo', 'partituras', 'grabacion', 'ejercicios'] as const;

type JyhhShape<T> = { [K in keyof T]-?: z.ZodType };

const jyhhInstrumentShape = {
  id: jyhhId(),
  code: jyhhText(),
  name: jyhhText(),
  family: z.enum(['Viento', 'Percusión', 'Cuerda']),
  region: jyhhText(),
  category: z.enum(['Tradicional', 'Académico']),
  tuning: jyhhText(),
  material: jyhhText(),
  partsSummary: jyhhText(),
  availableCount: jyhhNum(),
  image: jyhhOpt(jyhhText()),
  archived: jyhhOpt(jyhhBool()),
  history: jyhhText(),
  parts: jyhhList(jyhhNested({ name: jyhhText(), detail: jyhhText() })),
  techniques: jyhhList(jyhhNested({ name: jyhhText(), detail: jyhhText() })),
  care: jyhhText(),
  timbre: z.enum(['zampona', 'quena', 'charango', 'bombo', 'saxofon']),
} satisfies JyhhShape<JyhhInstrument>;

const jyhhLessonShape = {
  id: jyhhId(),
  courseId: jyhhId(),
  moduleTitle: jyhhText(),
  title: jyhhText(),
  description: jyhhText(),
  educationalText: jyhhText(),
  durationMin: jyhhNum(),
  completed: jyhhOpt(jyhhBool()),
  exercises: jyhhList(jyhhNested({ id: jyhhText(), title: jyhhText(), tag: jyhhText() })),
  resources: jyhhList(
    jyhhNested({ id: jyhhText(), type: z.enum(['imagen', 'audio', 'video', 'partitura', 'pdf']), label: jyhhText(), meta: jyhhText() })
  ),
  linkedEvaluation: jyhhText(),
} satisfies JyhhShape<JyhhLessonItem>;

const jyhhCourseShape = {
  id: jyhhId(),
  code: jyhhText(),
  title: jyhhText(),
  instrument: jyhhText(),
  level: z.enum(JYHH_LEVEL),
  teacher: jyhhText(),
  duration: jyhhText(),
  description: jyhhText(),
  objectives: jyhhList(jyhhText()),
  studentsCount: jyhhNum(),
  progress: jyhhNum(),
  status: z.enum(['Activo', 'Borrador', 'Finalizado']),
  image: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhCourse>;

const jyhhStudentShape = {
  id: jyhhId(),
  code: jyhhText(),
  name: jyhhText(),
  instrument: jyhhText(),
  secondaryInstrument: jyhhOpt(jyhhText()),
  course: jyhhText(),
  group: z.enum(['Grupo A', 'Grupo B', 'Grupo C']),
  level: z.enum(JYHH_LEVEL),
  status: z.enum(['Activo', 'En pausa', 'Egresado']),
  email: jyhhText(),
  phone: jyhhText(),
  age: jyhhNum(),
  dni: jyhhText(),
  address: jyhhText(),
  attendancePct: jyhhNum(),
  attendanceSummary: jyhhText(),
  observations: jyhhText(),
  image: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhStudent>;

const jyhhAssessmentShape = {
  id: jyhhId(),
  title: jyhhText(),
  course: jyhhText(),
  instrument: jyhhText(),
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
  dueDate: jyhhText(),
  pendingCount: jyhhNum(),
  totalCount: jyhhNum(),
  status: z.enum(['Pendiente', 'Calificada', 'Borrador']),
  maxScore: jyhhNum(),
  objectives: jyhhOpt(jyhhText()),
  instructions: jyhhOpt(jyhhText()),
  questions: jyhhOpt(jyhhList(jyhhNested({ id: jyhhText(), title: jyhhText(), detail: jyhhText(), points: jyhhNum() }))),
  criteria: jyhhOpt(jyhhList(jyhhNested({ id: jyhhText(), label: jyhhText(), points: jyhhNum() }))),
} satisfies JyhhShape<JyhhAssessment>;

const jyhhSubmissionShape = {
  id: jyhhId(),
  assessmentId: jyhhId(),
  assessmentTitle: jyhhText(),
  studentId: jyhhId(),
  studentName: jyhhText(),
  instrument: jyhhText(),
  submittedAt: jyhhText(),
  duration: jyhhText(),
  trackId: jyhhText(),
  status: z.enum(['Pendiente', 'Calificada']),
  rubric: z.strictObject({ afinacion: jyhhNum(), ritmo: jyhhNum(), tecnica: jyhhNum(), expresion: jyhhNum() }),
  feedback: jyhhText(),
} satisfies JyhhShape<JyhhPracticeSubmission>;

const jyhhRecordingShape = {
  id: jyhhId(),
  title: jyhhText(),
  status: z.enum(['Enviada al docente', 'Guardada']),
  duration: jyhhText(),
  createdAt: jyhhText(),
  audioUrl: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhRecordingTake>;

const jyhhExerciseShape = {
  id: jyhhId(),
  instrument: z.enum(['Zampoña', 'Charango', 'Bombo', 'Saxofón']),
  level: z.enum(JYHH_LEVEL),
  status: z.enum(['Completado', 'En progreso', 'Pendiente']),
  title: jyhhText(),
  description: jyhhText(),
  material: jyhhText(),
  targetTab: z.enum(JYHH_CLASSROOM_TABS),
} satisfies JyhhShape<JyhhExerciseItem>;

const jyhhMediaShape = {
  id: jyhhId(),
  title: jyhhText(),
  type: z.enum(['Audio', 'Video', 'Partitura', 'Imagen', 'PDF']),
  category: jyhhOpt(jyhhText()),
  instrument: jyhhText(),
  course: jyhhText(),
  lesson: jyhhOpt(jyhhText()),
  durationOrSize: jyhhText(),
  dateLabel: jyhhOpt(jyhhText()),
  offlineReady: jyhhBool(),
  favorite: jyhhOpt(jyhhBool()),
  tags: jyhhOpt(jyhhList(jyhhText())),
  description: jyhhOpt(jyhhText()),
  teacherNotes: jyhhOpt(jyhhText()),
  localPath: jyhhOpt(jyhhText()),
  trackId: jyhhOpt(jyhhText()),
  collectionId: jyhhOpt(jyhhId()),
} satisfies JyhhShape<JyhhMediaResource>;

const jyhhCollectionShape = {
  id: jyhhId(),
  title: jyhhText(),
  description: jyhhText(),
  fileCount: jyhhNum(),
  featured: jyhhOpt(jyhhBool()),
  categoryFilter: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhMediaCollection>;

const jyhhCultureShape = {
  id: jyhhId(),
  code: jyhhOpt(jyhhText()),
  title: jyhhText(),
  region: jyhhOpt(jyhhText()),
  province: jyhhText(),
  district: jyhhOpt(jyhhText()),
  category: z.enum(['Danza y Música', 'Organología', 'Festividad', 'Conjunto musical']),
  level: jyhhOpt(z.enum(JYHH_LEVEL)),
  status: jyhhOpt(z.enum(['Publicado', 'Borrador'])),
  summary: jyhhText(),
  details: jyhhText(),
  musicalTraits: jyhhOpt(jyhhText()),
  sources: jyhhOpt(jyhhText()),
  instrumentsUsed: jyhhList(jyhhText()),
  timbre: z.enum(['zampona', 'charango', 'bombo']),
  image: jyhhOpt(jyhhText()),
  linkedCourse: jyhhOpt(jyhhText()),
  linkedLesson: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhCulturalEntry>;

const jyhhRepertoireShape = {
  id: jyhhId(),
  tradition: jyhhText(),
  level: z.enum(JYHH_LEVEL),
  title: jyhhText(),
  description: jyhhText(),
  formats: jyhhList(jyhhText()),
  credit: jyhhText(),
  targetTab: z.enum(['partituras', 'reproductor']),
  trackId: jyhhOpt(jyhhText()),
} satisfies JyhhShape<JyhhRepertoirePiece>;

const jyhhAiMaterialShape = {
  id: jyhhId(),
  kind: z.enum(['Clase', 'Ejercicio', 'Evaluación', 'Cultura', 'Conversación']),
  title: jyhhText(),
  instrument: jyhhText(),
  level: jyhhText(),
  summary: jyhhText(),
  createdAt: jyhhText(),
  teacherStatus: jyhhOpt(jyhhText()),
  sections: jyhhOpt(z.record(z.string(), jyhhText())),
} satisfies JyhhShape<JyhhAiSavedMaterial>;

const jyhhOfflinePackShape = {
  id: jyhhId(),
  title: jyhhText(),
  description: jyhhText(),
  sizeMb: jyhhNum(),
  lessonsCount: jyhhNum(),
  downloaded: jyhhBool(),
  lastSynced: jyhhText(),
} satisfies JyhhShape<JyhhOfflinePack>;

const jyhhActivityShape = {
  id: jyhhId(),
  title: jyhhText(),
  subtitle: jyhhText(),
  timeAgo: jyhhText(),
  icon: z.enum(['mic', 'inventory', 'check', 'course']),
} satisfies JyhhShape<JyhhActivityItem>;

const jyhhNotificationShape = {
  id: jyhhId(),
  title: jyhhText(),
  detail: jyhhText(),
  timeAgo: jyhhText(),
  unread: jyhhBool(),
  route: z.enum(JYHH_APP_ROUTES),
} satisfies JyhhShape<JyhhNotificationItem>;

export const JYHH_ENTITY_SCHEMAS = {
  instruments: z.looseObject(jyhhInstrumentShape),
  courses: z.looseObject(jyhhCourseShape),
  lessons: z.looseObject(jyhhLessonShape),
  students: z.looseObject(jyhhStudentShape),
  assessments: z.looseObject(jyhhAssessmentShape),
  submissions: z.looseObject(jyhhSubmissionShape),
  recordings: z.looseObject(jyhhRecordingShape),
  exercises: z.looseObject(jyhhExerciseShape),
  collections: z.looseObject(jyhhCollectionShape),
  media: z.looseObject(jyhhMediaShape),
  culture: z.looseObject(jyhhCultureShape),
  repertoire: z.looseObject(jyhhRepertoireShape),
  aiMaterials: z.looseObject(jyhhAiMaterialShape),
  offlinePacks: z.looseObject(jyhhOfflinePackShape),
  activities: z.looseObject(jyhhActivityShape),
  notifications: z.looseObject(jyhhNotificationShape),
} as const satisfies Record<JyhhCollectionName, z.ZodType>;

export const JYHH_SHAPES = {
  instruments: jyhhInstrumentShape,
  courses: jyhhCourseShape,
  lessons: jyhhLessonShape,
  students: jyhhStudentShape,
  assessments: jyhhAssessmentShape,
  submissions: jyhhSubmissionShape,
  recordings: jyhhRecordingShape,
  exercises: jyhhExerciseShape,
  collections: jyhhCollectionShape,
  media: jyhhMediaShape,
  culture: jyhhCultureShape,
  repertoire: jyhhRepertoireShape,
  aiMaterials: jyhhAiMaterialShape,
  offlinePacks: jyhhOfflinePackShape,
  activities: jyhhActivityShape,
  notifications: jyhhNotificationShape,
};
type JyhhAccepts<Sh extends z.ZodRawShape, T> = [T] extends [z.input<z.ZodObject<Sh>>] ? true : never;
const _typeChecks: {
  [K in JyhhCollectionName]: JyhhAccepts<(typeof JYHH_SHAPES)[K], import('../../frontend/shared/JyhhIpc.ts').JyhhEntityMap[K]>;
} = {
  instruments: true, courses: true, lessons: true, students: true, assessments: true, submissions: true,
  recordings: true, exercises: true, collections: true, media: true, culture: true, repertoire: true,
  aiMaterials: true, offlinePacks: true, activities: true, notifications: true,
};
void _typeChecks;

export const jyhhActiveRoleSchema = z.enum(JYHH_ACTIVE_ROLES);

export function jyhhFormatIssues(jyhhError: z.ZodError): string[] {
  return jyhhError.issues.slice(0, 10).map((jyhhI) => `${jyhhI.path.length ? jyhhI.path.join('.') : '(raíz)'}: ${jyhhI.message}`);
}
