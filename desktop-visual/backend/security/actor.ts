// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Quién ejecuta una operación. Lo determina SIEMPRE el proceso principal (sesión), nunca React.
import type { PermissionKey, RoleKey } from '../../frontend/shared/permissions.ts';

export interface UserActor {
  kind: 'user';
  userId: string;
  username: string;
  displayName: string;
  role: RoleKey;
  permissions: ReadonlySet<PermissionKey>;
  /** Ficha de estudiante vinculada (obligatoria para operaciones que dependen de student_id). */
  studentId: string | null;
  /** Sesión de autenticación (no la sesión de datos del renderer). */
  sessionId: string | null;
}

/**
 * Vaciado ÚNICO del diario antiguo durante la actualización (esquema < 2, antes de la migración 0002).
 * El bus lo rechaza si el esquema ya es ≥ 2: no es una excepción permanente de autorización.
 */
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
