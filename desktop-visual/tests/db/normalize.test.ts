// Puno MusicLab · Autor: JYHH · 2026
// normalizeSnapshot (usada por la importación) debe comportarse EXACTAMENTE como loadInitialState() del store.
// Aquí se copia literalmente el algoritmo original del store como referencia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as seed from '../../frontend/data/seedData.ts';
import { normalizeSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import { clone } from './helpers.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function referenceLoadInitialState(parsed: any) {
  try {
    if (parsed) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parsedMedia = (parsed.media ?? seed.INITIAL_MEDIA).map((m: any) => ({
        ...m,
        category:
          m.category ??
          (m.type === 'Audio' ? 'Audios musicales' : m.type === 'Video' ? 'Videos educativos' : m.type === 'Partitura' ? 'Partituras' : m.type === 'Imagen' ? 'Fotografías' : 'Documentos PDF'),
        tags: m.tags ?? [m.instrument],
      }));
      const parsedCulture = parsed.culture && parsed.culture.length >= seed.INITIAL_CULTURE.length ? parsed.culture : seed.INITIAL_CULTURE;
      return {
        instruments: parsed.instruments ?? seed.INITIAL_INSTRUMENTS,
        courses: parsed.courses ?? seed.INITIAL_COURSES,
        lessons: parsed.lessons ?? seed.INITIAL_LESSONS,
        students: parsed.students ?? seed.INITIAL_STUDENTS,
        assessments: parsed.assessments ?? seed.INITIAL_ASSESSMENTS,
        submissions: parsed.submissions ?? seed.INITIAL_SUBMISSIONS,
        recordings: parsed.recordings ?? seed.INITIAL_RECORDINGS,
        exercises: parsed.exercises ?? seed.INITIAL_EXERCISES,
        media: parsedMedia,
        collections: parsed.collections ?? seed.INITIAL_COLLECTIONS,
        culture: parsedCulture,
        repertoire: parsed.repertoire ?? seed.INITIAL_REPERTOIRE,
        aiMaterials: parsed.aiMaterials ?? seed.INITIAL_AI_MATERIALS,
        offlinePacks: parsed.offlinePacks ?? seed.INITIAL_OFFLINE_PACKS,
        activities: parsed.activities ?? seed.INITIAL_ACTIVITIES,
        notifications: parsed.notifications ?? seed.INITIAL_NOTIFICATIONS,
        activeRole: parsed.activeRole ?? 'docente',
      };
    }
  } catch {
    /* defaults */
  }
  return normalizeSnapshot(null);
}

test('normalizeSnapshot ≡ loadInitialState del store en casos representativos', () => {
  const full = normalizeSnapshot(null);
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
  for (const c of cases) assert.deepEqual(normalizeSnapshot(clone(c) as never), referenceLoadInitialState(clone(c)));
});
