import type { JyhhPermissionKey, JyhhRoleKey } from '../../frontend/shared/JyhhPermissions.ts';

export interface JyhhUserActor {
  kind: 'user';
  userId: string;
  username: string;
  displayName: string;
  role: JyhhRoleKey;
  permissions: ReadonlySet<JyhhPermissionKey>;
  studentId: string | null;
  sessionId: string | null;
}

export interface JyhhUpgradeActor {
  kind: 'upgrade';
}

export type JyhhActor = JyhhUserActor | JyhhUpgradeActor;

export function jyhhCan(jyhhActor: JyhhActor | null | undefined, jyhhPermission: JyhhPermissionKey): boolean {
  return Boolean(jyhhActor && jyhhActor.kind === 'user' && jyhhActor.permissions.has(jyhhPermission));
}

export class JyhhForbiddenError extends Error {
  readonly code = 'FORBIDDEN';
  constructor(
    jyhhMessage = 'No tienes permiso para realizar esta operación.',
    readonly detail?: string,
  ) {
    super(jyhhMessage);
    this.name = 'ForbiddenError';
  }
}

export class JyhhUnauthenticatedError extends Error {
  constructor(
    readonly code: 'UNAUTHENTICATED' | 'AUTH_LOCKED' | 'PASSWORD_CHANGE_REQUIRED' = 'UNAUTHENTICATED',
    jyhhMessage = code === 'AUTH_LOCKED'
      ? 'La sesión está bloqueada. Desbloquéala para continuar.'
      : code === 'PASSWORD_CHANGE_REQUIRED'
        ? 'Debes cambiar tu contraseña antes de continuar.'
        : 'Inicia sesión para continuar.',
  ) {
    super(jyhhMessage);
    this.name = 'UnauthenticatedError';
  }
}
