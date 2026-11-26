// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Contrato de autenticación entre la interfaz y el proceso principal.
// La interfaz nunca recibe contraseñas, hashes, códigos guardados ni tokens: solo esta descripción pública.
import type { DbResult } from './ipc';
import type { ExportKind, PermissionKey, RoleKey } from './permissions';

export type SessionPhase = 'needsSetup' | 'loggedOut' | 'restricted' | 'active' | 'locked';

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: RoleKey;
  roleName: string;
  groupOrDept: string | null;
  /** Ficha de estudiante vinculada (solo cuentas de estudiante). */
  studentId: string | null;
  permissions: PermissionKey[];
}

export interface AuthState {
  phase: SessionPhase;
  user: SessionUser | null;
  /** Minutos de inactividad antes del bloqueo. */
  idleMinutes: number;
  /** Motivo del último bloqueo o cierre (para informar en la pantalla). */
  reason?: 'idle' | 'os-lock' | 'suspend' | 'blur' | 'max-age' | 'credentials-changed' | 'account-disabled' | 'logout' | null;
  /** Solo en pruebas sin empaquetar (nunca en producción). */
  testMode?: boolean;
  /** Recuperación administrativa pendiente tras restaurar una copia (sección 3.4). */
  adminRecoveryRequired?: boolean;
}

export interface SetupRequest {
  username: string;
  displayName: string;
  password: string;
}

export interface SetupResult {
  user: SessionUser;
  /** Códigos de recuperación: se muestran UNA vez; solo se guarda su hash. */
  recoveryCodes: string[];
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RecoverRequest {
  username: string;
  code: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** Usuario tal como lo ve el Administrador (sin credenciales). */
export interface AccountSummary {
  id: string;
  username: string;
  displayName: string;
  role: RoleKey;
  status: 'activo' | 'desactivado';
  groupOrDept: string | null;
  email: string | null;
  studentId: string | null;
  studentName: string | null;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  securityHold: string | null;
}

export interface AccountInput {
  username: string;
  displayName: string;
  role: RoleKey;
  groupOrDept?: string | null;
  email?: string | null;
  studentId?: string | null;
}

export interface RoleMatrixRow {
  key: PermissionKey;
  module: string;
  label: string;
  adminOnly: boolean;
  granted: Record<RoleKey, boolean>;
}

export interface AuditRow {
  id: string;
  occurredAt: string;
  deviceId: string;
  deviceSeq: number;
  actorUsername: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  outcome: 'ok' | 'denied' | 'error' | 'cancelled';
  details: Record<string, unknown> | null;
}

export interface AuditQuery {
  action?: string;
  actor?: string;
  outcome?: AuditRow['outcome'];
  from?: string;
  to?: string;
  limit?: number;
  /** Paginación: filas anteriores a esta posición (rowid). */
  before?: number;
}

export interface HeldOperationSummary {
  id: string;
  type: string;
  actorUsername: string | null;
  createdAt: string;
  state: 'retenida' | 'rechazada';
  reason: string | null;
}

/** API de autenticación expuesta por el preload en window.punoDesktop.auth */
export interface DesktopAuthApi {
  state(): Promise<DbResult<AuthState>>;
  setup(req: SetupRequest): Promise<DbResult<SetupResult>>;
  login(req: LoginRequest): Promise<DbResult<AuthState>>;
  recover(req: RecoverRequest): Promise<DbResult<{ recovered: true }>>;
  unlock(req: { password: string }): Promise<DbResult<AuthState>>;
  changePassword(req: ChangePasswordRequest): Promise<DbResult<AuthState>>;
  logout(): Promise<DbResult<{ loggedOut: true }>>;
  park(entries: unknown[]): Promise<DbResult<{ parked: number }>>;
  onEvent(handler: ((event: { type: 'changed' | 'locked' | 'ended'; state?: AuthState }) => void) | null): void;
  setLockHandler(handler: (() => Promise<unknown[]>) | null): void;
}

export interface DesktopAdminApi {
  listUsers(): Promise<DbResult<AccountSummary[]>>;
  createUser(input: AccountInput): Promise<DbResult<{ user: AccountSummary; temporaryPassword: string }>>;
  updateUser(input: AccountInput & { id: string }): Promise<DbResult<AccountSummary>>;
  setUserStatus(input: { id: string; status: 'activo' | 'desactivado' }): Promise<DbResult<AccountSummary>>;
  resetPassword(input: { id: string }): Promise<DbResult<{ temporaryPassword: string }>>;
  unlockUser(input: { id: string }): Promise<DbResult<AccountSummary>>;
  getRoles(): Promise<DbResult<RoleMatrixRow[]>>;
  setPermission(input: { role: RoleKey; permission: PermissionKey; granted: boolean }): Promise<DbResult<RoleMatrixRow[]>>;
  getSecurity(): Promise<DbResult<{ idleMinutes: number }>>;
  setSecurity(input: { idleMinutes: number }): Promise<DbResult<{ idleMinutes: number }>>;
  regenerateRecoveryCodes(input: { currentPassword: string }): Promise<DbResult<{ recoveryCodes: string[] }>>;
  listAudit(query: AuditQuery): Promise<DbResult<{ rows: AuditRow[]; next: number | null }>>;
  verifyAudit(): Promise<DbResult<{ ok: boolean; checked: number; brokenAt: string | null; gaps: number }>>;
  heldOperations(): Promise<DbResult<HeldOperationSummary[]>>;
}

export interface DesktopExportApi {
  save(request: { kind: ExportKind; options?: Record<string, unknown> }): Promise<DbResult<{ saved: boolean; fileName: string | null }>>;
}

/** Política de contraseñas (también se valida en el proceso principal). */
export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;
export const IDLE_MINUTES_DEFAULT = 15;
export const IDLE_MINUTES_MIN = 5;
export const IDLE_MINUTES_MAX = 60;
