// Puno MusicLab · Autor: JYHH · 2026
// Mapa FIJO entidad ↔ tabla. Los nombres de tablas y columnas del SQL salen solo de aquí,
// nunca de datos recibidos por IPC.
import type { CollectionName } from '../../frontend/shared/ipc.ts';

export type FieldKind = 'text' | 'number' | 'bool' | 'json';

export interface FieldDef {
  /** Clave en el objeto JS; admite una ruta con punto (p. ej. 'rubric.afinacion'). */
  key: string;
  column: string;
  kind: FieldKind;
  required: boolean;
}

export interface EntityDefinition {
  collection: CollectionName;
  table: string;
  fields: FieldDef[];
}

const t = (key: string, column: string, required = true): FieldDef => ({ key, column, kind: 'text', required });
const n = (key: string, column: string, required = true): FieldDef => ({ key, column, kind: 'number', required });
const b = (key: string, column: string, required = true): FieldDef => ({ key, column, kind: 'bool', required });
const j = (key: string, column: string, required = true): FieldDef => ({ key, column, kind: 'json', required });

export const DEFINITIONS: Record<CollectionName, EntityDefinition> = {
  instruments: {
    collection: 'instruments',
    table: 'instruments',
    fields: [
      t('id', 'id'), t('code', 'code'), t('name', 'name'), t('family', 'family'), t('region', 'region'),
      t('category', 'category'), t('tuning', 'tuning'), t('material', 'material'), t('partsSummary', 'parts_summary'),
      n('availableCount', 'available_count'), t('image', 'image', false), b('archived', 'archived', false),
      t('history', 'history'), j('parts', 'parts_json'), j('techniques', 'techniques_json'), t('care', 'care'),
      t('timbre', 'timbre'),
    ],
  },
  courses: {
    collection: 'courses',
    table: 'courses',
    fields: [
      t('id', 'id'), t('code', 'code'), t('title', 'title'), t('instrument', 'instrument'), t('level', 'level'),
      t('teacher', 'teacher'), t('duration', 'duration'), t('description', 'description'),
      j('objectives', 'objectives_json'), n('studentsCount', 'students_count'), n('progress', 'progress'),
      t('status', 'status'), t('image', 'image', false),
    ],
  },
  lessons: {
    collection: 'lessons',
    table: 'lessons',
    fields: [
      t('id', 'id'), t('courseId', 'course_id'), t('moduleTitle', 'module_title'), t('title', 'title'),
      t('description', 'description'), t('educationalText', 'educational_text'), n('durationMin', 'duration_min'),
      b('completed', 'completed', false), j('exercises', 'exercises_json'), j('resources', 'resources_json'),
      t('linkedEvaluation', 'linked_evaluation'),
    ],
  },
  students: {
    collection: 'students',
    table: 'students',
    fields: [
      t('id', 'id'), t('code', 'code'), t('name', 'name'), t('instrument', 'instrument'),
      t('secondaryInstrument', 'secondary_instrument', false), t('course', 'course'), t('group', 'group_name'),
      t('level', 'level'), t('status', 'status'), t('email', 'email'), t('phone', 'phone'), n('age', 'age'),
      t('dni', 'dni'), t('address', 'address'), n('attendancePct', 'attendance_pct'),
      t('attendanceSummary', 'attendance_summary'), t('observations', 'observations'), t('image', 'image', false),
    ],
  },
  assessments: {
    collection: 'assessments',
    table: 'assessments',
    fields: [
      t('id', 'id'), t('title', 'title'), t('course', 'course'), t('instrument', 'instrument'), t('type', 'type'),
      t('dueDate', 'due_date'), n('pendingCount', 'pending_count'), n('totalCount', 'total_count'),
      t('status', 'status'), n('maxScore', 'max_score'), t('objectives', 'objectives', false),
      t('instructions', 'instructions', false), j('questions', 'questions_json', false), j('criteria', 'criteria_json', false),
    ],
  },
  submissions: {
    collection: 'submissions',
    table: 'submissions',
    fields: [
      t('id', 'id'), t('assessmentId', 'assessment_id'), t('assessmentTitle', 'assessment_title'),
      t('studentId', 'student_id'), t('studentName', 'student_name'), t('instrument', 'instrument'),
      t('submittedAt', 'submitted_at'), t('duration', 'duration'), t('trackId', 'track_id'), t('status', 'status'),
      n('rubric.afinacion', 'rubric_afinacion'), n('rubric.ritmo', 'rubric_ritmo'),
      n('rubric.tecnica', 'rubric_tecnica'), n('rubric.expresion', 'rubric_expresion'), t('feedback', 'feedback'),
    ],
  },
  recordings: {
    collection: 'recordings',
    table: 'recordings',
    fields: [
      t('id', 'id'), t('title', 'title'), t('status', 'status'), t('duration', 'duration'),
      t('createdAt', 'created_label'), t('audioUrl', 'audio_url', false),
    ],
  },
  exercises: {
    collection: 'exercises',
    table: 'exercises',
    fields: [
      t('id', 'id'), t('instrument', 'instrument'), t('level', 'level'), t('status', 'status'), t('title', 'title'),
      t('description', 'description'), t('material', 'material'), t('targetTab', 'target_tab'),
    ],
  },
  collections: {
    collection: 'collections',
    table: 'collections',
    fields: [
      t('id', 'id'), t('title', 'title'), t('description', 'description'), n('fileCount', 'file_count'),
      b('featured', 'featured', false), t('categoryFilter', 'category_filter', false),
    ],
  },
  media: {
    collection: 'media',
    table: 'media',
    fields: [
      t('id', 'id'), t('title', 'title'), t('type', 'type'), t('category', 'category', false),
      t('instrument', 'instrument'), t('course', 'course'), t('lesson', 'lesson', false),
      t('durationOrSize', 'duration_or_size'), t('dateLabel', 'date_label', false), b('offlineReady', 'offline_ready'),
      b('favorite', 'favorite', false), j('tags', 'tags_json', false), t('description', 'description', false),
      t('teacherNotes', 'teacher_notes', false), t('localPath', 'local_path', false), t('trackId', 'track_id', false),
      t('collectionId', 'collection_id', false),
    ],
  },
  culture: {
    collection: 'culture',
    table: 'culture',
    fields: [
      t('id', 'id'), t('code', 'code', false), t('title', 'title'), t('region', 'region', false),
      t('province', 'province'), t('district', 'district', false), t('category', 'category'),
      t('level', 'level', false), t('status', 'status', false), t('summary', 'summary'), t('details', 'details'),
      t('musicalTraits', 'musical_traits', false), t('sources', 'sources', false),
      j('instrumentsUsed', 'instruments_used_json'), t('timbre', 'timbre'), t('image', 'image', false),
      t('linkedCourse', 'linked_course', false), t('linkedLesson', 'linked_lesson', false),
    ],
  },
  repertoire: {
    collection: 'repertoire',
    table: 'repertoire',
    fields: [
      t('id', 'id'), t('tradition', 'tradition'), t('level', 'level'), t('title', 'title'),
      t('description', 'description'), j('formats', 'formats_json'), t('credit', 'credit'),
      t('targetTab', 'target_tab'), t('trackId', 'track_id', false),
    ],
  },
  aiMaterials: {
    collection: 'aiMaterials',
    table: 'ai_materials',
    fields: [
      t('id', 'id'), t('kind', 'kind'), t('title', 'title'), t('instrument', 'instrument'), t('level', 'level'),
      t('summary', 'summary'), t('createdAt', 'created_label'), t('teacherStatus', 'teacher_status', false),
      j('sections', 'sections_json', false),
    ],
  },
  offlinePacks: {
    collection: 'offlinePacks',
    table: 'offline_packs',
    fields: [
      t('id', 'id'), t('title', 'title'), t('description', 'description'), n('sizeMb', 'size_mb'),
      n('lessonsCount', 'lessons_count'), b('downloaded', 'downloaded'), t('lastSynced', 'last_synced'),
    ],
  },
  activities: {
    collection: 'activities',
    table: 'activities',
    fields: [t('id', 'id'), t('title', 'title'), t('subtitle', 'subtitle'), t('timeAgo', 'time_ago'), t('icon', 'icon')],
  },
  notifications: {
    collection: 'notifications',
    table: 'notifications',
    fields: [
      t('id', 'id'), t('title', 'title'), t('detail', 'detail'), t('timeAgo', 'time_ago'), b('unread', 'unread'),
      t('route', 'route'),
    ],
  },
};

/** Claves de primer nivel conocidas (para separar los campos adicionales). */
export function topLevelKeys(def: EntityDefinition): Set<string> {
  return new Set(def.fields.map((f) => f.key.split('.')[0]));
}

function getPath(obj: Record<string, unknown>, keyPath: string): unknown {
  let cur: unknown = obj;
  for (const part of keyPath.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function setPath(obj: Record<string, unknown>, keyPath: string, value: unknown): void {
  const parts = keyPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]];
    if (next === undefined || next === null || typeof next !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

export type SqlValue = string | number | null;

/** Objeto JS (ya validado) → valores de columnas. Campos no previstos → extra_json. */
export function toRow(def: EntityDefinition, entity: Record<string, unknown>): { values: Record<string, SqlValue>; extra: string | null } {
  const values: Record<string, SqlValue> = {};
  for (const f of def.fields) {
    const v = getPath(entity, f.key);
    if (v === undefined || v === null) {
      if (f.required) throw new Error(`Falta el campo obligatorio ${def.collection}.${f.key}`);
      values[f.column] = null;
      continue;
    }
    switch (f.kind) {
      case 'text':
        values[f.column] = String(v);
        break;
      case 'number':
        values[f.column] = Number(v);
        break;
      case 'bool':
        values[f.column] = v ? 1 : 0;
        break;
      case 'json':
        values[f.column] = JSON.stringify(v);
        break;
    }
  }
  const known = topLevelKeys(def);
  const extraEntries = Object.entries(entity).filter(([k, v]) => !known.has(k) && v !== undefined);
  const extra = extraEntries.length ? JSON.stringify(Object.fromEntries(extraEntries)) : null;
  return { values, extra };
}

/** Fila → objeto JS con la misma forma que en la interfaz (los opcionales NULL quedan ausentes). */
export function fromRow<T>(def: EntityDefinition, row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  if (typeof row.extra_json === 'string') Object.assign(out, JSON.parse(row.extra_json) as Record<string, unknown>);
  for (const f of def.fields) {
    const v = row[f.column];
    if (v === null || v === undefined) continue;
    switch (f.kind) {
      case 'text':
        setPath(out, f.key, String(v));
        break;
      case 'number':
        setPath(out, f.key, Number(v));
        break;
      case 'bool':
        setPath(out, f.key, Number(v) === 1);
        break;
      case 'json':
        setPath(out, f.key, JSON.parse(String(v)));
        break;
    }
  }
  return out as T;
}
