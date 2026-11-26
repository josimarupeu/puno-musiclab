import type { JyhhDbResult } from './JyhhIpc';
import type { JyhhExportKind, JyhhPermissionKey, JyhhRoleKey } from './JyhhPermissions';

export type JyhhSessionPhase = 'needsSetup' | 'loggedOut' | 'restricted' | 'active' | 'locked';

export interface JyhhSessionUser {
  id: string;
  username: string;
  displayName: string;
  role: JyhhRoleKey;
  roleName: string;
  groupOrDept: string | null;
  studentId: string | null;
  permissions: JyhhPermissionKey[];
}

export interface JyhhAuthState {
  phase: JyhhSessionPhase;
  user: JyhhSessionUser | null;
  idleMinutes: number;
  reason?: 'idle' | 'os-lock' | 'suspend' | 'blur' | 'max-age' | 'credentials-changed' | 'account-disabled' | 'logout' | null;
  testMode?: boolean;
  adminRecoveryRequired?: boolean;
}

export interface JyhhSetupRequest {
  username: string;
  displayName: string;
  password: string;
}

export interface JyhhSetupResult {
  user: JyhhSessionUser;
  recoveryCodes: string[];
}

export interface JyhhLoginRequest {
  username: string;
  password: string;
}

export interface JyhhRecoverRequest {
  username: string;
  code: string;
  newPassword: string;
}

export interface JyhhChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface JyhhAccountSummary {
  id: string;
  username: string;
  displayName: string;
  role: JyhhRoleKey;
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

export interface JyhhAccountInput {
  username: string;
  displayName: string;
  role: JyhhRoleKey;
  groupOrDept?: string | null;
  email?: string | null;
  studentId?: string | null;
}

export interface JyhhRoleMatrixRow {
  key: JyhhPermissionKey;
  module: string;
  label: string;
  adminOnly: boolean;
  granted: Record<JyhhRoleKey, boolean>;
}

export interface JyhhAuditRow {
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

export interface JyhhAuditQuery {
  action?: string;
  actor?: string;
  outcome?: JyhhAuditRow['outcome'];
  from?: string;
  to?: string;
  limit?: number;
  before?: number;
}

export interface JyhhHeldOperationSummary {
  id: string;
  type: string;
  actorUsername: string | null;
  createdAt: string;
  state: 'retenida' | 'rechazada';
  reason: string | null;
}

export interface JyhhDesktopAuthApi {
  state(): Promise<JyhhDbResult<JyhhAuthState>>;
  setup(req: JyhhSetupRequest): Promise<JyhhDbResult<JyhhSetupResult>>;
  login(req: JyhhLoginRequest): Promise<JyhhDbResult<JyhhAuthState>>;
  recover(req: JyhhRecoverRequest): Promise<JyhhDbResult<{ recovered: true }>>;
  unlock(req: { password: string }): Promise<JyhhDbResult<JyhhAuthState>>;
  changePassword(req: JyhhChangePasswordRequest): Promise<JyhhDbResult<JyhhAuthState>>;
  logout(): Promise<JyhhDbResult<{ loggedOut: true }>>;
  park(entries: unknown[]): Promise<JyhhDbResult<{ parked: number }>>;
  onEvent(handler: ((event: { type: 'changed' | 'locked' | 'ended'; state?: JyhhAuthState }) => void) | null): void;
  setLockHandler(handler: (() => Promise<unknown[]>) | null): void;
}

export interface JyhhDesktopAdminApi {
  listUsers(): Promise<JyhhDbResult<JyhhAccountSummary[]>>;
  createUser(input: JyhhAccountInput): Promise<JyhhDbResult<{ user: JyhhAccountSummary; temporaryPassword: string }>>;
  updateUser(input: JyhhAccountInput & { id: string }): Promise<JyhhDbResult<JyhhAccountSummary>>;
  setUserStatus(input: { id: string; status: 'activo' | 'desactivado' }): Promise<JyhhDbResult<JyhhAccountSummary>>;
  resetPassword(input: { id: string }): Promise<JyhhDbResult<{ temporaryPassword: string }>>;
  unlockUser(input: { id: string }): Promise<JyhhDbResult<JyhhAccountSummary>>;
  getRoles(): Promise<JyhhDbResult<JyhhRoleMatrixRow[]>>;
  setPermission(input: { role: JyhhRoleKey; permission: JyhhPermissionKey; granted: boolean }): Promise<JyhhDbResult<JyhhRoleMatrixRow[]>>;
  getSecurity(): Promise<JyhhDbResult<{ idleMinutes: number }>>;
  setSecurity(input: { idleMinutes: number }): Promise<JyhhDbResult<{ idleMinutes: number }>>;
  regenerateRecoveryCodes(input: { currentPassword: string }): Promise<JyhhDbResult<{ recoveryCodes: string[] }>>;
  listAudit(query: JyhhAuditQuery): Promise<JyhhDbResult<{ rows: JyhhAuditRow[]; next: number | null }>>;
  verifyAudit(): Promise<JyhhDbResult<{ ok: boolean; checked: number; brokenAt: string | null; gaps: number }>>;
  heldOperations(): Promise<JyhhDbResult<JyhhHeldOperationSummary[]>>;
}

export interface JyhhDesktopExportApi {
  save(request: { kind: JyhhExportKind; options?: Record<string, unknown> }): Promise<JyhhDbResult<{ saved: boolean; fileName: string | null }>>;
}

export const JYHH_PASSWORD_MIN_LENGTH = 15;
export const JYHH_PASSWORD_MAX_LENGTH = 128;
export const JYHH_IDLE_MINUTES_DEFAULT = 15;
export const JYHH_IDLE_MINUTES_MIN = 5;
export const JYHH_IDLE_MINUTES_MAX = 60;
