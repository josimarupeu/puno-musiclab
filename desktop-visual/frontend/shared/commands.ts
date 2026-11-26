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

export interface CommandMap {
  'instruments.add': { instrument: Instrument; activityId: string };
  'instruments.update': { instrument: Instrument };
  'instruments.setArchived': { id: string; archived: boolean };

  'students.add': { student: Student; activityId: string };
  'students.update': { student: Student };

  'courses.save': { course: Course; isNew: boolean; activityId: string | null };
  'lessons.save': { lesson: LessonItem };

  'assessments.add': { assessment: Assessment; activityId: string };
  'submissions.grade': { submissionId: string; rubric: PracticeSubmission['rubric']; feedback: string; activityId: string };

  'culture.save': { entry: CulturalEntry; isNew: boolean; activityId: string | null };

  'media.addMany': { items: MediaResource[]; activityId: string };
  'media.update': { item: MediaResource };
  'media.delete': { id: string };
  'media.setFavorite': { id: string; favorite: boolean };
  'collections.add': { collection: MediaCollection };

  'recordings.add': { recording: RecordingTake; activityId: string | null };
  'recordings.send': { id: string; activityId: string };
  'exercises.add': { exercise: ExerciseItem; activityId: string };
  'exercises.setStatus': { id: string; status: ExerciseItem['status'] };

  'aiMaterials.save': { material: AiSavedMaterial };
  'aiMaterials.delete': { id: string };
  'aiMaterials.deleteMany': { ids: string[] };
  'offlinePacks.setDownloaded': { id: string; downloaded: boolean; lastSynced: string };
  'notifications.markAllRead': { ids: string[] };
  'settings.setRole': { role: ActiveUserRole };
  'data.restore': { snapshot: RestoreSnapshot; activityId: string };
}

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
  seq: number;
  commandId: string;
  command: DomainCommand;
}

export interface CommandResult {
  commandId: string;
  seq: number;
  upserts: Partial<{ [K in CollectionName]: EntityMap[K][] }>;
  deletes: Partial<Record<CollectionName, string[]>>;
  order: Partial<Record<CollectionName, string[]>>;
  settings?: { activeRole?: ActiveUserRole };
  replayed: boolean;
  notices: string[];
}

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
