// Puno MusicLab · Autor: JYHH · 2026
// Contrato tipado entre el renderer (React) y el proceso principal (SQLite).
// Solo tipos y constantes: no importa Zod ni nada de Node, se puede usar en ambos lados.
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
  NotificationItem,
  OfflinePack,
  PracticeSubmission,
  RecordingTake,
  RepertoirePiece,
  Student,
} from '../types/musiclab';
import type { CommandEnvelope, CommandResult, DomainCommand } from './commands';

export type JournalEntryInput =
  | { kind: 'command'; sessionId: string; commandId: string; command: DomainCommand }
  | { kind: 'batch'; batch: ChangeBatch };

/** Clave del almacenamiento anterior (solo se lee; nunca se modifica). */
export const LEGACY_STORAGE_KEY = 'puno_musiclab_state_v1';

/** Las 16 colecciones del estado de la aplicación, en orden de dependencia (padres antes que hijos). */
export const COLLECTIONS = [
  'instruments',
  'courses',
  'lessons',
  'students',
  'assessments',
  'submissions',
  'recordings',
  'exercises',
  'collections',
  'media',
  'culture',
  'repertoire',
  'aiMaterials',
  'offlinePacks',
  'activities',
  'notifications',
] as const;

export type CollectionName = (typeof COLLECTIONS)[number];

export interface EntityMap {
  instruments: Instrument;
  courses: Course;
  lessons: LessonItem;
  students: Student;
  assessments: Assessment;
  submissions: PracticeSubmission;
  recordings: RecordingTake;
  exercises: ExerciseItem;
  collections: MediaCollection;
  media: MediaResource;
  culture: CulturalEntry;
  repertoire: RepertoirePiece;
  aiMaterials: AiSavedMaterial;
  offlinePacks: OfflinePack;
  activities: ActivityItem;
  notifications: NotificationItem;
}

export type CollectionsSnapshot = { [K in CollectionName]: EntityMap[K][] };

/** Misma forma que PersistedData del store. */
export interface PersistedSnapshot extends CollectionsSnapshot {
  activeRole: ActiveUserRole;
}

/** Lote de cambios: solo lo que cambió respecto a lo último confirmado por SQLite. */
export interface ChangeBatch {
  sessionId: string;
  /** Número de lote creciente por sesión: el proceso principal rechaza lotes antiguos. */
  seq: number;
  upserts: Partial<{ [K in CollectionName]: EntityMap[K][] }>;
  deletes: Partial<Record<CollectionName, string[]>>;
  /** Orden completo de la colección cuando cambia su composición u orden. */
  order: Partial<Record<CollectionName, string[]>>;
  settings?: { activeRole?: ActiveUserRole };
}

export type DbErrorCode =
  | 'VALIDATION'
  | 'CONSTRAINT'
  | 'STALE'
  | 'TOO_LARGE'
  | 'NOT_READY'
  | 'IO'
  | 'UNTRUSTED'
  | 'INTERNAL'
  // Etapa 3 — autenticación y autorización
  | 'UNAUTHENTICATED'
  | 'AUTH_LOCKED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'FORBIDDEN'
  | 'AUTH_FAILED'
  | 'LOCKED_OUT'
  | 'RATE_LIMITED'
  | 'PASSWORD_POLICY'
  | 'CONFLICT'
  | 'NOT_FOUND';

export interface InvalidItem {
  collection: CollectionName | 'settings' | 'batch';
  id: string | null;
  issues: string[];
}

export interface DbError {
  code: DbErrorCode;
  message: string;
  invalid?: InvalidItem[];
  /** Milisegundos hasta poder reintentar (bloqueos y límites de intentos). */
  retryAfterMs?: number;
}

export type DbResult<T> = { ok: true; value: T } | { ok: false; error: DbError };

export interface BootstrapRequest {
  /** Valor crudo de localStorage[LEGACY_STORAGE_KEY], leído por el renderer ANTES del bootstrap. */
  legacyRaw: string | null;
}

export type BootstrapSource = 'database' | 'legacy-import' | 'demo-seed';

export interface LegacyImportSummary {
  status: 'imported' | 'already-imported' | 'skipped-db-initialized' | 'unreadable';
  importedCounts?: Partial<Record<CollectionName, number>>;
  rejectedCount?: number;
  /** Nombre del archivo de copia (sin ruta). */
  backupFile?: string;
}

/** Recuperación del diario de operaciones pendientes al iniciar (etapa 2). */
export interface JournalRecoveryInfo {
  applied: number;
  pending: number;
  rejected: number;
  /** El diario estaba dañado: se usó una versión anterior o no se pudo recuperar. */
  damaged: boolean;
  unrecoverable: boolean;
}

export interface BootstrapResponse {
  sessionId: string;
  source: BootstrapSource;
  snapshot: PersistedSnapshot;
  legacyImport?: LegacyImportSummary;
  recovery?: JournalRecoveryInfo;
  /** Datos aislados de prueba (habilita ganchos de prueba en el renderer; nunca en producción). */
  testMode?: boolean;
}

export interface ApplyResult {
  seq: number;
  /** Registros insertados, actualizados, borrados o reordenados. */
  written: number;
}

export interface DbStatusInfo {
  engine: 'better-sqlite3-multiple-ciphers';
  sqliteVersion: string;
  schemaVersion: number;
  mode: 'production' | 'development' | 'test';
  initializedFrom: string | null;
}

export interface FlushResult {
  ok: boolean;
  pending: number;
  message?: string;
}

/** API expuesta por el preload en window.punoDesktop.db */
export interface DesktopDbApi {
  bootstrap(request: BootstrapRequest): Promise<DbResult<BootstrapResponse>>;
  applyChanges(batch: ChangeBatch): Promise<DbResult<ApplyResult>>;
  /** Comando de dominio (etapa 2). */
  command(envelope: CommandEnvelope): Promise<DbResult<CommandResult>>;
  /** Solo registrar en el diario local (mientras las escrituras fallan). */
  journal(entry: JournalEntryInput): Promise<DbResult<{ journaled: true; pending: number }>>;
  resetDemo(): Promise<DbResult<PersistedSnapshot>>;
  validateRestore(partial: unknown): Promise<DbResult<{ valid: true }>>;
  status(): Promise<DbResult<DbStatusInfo>>;
  setFlushHandler(handler: (() => Promise<FlushResult>) | null): void;
}
