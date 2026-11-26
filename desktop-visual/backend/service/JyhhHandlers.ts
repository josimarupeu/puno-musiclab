import type { JyhhHandlerRegistry } from './JyhhCommandBus.ts';
import { jyhhAddInstrument, jyhhSetInstrumentArchived, jyhhUpdateInstrument } from './JyhhInstruments.ts';
import { jyhhAddStudent, jyhhUpdateStudent } from './JyhhStudents.ts';
import { jyhhSaveCourse, jyhhSaveLesson } from './JyhhCourses.ts';
import { jyhhAddAssessment, jyhhGradeSubmission } from './JyhhAssessments.ts';
import { jyhhSaveCulture } from './JyhhCulture.ts';
import { jyhhAddCollection, jyhhAddMediaMany, jyhhDeleteMedia, jyhhSetMediaFavorite, jyhhUpdateMedia } from './JyhhMedia.ts';
import { jyhhAddExercise, jyhhAddRecording, jyhhSendRecording, jyhhSetExerciseStatus } from './JyhhClassroom.ts';
import {
  jyhhDeleteAiMaterial,
  jyhhDeleteAiMaterials,
  jyhhMarkNotificationsRead,
  jyhhRestoreData,
  jyhhSaveAiMaterial,
  jyhhSetOfflinePackDownloaded,
  jyhhSetRole,
} from './JyhhSystem.ts';

export const JYHH_HANDLERS: JyhhHandlerRegistry = {
  'instruments.add': jyhhAddInstrument,
  'instruments.update': jyhhUpdateInstrument,
  'instruments.setArchived': jyhhSetInstrumentArchived,
  'students.add': jyhhAddStudent,
  'students.update': jyhhUpdateStudent,
  'courses.save': jyhhSaveCourse,
  'lessons.save': jyhhSaveLesson,
  'assessments.add': jyhhAddAssessment,
  'submissions.grade': jyhhGradeSubmission,
  'culture.save': jyhhSaveCulture,
  'media.addMany': jyhhAddMediaMany,
  'media.update': jyhhUpdateMedia,
  'media.delete': jyhhDeleteMedia,
  'media.setFavorite': jyhhSetMediaFavorite,
  'collections.add': jyhhAddCollection,
  'recordings.add': jyhhAddRecording,
  'recordings.send': jyhhSendRecording,
  'exercises.add': jyhhAddExercise,
  'exercises.setStatus': jyhhSetExerciseStatus,
  'aiMaterials.save': jyhhSaveAiMaterial,
  'aiMaterials.delete': jyhhDeleteAiMaterial,
  'aiMaterials.deleteMany': jyhhDeleteAiMaterials,
  'offlinePacks.setDownloaded': jyhhSetOfflinePackDownloaded,
  'notifications.markAllRead': jyhhMarkNotificationsRead,
  'settings.setRole': jyhhSetRole,
  'data.restore': jyhhRestoreData,
};
