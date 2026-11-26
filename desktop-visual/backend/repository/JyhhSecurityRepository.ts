import type { JyhhDb } from './JyhhConnection.ts';
import {
  JYHH_ADMIN_ONLY_PERMISSIONS,
  JYHH_DEFAULT_ROLE_PERMISSIONS,
  JYHH_PERMISSION_KEYS,
  JYHH_ROLE_KEYS,
  JYHH_ROLE_LABELS,
  type JyhhPermissionKey,
  type JyhhRoleKey,
} from '../../frontend/shared/JyhhPermissions.ts';
import { jyhhNewId } from '../config/JyhhInstallation.ts';

export interface JyhhUserRow {
  id: string;
  username: string;
  username_norm: string;
  display_name: string;
  role_id: string;
  role_key: JyhhRoleKey;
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

export function jyhhNormalizeUsername(jyhhU: string): string {
  return jyhhU.normalize('NFC').trim().toLowerCase();
}

export class JyhhSecurityRepository {
  constructor(
    private readonly db: JyhhDb,
    private readonly deviceId: () => string,
  ) {}

  ensureSystemRoles(jyhhNow: string): void {
    const jyhhGetRole = this.db.prepare('SELECT id FROM roles WHERE key = ?');
    const jyhhInsRole = this.db.prepare(
      'INSERT INTO roles (id, key, name, is_system, origin_device_id, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)'
    );
    const jyhhInsPerm = this.db.prepare(
      'INSERT OR IGNORE INTO role_permissions (role_id, permission_key, granted, updated_at, updated_by, origin_device_id) VALUES (?, ?, ?, ?, NULL, ?)'
    );
    for (const jyhhKey of JYHH_ROLE_KEYS) {
      let jyhhRow = jyhhGetRole.get(jyhhKey) as { id: string } | undefined;
      if (!jyhhRow) {
        const jyhhId = jyhhNewId();
        jyhhInsRole.run(jyhhId, jyhhKey, JYHH_ROLE_LABELS[jyhhKey], this.deviceId(), jyhhNow, jyhhNow);
        jyhhRow = { id: jyhhId };
      }
      const jyhhDefaults = new Set(JYHH_DEFAULT_ROLE_PERMISSIONS[jyhhKey]);
      for (const jyhhP of JYHH_PERMISSION_KEYS) jyhhInsPerm.run(jyhhRow.id, jyhhP, jyhhDefaults.has(jyhhP) ? 1 : 0, jyhhNow, this.deviceId());
    }
  }

  roleId(jyhhKey: JyhhRoleKey): string {
    const jyhhRow = this.db.prepare('SELECT id FROM roles WHERE key = ?').get(jyhhKey) as { id: string } | undefined;
    if (!jyhhRow) throw new Error(`Rol inexistente: ${jyhhKey}`);
    return jyhhRow.id;
  }

  permissionsOf(jyhhRole: JyhhRoleKey): Set<JyhhPermissionKey> {
    if (jyhhRole === 'admin') return new Set(JYHH_PERMISSION_KEYS);
    const jyhhRows = this.db
      .prepare('SELECT rp.permission_key AS k FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.key = ? AND rp.granted = 1')
      .all(jyhhRole) as Array<{ k: string }>;
    const jyhhKnown = new Set<string>(JYHH_PERMISSION_KEYS);
    return new Set(jyhhRows.map((jyhhR) => jyhhR.k).filter((jyhhK): jyhhK is JyhhPermissionKey => jyhhKnown.has(jyhhK) && !JYHH_ADMIN_ONLY_PERMISSIONS.has(jyhhK as JyhhPermissionKey)));
  }

  matrix(): Record<JyhhRoleKey, Set<JyhhPermissionKey>> {
    return { admin: this.permissionsOf('admin'), docente: this.permissionsOf('docente'), estudiante: this.permissionsOf('estudiante') };
  }

  setPermission(jyhhRole: JyhhRoleKey, jyhhPermission: JyhhPermissionKey, jyhhGranted: boolean, jyhhBy: string, jyhhNow: string): boolean {
    const jyhhId = this.roleId(jyhhRole);
    const jyhhCur = this.db.prepare('SELECT granted FROM role_permissions WHERE role_id = ? AND permission_key = ?').get(jyhhId, jyhhPermission) as
      | { granted: number }
      | undefined;
    if (jyhhCur && Boolean(jyhhCur.granted) === jyhhGranted) return false;
    this.db
      .prepare(
        `INSERT INTO role_permissions (role_id, permission_key, granted, updated_at, updated_by, origin_device_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (role_id, permission_key) DO UPDATE SET granted = excluded.granted, updated_at = excluded.updated_at,
           updated_by = excluded.updated_by, origin_device_id = excluded.origin_device_id`
      )
      .run(jyhhId, jyhhPermission, jyhhGranted ? 1 : 0, jyhhNow, jyhhBy, this.deviceId());
    this.db.prepare('UPDATE roles SET version = version + 1, updated_at = ? WHERE id = ?').run(jyhhNow, jyhhId);
    this.db.prepare('UPDATE users SET authz_version = authz_version + 1, updated_at = ? WHERE role_id = ?').run(jyhhNow, jyhhId);
    return true;
  }

  private readonly userSelect = `SELECT u.*, r.key AS role_key FROM users u JOIN roles r ON r.id = u.role_id`;

  countUsers(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM users WHERE deleted_at IS NULL').get() as { n: number }).n;
  }

  userById(jyhhId: string): JyhhUserRow | null {
    return (this.db.prepare(`${this.userSelect} WHERE u.id = ?`).get(jyhhId) as JyhhUserRow | undefined) ?? null;
  }

  userByUsername(jyhhUsername: string): JyhhUserRow | null {
    return (
      (this.db.prepare(`${this.userSelect} WHERE u.username_norm = ? AND u.deleted_at IS NULL`).get(jyhhNormalizeUsername(jyhhUsername)) as JyhhUserRow | undefined) ??
      null
    );
  }

  listUsers(): Array<JyhhUserRow & { student_name: string | null; locked_until: string | null }> {
    return this.db
      .prepare(
        `${this.userSelect.replace('SELECT u.*, r.key AS role_key', 'SELECT u.*, r.key AS role_key, s.name AS student_name, t.locked_until AS locked_until')}
         LEFT JOIN students s ON s.id = u.student_id
         LEFT JOIN auth_throttle t ON t.scope = 'login:' || u.username_norm
         WHERE u.deleted_at IS NULL ORDER BY u.created_at`
      )
      .all() as Array<JyhhUserRow & { student_name: string | null; locked_until: string | null }>;
  }

  activeAdminCount(jyhhExceptUserId?: string): number {
    return (
      this.db
        .prepare(
          `SELECT count(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
           WHERE r.key = 'admin' AND u.status = 'activo' AND u.deleted_at IS NULL AND u.security_hold IS NULL AND u.id <> ?`
        )
        .get(jyhhExceptUserId ?? '') as { n: number }
    ).n;
  }

  insertUser(jyhhU: {
    id: string;
    username: string;
    displayName: string;
    role: JyhhRoleKey;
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
        jyhhU.id, jyhhU.username.normalize('NFC').trim(), jyhhNormalizeUsername(jyhhU.username), jyhhU.displayName.trim(), this.roleId(jyhhU.role),
        jyhhU.groupOrDept, jyhhU.email, jyhhU.studentId, jyhhU.passwordHash, jyhhU.mustChangePassword ? 1 : 0, jyhhU.now, jyhhU.createdBy, this.deviceId(), jyhhU.now, jyhhU.now
      );
  }

  updateProfile(jyhhId: string, jyhhP: { displayName: string; role: JyhhRoleKey; groupOrDept: string | null; email: string | null; studentId: string | null; username: string }, jyhhNow: string): void {
    const jyhhCur = this.userById(jyhhId)!;
    const jyhhRoleChanged = jyhhCur.role_key !== jyhhP.role;
    this.db
      .prepare(
        `UPDATE users SET username = ?, username_norm = ?, display_name = ?, role_id = ?, group_or_dept = ?, email = ?, student_id = ?,
          authz_version = authz_version + ?, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?`
      )
      .run(jyhhP.username.normalize('NFC').trim(), jyhhNormalizeUsername(jyhhP.username), jyhhP.displayName.trim(), this.roleId(jyhhP.role), jyhhP.groupOrDept, jyhhP.email, jyhhP.studentId, jyhhRoleChanged ? 1 : 0, jyhhNow, this.deviceId(), jyhhId);
  }

  setStatus(jyhhId: string, jyhhStatus: 'activo' | 'desactivado', jyhhNow: string): void {
    this.db
      .prepare('UPDATE users SET status = ?, credential_version = credential_version + 1, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?')
      .run(jyhhStatus, jyhhNow, this.deviceId(), jyhhId);
  }

  setPassword(jyhhId: string, jyhhHash: string, jyhhMustChange: boolean, jyhhNow: string): void {
    this.db
      .prepare(
        `UPDATE users SET password_hash = ?, must_change_password = ?, credential_version = credential_version + 1, security_hold = NULL,
          password_changed_at = ?, version = version + 1, updated_at = ?, origin_device_id = ? WHERE id = ?`
      )
      .run(jyhhHash, jyhhMustChange ? 1 : 0, jyhhNow, jyhhNow, this.deviceId(), jyhhId);
  }

  rehash(jyhhId: string, jyhhHash: string, jyhhNow: string): void {
    this.db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(jyhhHash, jyhhNow, jyhhId);
  }

  touchLogin(jyhhId: string, jyhhNow: string): void {
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(jyhhNow, jyhhId);
  }

  setHold(jyhhId: string, jyhhHold: string | null, jyhhNow: string): void {
    this.db.prepare('UPDATE users SET security_hold = ?, credential_version = credential_version + 1, updated_at = ? WHERE id = ?').run(jyhhHold, jyhhNow, jyhhId);
  }

  currentGeneration(jyhhUserId: string): number {
    return (this.db.prepare('SELECT coalesce(max(generation), 0) AS g FROM recovery_codes WHERE user_id = ?').get(jyhhUserId) as { g: number }).g;
  }

  replaceRecoveryCodes(jyhhUserId: string, jyhhCodes: Array<{ publicId: string; hash: string }>, jyhhNow: string): number {
    const jyhhGeneration = this.currentGeneration(jyhhUserId) + 1;
    this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(jyhhNow, jyhhUserId);
    const jyhhIns = this.db.prepare('INSERT INTO recovery_codes (id, user_id, public_id, generation, code_hash, used_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)');
    for (const jyhhC of jyhhCodes) jyhhIns.run(jyhhNewId(), jyhhUserId, jyhhC.publicId, jyhhGeneration, jyhhC.hash, jyhhNow);
    return jyhhGeneration;
  }

  recoveryCode(jyhhPublicId: string): { id: string; user_id: string; code_hash: string; used_at: string | null; generation: number } | null {
    return (
      (this.db.prepare('SELECT id, user_id, code_hash, used_at, generation FROM recovery_codes WHERE public_id = ?').get(jyhhPublicId) as
        | { id: string; user_id: string; code_hash: string; used_at: string | null; generation: number }
        | undefined) ?? null
    );
  }

  consumeRecoveryCode(jyhhId: string, jyhhNow: string): boolean {
    return this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').run(jyhhNow, jyhhId).changes === 1;
  }

  remainingCodes(jyhhUserId: string): number {
    return (this.db.prepare('SELECT count(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(jyhhUserId) as { n: number }).n;
  }

  usedCodeIds(): string[] {
    return (this.db.prepare('SELECT id FROM recovery_codes WHERE used_at IS NOT NULL').all() as Array<{ id: string }>).map((jyhhR) => jyhhR.id);
  }

  markCodesUsed(jyhhIds: string[], jyhhNow: string): void {
    const jyhhSt = this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL');
    for (const jyhhId of jyhhIds) jyhhSt.run(jyhhNow, jyhhId);
  }

  invalidateGenerationsBelow(jyhhUserId: string, jyhhGeneration: number, jyhhNow: string): void {
    this.db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND generation < ? AND used_at IS NULL').run(jyhhNow, jyhhUserId, jyhhGeneration);
  }

  throttle(jyhhScope: string): { failures: number; lockouts: number; locked_until: string | null } {
    return (
      (this.db.prepare('SELECT failures, lockouts, locked_until FROM auth_throttle WHERE scope = ?').get(jyhhScope) as
        | { failures: number; lockouts: number; locked_until: string | null }
        | undefined) ?? { failures: 0, lockouts: 0, locked_until: null }
    );
  }

  putThrottle(jyhhScope: string, jyhhT: { failures: number; lockouts: number; locked_until: string | null }, jyhhNow: string): void {
    this.db
      .prepare(
        `INSERT INTO auth_throttle (scope, failures, lockouts, locked_until, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (scope) DO UPDATE SET failures = excluded.failures, lockouts = excluded.lockouts,
           locked_until = excluded.locked_until, updated_at = excluded.updated_at`
      )
      .run(jyhhScope, jyhhT.failures, jyhhT.lockouts, jyhhT.locked_until, jyhhNow);
  }

  clearThrottle(jyhhScope: string): void {
    this.db.prepare('DELETE FROM auth_throttle WHERE scope = ?').run(jyhhScope);
  }
}
