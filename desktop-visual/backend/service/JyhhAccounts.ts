import type { JyhhAccountInput, JyhhAccountSummary, JyhhRoleMatrixRow } from '../../frontend/shared/JyhhAuth.ts';
import { JYHH_ADMIN_ONLY_PERMISSIONS, JYHH_PERMISSIONS, JYHH_PERMISSION_KEYS, JYHH_ROLE_KEYS, type JyhhPermissionKey, type JyhhRoleKey } from '../../frontend/shared/JyhhPermissions.ts';
import { JYHH_IDLE_MINUTES_MAX, JYHH_IDLE_MINUTES_MIN } from '../../frontend/shared/JyhhAuth.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { JyhhForbiddenError, jyhhCan, type JyhhUserActor } from '../seguridad/JyhhActor.ts';
import { jyhhBumpEpoch } from '../seguridad/JyhhSecurityLedger.ts';
import { jyhhNewId } from '../config/JyhhInstallation.ts';
import type { JyhhUserRow } from '../repository/JyhhSecurityRepository.ts';
import { JyhhAuthError, JYHH_SETTING_IDLE_MINUTES, jyhhValidateDisplayName, jyhhValidateUsername, type JyhhAuthService } from './JyhhAuthService.ts';

function jyhhNeed(jyhhActor: JyhhUserActor, jyhhP: JyhhPermissionKey): void {
  if (!jyhhCan(jyhhActor, jyhhP)) throw new JyhhForbiddenError();
}

function jyhhOptText(jyhhV: unknown, jyhhMax: number): string | null {
  if (jyhhV === undefined || jyhhV === null || jyhhV === '') return null;
  if (typeof jyhhV !== 'string' || jyhhV.length > jyhhMax) throw new JyhhAuthError('VALIDATION', 'Algún dato del formulario no es válido.');
  return jyhhV.trim() || null;
}

function jyhhRoleOf(jyhhV: unknown): JyhhRoleKey {
  if (typeof jyhhV !== 'string' || !(JYHH_ROLE_KEYS as readonly string[]).includes(jyhhV)) throw new JyhhAuthError('VALIDATION', 'Rol no válido.');
  return jyhhV as JyhhRoleKey;
}

export class JyhhAccountsService {
  constructor(
    private readonly ctx: JyhhDbContext,
    private readonly auth: JyhhAuthService,
  ) {}

  private get repo() {
    return this.auth.repo;
  }

  summary(jyhhU: JyhhUserRow & { student_name?: string | null; locked_until?: string | null }): JyhhAccountSummary {
    const jyhhLocked = jyhhU.locked_until && Date.parse(jyhhU.locked_until) > Date.now() ? jyhhU.locked_until : null;
    return {
      id: jyhhU.id,
      username: jyhhU.username,
      displayName: jyhhU.display_name,
      role: jyhhU.role_key,
      status: jyhhU.status,
      groupOrDept: jyhhU.group_or_dept,
      email: jyhhU.email,
      studentId: jyhhU.student_id,
      studentName: jyhhU.student_name ?? null,
      mustChangePassword: Boolean(jyhhU.must_change_password),
      lockedUntil: jyhhLocked ?? null,
      lastLoginAt: jyhhU.last_login_at,
      securityHold: jyhhU.security_hold,
    };
  }

  list(jyhhActor: JyhhUserActor): JyhhAccountSummary[] {
    jyhhNeed(jyhhActor, 'users.manage');
    return this.repo.listUsers().map((jyhhU) => this.summary(jyhhU));
  }

  private byId(jyhhId: unknown): JyhhUserRow {
    const jyhhU = typeof jyhhId === 'string' ? this.repo.userById(jyhhId) : null;
    if (!jyhhU || jyhhU.deleted_at) throw new JyhhAuthError('NOT_FOUND', 'La cuenta no existe.');
    return jyhhU;
  }

  private find(jyhhId: string): JyhhAccountSummary {
    return this.summary(this.repo.listUsers().find((jyhhU) => jyhhU.id === jyhhId)!);
  }

  private studentLink(jyhhRole: JyhhRoleKey, jyhhStudentId: unknown, jyhhSelfId: string | null): string | null {
    if (jyhhRole !== 'estudiante') return null;
    if (typeof jyhhStudentId !== 'string' || !jyhhStudentId) throw new JyhhAuthError('VALIDATION', 'Una cuenta de estudiante debe vincularse a una ficha de estudiante.');
    const jyhhRow = this.ctx.repos.students.getById(jyhhStudentId);
    if (!jyhhRow || jyhhRow.deleted) throw new JyhhAuthError('VALIDATION', 'La ficha de estudiante indicada no existe.');
    const jyhhOther = this.ctx.db.prepare('SELECT id FROM users WHERE student_id = ? AND deleted_at IS NULL AND id <> ?').get(jyhhStudentId, jyhhSelfId ?? '') as { id: string } | undefined;
    if (jyhhOther) throw new JyhhAuthError('CONFLICT', 'Esa ficha ya está vinculada a otra cuenta.');
    return jyhhStudentId;
  }

  private revalidate(jyhhWcId: number, jyhhBefore: JyhhUserActor): JyhhUserActor {
    const jyhhFresh = this.auth.requireActor(jyhhWcId);
    if (jyhhFresh.sessionId !== jyhhBefore.sessionId || jyhhFresh.userId !== jyhhBefore.userId) throw new JyhhForbiddenError('La sesión cambió durante la operación; no se aplicó nada.');
    jyhhNeed(jyhhFresh, 'users.manage');
    return jyhhFresh;
  }

  private commit(jyhhFn: (now: string) => void): void {
    const jyhhNow = this.ctx.now();
    this.ctx.db.transaction(() => {
      jyhhFn(jyhhNow);
      jyhhBumpEpoch(this.ctx, jyhhNow);
    })();
    this.ctx.onSecurityChange?.();
    this.auth.refreshAll();
  }

  async create(jyhhWcId: number, jyhhInput: JyhhAccountInput): Promise<{ user: JyhhAccountSummary; temporaryPassword: string }> {
    const jyhhActor = this.auth.requireActor(jyhhWcId);
    jyhhNeed(jyhhActor, 'users.manage');
    const jyhhUsername = jyhhValidateUsername(jyhhInput?.username);
    const jyhhDisplayName = jyhhValidateDisplayName(jyhhInput?.displayName);
    const jyhhRole = jyhhRoleOf(jyhhInput?.role);
    const jyhhGroupOrDept = jyhhOptText(jyhhInput?.groupOrDept, 120);
    const jyhhEmail = jyhhOptText(jyhhInput?.email, 160);
    const jyhhStudentId = this.studentLink(jyhhRole, jyhhInput?.studentId, null);
    if (this.repo.userByUsername(jyhhUsername)) throw new JyhhAuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
    const jyhhTemp = await this.auth.newTemporaryPassword();
    const jyhhFresh = this.revalidate(jyhhWcId, jyhhActor);
    const jyhhId = jyhhNewId();
    this.commit((jyhhNow) => {
      if (this.repo.userByUsername(jyhhUsername)) throw new JyhhAuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
      this.studentLink(jyhhRole, jyhhStudentId, null);
      this.repo.insertUser({ id: jyhhId, username: jyhhUsername, displayName: jyhhDisplayName, role: jyhhRole, groupOrDept: jyhhGroupOrDept, email: jyhhEmail, studentId: jyhhStudentId, passwordHash: jyhhTemp.hash, mustChangePassword: true, createdBy: jyhhActor.userId, now: jyhhNow });
      this.ctx.audit!.append({ action: 'user.create', outcome: 'ok', actor: jyhhFresh, targetType: 'user', targetId: jyhhId, details: { rol: jyhhRole, vinculadoAFicha: Boolean(jyhhStudentId) } });
    });
    return { user: this.find(jyhhId), temporaryPassword: jyhhTemp.plain };
  }

  update(jyhhActor: JyhhUserActor, jyhhInput: JyhhAccountInput & { id: string }): JyhhAccountSummary {
    jyhhNeed(jyhhActor, 'users.manage');
    const jyhhCur = this.byId(jyhhInput?.id);
    const jyhhUsername = jyhhValidateUsername(jyhhInput?.username ?? jyhhCur.username);
    const jyhhDisplayName = jyhhValidateDisplayName(jyhhInput?.displayName);
    const jyhhRole = jyhhRoleOf(jyhhInput?.role);
    if (jyhhCur.id === jyhhActor.userId && jyhhRole !== jyhhCur.role_key) throw new JyhhForbiddenError('No puedes cambiar tu propio rol.');
    if (jyhhCur.role_key === 'admin' && jyhhRole !== 'admin' && jyhhCur.status === 'activo' && this.repo.activeAdminCount(jyhhCur.id) === 0) {
      throw new JyhhForbiddenError('No se puede quitar el rol al último Administrador activo.');
    }
    const jyhhOther = this.repo.userByUsername(jyhhUsername);
    if (jyhhOther && jyhhOther.id !== jyhhCur.id) throw new JyhhAuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
    const jyhhGroupOrDept = jyhhOptText(jyhhInput?.groupOrDept, 120);
    const jyhhEmail = jyhhOptText(jyhhInput?.email, 160);
    const jyhhStudentId = this.studentLink(jyhhRole, jyhhInput?.studentId, jyhhCur.id);
    const jyhhChanged = ['username', 'displayName', 'role', 'groupOrDept', 'email', 'studentId'].filter((jyhhK) => {
      const jyhhBefore: Record<string, unknown> = { username: jyhhCur.username, displayName: jyhhCur.display_name, role: jyhhCur.role_key, groupOrDept: jyhhCur.group_or_dept, email: jyhhCur.email, studentId: jyhhCur.student_id };
      const jyhhAfter: Record<string, unknown> = { username: jyhhUsername, displayName: jyhhDisplayName, role: jyhhRole, groupOrDept: jyhhGroupOrDept, email: jyhhEmail, studentId: jyhhStudentId };
      return jyhhBefore[jyhhK] !== jyhhAfter[jyhhK];
    });
    this.commit((jyhhNow) => {
      this.repo.updateProfile(jyhhCur.id, { username: jyhhUsername, displayName: jyhhDisplayName, role: jyhhRole, groupOrDept: jyhhGroupOrDept, email: jyhhEmail, studentId: jyhhStudentId }, jyhhNow);
      this.ctx.audit!.append({ action: 'user.update', outcome: 'ok', actor: jyhhActor, targetType: 'user', targetId: jyhhCur.id, details: { changedFields: jyhhChanged, rol: jyhhRole } });
    });
    return this.find(jyhhCur.id);
  }

  setStatus(jyhhActor: JyhhUserActor, jyhhInput: { id: string; status: 'activo' | 'desactivado' }): JyhhAccountSummary {
    jyhhNeed(jyhhActor, 'users.manage');
    const jyhhCur = this.byId(jyhhInput?.id);
    const jyhhStatus = jyhhInput?.status;
    if (jyhhStatus !== 'activo' && jyhhStatus !== 'desactivado') throw new JyhhAuthError('VALIDATION', 'Estado no válido.');
    if (jyhhCur.id === jyhhActor.userId && jyhhStatus === 'desactivado') throw new JyhhForbiddenError('No puedes desactivar tu propia cuenta.');
    if (jyhhStatus === 'desactivado' && jyhhCur.role_key === 'admin' && this.repo.activeAdminCount(jyhhCur.id) === 0) {
      throw new JyhhForbiddenError('No se puede desactivar al último Administrador activo.');
    }
    if (jyhhStatus === 'activo' && jyhhCur.role_key === 'estudiante' && !(jyhhCur.student_id && this.ctx.repos.students.getById(jyhhCur.student_id) && !this.ctx.repos.students.getById(jyhhCur.student_id)!.deleted)) {
      throw new JyhhAuthError('VALIDATION', 'Vincula la cuenta a una ficha de estudiante válida antes de activarla.');
    }
    if (jyhhCur.status === jyhhStatus) return this.find(jyhhCur.id);
    this.commit((jyhhNow) => {
      this.repo.setStatus(jyhhCur.id, jyhhStatus, jyhhNow);
      this.ctx.audit!.append({ action: jyhhStatus === 'activo' ? 'user.activate' : 'user.deactivate', outcome: 'ok', actor: jyhhActor, targetType: 'user', targetId: jyhhCur.id });
    });
    if (jyhhStatus === 'desactivado') this.auth.endUserSessions(jyhhCur.id, 'account-disabled');
    return this.find(jyhhCur.id);
  }

  async resetPassword(jyhhWcId: number, jyhhInput: { id: string }): Promise<{ temporaryPassword: string }> {
    const jyhhActor = this.auth.requireActor(jyhhWcId);
    jyhhNeed(jyhhActor, 'users.manage');
    const jyhhCur = this.byId(jyhhInput?.id);
    if (jyhhCur.id === jyhhActor.userId) throw new JyhhForbiddenError('Para tu propia cuenta usa «Cambiar contraseña».');
    const jyhhTemp = await this.auth.newTemporaryPassword();
    const jyhhFresh = this.revalidate(jyhhWcId, jyhhActor);
    this.commit((jyhhNow) => {
      this.repo.setPassword(jyhhCur.id, jyhhTemp.hash, true, jyhhNow);
      this.ctx.audit!.append({ action: 'user.resetPassword', outcome: 'ok', actor: jyhhFresh, targetType: 'user', targetId: jyhhCur.id });
    });
    this.auth.unlockAccount(jyhhCur.username);
    this.auth.endUserSessions(jyhhCur.id, 'credentials-changed');
    return { temporaryPassword: jyhhTemp.plain };
  }

  unlock(jyhhActor: JyhhUserActor, jyhhInput: { id: string }): JyhhAccountSummary {
    jyhhNeed(jyhhActor, 'users.manage');
    const jyhhCur = this.byId(jyhhInput?.id);
    this.auth.unlockAccount(jyhhCur.username);
    this.ctx.audit!.record({ action: 'user.unlock', outcome: 'ok', actor: jyhhActor, targetType: 'user', targetId: jyhhCur.id });
    return this.find(jyhhCur.id);
  }

  roles(jyhhActor: JyhhUserActor): JyhhRoleMatrixRow[] {
    if (!jyhhCan(jyhhActor, 'roles.manage') && !jyhhCan(jyhhActor, 'users.manage')) throw new JyhhForbiddenError();
    const jyhhM = this.repo.matrix();
    return JYHH_PERMISSIONS.map((jyhhP) => ({
      key: jyhhP.key,
      module: jyhhP.module,
      label: jyhhP.label,
      adminOnly: JYHH_ADMIN_ONLY_PERMISSIONS.has(jyhhP.key),
      granted: { admin: jyhhM.admin.has(jyhhP.key), docente: jyhhM.docente.has(jyhhP.key), estudiante: jyhhM.estudiante.has(jyhhP.key) },
    }));
  }

  setPermission(jyhhActor: JyhhUserActor, jyhhInput: { role: JyhhRoleKey; permission: JyhhPermissionKey; granted: boolean }): JyhhRoleMatrixRow[] {
    jyhhNeed(jyhhActor, 'roles.manage');
    const jyhhRole = jyhhRoleOf(jyhhInput?.role);
    const jyhhPermission = jyhhInput?.permission;
    if (!(JYHH_PERMISSION_KEYS as readonly string[]).includes(jyhhPermission)) throw new JyhhAuthError('VALIDATION', 'Permiso desconocido.');
    if (typeof jyhhInput?.granted !== 'boolean') throw new JyhhAuthError('VALIDATION', 'Valor no válido.');
    if (jyhhRole === 'admin') throw new JyhhForbiddenError('Los permisos del Administrador no se pueden modificar.');
    if (jyhhInput.granted && JYHH_ADMIN_ONLY_PERMISSIONS.has(jyhhPermission)) throw new JyhhForbiddenError('Ese permiso está reservado al Administrador.');
    let jyhhChanged = false;
    this.commit((jyhhNow) => {
      jyhhChanged = this.repo.setPermission(jyhhRole, jyhhPermission, jyhhInput.granted, jyhhActor.userId, jyhhNow);
      if (jyhhChanged) this.ctx.audit!.append({ action: 'role.permission', outcome: 'ok', actor: jyhhActor, targetType: 'role', targetId: jyhhRole, details: { permiso: jyhhPermission, concedido: jyhhInput.granted } });
    });
    return this.roles(jyhhActor);
  }

  getSecurity(jyhhActor: JyhhUserActor): { idleMinutes: number } {
    jyhhNeed(jyhhActor, 'settings.manage');
    return { idleMinutes: this.auth.idleMinutes() };
  }

  setSecurity(jyhhActor: JyhhUserActor, jyhhInput: { idleMinutes: number }): { idleMinutes: number } {
    jyhhNeed(jyhhActor, 'settings.manage');
    const jyhhV = jyhhInput?.idleMinutes;
    if (!Number.isInteger(jyhhV) || jyhhV < JYHH_IDLE_MINUTES_MIN || jyhhV > JYHH_IDLE_MINUTES_MAX) {
      throw new JyhhAuthError('VALIDATION', `El tiempo de inactividad debe estar entre ${JYHH_IDLE_MINUTES_MIN} y ${JYHH_IDLE_MINUTES_MAX} minutos.`);
    }
    const jyhhNow = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.ctx.system.putSetting(JYHH_SETTING_IDLE_MINUTES, jyhhV, jyhhNow);
      this.ctx.audit!.append({ action: 'settings.security', outcome: 'ok', actor: jyhhActor, details: { minutosInactividad: jyhhV } });
    })();
    return { idleMinutes: this.auth.idleMinutes() };
  }
}

