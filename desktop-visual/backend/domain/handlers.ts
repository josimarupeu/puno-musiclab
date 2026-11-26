import type { HandlerRegistry } from './commandBus.ts';
import { addInstrument, setInstrumentArchived, updateInstrument } from './instruments.ts';
import { addStudent, updateStudent } from './students.ts';
import { saveCourse, saveLesson } from './courses.ts';
import { addAssessment, gradeSubmission } from './assessments.ts';
import { saveCulture } from './culture.ts';
import { addCollection, addMediaMany, deleteMedia, setMediaFavorite, updateMedia } from './media.ts';
import { addExercise, addRecording, sendRecording, setExerciseStatus } from './classroom.ts';
import {
  deleteAiMaterial,
  deleteAiMaterials,
  markNotificationsRead,
  restoreData,
  saveAiMaterial,
  setOfflinePackDownloaded,
  setRole,
} from './system.ts';

export const HANDLERS: HandlerRegistry = {
  'instruments.add': addInstrument,
  'instruments.update': updateInstrument,
  'instruments.setArchived': setInstrumentArchived,
  'students.add': addStudent,
  'students.update': updateStudent,
  'courses.save': saveCourse,
  'lessons.save': saveLesson,
  'assessments.add': addAssessment,
  'submissions.grade': gradeSubmission,
  'culture.save': saveCulture,
  'media.addMany': addMediaMany,
  'media.update': updateMedia,
  'media.delete': deleteMedia,
  'media.setFavorite': setMediaFavorite,
  'collections.add': addCollection,
  'recordings.add': addRecording,
  'recordings.send': sendRecording,
  'exercises.add': addExercise,
  'exercises.setStatus': setExerciseStatus,
  'aiMaterials.save': saveAiMaterial,
  'aiMaterials.delete': deleteAiMaterial,
  'aiMaterials.deleteMany': deleteAiMaterials,
  'offlinePacks.setDownloaded': setOfflinePackDownloaded,
  'notifications.markAllRead': markNotificationsRead,
  'settings.setRole': setRole,
  'data.restore': restoreData,
};
