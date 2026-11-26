// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Autorización en el proceso principal (denegación por defecto).
//
// Se aplica ANTES de registrar en el diario y otra vez DENTRO de la transacción del bus (reproducciones
// del diario incluidas). El autor, la propiedad y student_id los determina el proceso principal.
import type { ChangeBatch, CollectionName } from '../../frontend/shared/ipc.ts';
import type { DomainCommand } from '../../frontend/shared/commands.ts';
import { COMMAND_PERMISSIONS, SENSITIVE_STUDENT_FIELDS, type PermissionKey } from '../../frontend/shared/permissions.ts';
import type { Student } from '../../frontend/types/musiclab.ts';
import type { DbContext } from '../services/context.ts';
import { ConstraintFailure } from '../services/snapshotService.ts';
import { getSchemaVersion } from '../database/migrator.ts';
import { can, ForbiddenError, type Actor } from './actor.ts';

/** Permiso de gestión equivalente por colección (para el canal de diferencias db:apply-changes). */
export const COLLECTION_MANAGE: Record<CollectionName, PermissionKey | null> = {
  instruments: 'instruments.manage',
  courses: 'courses.manage',
  lessons: 'courses.manage',
  repertoire: 'courses.manage',
  students: 'students.manage',
  assessments: 'assessments.manage',
  submissions: 'submissions.grade',
  // Propiedad no expresable en un lote: solo quien revisa todas (docente/Administrador)
  recordings: 'recordings.viewAll',
  exercises: 'exercises.manage',
  collections: 'media.manage',
  media: 'media.manage',
  culture: 'culture.manage',
  aiMaterials: 'ai.materials',
  offlinePacks: 'offline.manage',
  notifications: 'notifications.manage',
  activities: 'activity.feed',
};

/** Ficha vinculada válida (no borrada): obligatoria para operaciones que dependen de student_id. */
export function linkedStudentValid(ctx: DbContext, studentId: string | null): boolean {
  if (!studentId) return false;
  const r = ctx.repos.students.getById(studentId);
  return Boolean(r && !r.deleted);
}

export function recordingOwner(ctx: DbContext, id: string): string | null | undefined {
  const row = ctx.db.prepare('SELECT owner_user_id AS o FROM recordings WHERE id = ?').get(id) as { o: string | null } | undefined;
  return row ? row.o : undefined;
}

/** Fichas de estudiante vinculadas a cuentas activas (no se pueden borrar sin desvincular). */
export function linkedStudentIds(ctx: DbContext): Set<string> {
  if (getSchemaVersion(ctx.db) < 2) return new Set();
  return new Set(
    (ctx.db.prepare('SELECT student_id AS s FROM users WHERE student_id IS NOT NULL AND deleted_at IS NULL').all() as Array<{ s: string }>).map((r) => r.s)
  );
}

export function assertLinksPreserved(ctx: DbContext, removedStudentIds: string[]): void {
  const linked = linkedStudentIds(ctx);
  const broken = removedStudentIds.filter((id) => linked.has(id));
  if (broken.length) {
    throw new ConstraintFailure(
      broken.map((id) => ({ collection: 'students' as const, id, issues: ['la ficha está vinculada a una cuenta de usuario: desvincúlala antes de eliminarla'] }))
    );
  }
}

/** Autoriza un comando. Lanza ForbiddenError (nunca devuelve false en silencio). */
export function authorizeCommand(ctx: DbContext, actor: Actor | null, command: DomainCommand): void {
  if (!actor) throw new ForbiddenError('Operación sin autor: se rechaza.');
  if (actor.kind === 'upgrade') {
    // Solo durante el vaciado único del diario antiguo, antes de aplicar la migración 0002
    if (getSchemaVersion(ctx.db) >= 2) throw new ForbiddenError('Operación sin autor: se rechaza.');
    return;
  }
  const needed = COMMAND_PERMISSIONS[command.type];
  if (needed === null) throw new ForbiddenError('Esta operación ya no está disponible: el rol lo determina la sesión iniciada.');
  if (!can(actor, needed)) throw new ForbiddenError();
  switch (command.type) {
    case 'recordings.add':
      if (actor.role === 'estudiante' && !linkedStudentValid(ctx, actor.studentId)) {
        throw new ForbiddenError('Tu cuenta no tiene una ficha de estudiante vinculada. Pide al Administrador que la vincule.');
      }
      break;
    case 'recordings.send': {
      const owner = recordingOwner(ctx, command.payload.id);
      if (owner === undefined) break; // inexistente: el manejador no hace nada (igual que el store)
      const mine = owner === actor.userId;
      const legacyReviewable = owner === null && can(actor, 'recordings.viewAll');
      if (!mine && !legacyReviewable) throw new ForbiddenError('Solo puedes enviar tus propias grabaciones.');
      break;
    }
    default:
      break;
  }
}

/**
 * Lote de diferencias: restricciones EQUIVALENTES a las de los comandos (no es una vía alternativa).
 * - ajustes de rol: rechazados (el rol lo decide la sesión);
 * - cada colección tocada exige su permiso de gestión;
 * - campos sensibles de estudiantes: sin permiso, se conservan los valores guardados (igual que students.update);
 * - no se pueden borrar fichas vinculadas a cuentas.
 * Devuelve el lote que se aplicará (con los campos sensibles protegidos).
 */
export function authorizeBatch(ctx: DbContext, actor: Actor | null, batch: ChangeBatch): ChangeBatch {
  if (!actor) throw new ForbiddenError('Operación sin autor: se rechaza.');
  if (actor.kind === 'upgrade') {
    if (getSchemaVersion(ctx.db) >= 2) throw new ForbiddenError('Operación sin autor: se rechaza.');
    return batch;
  }
  if (batch.settings && Object.keys(batch.settings).length) throw new ForbiddenError('El rol activo lo determina la sesión iniciada.');
  const touched = new Set<CollectionName>([
    ...(Object.keys(batch.upserts) as CollectionName[]).filter((c) => (batch.upserts[c] ?? []).length),
    ...(Object.keys(batch.deletes) as CollectionName[]).filter((c) => (batch.deletes[c] ?? []).length),
    ...(Object.keys(batch.order) as CollectionName[]),
  ]);
  for (const c of touched) {
    const needed = COLLECTION_MANAGE[c];
    if (!needed || !can(actor, needed)) throw new ForbiddenError(`No tienes permiso para modificar ${c}.`);
  }
  if (batch.deletes.students?.length) assertLinksPreserved(ctx, batch.deletes.students);
  if (!batch.upserts.students?.length || can(actor, 'students.editSensitive')) return batch;
  return { ...batch, upserts: { ...batch.upserts, students: batch.upserts.students.map((s) => protectSensitive(ctx, s)) } };
}

/** Conserva los campos sensibles guardados (o los deja vacíos en un alta) para quien no puede editarlos. */
export function protectSensitive(ctx: DbContext, incoming: Student): Student {
  const stored = ctx.repos.students.getById(incoming.id);
  const out = { ...incoming } as unknown as Record<string, unknown>;
  for (const f of SENSITIVE_STUDENT_FIELDS) {
    out[f] = stored ? (stored.entity as unknown as Record<string, unknown>)[f] : f === 'age' ? 0 : '';
  }
  return out as unknown as Student;
}

/** Campos sensibles que el autor intentó cambiar (para la auditoría: solo nombres, nunca valores). */
export function changedSensitiveFields(ctx: DbContext, incoming: Student): string[] {
  const stored = ctx.repos.students.getById(incoming.id)?.entity as unknown as Record<string, unknown> | undefined;
  return SENSITIVE_STUDENT_FIELDS.filter((f) => stored && stored[f] !== (incoming as unknown as Record<string, unknown>)[f]);
}
