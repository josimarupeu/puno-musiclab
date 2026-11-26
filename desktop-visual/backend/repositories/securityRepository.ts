// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Acceso a roles, permisos, usuarios, códigos de recuperación y límites de intentos.
// SQL fijo con parámetros; las credenciales nunca salen de este módulo hacia la interfaz.
import type { Db } from '../database/connection.ts';
import {
  ADMIN_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  ROLE_KEYS,
  ROLE_LABELS,
  type PermissionKey,
  type RoleKey,
} from '../../frontend/shared/permissions.ts';
import { newId } from '../system/installation.ts';

export interface UserRow {
  id: string;
  username: string;
  username_norm: string;
  display_name: string;
  role_id: string;
  role_key: RoleKey;
  status: 'activo' | 'desactivado';
  group_or_dept: string | null;
  email: string | null;
  student_id: string | null;
  password_hash: string;
  must_change_password: number;
  credential_version: number;
  authz_version: number;
  security_hold: string | null;
  last_login_at: string | null;
  password_changed_at: string | null;
  created_by: string | null;
  origin_device_id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export function normalizeUsername(u: string): string {
  return u.normalize('NFC').trim().toLowerCase();
}

export class SecurityRepository {
  constructor(
    private readonly db: Db,
    private readonly deviceId: () => string,
  ) {}

  // ------------------------------------------------------------------ roles y permisos
  /** Crea los 3 roles de sistema y sus permisos por defecto si faltan (idempotente). */
  ensureSystemRoles(now: string): void {
    const getRole = this.db.prepare('SELECT id FROM roles WHERE key = ?');
    const insRole = this.db.prepare(
      'INSERT INTO roles (id, key, name, is_system, origin_device_id, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)'
    );
    const insPerm = this.db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_key, granted, updated_at, updated_by, origin_device_id) VALUES (?, ?, ?, ?, NULL, ?)'
    );
    for (const key of ROLE_KEYS) {
      let row = getRole.get(key) as { id: string } | undefined;
      if (!row) {
        const id = newId();
        insRole.run(id, key, ROLE_LABELS[key], this.deviceId(), now, now);
        row = { id };
      }
      const defaults = new Set(DEFAULT_ROLE_PERMISSIONS[key]);
      for (const p of PERMISSION_KEYS) insPerm.run(row.id, p, defaults.has(p) ? 1 : 0, now, this.deviceId());
    }
  }

  roleId(key: RoleKey): string {
    const row = this.db.prepare('SELECT id FROM roles WHERE key = ?').get(key) as { id: string } | undefined;
    if (!row) throw new Error(`Rol inexistente: ${key}`);
    return row.id;
  }

  /** Permisos efectivos de un rol. El Administrador SIEMPRE tiene todos (inmutable). Los 🔒 solo el Administrador. */
  permissionsOf(role: RoleKey): Set<PermissionKey> {
    if (role === 'admin') return new Set(PERMISSION_KEYS);
    const rows = this.db
      .prepare('SELECT rp.permission_key AS k FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.key = ? AND rp.granted = 1')
      .all(role) as Array<{ k: string }>;
    const known = new Set<string>(PERMISSION_KEYS);
    return new Set(rows.map((r) => r.k).filter((k): k is PermissionKey => known.has(k) && !ADMIN_ONLY_PERMISSIONS.has(k as PermissionKey)));
  }

  matrix(): Record<RoleKey, Set<PermissionKey>> {
    return { admin: this.permissionsOf('admin'), docente: this.permissionsOf('docente'), estudiante: this.permissionsOf('estudiante') };
  }

  setPermission(role: RoleKey, permission: PermissionKey, granted: boolean, by: string, now: string): boolean {
    const id = this.roleId(role);
    const cur = this.db.prepare('SELECT granted FROM role_permissions WHERE role_id = ? AND permission_key = ?').get(id, permission) as
      | { granted: number }
      | undefined;
    if (cur && Boolean(cur.granted) === granted) return false;
    this.db
      .prepare(
        `INSERT INTO role_permissions (role_id, permission_key, granted, updated_at, updated_by, origin_device_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (role_id, permission_key) DO UPDATE SET granted = excluded.granted, updated_at = excluded.updated_at,
           updated_by = excluded.updated_by, origin_device_id = excluded.origin_device_id`
      )
      .run(id, permission, granted ? 1 : 0, now, by, this.deviceId());
    this.db.prepare('UPDATE roles SET version = version + 1, updated_at = ? WHERE id = ?').run(now, id);
    // Las sesiones de ese rol se actualizan en la siguiente petición
    this.db.prepare('UPDATE users SET authz_version = authz_version + 1, updated_at = ? WHERE role_id = ?').run(now, id);
    return true;
  }

  // ------------------------------------------------------------------ usuarios
  private readonly userSelect = `SELECT u.*, r.key AS role_key FROM users u JOIN roles r ON r.id = u.role_id`;

  countUsers(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM users WHERE deleted_at IS NULL').get() as { n: number }).n;
  }

  userById(id: string): UserRow | null {
    return (this.db.prepare(`${this.userSelect} WHERE u.id = ?`).get(id) as UserRow | undefined) ?? null;
  }

  userByUsername(username: string): UserRow | null {
    return (
      (this.db.prepare(`${this.userSelect} WHERE u.username_norm = ? AND u.deleted_at IS NULL`).get(normalizeUsername(username)) as UserRow | undefined) ??
      null
    );
  }

  listUsers(): Array<UserRow & { student_name: string | null; locked_until: string | null }> {
    return this.db
      .prepare(
        `${this.userSelect.replace('SELECT u.*, r.key AS role_key', 'SELECT u.*, r.key AS role_key, s.name AS student_name, t.locked_until AS locked_until')}
         LEFT JOIN students s ON s.id = u.student_id
         LEFT JOIN auth_throttle t ON t.scope = 'login:' || u.username_norm
         WHERE u.deleted_at IS NULL ORDER BY u.created_at`
      )
      .all() as Array<UserRow & { student_name: string | null; locked_until: string | null }>;
  }

  activeAdminCount(exceptUserId?: string): number {
    return (
      this.db
        .prepare(
          `SELECT count(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
           WHERE r.key = 'admin' AND u.status = 'activo' AND u.deleted_at IS NULL AND u.security_hold IS NULL AND u.id <> ?`
        )
        .get(exceptUserId ?? '') as { n: number }
    ).n;
  }

  insertUser(u: {
    id: string;
    username: string;
    displayName: string;
    role: RoleKey;
    groupOrDept: string | null;
    email: string | null;
    studentId: string | null;
    passwordHash: string;
    mustChangePassword: boolean;
    createdBy: string | null;
    now: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO users (id, username, username_norm, display_name, role_id, status, group_or_dept, email, student_id,
          password_hash, must_change_password, credential_version, authz_version, password_changed_at, created_by,
          origin_device_id, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'activo', ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        u.id, u.username.normalize('NFC').trim(), normalizeUsername(u.username), u.displayName.trim(), this.roleId(u.role),
        u.groupOrDept, u.email, u.studentId, u.passwordHash, u.mustChangePassword ? 1 : 0, u.now, u.createdBy, this.deviceId(), u.now, u.now
      );
  }

  updateProfile(id: string, p: { displayName: string; role: RoleKey; groupOrDept: string | null; email: string | null; studentId: string | null; username: string }, now: string): void {
    const cur = this.userById(id)!;
    const roleChanged = cur.role_key !== p.role;
    this.db
      .prepare(
        `UPDATE users SET username = ?, username_norm = ?, display_name = ?, role_id = ?, group_or_dept = ?, email = ?, student_id = ?,
          authz_version = authz_version + ?, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?`
      )
      .run(p.username.normalize('NFC').trim(), normalizeUsername(p.username), p.displayName.trim(), this.roleId(p.role), p.groupOrDept, p.email, p.studentId, roleChanged ? 1 : 0, now, this.deviceId(), id);
  }

  setStatus(id: string, status: 'activo' | 'desactivado', now: string): void {
    this.db
      .prepare('UPDATE users SET status = ?, credential_version = credential_version + 1, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?')
      .run(status, now, this.deviceId(), id);
  }

  /** Nueva contraseña: invalida TODAS las sesiones anteriores (credential_version) y libera retenciones. */
  setPassword(id: string, hash: string, mustChange: boolean, now: string): void {
    this.db
      .prepare(
        `UPDATE users SET password_hash = ?, must_change_password = ?, credential_version = credential_version + 1, security_hold = NULL,
          password_changed_at = ?, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?`
      )
      .run(hash, mustChange ? 1 : 0, now, now, this.deviceId(), id);
  }

  /** Recalcular el hash con parámetros nuevos NO invalida sesiones (misma contraseña). */
  rehash(id: string, hash: string, now: string): void {
    this.db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, now, id);
  }

  touchLogin(id: string, now: string): void {
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, id);
  }

  setHold(id: string, hold: string | null, now: string): void {
    this.db.prepare('UPDATE users SET security_hold = ?, credential_version = credential_version + 1, updated_at = ? WHERE id = ?').run(hold, now, id);
  }

  // ------------------------------------------------------------------ códigos de recuperación
  currentGeneration(userId: string): number {
    return (this.db.prepare('SELECT coalesce(max(generation), 0) AS g FROM recovery_codes WHERE user_id = ?').get(userId) as { g: number }).g;
  }

  /** Sustituye los códigos: los de generaciones anteriores quedan marcados como usados (inválidos). */
  replaceRecoveryCodes(userId: string, codes: Array<{ publicId: string; hash: string }>, now: string): number {
    const generation = this.currentGeneration(userId) + 1;
    this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, userId);
    const ins = this.db.prepare('INSERT INTO recovery_codes (id, user_id, public_id, generation, code_hash, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)');
    for (const c of codes) ins.run(newId(), userId, c.publicId, generation, c.hash, now);
    return generation;
  }

  recoveryCode(publicId: string): { id: string; user_id: string; code_hash: string; used_at: string | null; generation: number } | null {
    return (
      (this.db.prepare('SELECT id, user_id, code_hash, used_at, generation FROM recovery_codes WHERE public_id = ?').get(publicId) as
        | { id: string; user_id: string; code_hash: string; used_at: string | null; generation: number }
        | undefined) ?? null
    );
  }

  /** Consumo atómico: true solo si ESTA llamada marcó el código (una segunda simultánea falla). */
  consumeRecoveryCode(id: string, now: string): boolean {
    return this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').run(now, id).changes === 1;
  }

  remainingCodes(userId: string): number {
    return (this.db.prepare('SELECT count(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(userId) as { n: number }).n;
  }

  usedCodeIds(): string[] {
    return (this.db.prepare('SELECT id FROM recovery_codes WHERE used_at IS NOT NULL').all() as Array<{ id: string }>).map((r) => r.id);
  }

  markCodesUsed(ids: string[], now: string): void {
    const st = this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL');
    for (const id of ids) st.run(now, id);
  }

  invalidateGenerationsBelow(userId: string, generation: number, now: string): void {
    this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND generation < ? AND used_at IS NULL').run(now, userId, generation);
  }

  // ------------------------------------------------------------------ límites de intentos
  throttle(scope: string): { failures: number; lockouts: number; locked_until: string | null } {
    return (
      (this.db.prepare('SELECT failures, lockouts, locked_until FROM auth_throttle WHERE scope = ?').get(scope) as
        | { failures: number; lockouts: number; locked_until: string | null }
        | undefined) ?? { failures: 0, lockouts: 0, locked_until: null }
    );
  }

  putThrottle(scope: string, t: { failures: number; lockouts: number; locked_until: string | null }, now: string): void {
    this.db
      .prepare(
        `INSERT INTO auth_throttle (scope, failures, lockouts, locked_until, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (scope) DO UPDATE SET failures = excluded.failures, lockouts = excluded.lockouts,
           locked_until = excluded.locked_until, updated_at = excluded.updated_at`
      )
      .run(scope, t.failures, t.lockouts, t.locked_until, now);
  }

  clearThrottle(scope: string): void {
    this.db.prepare('DELETE FROM auth_throttle WHERE scope = ?').run(scope);
  }
}
