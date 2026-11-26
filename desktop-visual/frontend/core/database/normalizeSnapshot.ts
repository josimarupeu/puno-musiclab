// Puno MusicLab · Autor: JYHH · 2026
// Normalización del estado persistido, extraída SIN CAMBIOS de loadInitialState()
// (useMusicLabStore.tsx). La usan el store y la importación del localStorage anterior,
// para que SQLite reciba exactamente los datos que la interfaz mostraba.
import {
  INITIAL_ACTIVITIES,
  INITIAL_AI_MATERIALS,
  INITIAL_ASSESSMENTS,
  INITIAL_COLLECTIONS,
  INITIAL_COURSES,
  INITIAL_CULTURE,
  INITIAL_EXERCISES,
  INITIAL_INSTRUMENTS,
  INITIAL_LESSONS,
  INITIAL_MEDIA,
  INITIAL_NOTIFICATIONS,
  INITIAL_OFFLINE_PACKS,
  INITIAL_RECORDINGS,
  INITIAL_REPERTOIRE,
  INITIAL_STUDENTS,
  INITIAL_SUBMISSIONS,
} from '../../data/seedData.ts';
import type { PersistedSnapshot } from '../../shared/ipc.ts';

export function initialSnapshot(): PersistedSnapshot {
  return {
    instruments: INITIAL_INSTRUMENTS,
    courses: INITIAL_COURSES,
    lessons: INITIAL_LESSONS,
    students: INITIAL_STUDENTS,
    assessments: INITIAL_ASSESSMENTS,
    submissions: INITIAL_SUBMISSIONS,
    recordings: INITIAL_RECORDINGS,
    exercises: INITIAL_EXERCISES,
    media: INITIAL_MEDIA,
    collections: INITIAL_COLLECTIONS,
    culture: INITIAL_CULTURE,
    repertoire: INITIAL_REPERTOIRE,
    aiMaterials: INITIAL_AI_MATERIALS,
    offlinePacks: INITIAL_OFFLINE_PACKS,
    activities: INITIAL_ACTIVITIES,
    notifications: INITIAL_NOTIFICATIONS,
    activeRole: 'docente',
  };
}

export function normalizeSnapshot(parsed: Partial<PersistedSnapshot> | null | undefined): PersistedSnapshot {
  if (!parsed) return initialSnapshot();
  const parsedMedia = (parsed.media ?? INITIAL_MEDIA).map((m) => ({
    ...m,
    category:
      m.category ??
      (m.type === 'Audio'
        ? 'Audios musicales'
        : m.type === 'Video'
        ? 'Videos educativos'
        : m.type === 'Partitura'
        ? 'Partituras'
        : m.type === 'Imagen'
        ? 'Fotografías'
        : 'Documentos PDF'),
    tags: m.tags ?? [m.instrument],
  }));
  const parsedCulture =
    parsed.culture && parsed.culture.length >= INITIAL_CULTURE.length ? parsed.culture : INITIAL_CULTURE;

  return {
    instruments: parsed.instruments ?? INITIAL_INSTRUMENTS,
    courses: parsed.courses ?? INITIAL_COURSES,
    lessons: parsed.lessons ?? INITIAL_LESSONS,
    students: parsed.students ?? INITIAL_STUDENTS,
    assessments: parsed.assessments ?? INITIAL_ASSESSMENTS,
    submissions: parsed.submissions ?? INITIAL_SUBMISSIONS,
    recordings: parsed.recordings ?? INITIAL_RECORDINGS,
    exercises: parsed.exercises ?? INITIAL_EXERCISES,
    media: parsedMedia,
    collections: parsed.collections ?? INITIAL_COLLECTIONS,
    culture: parsedCulture,
    repertoire: parsed.repertoire ?? INITIAL_REPERTOIRE,
    aiMaterials: parsed.aiMaterials ?? INITIAL_AI_MATERIALS,
    offlinePacks: parsed.offlinePacks ?? INITIAL_OFFLINE_PACKS,
    activities: parsed.activities ?? INITIAL_ACTIVITIES,
    notifications: parsed.notifications ?? INITIAL_NOTIFICATIONS,
    activeRole: parsed.activeRole ?? 'docente',
  };
}
