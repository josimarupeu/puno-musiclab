import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as seed from '../../frontend/data/JyhhSeedData.ts';
import { jyhhNormalizeSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { clone } from './helpers.ts';

function referenceLoadInitialState(parsed: any) {
  try {
    if (parsed) {
      const parsedMedia = (parsed.media ?? seed.JYHH_INITIAL_MEDIA).map((m: any) => ({
        ...m,
        category:
          m.category ??
          (m.type === 'Audio' ? 'Audios musicales' : m.type === 'Video' ? 'Videos educativos' : m.type === 'Partitura' ? 'Partituras' : m.type === 'Imagen' ? 'Fotografías' : 'Documentos PDF'),
        tags: m.tags ?? [m.instrument],
      }));
      const parsedCulture = parsed.culture && parsed.culture.length >= seed.JYHH_INITIAL_CULTURE.length ? parsed.culture : seed.JYHH_INITIAL_CULTURE;
      return {
        instruments: parsed.instruments ?? seed.JYHH_INITIAL_INSTRUMENTS,
        courses: parsed.courses ?? seed.JYHH_INITIAL_COURSES,
        lessons: parsed.lessons ?? seed.JYHH_INITIAL_LESSONS,
        students: parsed.students ?? seed.JYHH_INITIAL_STUDENTS,
        assessments: parsed.assessments ?? seed.JYHH_INITIAL_ASSESSMENTS,
        submissions: parsed.submissions ?? seed.JYHH_INITIAL_SUBMISSIONS,
        recordings: parsed.recordings ?? seed.JYHH_INITIAL_RECORDINGS,
        exercises: parsed.exercises ?? seed.JYHH_INITIAL_EXERCISES,
        media: parsedMedia,
        collections: parsed.collections ?? seed.JYHH_INITIAL_COLLECTIONS,
        culture: parsedCulture,
        repertoire: parsed.repertoire ?? seed.JYHH_INITIAL_REPERTOIRE,
        aiMaterials: parsed.aiMaterials ?? seed.JYHH_INITIAL_AI_MATERIALS,
        offlinePacks: parsed.offlinePacks ?? seed.JYHH_INITIAL_OFFLINE_PACKS,
        activities: parsed.activities ?? seed.JYHH_INITIAL_ACTIVITIES,
        notifications: parsed.notifications ?? seed.JYHH_INITIAL_NOTIFICATIONS,
        activeRole: parsed.activeRole ?? 'docente',
      };
    }
  } catch {
  }
  return jyhhNormalizeSnapshot(null);
}

test('normalizeSnapshot ≡ loadInitialState del store en casos representativos', () => {
  const full = jyhhNormalizeSnapshot(null);
  const mediaSinCategoria = clone(full.media).map((m) => {
    const { category: _c, tags: _t, ...rest } = m;
    return rest;
  });
  const cases: unknown[] = [
    null,
    {},
    clone(full),
    { instruments: [], activeRole: 'estudiante' },
    { media: mediaSinCategoria },
    { culture: full.culture.slice(0, 3) },
    { courses: clone(full.courses).slice(0, 2), notifications: [] },
  ];
  for (const c of cases) assert.deepEqual(jyhhNormalizeSnapshot(clone(c) as never), referenceLoadInitialState(clone(c)));
});
