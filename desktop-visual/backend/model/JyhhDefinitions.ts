import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';

export type JyhhFieldKind = 'text' | 'number' | 'bool' | 'json';

export interface JyhhFieldDef {
  key: string;
  column: string;
  kind: JyhhFieldKind;
  required: boolean;
}

export interface JyhhEntityDefinition {
  collection: JyhhCollectionName;
  table: string;
  fields: JyhhFieldDef[];
}

const jyhhT = (jyhhKey: string, jyhhColumn: string, jyhhRequired = true): JyhhFieldDef => ({ key: jyhhKey, column: jyhhColumn, kind: 'text', required: jyhhRequired });
const jyhhN = (jyhhKey: string, jyhhColumn: string, jyhhRequired = true): JyhhFieldDef => ({ key: jyhhKey, column: jyhhColumn, kind: 'number', required: jyhhRequired });
const jyhhB = (jyhhKey: string, jyhhColumn: string, jyhhRequired = true): JyhhFieldDef => ({ key: jyhhKey, column: jyhhColumn, kind: 'bool', required: jyhhRequired });
const jyhhJ = (jyhhKey: string, jyhhColumn: string, jyhhRequired = true): JyhhFieldDef => ({ key: jyhhKey, column: jyhhColumn, kind: 'json', required: jyhhRequired });

export const JYHH_DEFINITIONS: Record<JyhhCollectionName, JyhhEntityDefinition> = {
  instruments: {
    collection: 'instruments',
    table: 'instruments',
    fields: [
      jyhhT('id', 'id'), jyhhT('code', 'code'), jyhhT('name', 'name'), jyhhT('family', 'family'), jyhhT('region', 'region'),
      jyhhT('category', 'category'), jyhhT('tuning', 'tuning'), jyhhT('material', 'material'), jyhhT('partsSummary', 'parts_summary'),
      jyhhN('availableCount', 'available_count'), jyhhT('image', 'image', false), jyhhB('archived', 'archived', false),
      jyhhT('history', 'history'), jyhhJ('parts', 'parts_json'), jyhhJ('techniques', 'techniques_json'), jyhhT('care', 'care'),
      jyhhT('timbre', 'timbre'),
    ],
  },
  courses: {
    collection: 'courses',
    table: 'courses',
    fields: [
      jyhhT('id', 'id'), jyhhT('code', 'code'), jyhhT('title', 'title'), jyhhT('instrument', 'instrument'), jyhhT('level', 'level'),
      jyhhT('teacher', 'teacher'), jyhhT('duration', 'duration'), jyhhT('description', 'description'),
      jyhhJ('objectives', 'objectives_json'), jyhhN('studentsCount', 'students_count'), jyhhN('progress', 'progress'),
      jyhhT('status', 'status'), jyhhT('image', 'image', false),
    ],
  },
  lessons: {
    collection: 'lessons',
    table: 'lessons',
    fields: [
      jyhhT('id', 'id'), jyhhT('courseId', 'course_id'), jyhhT('moduleTitle', 'module_title'), jyhhT('title', 'title'),
      jyhhT('description', 'description'), jyhhT('educationalText', 'educational_text'), jyhhN('durationMin', 'duration_min'),
      jyhhB('completed', 'completed', false), jyhhJ('exercises', 'exercises_json'), jyhhJ('resources', 'resources_json'),
      jyhhT('linkedEvaluation', 'linked_evaluation'),
    ],
  },
  students: {
    collection: 'students',
    table: 'students',
    fields: [
      jyhhT('id', 'id'), jyhhT('code', 'code'), jyhhT('name', 'name'), jyhhT('instrument', 'instrument'),
      jyhhT('secondaryInstrument', 'secondary_instrument', false), jyhhT('course', 'course'), jyhhT('group', 'group_name'),
      jyhhT('level', 'level'), jyhhT('status', 'status'), jyhhT('email', 'email'), jyhhT('phone', 'phone'), jyhhN('age', 'age'),
      jyhhT('dni', 'dni'), jyhhT('address', 'address'), jyhhN('attendancePct', 'attendance_pct'),
      jyhhT('attendanceSummary', 'attendance_summary'), jyhhT('observations', 'observations'), jyhhT('image', 'image', false),
    ],
  },
  assessments: {
    collection: 'assessments',
    table: 'assessments',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('course', 'course'), jyhhT('instrument', 'instrument'), jyhhT('type', 'type'),
      jyhhT('dueDate', 'due_date'), jyhhN('pendingCount', 'pending_count'), jyhhN('totalCount', 'total_count'),
      jyhhT('status', 'status'), jyhhN('maxScore', 'max_score'), jyhhT('objectives', 'objectives', false),
      jyhhT('instructions', 'instructions', false), jyhhJ('questions', 'questions_json', false), jyhhJ('criteria', 'criteria_json', false),
    ],
  },
  submissions: {
    collection: 'submissions',
    table: 'submissions',
    fields: [
      jyhhT('id', 'id'), jyhhT('assessmentId', 'assessment_id'), jyhhT('assessmentTitle', 'assessment_title'),
      jyhhT('studentId', 'student_id'), jyhhT('studentName', 'student_name'), jyhhT('instrument', 'instrument'),
      jyhhT('submittedAt', 'submitted_at'), jyhhT('duration', 'duration'), jyhhT('trackId', 'track_id'), jyhhT('status', 'status'),
      jyhhN('rubric.afinacion', 'rubric_afinacion'), jyhhN('rubric.ritmo', 'rubric_ritmo'),
      jyhhN('rubric.tecnica', 'rubric_tecnica'), jyhhN('rubric.expresion', 'rubric_expresion'), jyhhT('feedback', 'feedback'),
    ],
  },
  recordings: {
    collection: 'recordings',
    table: 'recordings',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('status', 'status'), jyhhT('duration', 'duration'),
      jyhhT('createdAt', 'created_label'), jyhhT('audioUrl', 'audio_url', false),
    ],
  },
  exercises: {
    collection: 'exercises',
    table: 'exercises',
    fields: [
      jyhhT('id', 'id'), jyhhT('instrument', 'instrument'), jyhhT('level', 'level'), jyhhT('status', 'status'), jyhhT('title', 'title'),
      jyhhT('description', 'description'), jyhhT('material', 'material'), jyhhT('targetTab', 'target_tab'),
    ],
  },
  collections: {
    collection: 'collections',
    table: 'collections',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('description', 'description'), jyhhN('fileCount', 'file_count'),
      jyhhB('featured', 'featured', false), jyhhT('categoryFilter', 'category_filter', false),
    ],
  },
  media: {
    collection: 'media',
    table: 'media',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('type', 'type'), jyhhT('category', 'category', false),
      jyhhT('instrument', 'instrument'), jyhhT('course', 'course'), jyhhT('lesson', 'lesson', false),
      jyhhT('durationOrSize', 'duration_or_size'), jyhhT('dateLabel', 'date_label', false), jyhhB('offlineReady', 'offline_ready'),
      jyhhB('favorite', 'favorite', false), jyhhJ('tags', 'tags_json', false), jyhhT('description', 'description', false),
      jyhhT('teacherNotes', 'teacher_notes', false), jyhhT('localPath', 'local_path', false), jyhhT('trackId', 'track_id', false),
      jyhhT('collectionId', 'collection_id', false),
    ],
  },
  culture: {
    collection: 'culture',
    table: 'culture',
    fields: [
      jyhhT('id', 'id'), jyhhT('code', 'code', false), jyhhT('title', 'title'), jyhhT('region', 'region', false),
      jyhhT('province', 'province'), jyhhT('district', 'district', false), jyhhT('category', 'category'),
      jyhhT('level', 'level', false), jyhhT('status', 'status', false), jyhhT('summary', 'summary'), jyhhT('details', 'details'),
      jyhhT('musicalTraits', 'musical_traits', false), jyhhT('sources', 'sources', false),
      jyhhJ('instrumentsUsed', 'instruments_used_json'), jyhhT('timbre', 'timbre'), jyhhT('image', 'image', false),
      jyhhT('linkedCourse', 'linked_course', false), jyhhT('linkedLesson', 'linked_lesson', false),
    ],
  },
  repertoire: {
    collection: 'repertoire',
    table: 'repertoire',
    fields: [
      jyhhT('id', 'id'), jyhhT('tradition', 'tradition'), jyhhT('level', 'level'), jyhhT('title', 'title'),
      jyhhT('description', 'description'), jyhhJ('formats', 'formats_json'), jyhhT('credit', 'credit'),
      jyhhT('targetTab', 'target_tab'), jyhhT('trackId', 'track_id', false),
    ],
  },
  aiMaterials: {
    collection: 'aiMaterials',
    table: 'ai_materials',
    fields: [
      jyhhT('id', 'id'), jyhhT('kind', 'kind'), jyhhT('title', 'title'), jyhhT('instrument', 'instrument'), jyhhT('level', 'level'),
      jyhhT('summary', 'summary'), jyhhT('createdAt', 'created_label'), jyhhT('teacherStatus', 'teacher_status', false),
      jyhhJ('sections', 'sections_json', false),
    ],
  },
  offlinePacks: {
    collection: 'offlinePacks',
    table: 'offline_packs',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('description', 'description'), jyhhN('sizeMb', 'size_mb'),
      jyhhN('lessonsCount', 'lessons_count'), jyhhB('downloaded', 'downloaded'), jyhhT('lastSynced', 'last_synced'),
    ],
  },
  activities: {
    collection: 'activities',
    table: 'activities',
    fields: [jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('subtitle', 'subtitle'), jyhhT('timeAgo', 'time_ago'), jyhhT('icon', 'icon')],
  },
  notifications: {
    collection: 'notifications',
    table: 'notifications',
    fields: [
      jyhhT('id', 'id'), jyhhT('title', 'title'), jyhhT('detail', 'detail'), jyhhT('timeAgo', 'time_ago'), jyhhB('unread', 'unread'),
      jyhhT('route', 'route'),
    ],
  },
};

export function jyhhTopLevelKeys(jyhhDef: JyhhEntityDefinition): Set<string> {
  return new Set(jyhhDef.fields.map((jyhhF) => jyhhF.key.split('.')[0]));
}

function jyhhGetPath(jyhhObj: Record<string, unknown>, jyhhKeyPath: string): unknown {
  let jyhhCur: unknown = jyhhObj;
  for (const jyhhPart of jyhhKeyPath.split('.')) {
    if (jyhhCur === null || jyhhCur === undefined || typeof jyhhCur !== 'object') return undefined;
    jyhhCur = (jyhhCur as Record<string, unknown>)[jyhhPart];
  }
  return jyhhCur;
}

function jyhhSetPath(jyhhObj: Record<string, unknown>, jyhhKeyPath: string, jyhhValue: unknown): void {
  const jyhhParts = jyhhKeyPath.split('.');
  let jyhhCur = jyhhObj;
  for (let jyhhI = 0; jyhhI < jyhhParts.length - 1; jyhhI++) {
    const jyhhNext = jyhhCur[jyhhParts[jyhhI]];
    if (jyhhNext === undefined || jyhhNext === null || typeof jyhhNext !== 'object') jyhhCur[jyhhParts[jyhhI]] = {};
    jyhhCur = jyhhCur[jyhhParts[jyhhI]] as Record<string, unknown>;
  }
  jyhhCur[jyhhParts[jyhhParts.length - 1]] = jyhhValue;
}

export type JyhhSqlValue = string | number | null;

export function jyhhToRow(jyhhDef: JyhhEntityDefinition, jyhhEntity: Record<string, unknown>): { values: Record<string, JyhhSqlValue>; extra: string | null } {
  const jyhhValues: Record<string, JyhhSqlValue> = {};
  for (const jyhhF of jyhhDef.fields) {
    const jyhhV = jyhhGetPath(jyhhEntity, jyhhF.key);
    if (jyhhV === undefined || jyhhV === null) {
      if (jyhhF.required) throw new Error(`Falta el campo obligatorio ${jyhhDef.collection}.${jyhhF.key}`);
      jyhhValues[jyhhF.column] = null;
      continue;
    }
    switch (jyhhF.kind) {
      case 'text':
        jyhhValues[jyhhF.column] = String(jyhhV);
        break;
      case 'number':
        jyhhValues[jyhhF.column] = Number(jyhhV);
        break;
      case 'bool':
        jyhhValues[jyhhF.column] = jyhhV ? 1 : 0;
        break;
      case 'json':
        jyhhValues[jyhhF.column] = JSON.stringify(jyhhV);
        break;
    }
  }
  const jyhhKnown = jyhhTopLevelKeys(jyhhDef);
  const jyhhExtraEntries = Object.entries(jyhhEntity).filter(([jyhhK, jyhhV]) => !jyhhKnown.has(jyhhK) && jyhhV !== undefined);
  const jyhhExtra = jyhhExtraEntries.length ? JSON.stringify(Object.fromEntries(jyhhExtraEntries)) : null;
  return { values: jyhhValues, extra: jyhhExtra };
}

export function jyhhFromRow<T>(jyhhDef: JyhhEntityDefinition, jyhhRow: Record<string, unknown>): T {
  const jyhhOut: Record<string, unknown> = {};
  if (typeof jyhhRow.extra_json === 'string') Object.assign(jyhhOut, JSON.parse(jyhhRow.extra_json) as Record<string, unknown>);
  for (const jyhhF of jyhhDef.fields) {
    const jyhhV = jyhhRow[jyhhF.column];
    if (jyhhV === null || jyhhV === undefined) continue;
    switch (jyhhF.kind) {
      case 'text':
        jyhhSetPath(jyhhOut, jyhhF.key, String(jyhhV));
        break;
      case 'number':
        jyhhSetPath(jyhhOut, jyhhF.key, Number(jyhhV));
        break;
      case 'bool':
        jyhhSetPath(jyhhOut, jyhhF.key, Number(jyhhV) === 1);
        break;
      case 'json':
        jyhhSetPath(jyhhOut, jyhhF.key, JSON.parse(String(jyhhV)));
        break;
    }
  }
  return jyhhOut as T;
}
