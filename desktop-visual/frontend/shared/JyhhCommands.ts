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
  JyhhPracticeSubmission,
  JyhhRecordingTake,
  JyhhStudent,
} from '../types/JyhhMusiclab';
import type { JyhhCollectionName, JyhhEntityMap } from './JyhhIpc';

export interface JyhhCommandMap {
  'instruments.add': { instrument: JyhhInstrument; activityId: string };
  'instruments.update': { instrument: JyhhInstrument };
  'instruments.setArchived': { id: string; archived: boolean };

  'students.add': { student: JyhhStudent; activityId: string };
  'students.update': { student: JyhhStudent };

  'courses.save': { course: JyhhCourse; isNew: boolean; activityId: string | null };
  'lessons.save': { lesson: JyhhLessonItem };

  'assessments.add': { assessment: JyhhAssessment; activityId: string };
  'submissions.grade': { submissionId: string; rubric: JyhhPracticeSubmission['rubric']; feedback: string; activityId: string };

  'culture.save': { entry: JyhhCulturalEntry; isNew: boolean; activityId: string | null };

  'media.addMany': { items: JyhhMediaResource[]; activityId: string };
  'media.update': { item: JyhhMediaResource };
  'media.delete': { id: string };
  'media.setFavorite': { id: string; favorite: boolean };
  'collections.add': { collection: JyhhMediaCollection };

  'recordings.add': { recording: JyhhRecordingTake; activityId: string | null };
  'recordings.send': { id: string; activityId: string };
  'exercises.add': { exercise: JyhhExerciseItem; activityId: string };
  'exercises.setStatus': { id: string; status: JyhhExerciseItem['status'] };

  'aiMaterials.save': { material: JyhhAiSavedMaterial };
  'aiMaterials.delete': { id: string };
  'aiMaterials.deleteMany': { ids: string[] };
  'offlinePacks.setDownloaded': { id: string; downloaded: boolean; lastSynced: string };
  'notifications.markAllRead': { ids: string[] };
  'settings.setRole': { role: JyhhActiveUserRole };
  'data.restore': { snapshot: JyhhRestoreSnapshot; activityId: string };
}

export interface JyhhRestoreSnapshot {
  courses?: JyhhCourse[];
  lessons?: JyhhLessonItem[];
  students?: JyhhStudent[];
  assessments?: JyhhAssessment[];
  culture?: JyhhCulturalEntry[];
  media?: JyhhMediaResource[];
}

export type JyhhCommandType = keyof JyhhCommandMap;

export type JyhhDomainCommand = { [K in JyhhCommandType]: { type: K; payload: JyhhCommandMap[K] } }[JyhhCommandType];

export interface JyhhCommandEnvelope {
  sessionId: string;
  seq: number;
  commandId: string;
  command: JyhhDomainCommand;
}

export interface JyhhCommandResult {
  commandId: string;
  seq: number;
  upserts: Partial<{ [K in JyhhCollectionName]: JyhhEntityMap[K][] }>;
  deletes: Partial<Record<JyhhCollectionName, string[]>>;
  order: Partial<Record<JyhhCollectionName, string[]>>;
  settings?: { activeRole?: JyhhActiveUserRole };
  replayed: boolean;
  notices: string[];
}

export const JYHH_STORE_OPERATIONS = [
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

export type JyhhStoreOperation = (typeof JYHH_STORE_OPERATIONS)[number];

export const JYHH_OPERATION_COVERAGE: Record<JyhhStoreOperation, { command: string; stage: string; migrated: boolean }> = {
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

export type JyhhActivityTemplate = Omit<JyhhActivityItem, 'id'>;
