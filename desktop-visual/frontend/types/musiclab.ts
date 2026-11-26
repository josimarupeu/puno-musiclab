// Puno MusicLab · Autor: JYHH · 2026
export type AppRoute =
  | 'dashboard'
  | 'instruments'
  | 'instrument-detail'
  | 'courses'
  | 'course-detail'
  | 'course-editor'
  | 'lessons'
  | 'classroom'
  | 'culture'
  | 'students'
  | 'student-detail'
  | 'assessments'
  | 'ai'
  | 'media'
  | 'offline'
  | 'admin'
  | 'settings';

export type ClassroomTab =
  | 'principal'
  | 'reproductor'
  | 'metronomo'
  | 'partituras'
  | 'grabacion'
  | 'ejercicios';

export type AssessmentTab = 'panel' | 'crear' | 'revision' | 'resultados';

export type ActiveUserRole = 'docente' | 'estudiante';

export interface Instrument {
  id: string;
  code: string;
  name: string;
  family: 'Viento' | 'Percusión' | 'Cuerda';
  region: string;
  category: 'Tradicional' | 'Académico';
  tuning: string;
  material: string;
  partsSummary: string;
  availableCount: number;
  image?: string;
  archived?: boolean;
  history: string;
  parts: Array<{ name: string; detail: string }>;
  techniques: Array<{ name: string; detail: string }>;
  care: string;
  timbre: 'zampona' | 'quena' | 'charango' | 'bombo' | 'saxofon';
}

export interface LessonItem {
  id: string;
  courseId: string;
  moduleTitle: string;
  title: string;
  description: string;
  educationalText: string;
  durationMin: number;
  completed?: boolean;
  exercises: Array<{ id: string; title: string; tag: string }>;
  resources: Array<{
    id: string;
    type: 'imagen' | 'audio' | 'video' | 'partitura' | 'pdf';
    label: string;
    meta: string;
  }>;
  linkedEvaluation: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  instrument: string;
  level: 'Básico' | 'Intermedio' | 'Avanzado';
  teacher: string;
  duration: string;
  description: string;
  objectives: string[];
  studentsCount: number;
  progress: number;
  status: 'Activo' | 'Borrador' | 'Finalizado';
  image?: string;
}

export interface Student {
  id: string;
  code: string;
  name: string;
  instrument: string;
  secondaryInstrument?: string;
  course: string;
  group: 'Grupo A' | 'Grupo B' | 'Grupo C';
  level: 'Básico' | 'Intermedio' | 'Avanzado';
  status: 'Activo' | 'En pausa' | 'Egresado';
  email: string;
  phone: string;
  age: number;
  dni: string;
  address: string;
  attendancePct: number;
  attendanceSummary: string;
  observations: string;
  image?: string;
}

export interface Assessment {
  id: string;
  title: string;
  course: string;
  instrument: string;
  type:
    | 'Entrega de grabaciones'
    | 'Práctica instrumental'
    | 'Prácticas instrumentales'
    | 'Ejercicios auditivos'
    | 'Teórico'
    | 'Opción múltiple'
    | 'Verdadero o falso'
    | 'Preguntas teóricas';
  dueDate: string;
  pendingCount: number;
  totalCount: number;
  status: 'Pendiente' | 'Calificada' | 'Borrador';
  maxScore: number;
  objectives?: string;
  instructions?: string;
  questions?: Array<{ id: string; title: string; detail: string; points: number }>;
  criteria?: Array<{ id: string; label: string; points: number }>;
}

export interface PracticeSubmission {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  studentId: string;
  studentName: string;
  instrument: string;
  submittedAt: string;
  duration: string;
  trackId: string;
  status: 'Pendiente' | 'Calificada';
  rubric: {
    afinacion: number;
    ritmo: number;
    tecnica: number;
    expresion: number;
  };
  feedback: string;
}

export interface RecordingTake {
  id: string;
  title: string;
  status: 'Enviada al docente' | 'Guardada';
  duration: string;
  createdAt: string;
  audioUrl?: string;
}

export interface ExerciseItem {
  id: string;
  instrument: 'Zampoña' | 'Charango' | 'Bombo' | 'Saxofón';
  level: 'Básico' | 'Intermedio' | 'Avanzado';
  status: 'Completado' | 'En progreso' | 'Pendiente';
  title: string;
  description: string;
  material: string;
  targetTab: ClassroomTab;
}

export interface MediaResource {
  id: string;
  title: string;
  type: 'Audio' | 'Video' | 'Partitura' | 'Imagen' | 'PDF';
  category?: string;
  instrument: string;
  course: string;
  lesson?: string;
  durationOrSize: string;
  dateLabel?: string;
  offlineReady: boolean;
  favorite?: boolean;
  tags?: string[];
  description?: string;
  teacherNotes?: string;
  localPath?: string;
  trackId?: string;
  collectionId?: string;
}

export interface MediaCollection {
  id: string;
  title: string;
  description: string;
  fileCount: number;
  featured?: boolean;
  categoryFilter?: string;
}

export interface CulturalEntry {
  id: string;
  code?: string;
  title: string;
  region?: string;
  province: string;
  district?: string;
  category: 'Danza y Música' | 'Organología' | 'Festividad' | 'Conjunto musical';
  level?: 'Básico' | 'Intermedio' | 'Avanzado';
  status?: 'Publicado' | 'Borrador';
  summary: string;
  details: string;
  musicalTraits?: string;
  sources?: string;
  instrumentsUsed: string[];
  timbre: 'zampona' | 'charango' | 'bombo';
  image?: string;
  linkedCourse?: string;
  linkedLesson?: string;
}

export interface RepertoirePiece {
  id: string;
  tradition: string;
  level: 'Básico' | 'Intermedio' | 'Avanzado';
  title: string;
  description: string;
  formats: string[];
  credit: string;
  targetTab: 'partituras' | 'reproductor';
  trackId?: string;
}

export interface AiSavedMaterial {
  id: string;
  kind: 'Clase' | 'Ejercicio' | 'Evaluación' | 'Cultura' | 'Conversación';
  title: string;
  instrument: string;
  level: string;
  summary: string;
  createdAt: string;
  teacherStatus?: string;
  sections?: Record<string, string>;
}

export interface OfflinePack {
  id: string;
  title: string;
  description: string;
  sizeMb: number;
  lessonsCount: number;
  downloaded: boolean;
  lastSynced: string;
}

export interface ActivityItem {
  id: string;
  title: string;
  subtitle: string;
  timeAgo: string;
  icon: 'mic' | 'inventory' | 'check' | 'course';
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timeAgo: string;
  unread: boolean;
  route: AppRoute;
}
