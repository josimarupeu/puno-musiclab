import type {
  JyhhActiveUserRole,
  JyhhActivityItem,
  JyhhAiSavedMaterial,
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
} from '../types/JyhhMusiclab';
import type { JyhhCommandEnvelope, JyhhCommandResult, JyhhDomainCommand } from './JyhhCommands';

export type JyhhJournalEntryInput =
  | { kind: 'command'; sessionId: string; commandId: string; command: JyhhDomainCommand }
  | { kind: 'batch'; batch: JyhhChangeBatch };

export const JYHH_LEGACY_STORAGE_KEY = 'puno_musiclab_state_v1';

export const JYHH_COLLECTIONS = [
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

export type JyhhCollectionName = (typeof JYHH_COLLECTIONS)[number];

export interface JyhhEntityMap {
  instruments: JyhhInstrument;
  courses: JyhhCourse;
  lessons: JyhhLessonItem;
  students: JyhhStudent;
  assessments: JyhhAssessment;
  submissions: JyhhPracticeSubmission;
  recordings: JyhhRecordingTake;
  exercises: JyhhExerciseItem;
  collections: JyhhMediaCollection;
  media: JyhhMediaResource;
  culture: JyhhCulturalEntry;
  repertoire: JyhhRepertoirePiece;
  aiMaterials: JyhhAiSavedMaterial;
  offlinePacks: JyhhOfflinePack;
  activities: JyhhActivityItem;
  notifications: JyhhNotificationItem;
}

export type JyhhCollectionsSnapshot = { [K in JyhhCollectionName]: JyhhEntityMap[K][] };

export interface JyhhPersistedSnapshot extends JyhhCollectionsSnapshot {
  activeRole: JyhhActiveUserRole;
}

export interface JyhhChangeBatch {
  sessionId: string;
  seq: number;
  upserts: Partial<{ [K in JyhhCollectionName]: JyhhEntityMap[K][] }>;
  deletes: Partial<Record<JyhhCollectionName, string[]>>;
  order: Partial<Record<JyhhCollectionName, string[]>>;
  settings?: { activeRole?: JyhhActiveUserRole };
}

export type JyhhDbErrorCode =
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

export interface JyhhInvalidItem {
  collection: JyhhCollectionName | 'settings' | 'batch';
  id: string | null;
  issues: string[];
}

export interface JyhhDbError {
  code: JyhhDbErrorCode;
  message: string;
  invalid?: JyhhInvalidItem[];
  retryAfterMs?: number;
}

export type JyhhDbResult<T> = { ok: true; value: T } | { ok: false; error: JyhhDbError };

export interface JyhhBootstrapRequest {
  legacyRaw: string | null;
}

export type JyhhBootstrapSource = 'database' | 'legacy-import' | 'demo-seed';

export interface JyhhLegacyImportSummary {
  status: 'imported' | 'already-imported' | 'skipped-db-initialized' | 'unreadable';
  importedCounts?: Partial<Record<JyhhCollectionName, number>>;
  rejectedCount?: number;
  backupFile?: string;
}

export interface JyhhJournalRecoveryInfo {
  applied: number;
  pending: number;
  rejected: number;
  damaged: boolean;
  unrecoverable: boolean;
}

export interface JyhhBootstrapResponse {
  sessionId: string;
  source: JyhhBootstrapSource;
  snapshot: JyhhPersistedSnapshot;
  legacyImport?: JyhhLegacyImportSummary;
  recovery?: JyhhJournalRecoveryInfo;
  testMode?: boolean;
}

export interface JyhhApplyResult {
  seq: number;
  written: number;
}

export interface JyhhDbStatusInfo {
  engine: 'better-sqlite3-multiple-ciphers';
  sqliteVersion: string;
  schemaVersion: number;
  mode: 'production' | 'development' | 'test';
  initializedFrom: string | null;
}

export interface JyhhFlushResult {
  ok: boolean;
  pending: number;
  message?: string;
}

export interface JyhhDesktopDbApi {
  bootstrap(request: JyhhBootstrapRequest): Promise<JyhhDbResult<JyhhBootstrapResponse>>;
  applyChanges(batch: JyhhChangeBatch): Promise<JyhhDbResult<JyhhApplyResult>>;
  command(envelope: JyhhCommandEnvelope): Promise<JyhhDbResult<JyhhCommandResult>>;
  journal(entry: JyhhJournalEntryInput): Promise<JyhhDbResult<{ journaled: true; pending: number }>>;
  resetDemo(): Promise<JyhhDbResult<JyhhPersistedSnapshot>>;
  validateRestore(partial: unknown): Promise<JyhhDbResult<{ valid: true }>>;
  status(): Promise<JyhhDbResult<JyhhDbStatusInfo>>;
  setFlushHandler(handler: (() => Promise<JyhhFlushResult>) | null): void;
}
