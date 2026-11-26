import type { PermissionKey, RoleKey } from '../../frontend/shared/permissions.ts';

export interface UserActor {
  kind: 'user';
  userId: string;
  username: string;
  displayName: string;
  role: RoleKey;
  permissions: ReadonlySet<PermissionKey>;
  studentId: string | null;
  sessionId: string | null;
}

export interface UpgradeActor {
  kind: 'upgrade';
}

export type Actor = UserActor | UpgradeActor;

export function can(actor: Actor | null | undefined, permission: PermissionKey): boolean {
  return Boolean(actor && actor.kind === 'user' && actor.permissions.has(permission));
}

export class ForbiddenError extends Error {
  readonly code = 'FORBIDDEN';
  constructor(
    message = 'No tienes permiso para realizar esta operación.',
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class UnauthenticatedError extends Error {
  constructor(
    readonly code: 'UNAUTHENTICATED' | 'AUTH_LOCKED' | 'PASSWORD_CHANGE_REQUIRED' = 'UNAUTHENTICATED',
    message = code === 'AUTH_LOCKED'
      ? 'La sesión está bloqueada. Desbloquéala para continuar.'
      : code === 'PASSWORD_CHANGE_REQUIRED'
        ? 'Debes cambiar tu contraseña antes de continuar.'
        : 'Inicia sesión para continuar.',
  ) {
    super(message);
    this.name = 'UnauthenticatedError';
  }
}
