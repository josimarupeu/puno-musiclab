import { randomUUID } from 'node:crypto';
import type { JyhhAuthState, JyhhChangePasswordRequest, JyhhLoginRequest, JyhhRecoverRequest, JyhhSessionUser, JyhhSetupRequest, JyhhSetupResult } from '../../frontend/shared/JyhhAuth.ts';
import { JYHH_IDLE_MINUTES_DEFAULT, JYHH_IDLE_MINUTES_MAX, JYHH_IDLE_MINUTES_MIN } from '../../frontend/shared/JyhhAuth.ts';
import { JYHH_ROLE_LABELS, type JyhhRoleKey } from '../../frontend/shared/JyhhPermissions.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { JyhhSecurityRepository, jyhhNormalizeUsername, type JyhhUserRow } from '../repository/JyhhSecurityRepository.ts';
import { JyhhUnauthenticatedError, type JyhhUserActor } from '../seguridad/JyhhActor.ts';
import { jyhhBumpEpoch } from '../seguridad/JyhhSecurityLedger.ts';
import { jyhhNewId } from '../config/JyhhInstallation.ts';
import { jyhhDummyVerify, jyhhHashSecret, jyhhNewRecoveryCode, jyhhNormalizeRecoveryCode, jyhhTemporaryPassword, jyhhVerifySecret } from './JyhhPasswords.ts';
import { jyhhCheckPassword, JyhhPasswordPolicyError } from './JyhhPasswordPolicy.ts';

export const JYHH_SETTING_IDLE_MINUTES = 'security.idleMinutes';
export const JYHH_META_SETUP_COMPLETED = 'setup_completed';
export const JYHH_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const JYHH_LOGIN_MAX_FAILURES = 5;
const JYHH_LOGIN_LOCK_BASE_MS = 5 * 60 * 1000;
const JYHH_LOGIN_LOCK_MAX_MS = 60 * 60 * 1000;
const JYHH_RECOVERY_MAX_FAILURES = 5;
const JYHH_RECOVERY_LOCK_BASE_MS = 15 * 60 * 1000;
const JYHH_RECOVERY_LOCK_MAX_MS = 4 * 60 * 60 * 1000;
const JYHH_GLOBAL_MIN_INTERVAL_MS = 1000;
const JYHH_RECOVERY_CODE_COUNT = 10;
const JYHH_PARK_WINDOW_MS = 3000;

export class JyhhAuthError extends Error {
  constructor(
    readonly code: 'AUTH_FAILED' | 'LOCKED_OUT' | 'RATE_LIMITED' | 'CONFLICT' | 'VALIDATION' | 'FORBIDDEN' | 'NOT_FOUND',
    jyhhMessage: string,
    readonly retryAfterMs?: number,
  ) {
    super(jyhhMessage);
    this.name = 'AuthError';
  }
}

export interface JyhhWindowOps {
  send(wcId: number, channel: string, payload: unknown): void;
  resetWindow(wcId: number): Promise<void>;
}

export type JyhhLockReason = NonNullable<JyhhAuthState['reason']>;

interface JyhhSession {
  id: string;
  wcId: number;
  userId: string;
  phase: 'restricted' | 'active' | 'locked';
  credentialVersion: number;
  authzVersion: number;
  createdAt: number;
  lockReason: JyhhLockReason | null;
  parkOpen: boolean;
  parkTimer: NodeJS.Timeout | null;
  dataSessions: Set<string>;
}

export interface JyhhAuthOptions {
  testMode: boolean;
  log: (m: string) => void;
  windowOps: JyhhWindowOps;
  monotonic?: () => number;
  testIdleMs?: number;
}

const JYHH_USERNAME_RE = /^[\p{L}\p{N}._-]{3,64}$/u;

export function jyhhValidateUsername(jyhhU: unknown): string {
  if (typeof jyhhU !== 'string' || !JYHH_USERNAME_RE.test(jyhhU.normalize('NFC').trim())) {
    throw new JyhhAuthError('VALIDATION', 'El usuario debe tener de 3 a 64 caracteres: letras, números, punto, guion o guion bajo.');
  }
  return jyhhU.normalize('NFC').trim();
}

export function jyhhValidateDisplayName(jyhhN: unknown): string {
  if (typeof jyhhN !== 'string' || jyhhN.trim().length < 2 || jyhhN.trim().length > 80) throw new JyhhAuthError('VALIDATION', 'El nombre debe tener de 2 a 80 caracteres.');
  return jyhhN.trim();
}

export class JyhhAuthService {
  private readonly sessions = new Map<number, JyhhSession>();
  private readonly monoLocks = new Map<string, number>();
  private lastAttemptMono = -Infinity;
  private setupInFlight = false;
  readonly repo: JyhhSecurityRepository;

  constructor(
    private readonly ctx: JyhhDbContext,
    private readonly opts: JyhhAuthOptions,
  ) {
    if (!ctx.security || !ctx.audit) throw new Error('Seguridad no inicializada (migración 0002).');
    this.repo = ctx.security;
  }

  private mono(): number {
    return this.opts.monotonic ? this.opts.monotonic() : performance.now();
  }

  idleMinutes(): number {
    const jyhhV = Number(this.ctx.system.setting<number>(JYHH_SETTING_IDLE_MINUTES) ?? JYHH_IDLE_MINUTES_DEFAULT);
    return Math.min(JYHH_IDLE_MINUTES_MAX, Math.max(JYHH_IDLE_MINUTES_MIN, Number.isFinite(jyhhV) ? jyhhV : JYHH_IDLE_MINUTES_DEFAULT));
  }

  idleMs(): number {
    return this.opts.testMode && this.opts.testIdleMs ? this.opts.testIdleMs : this.idleMinutes() * 60_000;
  }

  adminRecoveryRequired(): boolean {
    return this.repo.countUsers() > 0 && this.repo.activeAdminCount() === 0;
  }

  state(jyhhWcId: number): JyhhAuthState {
    const jyhhS = this.sessions.get(jyhhWcId);
    const jyhhBase = { idleMinutes: this.idleMinutes(), ...(this.opts.testMode ? { testMode: true } : {}) };
    if (this.repo.countUsers() === 0) return { ...jyhhBase, phase: 'needsSetup', user: null };
    if (!jyhhS) return { ...jyhhBase, phase: 'loggedOut', user: null, adminRecoveryRequired: this.adminRecoveryRequired() };
    const jyhhUser = this.repo.userById(jyhhS.userId);
    if (!jyhhUser) return { ...jyhhBase, phase: 'loggedOut', user: null };
    return { ...jyhhBase, phase: jyhhS.phase, user: this.publicUser(jyhhUser), reason: jyhhS.lockReason };
  }

  publicUser(jyhhU: JyhhUserRow): JyhhSessionUser {
    return {
      id: jyhhU.id,
      username: jyhhU.username,
      displayName: jyhhU.display_name,
      role: jyhhU.role_key,
      roleName: JYHH_ROLE_LABELS[jyhhU.role_key],
      groupOrDept: jyhhU.group_or_dept,
      studentId: jyhhU.student_id,
      permissions: [...this.repo.permissionsOf(jyhhU.role_key)].sort(),
    };
  }

  session(jyhhWcId: number): Readonly<JyhhSession> | null {
    return this.sessions.get(jyhhWcId) ?? null;
  }

  requireActor(jyhhWcId: number, jyhhOpts: { allowRestricted?: boolean } = {}): JyhhUserActor {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS) throw new JyhhUnauthenticatedError('UNAUTHENTICATED');
    if (jyhhS.phase === 'locked') throw new JyhhUnauthenticatedError('AUTH_LOCKED');
    if (jyhhS.phase === 'restricted' && !jyhhOpts.allowRestricted) throw new JyhhUnauthenticatedError('PASSWORD_CHANGE_REQUIRED');
    if (Date.now() - jyhhS.createdAt > JYHH_SESSION_MAX_AGE_MS) {
      this.end(jyhhWcId, 'max-age');
      throw new JyhhUnauthenticatedError('UNAUTHENTICATED', 'La sesión expiró. Inicia sesión de nuevo.');
    }
    const jyhhU = this.repo.userById(jyhhS.userId);
    if (!jyhhU || jyhhU.deleted_at || jyhhU.status !== 'activo' || jyhhU.security_hold) {
      this.end(jyhhWcId, 'account-disabled');
      throw new JyhhUnauthenticatedError('UNAUTHENTICATED', 'La cuenta ya no está disponible. Inicia sesión de nuevo.');
    }
    if (jyhhU.credential_version !== jyhhS.credentialVersion) {
      this.end(jyhhWcId, 'credentials-changed');
      throw new JyhhUnauthenticatedError('UNAUTHENTICATED', 'Las credenciales cambiaron. Inicia sesión de nuevo.');
    }
    if (jyhhU.authz_version !== jyhhS.authzVersion) {
      jyhhS.authzVersion = jyhhU.authz_version;
      this.emit(jyhhWcId, 'changed');
    }
    return this.actorOf(jyhhU, jyhhS.id);
  }

  actorOf(jyhhU: JyhhUserRow, jyhhSessionId: string | null): JyhhUserActor {
    return {
      kind: 'user',
      userId: jyhhU.id,
      username: jyhhU.username,
      displayName: jyhhU.display_name,
      role: jyhhU.role_key,
      permissions: this.repo.permissionsOf(jyhhU.role_key),
      studentId: jyhhU.student_id,
      sessionId: jyhhSessionId,
    };
  }

  refreshAll(): void {
    for (const jyhhWcId of [...this.sessions.keys()]) {
      const jyhhS = this.sessions.get(jyhhWcId)!;
      if (jyhhS.phase === 'locked') continue;
      try {
        this.requireActor(jyhhWcId, { allowRestricted: true });
      } catch {
      }
    }
  }

  registerDataSession(jyhhWcId: number, jyhhDataSessionId: string): void {
    this.sessions.get(jyhhWcId)?.dataSessions.add(jyhhDataSessionId);
  }

  ownsDataSession(jyhhWcId: number, jyhhDataSessionId: string): boolean {
    return Boolean(this.sessions.get(jyhhWcId)?.dataSessions.has(jyhhDataSessionId));
  }

  private checkGlobalRate(): void {
    const jyhhNow = this.mono();
    const jyhhWait = this.lastAttemptMono + JYHH_GLOBAL_MIN_INTERVAL_MS - jyhhNow;
    if (jyhhWait > 0) throw new JyhhAuthError('RATE_LIMITED', 'Demasiados intentos seguidos. Espera un momento.', Math.ceil(jyhhWait));
    this.lastAttemptMono = jyhhNow;
  }

  private checkLock(jyhhScope: string): void {
    const jyhhT = this.repo.throttle(jyhhScope);
    const jyhhWallWait = jyhhT.locked_until ? Date.parse(jyhhT.locked_until) - Date.now() : 0;
    const jyhhMonoWait = (this.monoLocks.get(jyhhScope) ?? 0) - this.mono();
    const jyhhWait = Math.max(jyhhWallWait, jyhhMonoWait);
    if (jyhhWait > 0) {
      const jyhhMinutes = Math.ceil(jyhhWait / 60000);
      throw new JyhhAuthError('LOCKED_OUT', `Demasiados intentos fallidos. Inténtalo de nuevo en ${jyhhMinutes} minuto(s).`, jyhhWait);
    }
  }

  private registerFailure(jyhhScope: string, jyhhMax: number, jyhhBase: number, jyhhCap: number): void {
    const jyhhNow = this.ctx.now();
    const jyhhT = this.repo.throttle(jyhhScope);
    let jyhhFailures = jyhhT.failures + 1;
    let jyhhLockouts = jyhhT.lockouts;
    let jyhhLockedUntil: string | null = null;
    if (jyhhFailures >= jyhhMax) {
      jyhhLockouts += 1;
      jyhhFailures = 0;
      const jyhhMs = Math.min(jyhhCap, jyhhBase * 2 ** (jyhhLockouts - 1));
      jyhhLockedUntil = new Date(Date.now() + jyhhMs).toISOString();
      this.monoLocks.set(jyhhScope, this.mono() + jyhhMs);
    }
    this.repo.putThrottle(jyhhScope, { failures: jyhhFailures, lockouts: jyhhLockouts, locked_until: jyhhLockedUntil }, jyhhNow);
  }

  private clearFailures(jyhhScope: string): void {
    this.repo.clearThrottle(jyhhScope);
    this.monoLocks.delete(jyhhScope);
  }

  unlockAccount(jyhhUsername: string): void {
    this.clearFailures(`login:${jyhhNormalizeUsername(jyhhUsername)}`);
  }

  async setup(jyhhWcId: number, jyhhReq: JyhhSetupRequest): Promise<JyhhSetupResult> {
    const jyhhEmergency = this.adminRecoveryRequired() && !this.hasUsableAdminCode();
    if (this.repo.countUsers() > 0 && !jyhhEmergency) throw new JyhhAuthError('CONFLICT', 'La aplicación ya está configurada.');
    if (this.setupInFlight) throw new JyhhAuthError('CONFLICT', 'La configuración inicial ya está en curso.');
    this.setupInFlight = true;
    try {
      const jyhhUsername = jyhhValidateUsername(jyhhReq?.username);
      const jyhhDisplayName = jyhhValidateDisplayName(jyhhReq?.displayName);
      const jyhhPassword = jyhhCheckPassword(jyhhReq?.password, { username: jyhhUsername, displayName: jyhhDisplayName });
      const jyhhHash = await jyhhHashSecret(jyhhPassword);
      const jyhhCodes = Array.from({ length: JYHH_RECOVERY_CODE_COUNT }, () => jyhhNewRecoveryCode());
      const jyhhHashed: Array<{ publicId: string; hash: string }> = [];
      for (const jyhhC of jyhhCodes) jyhhHashed.push({ publicId: jyhhC.publicId, hash: await jyhhHashSecret(jyhhC.code) });
      const jyhhId = jyhhNewId();
      const jyhhNow = this.ctx.now();
      this.ctx.db
        .transaction(() => {
          const jyhhStillEmergency = this.adminRecoveryRequired() && !this.hasUsableAdminCode();
          if (this.repo.countUsers() > 0 && !jyhhStillEmergency) throw new JyhhAuthError('CONFLICT', 'La aplicación ya está configurada.');
          const jyhhMarker = this.repo.countUsers() === 0 ? JYHH_META_SETUP_COMPLETED : `emergency_recovery_${jyhhNow}`;
          try {
            this.ctx.db.prepare('INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)').run(jyhhMarker, jyhhId, jyhhNow);
          } catch {
            throw new JyhhAuthError('CONFLICT', 'La aplicación ya está configurada.');
          }
          if (this.repo.userByUsername(jyhhUsername)) throw new JyhhAuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
          this.repo.insertUser({ id: jyhhId, username: jyhhUsername, displayName: jyhhDisplayName, role: 'admin', groupOrDept: null, email: null, studentId: null, passwordHash: jyhhHash, mustChangePassword: false, createdBy: null, now: jyhhNow });
          this.repo.replaceRecoveryCodes(jyhhId, jyhhHashed, jyhhNow);
          jyhhBumpEpoch(this.ctx, jyhhNow);
          this.ctx.audit!.append({
            action: jyhhStillEmergency ? 'admin.emergencyRecovery' : 'auth.setup',
            outcome: 'ok',
            actorUsername: jyhhUsername,
            targetType: 'user',
            targetId: jyhhId,
            details: jyhhStillEmergency ? { motivo: 'ningún Administrador utilizable tras restaurar una copia' } : null,
          });
        })
        .immediate();
      this.ctx.onSecurityChange?.();
      const jyhhUser = this.repo.userById(jyhhId)!;
      this.start(jyhhWcId, jyhhUser);
      return { user: this.publicUser(jyhhUser), recoveryCodes: jyhhCodes.map((jyhhC) => jyhhC.code) };
    } finally {
      this.setupInFlight = false;
    }
  }

  private hasUsableAdminCode(): boolean {
    return Boolean(
      this.ctx.db
        .prepare(
          `SELECT 1 FROM recovery_codes c JOIN users u ON u.id = c.user_id JOIN roles r ON r.id = u.role_id
           WHERE r.key = 'admin' AND u.status = 'activo' AND u.deleted_at IS NULL AND c.used_at IS NULL
             AND c.generation = (SELECT max(generation) FROM recovery_codes WHERE user_id = u.id) LIMIT 1`
        )
        .get()
    );
  }

  async login(jyhhWcId: number, jyhhReq: JyhhLoginRequest): Promise<JyhhAuthState> {
    const jyhhTyped = typeof jyhhReq?.username === 'string' ? jyhhReq.username.slice(0, 64) : '';
    const jyhhPassword = typeof jyhhReq?.password === 'string' ? jyhhReq.password : '';
    const jyhhScope = `login:${jyhhNormalizeUsername(jyhhTyped)}`;
    this.checkGlobalRate();
    this.checkLock(jyhhScope);
    const jyhhUser = jyhhTyped ? this.repo.userByUsername(jyhhTyped) : null;
    let jyhhOk = false;
    let jyhhNeedsRehash = false;
    if (jyhhUser && jyhhPassword.length <= 1024) ({ ok: jyhhOk, needsRehash: jyhhNeedsRehash } = await jyhhVerifySecret(jyhhPassword, jyhhUser.password_hash));
    else await jyhhDummyVerify(jyhhPassword.slice(0, 1024));
    const jyhhFresh = jyhhUser ? this.repo.userById(jyhhUser.id) : null;
    if (!jyhhOk || !jyhhFresh || jyhhFresh.password_hash !== jyhhUser!.password_hash) {
      this.registerFailure(jyhhScope, JYHH_LOGIN_MAX_FAILURES, JYHH_LOGIN_LOCK_BASE_MS, JYHH_LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: jyhhTyped, targetType: 'user', targetId: jyhhFresh?.id ?? null, details: { motivo: 'credenciales incorrectas' } });
      throw new JyhhAuthError('AUTH_FAILED', 'Usuario o contraseña incorrectos.');
    }
    if (jyhhFresh.status !== 'activo' || jyhhFresh.deleted_at) {
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: jyhhTyped, targetType: 'user', targetId: jyhhFresh.id, details: { motivo: 'cuenta desactivada' } });
      throw new JyhhAuthError('FORBIDDEN', 'La cuenta está desactivada. Contacta con el Administrador.');
    }
    if (jyhhFresh.security_hold) {
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: jyhhTyped, targetType: 'user', targetId: jyhhFresh.id, details: { motivo: 'cuenta retenida tras restaurar una copia' } });
      throw new JyhhAuthError('FORBIDDEN', 'Por seguridad, un Administrador debe restablecer la contraseña de esta cuenta (se restauró una copia de la base).');
    }
    this.clearFailures(jyhhScope);
    const jyhhNow = this.ctx.now();
    if (jyhhNeedsRehash) this.repo.rehash(jyhhFresh.id, await jyhhHashSecret(jyhhPassword), jyhhNow);
    this.repo.touchLogin(jyhhFresh.id, jyhhNow);
    this.ctx.audit!.record({ action: 'auth.login', outcome: 'ok', actorUsername: jyhhFresh.username, targetType: 'user', targetId: jyhhFresh.id });
    this.start(jyhhWcId, this.repo.userById(jyhhFresh.id)!);
    return this.state(jyhhWcId);
  }

  private start(jyhhWcId: number, jyhhUser: JyhhUserRow): void {
    const jyhhOld = this.sessions.get(jyhhWcId);
    if (jyhhOld?.parkTimer) clearTimeout(jyhhOld.parkTimer);
    this.sessions.set(jyhhWcId, {
      id: randomUUID(),
      wcId: jyhhWcId,
      userId: jyhhUser.id,
      phase: jyhhUser.must_change_password ? 'restricted' : 'active',
      credentialVersion: jyhhUser.credential_version,
      authzVersion: jyhhUser.authz_version,
      createdAt: Date.now(),
      lockReason: null,
      parkOpen: false,
      parkTimer: null,
      dataSessions: new Set(),
    });
  }

  testLogin(jyhhWcId: number, jyhhUsername: string): boolean {
    if (!this.opts.testMode) return false;
    const jyhhU = this.repo.userByUsername(jyhhUsername);
    if (!jyhhU || jyhhU.status !== 'activo') return false;
    this.start(jyhhWcId, jyhhU);
    return true;
  }

  async recover(jyhhReq: JyhhRecoverRequest): Promise<{ recovered: true }> {
    const jyhhScope = 'recovery';
    this.checkGlobalRate();
    this.checkLock(jyhhScope);
    const jyhhTyped = typeof jyhhReq?.username === 'string' ? jyhhReq.username.slice(0, 64) : '';
    const jyhhUser = jyhhTyped ? this.repo.userByUsername(jyhhTyped) : null;
    const jyhhNewPassword = jyhhCheckPassword(jyhhReq?.newPassword, { username: jyhhUser?.username ?? jyhhTyped, displayName: jyhhUser?.display_name });
    const jyhhCode = jyhhNormalizeRecoveryCode(typeof jyhhReq?.code === 'string' ? jyhhReq.code.slice(0, 64) : '');
    const jyhhRow = jyhhCode ? this.repo.recoveryCode(jyhhCode.slice(0, 4)) : null;
    let jyhhOk = false;
    if (jyhhRow && jyhhUser && jyhhRow.user_id === jyhhUser.id && !jyhhRow.used_at) jyhhOk = (await jyhhVerifySecret(jyhhCode, jyhhRow.code_hash)).ok;
    else await jyhhDummyVerify(jyhhCode || 'x');
    const jyhhDeny = (jyhhMotivo: string) => {
      this.registerFailure(jyhhScope, JYHH_RECOVERY_MAX_FAILURES, JYHH_RECOVERY_LOCK_BASE_MS, JYHH_RECOVERY_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.recover', outcome: 'denied', actorUsername: jyhhTyped, targetType: 'user', targetId: jyhhUser?.id ?? null, details: { motivo: jyhhMotivo } });
      return new JyhhAuthError('AUTH_FAILED', 'El usuario o el código de recuperación no son válidos.');
    };
    if (!jyhhOk || !jyhhRow || !jyhhUser) throw jyhhDeny('código o usuario incorrecto');
    const jyhhHash = await jyhhHashSecret(jyhhNewPassword);
    const jyhhNow = this.ctx.now();
    let jyhhConsumed = false;
    this.ctx.db
      .transaction(() => {
        if (jyhhRow.generation !== this.repo.currentGeneration(jyhhUser.id)) return;
        if (!this.repo.consumeRecoveryCode(jyhhRow.id, jyhhNow)) return;
        this.repo.setPassword(jyhhUser.id, jyhhHash, false, jyhhNow);
        jyhhBumpEpoch(this.ctx, jyhhNow);
        this.ctx.audit!.append({ action: 'auth.recover', outcome: 'ok', actorUsername: jyhhUser.username, targetType: 'user', targetId: jyhhUser.id, details: { codigosRestantes: this.repo.remainingCodes(jyhhUser.id) } });
        jyhhConsumed = true;
      })
      .immediate();
    if (!jyhhConsumed) throw jyhhDeny('código ya utilizado o de una generación anterior');
    this.clearFailures(jyhhScope);
    this.clearFailures(`login:${jyhhUser.username_norm}`);
    this.ctx.onSecurityChange?.();
    this.endUserSessions(jyhhUser.id, 'credentials-changed');
    return { recovered: true };
  }

  async unlock(jyhhWcId: number, jyhhPassword: unknown): Promise<JyhhAuthState> {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS || jyhhS.phase !== 'locked') throw new JyhhAuthError('CONFLICT', 'No hay ninguna sesión bloqueada.');
    const jyhhUser = this.repo.userById(jyhhS.userId);
    if (!jyhhUser) {
      this.end(jyhhWcId, 'account-disabled');
      throw new JyhhUnauthenticatedError('UNAUTHENTICATED');
    }
    const jyhhScope = `login:${jyhhUser.username_norm}`;
    this.checkGlobalRate();
    this.checkLock(jyhhScope);
    const jyhhPw = typeof jyhhPassword === 'string' ? jyhhPassword.slice(0, 1024) : '';
    const { ok: jyhhOk } = await jyhhVerifySecret(jyhhPw, jyhhUser.password_hash);
    if (!jyhhOk) {
      this.registerFailure(jyhhScope, JYHH_LOGIN_MAX_FAILURES, JYHH_LOGIN_LOCK_BASE_MS, JYHH_LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.unlock', outcome: 'denied', actorUsername: jyhhUser.username, targetType: 'user', targetId: jyhhUser.id });
      try {
        this.checkLock(jyhhScope);
      } catch (jyhhE) {
        this.end(jyhhWcId, 'logout');
        throw jyhhE;
      }
      throw new JyhhAuthError('AUTH_FAILED', 'Contraseña incorrecta.');
    }
    this.clearFailures(jyhhScope);
    const jyhhCur = this.sessions.get(jyhhWcId);
    if (!jyhhCur || jyhhCur.id !== jyhhS.id) throw new JyhhUnauthenticatedError('UNAUTHENTICATED');
    jyhhCur.phase = jyhhUser.must_change_password ? 'restricted' : 'active';
    jyhhCur.lockReason = null;
    this.ctx.audit!.record({ action: 'auth.unlock', outcome: 'ok', actor: this.actorOf(jyhhUser, jyhhCur.id), targetType: 'user', targetId: jyhhUser.id });
    this.requireActor(jyhhWcId, { allowRestricted: true });
    return this.state(jyhhWcId);
  }

  async changePassword(jyhhWcId: number, jyhhReq: JyhhChangePasswordRequest): Promise<JyhhAuthState> {
    const jyhhActor = this.requireActor(jyhhWcId, { allowRestricted: true });
    const jyhhUser = this.repo.userById(jyhhActor.userId)!;
    const jyhhScope = `login:${jyhhUser.username_norm}`;
    this.checkGlobalRate();
    this.checkLock(jyhhScope);
    const jyhhNext = jyhhCheckPassword(jyhhReq?.newPassword, { username: jyhhUser.username, displayName: jyhhUser.display_name });
    const jyhhCurrent = typeof jyhhReq?.currentPassword === 'string' ? jyhhReq.currentPassword.slice(0, 1024) : '';
    const { ok: jyhhOk } = await jyhhVerifySecret(jyhhCurrent, jyhhUser.password_hash);
    if (!jyhhOk) {
      this.registerFailure(jyhhScope, JYHH_LOGIN_MAX_FAILURES, JYHH_LOGIN_LOCK_BASE_MS, JYHH_LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.changePassword', outcome: 'denied', actor: jyhhActor, targetType: 'user', targetId: jyhhUser.id });
      throw new JyhhAuthError('AUTH_FAILED', 'La contraseña actual no es correcta.');
    }
    if (jyhhCurrent.normalize('NFC') === jyhhNext) throw new JyhhPasswordPolicyError('La nueva contraseña debe ser distinta de la actual.');
    const jyhhHash = await jyhhHashSecret(jyhhNext);
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS || jyhhS.userId !== jyhhUser.id || this.repo.userById(jyhhUser.id)!.credential_version !== jyhhS.credentialVersion) throw new JyhhUnauthenticatedError('UNAUTHENTICATED');
    const jyhhNow = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.repo.setPassword(jyhhUser.id, jyhhHash, false, jyhhNow);
      jyhhBumpEpoch(this.ctx, jyhhNow);
      this.ctx.audit!.append({ action: 'auth.changePassword', outcome: 'ok', actor: jyhhActor, targetType: 'user', targetId: jyhhUser.id });
    })();
    this.clearFailures(jyhhScope);
    this.ctx.onSecurityChange?.();
    const jyhhUpdated = this.repo.userById(jyhhUser.id)!;
    this.endUserSessions(jyhhUser.id, 'credentials-changed', jyhhWcId);
    jyhhS.credentialVersion = jyhhUpdated.credential_version;
    jyhhS.phase = 'active';
    return this.state(jyhhWcId);
  }

  logout(jyhhWcId: number): void {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS) return;
    const jyhhUser = this.repo.userById(jyhhS.userId);
    this.ctx.audit!.record({ action: 'auth.logout', outcome: 'ok', actor: jyhhUser ? this.actorOf(jyhhUser, jyhhS.id) : null, targetType: 'user', targetId: jyhhS.userId });
    this.end(jyhhWcId, 'logout', false);
  }

  end(jyhhWcId: number, jyhhReason: JyhhLockReason, jyhhNotify = true): void {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS) return;
    if (jyhhS.parkTimer) clearTimeout(jyhhS.parkTimer);
    this.sessions.delete(jyhhWcId);
    if (jyhhReason !== 'logout') {
      this.ctx.audit!.record({ action: 'auth.sessionEnded', outcome: 'ok', actorUsername: this.repo.userById(jyhhS.userId)?.username ?? null, targetType: 'user', targetId: jyhhS.userId, details: { motivo: jyhhReason } });
    }
    if (jyhhNotify) this.opts.windowOps.send(jyhhWcId, 'auth:event', { type: 'ended', state: { ...this.state(jyhhWcId), reason: jyhhReason } });
    void this.opts.windowOps.resetWindow(jyhhWcId);
  }

  endUserSessions(jyhhUserId: string, jyhhReason: JyhhLockReason, jyhhExceptWcId?: number): void {
    for (const [jyhhWcId, jyhhS] of [...this.sessions]) if (jyhhS.userId === jyhhUserId && jyhhWcId !== jyhhExceptWcId) this.end(jyhhWcId, jyhhReason);
  }

  lock(jyhhWcId: number, jyhhReason: JyhhLockReason): void {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS || jyhhS.phase === 'locked') return;
    jyhhS.phase = 'locked';
    jyhhS.lockReason = jyhhReason;
    jyhhS.parkOpen = true;
    this.ctx.audit!.record({ action: 'auth.lock', outcome: 'ok', actorUsername: this.repo.userById(jyhhS.userId)?.username ?? null, targetType: 'user', targetId: jyhhS.userId, details: { motivo: jyhhReason } });
    this.opts.windowOps.send(jyhhWcId, 'auth:event', { type: 'locked', state: this.state(jyhhWcId) });
    jyhhS.parkTimer = setTimeout(() => this.closePark(jyhhWcId, jyhhS.id), JYHH_PARK_WINDOW_MS);
  }

  lockAll(jyhhReason: JyhhLockReason): void {
    for (const jyhhWcId of [...this.sessions.keys()]) this.lock(jyhhWcId, jyhhReason);
  }

  takePark(jyhhWcId: number): JyhhUserActor {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS || jyhhS.phase !== 'locked' || !jyhhS.parkOpen) throw new JyhhAuthError('FORBIDDEN', 'No se pueden guardar operaciones en este momento.');
    jyhhS.parkOpen = false;
    const jyhhU = this.repo.userById(jyhhS.userId);
    if (!jyhhU || jyhhU.status !== 'activo' || jyhhU.security_hold || jyhhU.credential_version !== jyhhS.credentialVersion) throw new JyhhAuthError('FORBIDDEN', 'La cuenta ya no está disponible.');
    return this.actorOf(jyhhU, jyhhS.id);
  }

  closePark(jyhhWcId: number, jyhhSessionId: string): void {
    const jyhhS = this.sessions.get(jyhhWcId);
    if (!jyhhS || jyhhS.id !== jyhhSessionId) return;
    if (jyhhS.parkTimer) clearTimeout(jyhhS.parkTimer);
    jyhhS.parkTimer = null;
    jyhhS.parkOpen = false;
    jyhhS.dataSessions.clear();
    void this.opts.windowOps.resetWindow(jyhhWcId);
  }

  idleTick(jyhhSystemIdleSeconds: number, jyhhFocus: (wcId: number) => { focused: boolean; blurredAt: number | null }): void {
    const jyhhLimit = this.idleMs();
    for (const [jyhhWcId, jyhhS] of [...this.sessions]) {
      if (Date.now() - jyhhS.createdAt > JYHH_SESSION_MAX_AGE_MS) {
        this.end(jyhhWcId, 'max-age');
        continue;
      }
      if (jyhhS.phase === 'locked') continue;
      if (jyhhSystemIdleSeconds * 1000 >= jyhhLimit) {
        this.lock(jyhhWcId, 'idle');
        continue;
      }
      const jyhhF = jyhhFocus(jyhhWcId);
      if (!jyhhF.focused && jyhhF.blurredAt !== null && Date.now() - jyhhF.blurredAt >= jyhhLimit) this.lock(jyhhWcId, 'blur');
    }
  }

  private emit(jyhhWcId: number, jyhhType: 'changed' | 'locked' | 'ended'): void {
    this.opts.windowOps.send(jyhhWcId, 'auth:event', { type: jyhhType, state: this.state(jyhhWcId) });
  }

  notifyChanged(jyhhWcId: number): void {
    this.emit(jyhhWcId, 'changed');
  }

  async newTemporaryPassword(): Promise<{ plain: string; hash: string }> {
    const jyhhPlain = jyhhTemporaryPassword();
    return { plain: jyhhPlain, hash: await jyhhHashSecret(jyhhPlain) };
  }

  async regenerateCodes(jyhhWcId: number, jyhhCurrentPassword: unknown): Promise<string[]> {
    const jyhhActor = this.requireActor(jyhhWcId);
    const jyhhUser = this.repo.userById(jyhhActor.userId)!;
    const { ok: jyhhOk } = await jyhhVerifySecret(typeof jyhhCurrentPassword === 'string' ? jyhhCurrentPassword.slice(0, 1024) : '', jyhhUser.password_hash);
    if (!jyhhOk) {
      this.registerFailure(`login:${jyhhUser.username_norm}`, JYHH_LOGIN_MAX_FAILURES, JYHH_LOGIN_LOCK_BASE_MS, JYHH_LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.recoveryCodes', outcome: 'denied', actor: jyhhActor, targetType: 'user', targetId: jyhhUser.id });
      throw new JyhhAuthError('AUTH_FAILED', 'La contraseña actual no es correcta.');
    }
    const jyhhCodes = Array.from({ length: JYHH_RECOVERY_CODE_COUNT }, () => jyhhNewRecoveryCode());
    const jyhhHashed: Array<{ publicId: string; hash: string }> = [];
    for (const jyhhC of jyhhCodes) jyhhHashed.push({ publicId: jyhhC.publicId, hash: await jyhhHashSecret(jyhhC.code) });
    this.requireActor(jyhhWcId);
    const jyhhNow = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.repo.replaceRecoveryCodes(jyhhUser.id, jyhhHashed, jyhhNow);
      jyhhBumpEpoch(this.ctx, jyhhNow);
      this.ctx.audit!.append({ action: 'auth.recoveryCodes', outcome: 'ok', actor: jyhhActor, targetType: 'user', targetId: jyhhUser.id });
    })();
    this.ctx.onSecurityChange?.();
    return jyhhCodes.map((jyhhC) => jyhhC.code);
  }
}

export function jyhhRoleLabel(jyhhR: JyhhRoleKey): string {
  return JYHH_ROLE_LABELS[jyhhR];
}
