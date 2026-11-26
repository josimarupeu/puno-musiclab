-- Puno MusicLab · Autor: JYHH · 2026
-- Puno MusicLab Desktop — Esquema base SQLite local (Modo sin Internet)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS instruments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  family TEXT NOT NULL CHECK (family IN ('Viento', 'Percusión', 'Cuerda')),
  region TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Tradicional', 'Académico')),
  tuning TEXT NOT NULL,
  material TEXT NOT NULL,
  available_count INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  timbre TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  instrument TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('Básico', 'Intermedio', 'Avanzado')),
  teacher TEXT NOT NULL,
  duration TEXT NOT NULL,
  students_count INTEGER NOT NULL DEFAULT 0,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('Activo', 'Borrador', 'Finalizado')),
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  module_title TEXT NOT NULL,
  title TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 15,
  completed INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  instrument TEXT NOT NULL,
  course TEXT NOT NULL,
  group_name TEXT NOT NULL,
  level TEXT NOT NULL,
  status TEXT NOT NULL,
  attendance_pct INTEGER NOT NULL DEFAULT 100,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  course TEXT NOT NULL,
  instrument TEXT NOT NULL,
  type TEXT NOT NULL,
  due_date TEXT NOT NULL,
  pending_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  max_score INTEGER NOT NULL DEFAULT 20,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_resources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  instrument TEXT NOT NULL,
  course TEXT NOT NULL,
  offline_ready INTEGER NOT NULL DEFAULT 1,
  favorite INTEGER NOT NULL DEFAULT 0,
  local_path TEXT,
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cultural_entries (
  id TEXT PRIMARY KEY,
  code TEXT,
  title TEXT NOT NULL,
  province TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Publicado',
  payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offline_packs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  size_mb INTEGER NOT NULL,
  lessons_count INTEGER NOT NULL,
  downloaded INTEGER NOT NULL DEFAULT 0,
  last_synced TEXT NOT NULL
);
