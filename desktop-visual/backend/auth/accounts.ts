// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Gestión de cuentas y permisos (solo Administrador).
// Operaciones SÍNCRONAS del proceso principal: una transacción con su auditoría; NO pasan por el diario
// ni por la cola de la interfaz (decisión 9). Si fallan, la interfaz lo muestra como error, nunca como guardado.
//
// Reglas contra la escalada de privilegios:
// - permisos 🔒 (adminOnly) no se conceden a otros roles; el rol Administrador es inmutable;
// - nadie cambia su propio rol ni se desactiva a sí mismo; el último Administrador activo está protegido;
// - cambiar rol/estado/contraseña incrementa authz_version/credential_version → sesiones actualizadas o cerradas.
import type { AccountInput, AccountSummary, RoleMatrixRow } from '../../frontend/shared/auth.ts';
import { ADMIN_ONLY_PERMISSIONS, PERMISSIONS, PERMISSION_KEYS, ROLE_KEYS, type PermissionKey, type RoleKey } from '../../frontend/shared/permissions.ts';
import { IDLE_MINUTES_MAX, IDLE_MINUTES_MIN } from '../../frontend/shared/auth.ts';
import type { DbContext } from '../services/context.ts';
import { ForbiddenError, can, type UserActor } from '../security/actor.ts';
import { bumpEpoch } from '../security/securityLedger.ts';
import { newId } from '../system/installation.ts';
import type { UserRow } from '../repositories/securityRepository.ts';
import { AuthError, SETTING_IDLE_MINUTES, validateDisplayName, validateUsername, type AuthService } from './authService.ts';

function need(actor: UserActor, p: PermissionKey): void {
  if (!can(actor, p)) throw new ForbiddenError();
}

function optText(v: unknown, max: number): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > max) throw new AuthError('VALIDATION', 'Algún dato del formulario no es válido.');
  return v.trim() || null;
}

function roleOf(v: unknown): RoleKey {
  if (typeof v !== 'string' || !(ROLE_KEYS as readonly string[]).includes(v)) throw new AuthError('VALIDATION', 'Rol no válido.');
  return v as RoleKey;
}

export class AccountsService {
  constructor(
    private readonly ctx: DbContext,
    private readonly auth: AuthService,
  ) {}

  private get repo() {
    return this.auth.repo;
  }

  summary(u: UserRow & { student_name?: string | null; locked_until?: string | null }): AccountSummary {
    const locked = u.locked_until && Date.parse(u.locked_until) > Date.now() ? u.locked_until : null;
    return {
      id: u.id,
      username: u.username,
      displayName: u.display_name,
      role: u.role_key,
      status: u.status,
      groupOrDept: u.group_or_dept,
      email: u.email,
      studentId: u.student_id,
      studentName: u.student_name ?? null,
      mustChangePassword: Boolean(u.must_change_password),
      lockedUntil: locked ?? null,
      lastLoginAt: u.last_login_at,
      securityHold: u.security_hold,
    };
  }

  list(actor: UserActor): AccountSummary[] {
    need(actor, 'users.manage');
    return this.repo.listUsers().map((u) => this.summary(u));
  }

  private byId(id: unknown): UserRow {
    const u = typeof id === 'string' ? this.repo.userById(id) : null;
    if (!u || u.deleted_at) throw new AuthError('NOT_FOUND', 'La cuenta no existe.');
    return u;
  }

  private find(id: string): AccountSummary {
    return this.summary(this.repo.listUsers().find((u) => u.id === id)!);
  }

  /** Estudiante: ficha obligatoria, válida y no vinculada a otra cuenta. Otros roles: sin ficha. */
  private studentLink(role: RoleKey, studentId: unknown, selfId: string | null): string | null {
    if (role !== 'estudiante') return null;
    if (typeof studentId !== 'string' || !studentId) throw new AuthError('VALIDATION', 'Una cuenta de estudiante debe vincularse a una ficha de estudiante.');
    const row = this.ctx.repos.students.getById(studentId);
    if (!row || row.deleted) throw new AuthError('VALIDATION', 'La ficha de estudiante indicada no existe.');
    const other = this.ctx.db.prepare('SELECT id FROM users WHERE student_id = ? AND deleted_at IS NULL AND id <> ?').get(studentId, selfId ?? '') as { id: string } | undefined;
    if (other) throw new AuthError('CONFLICT', 'Esa ficha ya está vinculada a otra cuenta.');
    return studentId;
  }

  /** Tras una espera (hash): la MISMA sesión debe seguir activa y con el permiso. */
  private revalidate(wcId: number, before: UserActor): UserActor {
    const fresh = this.auth.requireActor(wcId);
    if (fresh.sessionId !== before.sessionId || fresh.userId !== before.userId) throw new ForbiddenError('La sesión cambió durante la operación; no se aplicó nada.');
    need(fresh, 'users.manage');
    return fresh;
  }

  private commit(fn: (now: string) => void): void {
    const now = this.ctx.now();
    this.ctx.db.transaction(() => {
      fn(now);
      bumpEpoch(this.ctx, now);
    })();
    this.ctx.onSecurityChange?.();
    this.auth.refreshAll();
  }

  async create(wcId: number, input: AccountInput): Promise<{ user: AccountSummary; temporaryPassword: string }> {
    const actor = this.auth.requireActor(wcId);
    need(actor, 'users.manage');
    const username = validateUsername(input?.username);
    const displayName = validateDisplayName(input?.displayName);
    const role = roleOf(input?.role);
    const groupOrDept = optText(input?.groupOrDept, 120);
    const email = optText(input?.email, 160);
    const studentId = this.studentLink(role, input?.studentId, null);
    if (this.repo.userByUsername(username)) throw new AuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
    const temp = await this.auth.newTemporaryPassword();
    // Revalidación tras la espera (la sesión y el permiso pueden haber cambiado)
    const fresh = this.revalidate(wcId, actor);
    const id = newId();
    this.commit((now) => {
      if (this.repo.userByUsername(username)) throw new AuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
      this.studentLink(role, studentId, null);
      this.repo.insertUser({ id, username, displayName, role, groupOrDept, email, studentId, passwordHash: temp.hash, mustChangePassword: true, createdBy: actor.userId, now });
      this.ctx.audit!.append({ action: 'user.create', outcome: 'ok', actor: fresh, targetType: 'user', targetId: id, details: { rol: role, vinculadoAFicha: Boolean(studentId) } });
    });
    return { user: this.find(id), temporaryPassword: temp.plain };
  }

  update(actor: UserActor, input: AccountInput & { id: string }): AccountSummary {
    need(actor, 'users.manage');
    const cur = this.byId(input?.id);
    const username = validateUsername(input?.username ?? cur.username);
    const displayName = validateDisplayName(input?.displayName);
    const role = roleOf(input?.role);
    if (cur.id === actor.userId && role !== cur.role_key) throw new ForbiddenError('No puedes cambiar tu propio rol.');
    if (cur.role_key === 'admin' && role !== 'admin' && cur.status === 'activo' && this.repo.activeAdminCount(cur.id) === 0) {
      throw new ForbiddenError('No se puede quitar el rol al último Administrador activo.');
    }
    const other = this.repo.userByUsername(username);
    if (other && other.id !== cur.id) throw new AuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
    const groupOrDept = optText(input?.groupOrDept, 120);
    const email = optText(input?.email, 160);
    const studentId = this.studentLink(role, input?.studentId, cur.id);
    const changed = ['username', 'displayName', 'role', 'groupOrDept', 'email', 'studentId'].filter((k) => {
      const before: Record<string, unknown> = { username: cur.username, displayName: cur.display_name, role: cur.role_key, groupOrDept: cur.group_or_dept, email: cur.email, studentId: cur.student_id };
      const after: Record<string, unknown> = { username, displayName, role, groupOrDept, email, studentId };
      return before[k] !== after[k];
    });
    this.commit((now) => {
      this.repo.updateProfile(cur.id, { username, displayName, role, groupOrDept, email, studentId }, now);
      this.ctx.audit!.append({ action: 'user.update', outcome: 'ok', actor, targetType: 'user', targetId: cur.id, details: { changedFields: changed, rol: role } });
    });
    return this.find(cur.id);
  }

  setStatus(actor: UserActor, input: { id: string; status: 'activo' | 'desactivado' }): AccountSummary {
    need(actor, 'users.manage');
    const cur = this.byId(input?.id);
    const status = input?.status;
    if (status !== 'activo' && status !== 'desactivado') throw new AuthError('VALIDATION', 'Estado no válido.');
    if (cur.id === actor.userId && status === 'desactivado') throw new ForbiddenError('No puedes desactivar tu propia cuenta.');
    if (status === 'desactivado' && cur.role_key === 'admin' && this.repo.activeAdminCount(cur.id) === 0) {
      throw new ForbiddenError('No se puede desactivar al último Administrador activo.');
    }
    if (status === 'activo' && cur.role_key === 'estudiante' && !(cur.student_id && this.ctx.repos.students.getById(cur.student_id) && !this.ctx.repos.students.getById(cur.student_id)!.deleted)) {
      throw new AuthError('VALIDATION', 'Vincula la cuenta a una ficha de estudiante válida antes de activarla.');
    }
    if (cur.status === status) return this.find(cur.id);
    this.commit((now) => {
      this.repo.setStatus(cur.id, status, now);
      this.ctx.audit!.append({ action: status === 'activo' ? 'user.activate' : 'user.deactivate', outcome: 'ok', actor, targetType: 'user', targetId: cur.id });
    });
    // La sesión de esa cuenta (si la hubiera) termina de inmediato
    if (status === 'desactivado') this.auth.endUserSessions(cur.id, 'account-disabled');
    return this.find(cur.id);
  }

  async resetPassword(wcId: number, input: { id: string }): Promise<{ temporaryPassword: string }> {
    const actor = this.auth.requireActor(wcId);
    need(actor, 'users.manage');
    const cur = this.byId(input?.id);
    if (cur.id === actor.userId) throw new ForbiddenError('Para tu propia cuenta usa «Cambiar contraseña».');
    const temp = await this.auth.newTemporaryPassword();
    const fresh = this.revalidate(wcId, actor);
    this.commit((now) => {
      this.repo.setPassword(cur.id, temp.hash, true, now);
      this.ctx.audit!.append({ action: 'user.resetPassword', outcome: 'ok', actor: fresh, targetType: 'user', targetId: cur.id });
    });
    this.auth.unlockAccount(cur.username);
    this.auth.endUserSessions(cur.id, 'credentials-changed');
    return { temporaryPassword: temp.plain };
  }

  unlock(actor: UserActor, input: { id: string }): AccountSummary {
    need(actor, 'users.manage');
    const cur = this.byId(input?.id);
    this.auth.unlockAccount(cur.username);
    this.ctx.audit!.record({ action: 'user.unlock', outcome: 'ok', actor, targetType: 'user', targetId: cur.id });
    return this.find(cur.id);
  }

  roles(actor: UserActor): RoleMatrixRow[] {
    if (!can(actor, 'roles.manage') && !can(actor, 'users.manage')) throw new ForbiddenError();
    const m = this.repo.matrix();
    return PERMISSIONS.map((p) => ({
      key: p.key,
      module: p.module,
      label: p.label,
      adminOnly: ADMIN_ONLY_PERMISSIONS.has(p.key),
      granted: { admin: m.admin.has(p.key), docente: m.docente.has(p.key), estudiante: m.estudiante.has(p.key) },
    }));
  }

  setPermission(actor: UserActor, input: { role: RoleKey; permission: PermissionKey; granted: boolean }): RoleMatrixRow[] {
    need(actor, 'roles.manage');
    const role = roleOf(input?.role);
    const permission = input?.permission;
    if (!(PERMISSION_KEYS as readonly string[]).includes(permission)) throw new AuthError('VALIDATION', 'Permiso desconocido.');
    if (typeof input?.granted !== 'boolean') throw new AuthError('VALIDATION', 'Valor no válido.');
    if (role === 'admin') throw new ForbiddenError('Los permisos del Administrador no se pueden modificar.');
    if (input.granted && ADMIN_ONLY_PERMISSIONS.has(permission)) throw new ForbiddenError('Ese permiso está reservado al Administrador.');
    let changed = false;
    this.commit((now) => {
      changed = this.repo.setPermission(role, permission, input.granted, actor.userId, now);
      if (changed) this.ctx.audit!.append({ action: 'role.permission', outcome: 'ok', actor, targetType: 'role', targetId: role, details: { permiso: permission, concedido: input.granted } });
    });
    return this.roles(actor);
  }

  getSecurity(actor: UserActor): { idleMinutes: number } {
    need(actor, 'settings.manage');
    return { idleMinutes: this.auth.idleMinutes() };
  }

  setSecurity(actor: UserActor, input: { idleMinutes: number }): { idleMinutes: number } {
    need(actor, 'settings.manage');
    const v = input?.idleMinutes;
    if (!Number.isInteger(v) || v < IDLE_MINUTES_MIN || v > IDLE_MINUTES_MAX) {
      throw new AuthError('VALIDATION', `El tiempo de inactividad debe estar entre ${IDLE_MINUTES_MIN} y ${IDLE_MINUTES_MAX} minutos.`);
    }
    const now = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.ctx.system.putSetting(SETTING_IDLE_MINUTES, v, now);
      this.ctx.audit!.append({ action: 'settings.security', outcome: 'ok', actor, details: { minutosInactividad: v } });
    })();
    return { idleMinutes: this.auth.idleMinutes() };
  }
}

