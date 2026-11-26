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

export const LEGACY_STORAGE_KEY = 'puno_musiclab_state_v1';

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

export interface PersistedSnapshot extends CollectionsSnapshot {
  activeRole: ActiveUserRole;
}

export interface ChangeBatch {
  sessionId: string;
  seq: number;
  upserts: Partial<{ [K in CollectionName]: EntityMap[K][] }>;
  deletes: Partial<Record<CollectionName, string[]>>;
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
  retryAfterMs?: number;
}

export type DbResult<T> = { ok: true; value: T } | { ok: false; error: DbError };

export interface BootstrapRequest {
  legacyRaw: string | null;
}

export type BootstrapSource = 'database' | 'legacy-import' | 'demo-seed';

export interface LegacyImportSummary {
  status: 'imported' | 'already-imported' | 'skipped-db-initialized' | 'unreadable';
  importedCounts?: Partial<Record<CollectionName, number>>;
  rejectedCount?: number;
  backupFile?: string;
}

export interface JournalRecoveryInfo {
  applied: number;
  pending: number;
  rejected: number;
  damaged: boolean;
  unrecoverable: boolean;
}

export interface BootstrapResponse {
  sessionId: string;
  source: BootstrapSource;
  snapshot: PersistedSnapshot;
  legacyImport?: LegacyImportSummary;
  recovery?: JournalRecoveryInfo;
  testMode?: boolean;
}

export interface ApplyResult {
  seq: number;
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

export interface DesktopDbApi {
  bootstrap(request: BootstrapRequest): Promise<DbResult<BootstrapResponse>>;
  applyChanges(batch: ChangeBatch): Promise<DbResult<ApplyResult>>;
  command(envelope: CommandEnvelope): Promise<DbResult<CommandResult>>;
  journal(entry: JournalEntryInput): Promise<DbResult<{ journaled: true; pending: number }>>;
  resetDemo(): Promise<DbResult<PersistedSnapshot>>;
  validateRestore(partial: unknown): Promise<DbResult<{ valid: true }>>;
  status(): Promise<DbResult<DbStatusInfo>>;
  setFlushHandler(handler: (() => Promise<FlushResult>) | null): void;
}
