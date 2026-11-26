import type { ChangeBatch, CollectionName } from '../../frontend/shared/ipc.ts';
import type { DomainCommand } from '../../frontend/shared/commands.ts';
import { COMMAND_PERMISSIONS, SENSITIVE_STUDENT_FIELDS, type PermissionKey } from '../../frontend/shared/permissions.ts';
import type { Student } from '../../frontend/types/musiclab.ts';
import type { DbContext } from '../services/context.ts';
import { ConstraintFailure } from '../services/snapshotService.ts';
import { getSchemaVersion } from '../database/migrator.ts';
import { can, ForbiddenError, type Actor } from './actor.ts';

export const COLLECTION_MANAGE: Record<CollectionName, PermissionKey | null> = {
  instruments: 'instruments.manage',
  courses: 'courses.manage',
  lessons: 'courses.manage',
  repertoire: 'courses.manage',
  students: 'students.manage',
  assessments: 'assessments.manage',
  submissions: 'submissions.grade',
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

export function linkedStudentValid(ctx: DbContext, studentId: string | null): boolean {
  if (!studentId) return false;
  const r = ctx.repos.students.getById(studentId);
  return Boolean(r && !r.deleted);
}

export function recordingOwner(ctx: DbContext, id: string): string | null | undefined {
  const row = ctx.db.prepare('SELECT owner_user_id AS o FROM recordings WHERE id = ?').get(id) as { o: string | null } | undefined;
  return row ? row.o : undefined;
}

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

export function authorizeCommand(ctx: DbContext, actor: Actor | null, command: DomainCommand): void {
  if (!actor) throw new ForbiddenError('Operación sin autor: se rechaza.');
  if (actor.kind === 'upgrade') {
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
      if (owner === undefined) break;
      const mine = owner === actor.userId;
      const legacyReviewable = owner === null && can(actor, 'recordings.viewAll');
      if (!mine && !legacyReviewable) throw new ForbiddenError('Solo puedes enviar tus propias grabaciones.');
      break;
    }
    default:
      break;
  }
}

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

export function protectSensitive(ctx: DbContext, incoming: Student): Student {
  const stored = ctx.repos.students.getById(incoming.id);
  const out = { ...incoming } as unknown as Record<string, unknown>;
  for (const f of SENSITIVE_STUDENT_FIELDS) {
    out[f] = stored ? (stored.entity as unknown as Record<string, unknown>)[f] : f === 'age' ? 0 : '';
  }
  return out as unknown as Student;
}

export function changedSensitiveFields(ctx: DbContext, incoming: Student): string[] {
  const stored = ctx.repos.students.getById(incoming.id)?.entity as unknown as Record<string, unknown> | undefined;
  return SENSITIVE_STUDENT_FIELDS.filter((f) => stored && stored[f] !== (incoming as unknown as Record<string, unknown>)[f]);
}
