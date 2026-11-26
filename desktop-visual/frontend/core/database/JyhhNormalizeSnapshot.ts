import {
  JYHH_INITIAL_ACTIVITIES,
  JYHH_INITIAL_AI_MATERIALS,
  JYHH_INITIAL_ASSESSMENTS,
  JYHH_INITIAL_COLLECTIONS,
  JYHH_INITIAL_COURSES,
  JYHH_INITIAL_CULTURE,
  JYHH_INITIAL_EXERCISES,
  JYHH_INITIAL_INSTRUMENTS,
  JYHH_INITIAL_LESSONS,
  JYHH_INITIAL_MEDIA,
  JYHH_INITIAL_NOTIFICATIONS,
  JYHH_INITIAL_OFFLINE_PACKS,
  JYHH_INITIAL_RECORDINGS,
  JYHH_INITIAL_REPERTOIRE,
  JYHH_INITIAL_STUDENTS,
  JYHH_INITIAL_SUBMISSIONS,
} from '../../data/JyhhSeedData.ts';
import type { JyhhPersistedSnapshot } from '../../shared/JyhhIpc.ts';

export function jyhhInitialSnapshot(): JyhhPersistedSnapshot {
  return {
    instruments: JYHH_INITIAL_INSTRUMENTS,
    courses: JYHH_INITIAL_COURSES,
    lessons: JYHH_INITIAL_LESSONS,
    students: JYHH_INITIAL_STUDENTS,
    assessments: JYHH_INITIAL_ASSESSMENTS,
    submissions: JYHH_INITIAL_SUBMISSIONS,
    recordings: JYHH_INITIAL_RECORDINGS,
    exercises: JYHH_INITIAL_EXERCISES,
    media: JYHH_INITIAL_MEDIA,
    collections: JYHH_INITIAL_COLLECTIONS,
    culture: JYHH_INITIAL_CULTURE,
    repertoire: JYHH_INITIAL_REPERTOIRE,
    aiMaterials: JYHH_INITIAL_AI_MATERIALS,
    offlinePacks: JYHH_INITIAL_OFFLINE_PACKS,
    activities: JYHH_INITIAL_ACTIVITIES,
    notifications: JYHH_INITIAL_NOTIFICATIONS,
    activeRole: 'docente',
  };
}

export function jyhhNormalizeSnapshot(jyhhParsed: Partial<JyhhPersistedSnapshot> | null | undefined): JyhhPersistedSnapshot {
  if (!jyhhParsed) return jyhhInitialSnapshot();
  const jyhhParsedMedia = (jyhhParsed.media ?? JYHH_INITIAL_MEDIA).map((jyhhM) => ({
    ...jyhhM,
    category:
      jyhhM.category ??
      (jyhhM.type === 'Audio'
        ? 'Audios musicales'
        : jyhhM.type === 'Video'
        ? 'Videos educativos'
        : jyhhM.type === 'Partitura'
        ? 'Partituras'
        : jyhhM.type === 'Imagen'
        ? 'Fotografías'
        : 'Documentos PDF'),
    tags: jyhhM.tags ?? [jyhhM.instrument],
  }));
  const jyhhParsedCulture =
    jyhhParsed.culture && jyhhParsed.culture.length >= JYHH_INITIAL_CULTURE.length ? jyhhParsed.culture : JYHH_INITIAL_CULTURE;

  return {
    instruments: jyhhParsed.instruments ?? JYHH_INITIAL_INSTRUMENTS,
    courses: jyhhParsed.courses ?? JYHH_INITIAL_COURSES,
    lessons: jyhhParsed.lessons ?? JYHH_INITIAL_LESSONS,
    students: jyhhParsed.students ?? JYHH_INITIAL_STUDENTS,
    assessments: jyhhParsed.assessments ?? JYHH_INITIAL_ASSESSMENTS,
    submissions: jyhhParsed.submissions ?? JYHH_INITIAL_SUBMISSIONS,
    recordings: jyhhParsed.recordings ?? JYHH_INITIAL_RECORDINGS,
    exercises: jyhhParsed.exercises ?? JYHH_INITIAL_EXERCISES,
    media: jyhhParsedMedia,
    collections: jyhhParsed.collections ?? JYHH_INITIAL_COLLECTIONS,
    culture: jyhhParsedCulture,
    repertoire: jyhhParsed.repertoire ?? JYHH_INITIAL_REPERTOIRE,
    aiMaterials: jyhhParsed.aiMaterials ?? JYHH_INITIAL_AI_MATERIALS,
    offlinePacks: jyhhParsed.offlinePacks ?? JYHH_INITIAL_OFFLINE_PACKS,
    activities: jyhhParsed.activities ?? JYHH_INITIAL_ACTIVITIES,
    notifications: jyhhParsed.notifications ?? JYHH_INITIAL_NOTIFICATIONS,
    activeRole: jyhhParsed.activeRole ?? 'docente',
  };
}
