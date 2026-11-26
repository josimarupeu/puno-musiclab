// Puno MusicLab · Autor: JYHH · 2026
import type { Migration } from '../migrator.ts';

// ⚠️ Migración inmutable: una vez aplicada en alguna base, NO se modifica (el checksum lo detecta).
//
// Etapa 3 — Usuarios, roles, permisos y auditoría (autorizada). SOLO AÑADE:
// - tablas nuevas (roles, role_permissions, users, recovery_codes, auth_throttle, audit_log);
// - la columna opcional recordings.owner_user_id (las grabaciones anteriores quedan sin dueño).
// Ninguna tabla existente se modifica ni se borra; los datos de las etapas 0–2 quedan intactos.
// Se ejecuta en UNA transacción (migrator.ts) con copia previa y checksum.
//
// Preparada para sincronización futura: ids UUIDv7 (texto), origin_device_id y version en cada registro,
// auditoría ordenable por (device_id, device_seq). Sin enteros autoincrementales como identidad.

const sql = `
-- ===================================================================== roles
CREATE TABLE roles (
  id               TEXT PRIMARY KEY NOT NULL,
  key              TEXT NOT NULL UNIQUE CHECK (key IN ('admin', 'docente', 'estudiante')),
  name             TEXT NOT NULL,
  is_system        INTEGER NOT NULL CHECK (is_system IN (0, 1)),
  origin_device_id TEXT NOT NULL,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id          TEXT NOT NULL REFERENCES roles (id),
  permission_key   TEXT NOT NULL,
  granted          INTEGER NOT NULL CHECK (granted IN (0, 1)),
  updated_at       TEXT NOT NULL,
  updated_by       TEXT,
  origin_device_id TEXT NOT NULL,
  PRIMARY KEY (role_id, permission_key)
);

-- ===================================================================== usuarios
CREATE TABLE users (
  id                   TEXT PRIMARY KEY NOT NULL,
  username             TEXT NOT NULL,
  username_norm        TEXT NOT NULL,
  display_name         TEXT NOT NULL,
  role_id              TEXT NOT NULL REFERENCES roles (id),
  status               TEXT NOT NULL CHECK (status IN ('activo', 'desactivado')),
  group_or_dept        TEXT,
  email                TEXT,
  student_id           TEXT REFERENCES students (id),
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL CHECK (must_change_password IN (0, 1)),
  credential_version   INTEGER NOT NULL DEFAULT 1,
  authz_version        INTEGER NOT NULL DEFAULT 1,
  security_hold        TEXT,
  last_login_at        TEXT,
  password_changed_at  TEXT,
  created_by           TEXT,
  origin_device_id     TEXT NOT NULL,
  version              INTEGER NOT NULL DEFAULT 1,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  deleted_at           TEXT
);
CREATE UNIQUE INDEX ux_users_username ON users (username_norm) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_users_student ON users (student_id) WHERE student_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_users_role ON users (role_id);

CREATE TABLE recovery_codes (
  id          TEXT PRIMARY KEY NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id),
  public_id   TEXT NOT NULL UNIQUE,
  generation  INTEGER NOT NULL,
  code_hash   TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX ix_recovery_codes_user ON recovery_codes (user_id);

-- Límite de intentos (inicio de sesión por usuario y recuperación global): sobrevive a reinicios
CREATE TABLE auth_throttle (
  scope        TEXT PRIMARY KEY NOT NULL,
  failures     INTEGER NOT NULL,
  lockouts     INTEGER NOT NULL,
  locked_until TEXT,
  updated_at   TEXT NOT NULL
);

-- ===================================================================== auditoría
CREATE TABLE audit_log (
  id             TEXT PRIMARY KEY NOT NULL,
  device_id      TEXT NOT NULL,
  device_seq     INTEGER NOT NULL,
  occurred_at    TEXT NOT NULL,
  actor_user_id  TEXT,
  actor_username TEXT,
  session_id     TEXT,
  action         TEXT NOT NULL,
  target_type    TEXT,
  target_id      TEXT,
  outcome        TEXT NOT NULL CHECK (outcome IN ('ok', 'denied', 'error', 'cancelled')),
  details_json   TEXT CHECK (details_json IS NULL OR json_valid(details_json)),
  prev_hash      TEXT NOT NULL,
  hash           TEXT NOT NULL UNIQUE,
  UNIQUE (device_id, device_seq)
);
CREATE INDEX ix_audit_time ON audit_log (occurred_at);
CREATE INDEX ix_audit_actor ON audit_log (actor_user_id);
CREATE INDEX ix_audit_action ON audit_log (action);

-- Solo se añade: ninguna fila de auditoría se puede modificar ni borrar desde SQL normal
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo inserción'); END;

-- ===================================================================== propiedad de grabaciones
ALTER TABLE recordings ADD COLUMN owner_user_id TEXT REFERENCES users (id);
CREATE INDEX ix_recordings_owner ON recordings (owner_user_id);
`;

export const migration0002: Migration = {
  version: 2,
  name: 'usuarios_roles_auditoria',
  sql,
};
