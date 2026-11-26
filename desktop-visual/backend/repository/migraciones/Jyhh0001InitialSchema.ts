import type { JyhhMigration } from '../JyhhMigrator.ts';

const JYHH_COMMON = `
  extra_json  TEXT CHECK (extra_json IS NULL OR json_valid(extra_json)),
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT`;

const jyhhBool = (jyhhCol: string, jyhhNullable = false) =>
  jyhhNullable
    ? `${jyhhCol} INTEGER CHECK (${jyhhCol} IS NULL OR ${jyhhCol} IN (0, 1))`
    : `${jyhhCol} INTEGER NOT NULL CHECK (${jyhhCol} IN (0, 1))`;

const jyhhJson = (jyhhCol: string, jyhhNullable = false) =>
  jyhhNullable
    ? `${jyhhCol} TEXT CHECK (${jyhhCol} IS NULL OR json_valid(${jyhhCol}))`
    : `${jyhhCol} TEXT NOT NULL CHECK (json_valid(${jyhhCol}))`;

const jyhhSql = `
-- ===================================================================== sistema
CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    TEXT NOT NULL,
  applied_at  TEXT NOT NULL,
  duration_ms INTEGER NOT NULL
);

CREATE TABLE app_metadata (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at TEXT NOT NULL
);

CREATE TABLE legacy_imports (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  source               TEXT NOT NULL,
  origin               TEXT,
  snapshot_sha256      TEXT NOT NULL,
  snapshot_bytes       INTEGER NOT NULL,
  status               TEXT NOT NULL CHECK (status IN ('imported', 'failed')),
  backup_file          TEXT,
  imported_counts_json TEXT CHECK (imported_counts_json IS NULL OR json_valid(imported_counts_json)),
  rejected_json        TEXT CHECK (rejected_json IS NULL OR json_valid(rejected_json)),
  error                TEXT,
  started_at           TEXT NOT NULL,
  finished_at          TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_legacy_imports_sha_imported ON legacy_imports (snapshot_sha256) WHERE status = 'imported';

-- ===================================================================== datos
CREATE TABLE instruments (
  id              TEXT PRIMARY KEY NOT NULL,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  family          TEXT NOT NULL,
  region          TEXT NOT NULL,
  category        TEXT NOT NULL,
  tuning          TEXT NOT NULL,
  material        TEXT NOT NULL,
  parts_summary   TEXT NOT NULL,
  available_count REAL NOT NULL,
  image           TEXT,
  ${jyhhBool('archived', true)},
  history         TEXT NOT NULL,
  ${jyhhJson('parts_json')},
  ${jyhhJson('techniques_json')},
  care            TEXT NOT NULL,
  timbre          TEXT NOT NULL,${JYHH_COMMON}
);
CREATE UNIQUE INDEX ux_instruments_code ON instruments (code) WHERE deleted_at IS NULL;

CREATE TABLE courses (
  id             TEXT PRIMARY KEY NOT NULL,
  code           TEXT NOT NULL,
  title          TEXT NOT NULL,
  instrument     TEXT NOT NULL,
  level          TEXT NOT NULL,
  teacher        TEXT NOT NULL,
  duration       TEXT NOT NULL,
  description    TEXT NOT NULL,
  ${jyhhJson('objectives_json')},
  students_count REAL NOT NULL,
  progress       REAL NOT NULL,
  status         TEXT NOT NULL,
  image          TEXT,${JYHH_COMMON}
);
CREATE UNIQUE INDEX ux_courses_code ON courses (code) WHERE deleted_at IS NULL;

CREATE TABLE lessons (
  id                TEXT PRIMARY KEY NOT NULL,
  course_id         TEXT NOT NULL REFERENCES courses (id),
  module_title      TEXT NOT NULL,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL,
  educational_text  TEXT NOT NULL,
  duration_min      REAL NOT NULL,
  ${jyhhBool('completed', true)},
  ${jyhhJson('exercises_json')},
  ${jyhhJson('resources_json')},
  linked_evaluation TEXT NOT NULL,${JYHH_COMMON}
);
CREATE INDEX ix_lessons_course ON lessons (course_id);

CREATE TABLE students (
  id                   TEXT PRIMARY KEY NOT NULL,
  code                 TEXT NOT NULL,
  name                 TEXT NOT NULL,
  instrument           TEXT NOT NULL,
  secondary_instrument TEXT,
  course               TEXT NOT NULL,
  group_name           TEXT NOT NULL,
  level                TEXT NOT NULL,
  status               TEXT NOT NULL,
  email                TEXT NOT NULL,
  phone                TEXT NOT NULL,
  age                  REAL NOT NULL,
  dni                  TEXT NOT NULL,
  address              TEXT NOT NULL,
  attendance_pct       REAL NOT NULL,
  attendance_summary   TEXT NOT NULL,
  observations         TEXT NOT NULL,
  image                TEXT,${JYHH_COMMON}
);
CREATE UNIQUE INDEX ux_students_code ON students (code) WHERE deleted_at IS NULL;
CREATE INDEX ix_students_dni ON students (dni);

CREATE TABLE assessments (
  id            TEXT PRIMARY KEY NOT NULL,
  title         TEXT NOT NULL,
  course        TEXT NOT NULL,
  instrument    TEXT NOT NULL,
  type          TEXT NOT NULL,
  due_date      TEXT NOT NULL,
  pending_count REAL NOT NULL,
  total_count   REAL NOT NULL,
  status        TEXT NOT NULL,
  max_score     REAL NOT NULL,
  objectives    TEXT,
  instructions  TEXT,
  ${jyhhJson('questions_json', true)},
  ${jyhhJson('criteria_json', true)},${JYHH_COMMON}
);

CREATE TABLE submissions (
  id                TEXT PRIMARY KEY NOT NULL,
  assessment_id     TEXT NOT NULL REFERENCES assessments (id),
  assessment_title  TEXT NOT NULL,
  student_id        TEXT NOT NULL REFERENCES students (id),
  student_name      TEXT NOT NULL,
  instrument        TEXT NOT NULL,
  submitted_at      TEXT NOT NULL,
  duration          TEXT NOT NULL,
  track_id          TEXT NOT NULL,
  status            TEXT NOT NULL,
  rubric_afinacion  REAL NOT NULL,
  rubric_ritmo      REAL NOT NULL,
  rubric_tecnica    REAL NOT NULL,
  rubric_expresion  REAL NOT NULL,
  feedback          TEXT NOT NULL,${JYHH_COMMON}
);
CREATE INDEX ix_submissions_assessment ON submissions (assessment_id);
CREATE INDEX ix_submissions_student ON submissions (student_id);

CREATE TABLE recordings (
  id            TEXT PRIMARY KEY NOT NULL,
  title         TEXT NOT NULL,
  status        TEXT NOT NULL,
  duration      TEXT NOT NULL,
  created_label TEXT NOT NULL,
  -- URL blob: de la sesión en que se grabó; NO es un archivo persistente (etapa 4).
  audio_url     TEXT,${JYHH_COMMON}
);

CREATE TABLE exercises (
  id          TEXT PRIMARY KEY NOT NULL,
  instrument  TEXT NOT NULL,
  level       TEXT NOT NULL,
  status      TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  material    TEXT NOT NULL,
  target_tab  TEXT NOT NULL,${JYHH_COMMON}
);

CREATE TABLE collections (
  id              TEXT PRIMARY KEY NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  file_count      REAL NOT NULL,
  ${jyhhBool('featured', true)},
  category_filter TEXT,${JYHH_COMMON}
);

CREATE TABLE media (
  id               TEXT PRIMARY KEY NOT NULL,
  title            TEXT NOT NULL,
  type             TEXT NOT NULL,
  category         TEXT,
  instrument       TEXT NOT NULL,
  course           TEXT NOT NULL,
  lesson           TEXT,
  duration_or_size TEXT NOT NULL,
  date_label       TEXT,
  ${jyhhBool('offline_ready')},
  ${jyhhBool('favorite', true)},
  ${jyhhJson('tags_json', true)},
  description      TEXT,
  teacher_notes    TEXT,
  -- Ruta simulada mostrada en la interfaz; el archivo NO se copia todavía (etapa 4).
  local_path       TEXT,
  track_id         TEXT,
  collection_id    TEXT REFERENCES collections (id),${JYHH_COMMON}
);
CREATE INDEX ix_media_collection ON media (collection_id);

CREATE TABLE culture (
  id             TEXT PRIMARY KEY NOT NULL,
  code           TEXT,
  title          TEXT NOT NULL,
  region         TEXT,
  province       TEXT NOT NULL,
  district       TEXT,
  category       TEXT NOT NULL,
  level          TEXT,
  status         TEXT,
  summary        TEXT NOT NULL,
  details        TEXT NOT NULL,
  musical_traits TEXT,
  sources        TEXT,
  ${jyhhJson('instruments_used_json')},
  timbre         TEXT NOT NULL,
  image          TEXT,
  linked_course  TEXT,
  linked_lesson  TEXT,${JYHH_COMMON}
);
CREATE UNIQUE INDEX ux_culture_code ON culture (code) WHERE code IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE repertoire (
  id          TEXT PRIMARY KEY NOT NULL,
  tradition   TEXT NOT NULL,
  level       TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  ${jyhhJson('formats_json')},
  credit      TEXT NOT NULL,
  target_tab  TEXT NOT NULL,
  track_id    TEXT,${JYHH_COMMON}
);

CREATE TABLE ai_materials (
  id             TEXT PRIMARY KEY NOT NULL,
  kind           TEXT NOT NULL,
  title          TEXT NOT NULL,
  instrument     TEXT NOT NULL,
  level          TEXT NOT NULL,
  summary        TEXT NOT NULL,
  created_label  TEXT NOT NULL,
  teacher_status TEXT,
  ${jyhhJson('sections_json', true)},${JYHH_COMMON}
);

CREATE TABLE offline_packs (
  id            TEXT PRIMARY KEY NOT NULL,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL,
  size_mb       REAL NOT NULL,
  lessons_count REAL NOT NULL,
  ${jyhhBool('downloaded')},
  last_synced   TEXT NOT NULL,${JYHH_COMMON}
);

CREATE TABLE activities (
  id       TEXT PRIMARY KEY NOT NULL,
  title    TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  time_ago TEXT NOT NULL,
  icon     TEXT NOT NULL,${JYHH_COMMON}
);

CREATE TABLE notifications (
  id       TEXT PRIMARY KEY NOT NULL,
  title    TEXT NOT NULL,
  detail   TEXT NOT NULL,
  time_ago TEXT NOT NULL,
  ${jyhhBool('unread')},
  route    TEXT NOT NULL,${JYHH_COMMON}
);
`;

const JYHH_DATA_TABLES = [
  'instruments', 'courses', 'lessons', 'students', 'assessments', 'submissions', 'recordings', 'exercises',
  'collections', 'media', 'culture', 'repertoire', 'ai_materials', 'offline_packs', 'activities', 'notifications',
];
const jyhhOrderIndexes = JYHH_DATA_TABLES.map((jyhhT) => `CREATE INDEX ix_${jyhhT}_order ON ${jyhhT} (deleted_at, position);`).join('\n');

export const jyhhMigration0001: JyhhMigration = {
  version: 1,
  name: 'esquema_inicial',
  sql: `${jyhhSql}\n${jyhhOrderIndexes}\n`,
};
