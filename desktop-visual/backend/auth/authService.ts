// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Autenticación y sesiones (proceso principal).
//
// - La sesión vive en memoria, ligada al webContents de la ventana. La interfaz solo recibe AuthState.
// - Cada petición protegida pasa por requireActor(): sesión activa, cuenta activa sin retención,
//   credential_version igual (si no, la sesión TERMINA) y authz_version (si cambió, se actualizan los permisos).
// - Inactividad: la mide el proceso principal (powerMonitor + foco de la ventana), nunca la interfaz.
// - Al bloquear: la interfaz guarda lo pendiente en el diario (auth:park, una sola vez y con autorización)
//   y la ventana se RECARGA: no quedan datos privados, grabaciones ni recursos en memoria.
import { randomUUID } from 'node:crypto';
import type { AuthState, ChangePasswordRequest, LoginRequest, RecoverRequest, SessionUser, SetupRequest, SetupResult } from '../../frontend/shared/auth.ts';
import { IDLE_MINUTES_DEFAULT, IDLE_MINUTES_MAX, IDLE_MINUTES_MIN } from '../../frontend/shared/auth.ts';
import { ROLE_LABELS, type RoleKey } from '../../frontend/shared/permissions.ts';
import type { DbContext } from '../services/context.ts';
import { SecurityRepository, normalizeUsername, type UserRow } from '../repositories/securityRepository.ts';
import { UnauthenticatedError, type UserActor } from '../security/actor.ts';
import { bumpEpoch } from '../security/securityLedger.ts';
import { newId } from '../system/installation.ts';
import { dummyVerify, hashSecret, newRecoveryCode, normalizeRecoveryCode, temporaryPassword, verifySecret } from './passwords.ts';
import { checkPassword, PasswordPolicyError } from './passwordPolicy.ts';

export const SETTING_IDLE_MINUTES = 'security.idleMinutes';
export const META_SETUP_COMPLETED = 'setup_completed';
export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_BASE_MS = 5 * 60 * 1000;
const LOGIN_LOCK_MAX_MS = 60 * 60 * 1000;
const RECOVERY_MAX_FAILURES = 5;
const RECOVERY_LOCK_BASE_MS = 15 * 60 * 1000;
const RECOVERY_LOCK_MAX_MS = 4 * 60 * 60 * 1000;
const GLOBAL_MIN_INTERVAL_MS = 1000;
const RECOVERY_CODE_COUNT = 10;
const PARK_WINDOW_MS = 3000;

export class AuthError extends Error {
  constructor(
    readonly code: 'AUTH_FAILED' | 'LOCKED_OUT' | 'RATE_LIMITED' | 'CONFLICT' | 'VALIDATION' | 'FORBIDDEN' | 'NOT_FOUND',
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export interface WindowOps {
  send(wcId: number, channel: string, payload: unknown): void;
  /** Limpia cachés y almacenamiento privado (NO el localStorage anterior, regla de la etapa 1) y recarga. */
  resetWindow(wcId: number): Promise<void>;
}

export type LockReason = NonNullable<AuthState['reason']>;

interface Session {
  id: string;
  wcId: number;
  userId: string;
  phase: 'restricted' | 'active' | 'locked';
  credentialVersion: number;
  authzVersion: number;
  createdAt: number;
  lockReason: LockReason | null;
  parkOpen: boolean;
  parkTimer: NodeJS.Timeout | null;
  /** Sesiones de datos (bootstrap) abiertas con esta sesión: un renderer anterior no puede reutilizarlas. */
  dataSessions: Set<string>;
}

export interface AuthOptions {
  testMode: boolean;
  log: (m: string) => void;
  windowOps: WindowOps;
  /** Reloj monótono (ms) para límites en memoria: un cambio de hora del sistema no los salta. */
  monotonic?: () => number;
  /** Solo pruebas sin empaquetar: inactividad en ms. */
  testIdleMs?: number;
}

const USERNAME_RE = /^[\p{L}\p{N}._-]{3,64}$/u;

export function validateUsername(u: unknown): string {
  if (typeof u !== 'string' || !USERNAME_RE.test(u.normalize('NFC').trim())) {
    throw new AuthError('VALIDATION', 'El usuario debe tener de 3 a 64 caracteres: letras, números, punto, guion o guion bajo.');
  }
  return u.normalize('NFC').trim();
}

export function validateDisplayName(n: unknown): string {
  if (typeof n !== 'string' || n.trim().length < 2 || n.trim().length > 80) throw new AuthError('VALIDATION', 'El nombre debe tener de 2 a 80 caracteres.');
  return n.trim();
}

export class AuthService {
  private readonly sessions = new Map<number, Session>();
  private readonly monoLocks = new Map<string, number>();
  private lastAttemptMono = -Infinity;
  private setupInFlight = false;
  readonly repo: SecurityRepository;

  constructor(
    private readonly ctx: DbContext,
    private readonly opts: AuthOptions,
  ) {
    if (!ctx.security || !ctx.audit) throw new Error('Seguridad no inicializada (migración 0002).');
    this.repo = ctx.security;
  }

  private mono(): number {
    return this.opts.monotonic ? this.opts.monotonic() : performance.now();
  }

  // ------------------------------------------------------------------ estado
  idleMinutes(): number {
    const v = Number(this.ctx.system.setting<number>(SETTING_IDLE_MINUTES) ?? IDLE_MINUTES_DEFAULT);
    return Math.min(IDLE_MINUTES_MAX, Math.max(IDLE_MINUTES_MIN, Number.isFinite(v) ? v : IDLE_MINUTES_DEFAULT));
  }

  idleMs(): number {
    return this.opts.testMode && this.opts.testIdleMs ? this.opts.testIdleMs : this.idleMinutes() * 60_000;
  }

  /** Recuperación administrativa: ningún Administrador utilizable (p. ej. tras restaurar una copia). */
  adminRecoveryRequired(): boolean {
    return this.repo.countUsers() > 0 && this.repo.activeAdminCount() === 0;
  }

  state(wcId: number): AuthState {
    const s = this.sessions.get(wcId);
    const base = { idleMinutes: this.idleMinutes(), ...(this.opts.testMode ? { testMode: true } : {}) };
    if (this.repo.countUsers() === 0) return { ...base, phase: 'needsSetup', user: null };
    if (!s) return { ...base, phase: 'loggedOut', user: null, adminRecoveryRequired: this.adminRecoveryRequired() };
    const user = this.repo.userById(s.userId);
    if (!user) return { ...base, phase: 'loggedOut', user: null };
    return { ...base, phase: s.phase, user: this.publicUser(user), reason: s.lockReason };
  }

  publicUser(u: UserRow): SessionUser {
    return {
      id: u.id,
      username: u.username,
      displayName: u.display_name,
      role: u.role_key,
      roleName: ROLE_LABELS[u.role_key],
      groupOrDept: u.group_or_dept,
      studentId: u.student_id,
      permissions: [...this.repo.permissionsOf(u.role_key)].sort(),
    };
  }

  session(wcId: number): Readonly<Session> | null {
    return this.sessions.get(wcId) ?? null;
  }

  // ------------------------------------------------------------------ guardia de cada petición
  /**
   * Devuelve el actor de la sesión o lanza UnauthenticatedError. Comprueba en CADA petición el estado real
   * de la cuenta: desactivación o nuevas credenciales terminan la sesión; nuevos permisos se aplican.
   */
  requireActor(wcId: number, opts: { allowRestricted?: boolean } = {}): UserActor {
    const s = this.sessions.get(wcId);
    if (!s) throw new UnauthenticatedError('UNAUTHENTICATED');
    if (s.phase === 'locked') throw new UnauthenticatedError('AUTH_LOCKED');
    if (s.phase === 'restricted' && !opts.allowRestricted) throw new UnauthenticatedError('PASSWORD_CHANGE_REQUIRED');
    if (Date.now() - s.createdAt > SESSION_MAX_AGE_MS) {
      this.end(wcId, 'max-age');
      throw new UnauthenticatedError('UNAUTHENTICATED', 'La sesión expiró. Inicia sesión de nuevo.');
    }
    const u = this.repo.userById(s.userId);
    if (!u || u.deleted_at || u.status !== 'activo' || u.security_hold) {
      this.end(wcId, 'account-disabled');
      throw new UnauthenticatedError('UNAUTHENTICATED', 'La cuenta ya no está disponible. Inicia sesión de nuevo.');
    }
    if (u.credential_version !== s.credentialVersion) {
      this.end(wcId, 'credentials-changed');
      throw new UnauthenticatedError('UNAUTHENTICATED', 'Las credenciales cambiaron. Inicia sesión de nuevo.');
    }
    if (u.authz_version !== s.authzVersion) {
      s.authzVersion = u.authz_version;
      this.emit(wcId, 'changed');
    }
    return this.actorOf(u, s.id);
  }

  actorOf(u: UserRow, sessionId: string | null): UserActor {
    return {
      kind: 'user',
      userId: u.id,
      username: u.username,
      displayName: u.display_name,
      role: u.role_key,
      permissions: this.repo.permissionsOf(u.role_key),
      studentId: u.student_id,
      sessionId,
    };
  }

  /** Recorre las sesiones abiertas aplicando cambios de cuenta/permisos de inmediato (tras un cambio de seguridad). */
  refreshAll(): void {
    for (const wcId of [...this.sessions.keys()]) {
      const s = this.sessions.get(wcId)!;
      if (s.phase === 'locked') continue;
      try {
        this.requireActor(wcId, { allowRestricted: true });
      } catch {
        /* requireActor ya terminó la sesión si correspondía */
      }
    }
  }

  registerDataSession(wcId: number, dataSessionId: string): void {
    this.sessions.get(wcId)?.dataSessions.add(dataSessionId);
  }

  ownsDataSession(wcId: number, dataSessionId: string): boolean {
    return Boolean(this.sessions.get(wcId)?.dataSessions.has(dataSessionId));
  }

  // ------------------------------------------------------------------ límites de intentos
  private checkGlobalRate(): void {
    const now = this.mono();
    const wait = this.lastAttemptMono + GLOBAL_MIN_INTERVAL_MS - now;
    if (wait > 0) throw new AuthError('RATE_LIMITED', 'Demasiados intentos seguidos. Espera un momento.', Math.ceil(wait));
    this.lastAttemptMono = now;
  }

  private checkLock(scope: string): void {
    const t = this.repo.throttle(scope);
    const wallWait = t.locked_until ? Date.parse(t.locked_until) - Date.now() : 0;
    const monoWait = (this.monoLocks.get(scope) ?? 0) - this.mono();
    const wait = Math.max(wallWait, monoWait);
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60000);
      throw new AuthError('LOCKED_OUT', `Demasiados intentos fallidos. Inténtalo de nuevo en ${minutes} minuto(s).`, wait);
    }
  }

  private registerFailure(scope: string, max: number, base: number, cap: number): void {
    const now = this.ctx.now();
    const t = this.repo.throttle(scope);
    let failures = t.failures + 1;
    let lockouts = t.lockouts;
    let lockedUntil: string | null = null;
    if (failures >= max) {
      lockouts += 1;
      failures = 0;
      const ms = Math.min(cap, base * 2 ** (lockouts - 1));
      lockedUntil = new Date(Date.now() + ms).toISOString();
      this.monoLocks.set(scope, this.mono() + ms);
    }
    this.repo.putThrottle(scope, { failures, lockouts, locked_until: lockedUntil }, now);
  }

  private clearFailures(scope: string): void {
    this.repo.clearThrottle(scope);
    this.monoLocks.delete(scope);
  }

  /** Desbloqueo de una cuenta por el Administrador. */
  unlockAccount(username: string): void {
    this.clearFailures(`login:${normalizeUsername(username)}`);
  }

  // ------------------------------------------------------------------ configuración inicial
  async setup(wcId: number, req: SetupRequest): Promise<SetupResult> {
    const emergency = this.adminRecoveryRequired() && !this.hasUsableAdminCode();
    if (this.repo.countUsers() > 0 && !emergency) throw new AuthError('CONFLICT', 'La aplicación ya está configurada.');
    if (this.setupInFlight) throw new AuthError('CONFLICT', 'La configuración inicial ya está en curso.');
    this.setupInFlight = true;
    try {
      const username = validateUsername(req?.username);
      const displayName = validateDisplayName(req?.displayName);
      const password = checkPassword(req?.password, { username, displayName });
      const hash = await hashSecret(password);
      const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => newRecoveryCode());
      const hashed: Array<{ publicId: string; hash: string }> = [];
      for (const c of codes) hashed.push({ publicId: c.publicId, hash: await hashSecret(c.code) });
      const id = newId();
      const now = this.ctx.now();
      // BEGIN IMMEDIATE: una configuración simultánea (otra instancia, otra ventana) no puede intercalarse
      this.ctx.db
        .transaction(() => {
          const stillEmergency = this.adminRecoveryRequired() && !this.hasUsableAdminCode();
          if (this.repo.countUsers() > 0 && !stillEmergency) throw new AuthError('CONFLICT', 'La aplicación ya está configurada.');
          const marker = this.repo.countUsers() === 0 ? META_SETUP_COMPLETED : `emergency_recovery_${now}`;
          try {
            this.ctx.db.prepare('INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)').run(marker, id, now);
          } catch {
            throw new AuthError('CONFLICT', 'La aplicación ya está configurada.');
          }
          if (this.repo.userByUsername(username)) throw new AuthError('CONFLICT', 'Ese nombre de usuario ya existe.');
          this.repo.insertUser({ id, username, displayName, role: 'admin', groupOrDept: null, email: null, studentId: null, passwordHash: hash, mustChangePassword: false, createdBy: null, now });
          this.repo.replaceRecoveryCodes(id, hashed, now);
          bumpEpoch(this.ctx, now);
          this.ctx.audit!.append({
            action: stillEmergency ? 'admin.emergencyRecovery' : 'auth.setup',
            outcome: 'ok',
            actorUsername: username,
            targetType: 'user',
            targetId: id,
            details: stillEmergency ? { motivo: 'ningún Administrador utilizable tras restaurar una copia' } : null,
          });
        })
        .immediate();
      this.ctx.onSecurityChange?.();
      const user = this.repo.userById(id)!;
      this.start(wcId, user);
      return { user: this.publicUser(user), recoveryCodes: codes.map((c) => c.code) };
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

  // ------------------------------------------------------------------ inicio de sesión
  async login(wcId: number, req: LoginRequest): Promise<AuthState> {
    const typed = typeof req?.username === 'string' ? req.username.slice(0, 64) : '';
    const password = typeof req?.password === 'string' ? req.password : '';
    const scope = `login:${normalizeUsername(typed)}`;
    this.checkGlobalRate();
    this.checkLock(scope);
    const user = typed ? this.repo.userByUsername(typed) : null;
    let ok = false;
    let needsRehash = false;
    if (user && password.length <= 1024) ({ ok, needsRehash } = await verifySecret(password, user.password_hash));
    else await dummyVerify(password.slice(0, 1024));
    // Tras la espera se vuelve a leer la cuenta: pudo cambiar mientras se verificaba
    const fresh = user ? this.repo.userById(user.id) : null;
    if (!ok || !fresh || fresh.password_hash !== user!.password_hash) {
      this.registerFailure(scope, LOGIN_MAX_FAILURES, LOGIN_LOCK_BASE_MS, LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: typed, targetType: 'user', targetId: fresh?.id ?? null, details: { motivo: 'credenciales incorrectas' } });
      throw new AuthError('AUTH_FAILED', 'Usuario o contraseña incorrectos.');
    }
    if (fresh.status !== 'activo' || fresh.deleted_at) {
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: typed, targetType: 'user', targetId: fresh.id, details: { motivo: 'cuenta desactivada' } });
      throw new AuthError('FORBIDDEN', 'La cuenta está desactivada. Contacta con el Administrador.');
    }
    if (fresh.security_hold) {
      this.ctx.audit!.record({ action: 'auth.login', outcome: 'denied', actorUsername: typed, targetType: 'user', targetId: fresh.id, details: { motivo: 'cuenta retenida tras restaurar una copia' } });
      throw new AuthError('FORBIDDEN', 'Por seguridad, un Administrador debe restablecer la contraseña de esta cuenta (se restauró una copia de la base).');
    }
    this.clearFailures(scope);
    const now = this.ctx.now();
    if (needsRehash) this.repo.rehash(fresh.id, await hashSecret(password), now);
    this.repo.touchLogin(fresh.id, now);
    this.ctx.audit!.record({ action: 'auth.login', outcome: 'ok', actorUsername: fresh.username, targetType: 'user', targetId: fresh.id });
    this.start(wcId, this.repo.userById(fresh.id)!);
    return this.state(wcId);
  }

  private start(wcId: number, user: UserRow): void {
    const old = this.sessions.get(wcId);
    if (old?.parkTimer) clearTimeout(old.parkTimer);
    this.sessions.set(wcId, {
      id: randomUUID(),
      wcId,
      userId: user.id,
      phase: user.must_change_password ? 'restricted' : 'active',
      credentialVersion: user.credential_version,
      authzVersion: user.authz_version,
      createdAt: Date.now(),
      lockReason: null,
      parkOpen: false,
      parkTimer: null,
      dataSessions: new Set(),
    });
  }

  /** Solo pruebas sin empaquetar: abre la sesión de una cuenta de prueba sin contraseña. */
  testLogin(wcId: number, username: string): boolean {
    if (!this.opts.testMode) return false;
    const u = this.repo.userByUsername(username);
    if (!u || u.status !== 'activo') return false;
    this.start(wcId, u);
    return true;
  }

  // ------------------------------------------------------------------ recuperación con código
  async recover(req: RecoverRequest): Promise<{ recovered: true }> {
    const scope = 'recovery';
    this.checkGlobalRate();
    this.checkLock(scope);
    const typed = typeof req?.username === 'string' ? req.username.slice(0, 64) : '';
    const user = typed ? this.repo.userByUsername(typed) : null;
    const newPassword = checkPassword(req?.newPassword, { username: user?.username ?? typed, displayName: user?.display_name });
    const code = normalizeRecoveryCode(typeof req?.code === 'string' ? req.code.slice(0, 64) : '');
    const row = code ? this.repo.recoveryCode(code.slice(0, 4)) : null;
    let ok = false;
    if (row && user && row.user_id === user.id && !row.used_at) ok = (await verifySecret(code, row.code_hash)).ok;
    else await dummyVerify(code || 'x');
    const deny = (motivo: string) => {
      this.registerFailure(scope, RECOVERY_MAX_FAILURES, RECOVERY_LOCK_BASE_MS, RECOVERY_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.recover', outcome: 'denied', actorUsername: typed, targetType: 'user', targetId: user?.id ?? null, details: { motivo } });
      return new AuthError('AUTH_FAILED', 'El usuario o el código de recuperación no son válidos.');
    };
    if (!ok || !row || !user) throw deny('código o usuario incorrecto');
    const hash = await hashSecret(newPassword);
    const now = this.ctx.now();
    let consumed = false;
    this.ctx.db
      .transaction(() => {
        // Consumo atómico: una segunda recuperación simultánea con el mismo código no marca nada
        if (row.generation !== this.repo.currentGeneration(user.id)) return;
        if (!this.repo.consumeRecoveryCode(row.id, now)) return;
        this.repo.setPassword(user.id, hash, false, now);
        bumpEpoch(this.ctx, now);
        this.ctx.audit!.append({ action: 'auth.recover', outcome: 'ok', actorUsername: user.username, targetType: 'user', targetId: user.id, details: { codigosRestantes: this.repo.remainingCodes(user.id) } });
        consumed = true;
      })
      .immediate();
    if (!consumed) throw deny('código ya utilizado o de una generación anterior');
    this.clearFailures(scope);
    this.clearFailures(`login:${user.username_norm}`);
    this.ctx.onSecurityChange?.();
    this.endUserSessions(user.id, 'credentials-changed');
    return { recovered: true };
  }

  // ------------------------------------------------------------------ desbloqueo y cambio de contraseña
  async unlock(wcId: number, password: unknown): Promise<AuthState> {
    const s = this.sessions.get(wcId);
    if (!s || s.phase !== 'locked') throw new AuthError('CONFLICT', 'No hay ninguna sesión bloqueada.');
    const user = this.repo.userById(s.userId);
    if (!user) {
      this.end(wcId, 'account-disabled');
      throw new UnauthenticatedError('UNAUTHENTICATED');
    }
    const scope = `login:${user.username_norm}`;
    this.checkGlobalRate();
    this.checkLock(scope);
    const pw = typeof password === 'string' ? password.slice(0, 1024) : '';
    const { ok } = await verifySecret(pw, user.password_hash);
    if (!ok) {
      this.registerFailure(scope, LOGIN_MAX_FAILURES, LOGIN_LOCK_BASE_MS, LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.unlock', outcome: 'denied', actorUsername: user.username, targetType: 'user', targetId: user.id });
      try {
        this.checkLock(scope);
      } catch (e) {
        this.end(wcId, 'logout'); // se agotaron los intentos: la sesión bloqueada se cierra
        throw e;
      }
      throw new AuthError('AUTH_FAILED', 'Contraseña incorrecta.');
    }
    this.clearFailures(scope);
    const cur = this.sessions.get(wcId);
    if (!cur || cur.id !== s.id) throw new UnauthenticatedError('UNAUTHENTICATED');
    cur.phase = user.must_change_password ? 'restricted' : 'active';
    cur.lockReason = null;
    this.ctx.audit!.record({ action: 'auth.unlock', outcome: 'ok', actor: this.actorOf(user, cur.id), targetType: 'user', targetId: user.id });
    // Comprueba cuenta y credenciales actuales (pudieron cambiar durante el bloqueo)
    this.requireActor(wcId, { allowRestricted: true });
    return this.state(wcId);
  }

  async changePassword(wcId: number, req: ChangePasswordRequest): Promise<AuthState> {
    const actor = this.requireActor(wcId, { allowRestricted: true });
    const user = this.repo.userById(actor.userId)!;
    const scope = `login:${user.username_norm}`;
    this.checkGlobalRate();
    this.checkLock(scope);
    const next = checkPassword(req?.newPassword, { username: user.username, displayName: user.display_name });
    const current = typeof req?.currentPassword === 'string' ? req.currentPassword.slice(0, 1024) : '';
    const { ok } = await verifySecret(current, user.password_hash);
    if (!ok) {
      this.registerFailure(scope, LOGIN_MAX_FAILURES, LOGIN_LOCK_BASE_MS, LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.changePassword', outcome: 'denied', actor, targetType: 'user', targetId: user.id });
      throw new AuthError('AUTH_FAILED', 'La contraseña actual no es correcta.');
    }
    if (current.normalize('NFC') === next) throw new PasswordPolicyError('La nueva contraseña debe ser distinta de la actual.');
    const hash = await hashSecret(next);
    // Revalidación tras la espera: la sesión debe seguir siendo la misma
    const s = this.sessions.get(wcId);
    if (!s || s.userId !== user.id || this.repo.userById(user.id)!.credential_version !== s.credentialVersion) throw new UnauthenticatedError('UNAUTHENTICATED');
    const now = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.repo.setPassword(user.id, hash, false, now);
      bumpEpoch(this.ctx, now);
      this.ctx.audit!.append({ action: 'auth.changePassword', outcome: 'ok', actor, targetType: 'user', targetId: user.id });
    })();
    this.clearFailures(scope);
    this.ctx.onSecurityChange?.();
    // Esta sesión continúa con la nueva versión; cualquier otra del mismo usuario termina
    const updated = this.repo.userById(user.id)!;
    this.endUserSessions(user.id, 'credentials-changed', wcId);
    s.credentialVersion = updated.credential_version;
    s.phase = 'active';
    return this.state(wcId);
  }

  // ------------------------------------------------------------------ cierre, bloqueo y diario de la sesión bloqueada
  logout(wcId: number): void {
    const s = this.sessions.get(wcId);
    if (!s) return;
    const user = this.repo.userById(s.userId);
    this.ctx.audit!.record({ action: 'auth.logout', outcome: 'ok', actor: user ? this.actorOf(user, s.id) : null, targetType: 'user', targetId: s.userId });
    this.end(wcId, 'logout', false);
  }

  /** Termina la sesión: la ventana se limpia y se recarga (los datos privados desaparecen de memoria). */
  end(wcId: number, reason: LockReason, notify = true): void {
    const s = this.sessions.get(wcId);
    if (!s) return;
    if (s.parkTimer) clearTimeout(s.parkTimer);
    this.sessions.delete(wcId);
    if (reason !== 'logout') {
      this.ctx.audit!.record({ action: 'auth.sessionEnded', outcome: 'ok', actorUsername: this.repo.userById(s.userId)?.username ?? null, targetType: 'user', targetId: s.userId, details: { motivo: reason } });
    }
    if (notify) this.opts.windowOps.send(wcId, 'auth:event', { type: 'ended', state: { ...this.state(wcId), reason } });
    void this.opts.windowOps.resetWindow(wcId);
  }

  endUserSessions(userId: string, reason: LockReason, exceptWcId?: number): void {
    for (const [wcId, s] of [...this.sessions]) if (s.userId === userId && wcId !== exceptWcId) this.end(wcId, reason);
  }

  lock(wcId: number, reason: LockReason): void {
    const s = this.sessions.get(wcId);
    if (!s || s.phase === 'locked') return;
    s.phase = 'locked';
    s.lockReason = reason;
    s.parkOpen = true;
    this.ctx.audit!.record({ action: 'auth.lock', outcome: 'ok', actorUsername: this.repo.userById(s.userId)?.username ?? null, targetType: 'user', targetId: s.userId, details: { motivo: reason } });
    this.opts.windowOps.send(wcId, 'auth:event', { type: 'locked', state: this.state(wcId) });
    // La interfaz dispone de unos segundos para guardar lo pendiente en el diario; después se recarga SIEMPRE
    s.parkTimer = setTimeout(() => this.closePark(wcId, s.id), PARK_WINDOW_MS);
  }

  lockAll(reason: LockReason): void {
    for (const wcId of [...this.sessions.keys()]) this.lock(wcId, reason);
  }

  /** auth:park: una sola vez por bloqueo y solo durante la ventana de bloqueo. */
  takePark(wcId: number): UserActor {
    const s = this.sessions.get(wcId);
    if (!s || s.phase !== 'locked' || !s.parkOpen) throw new AuthError('FORBIDDEN', 'No se pueden guardar operaciones en este momento.');
    s.parkOpen = false;
    const u = this.repo.userById(s.userId);
    if (!u || u.status !== 'activo' || u.security_hold || u.credential_version !== s.credentialVersion) throw new AuthError('FORBIDDEN', 'La cuenta ya no está disponible.');
    return this.actorOf(u, s.id);
  }

  closePark(wcId: number, sessionId: string): void {
    const s = this.sessions.get(wcId);
    if (!s || s.id !== sessionId) return;
    if (s.parkTimer) clearTimeout(s.parkTimer);
    s.parkTimer = null;
    s.parkOpen = false;
    s.dataSessions.clear(); // el renderer anterior ya no puede enviar nada con sus sesiones de datos
    void this.opts.windowOps.resetWindow(wcId);
  }

  /** Inactividad (llamado periódicamente por el proceso principal con datos del sistema operativo). */
  idleTick(systemIdleSeconds: number, focus: (wcId: number) => { focused: boolean; blurredAt: number | null }): void {
    const limit = this.idleMs();
    for (const [wcId, s] of [...this.sessions]) {
      if (Date.now() - s.createdAt > SESSION_MAX_AGE_MS) {
        this.end(wcId, 'max-age');
        continue;
      }
      if (s.phase === 'locked') continue;
      if (systemIdleSeconds * 1000 >= limit) {
        this.lock(wcId, 'idle');
        continue;
      }
      const f = focus(wcId);
      if (!f.focused && f.blurredAt !== null && Date.now() - f.blurredAt >= limit) this.lock(wcId, 'blur');
    }
  }

  private emit(wcId: number, type: 'changed' | 'locked' | 'ended'): void {
    this.opts.windowOps.send(wcId, 'auth:event', { type, state: this.state(wcId) });
  }

  notifyChanged(wcId: number): void {
    this.emit(wcId, 'changed');
  }

  // ------------------------------------------------------------------ utilidades de cuentas (las usa accounts.ts)
  async newTemporaryPassword(): Promise<{ plain: string; hash: string }> {
    const plain = temporaryPassword();
    return { plain, hash: await hashSecret(plain) };
  }

  async regenerateCodes(wcId: number, currentPassword: unknown): Promise<string[]> {
    const actor = this.requireActor(wcId);
    const user = this.repo.userById(actor.userId)!;
    const { ok } = await verifySecret(typeof currentPassword === 'string' ? currentPassword.slice(0, 1024) : '', user.password_hash);
    if (!ok) {
      this.registerFailure(`login:${user.username_norm}`, LOGIN_MAX_FAILURES, LOGIN_LOCK_BASE_MS, LOGIN_LOCK_MAX_MS);
      this.ctx.audit!.record({ action: 'auth.recoveryCodes', outcome: 'denied', actor, targetType: 'user', targetId: user.id });
      throw new AuthError('AUTH_FAILED', 'La contraseña actual no es correcta.');
    }
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => newRecoveryCode());
    const hashed: Array<{ publicId: string; hash: string }> = [];
    for (const c of codes) hashed.push({ publicId: c.publicId, hash: await hashSecret(c.code) });
    this.requireActor(wcId); // revalidación tras la espera
    const now = this.ctx.now();
    this.ctx.db.transaction(() => {
      this.repo.replaceRecoveryCodes(user.id, hashed, now);
      bumpEpoch(this.ctx, now);
      this.ctx.audit!.append({ action: 'auth.recoveryCodes', outcome: 'ok', actor, targetType: 'user', targetId: user.id });
    })();
    this.ctx.onSecurityChange?.();
    return codes.map((c) => c.code);
  }
}

export function roleLabel(r: RoleKey): string {
  return ROLE_LABELS[r];
}
