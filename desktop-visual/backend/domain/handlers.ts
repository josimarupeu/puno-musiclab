// Puno MusicLab · Autor: JYHH · 2026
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

/**
 * Registro de manejadores de comandos de dominio (las 26 operaciones con comando; resetDemoData se ejecuta
 * en el proceso principal por su canal propio desde la etapa 1, con copia previa y transacción).
 */
export const HANDLERS: HandlerRegistry = {
  // 2.2 — Instrumentos
  'instruments.add': addInstrument,
  'instruments.update': updateInstrument,
  'instruments.setArchived': setInstrumentArchived,
  // 2.3 — Estudiantes
  'students.add': addStudent,
  'students.update': updateStudent,
  // 2.4 — Cursos y lecciones
  'courses.save': saveCourse,
  'lessons.save': saveLesson,
  // 2.5 — Evaluaciones
  'assessments.add': addAssessment,
  'submissions.grade': gradeSubmission,
  // 2.6 — Cultura
  'culture.save': saveCulture,
  // 2.7 — Multimedia
  'media.addMany': addMediaMany,
  'media.update': updateMedia,
  'media.delete': deleteMedia,
  'media.setFavorite': setMediaFavorite,
  'collections.add': addCollection,
  // 2.8 — Aula
  'recordings.add': addRecording,
  'recordings.send': sendRecording,
  'exercises.add': addExercise,
  'exercises.setStatus': setExerciseStatus,
  // 2.9 — IA y sistema
  'aiMaterials.save': saveAiMaterial,
  'aiMaterials.delete': deleteAiMaterial,
  'aiMaterials.deleteMany': deleteAiMaterials,
  'offlinePacks.setDownloaded': setOfflinePackDownloaded,
  'notifications.markAllRead': markNotificationsRead,
  'settings.setRole': setRole,
  'data.restore': restoreData,
};
