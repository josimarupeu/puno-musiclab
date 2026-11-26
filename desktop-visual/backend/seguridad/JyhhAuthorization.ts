import type { JyhhChangeBatch, JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import { JYHH_COMMAND_PERMISSIONS, JYHH_SENSITIVE_STUDENT_FIELDS, type JyhhPermissionKey } from '../../frontend/shared/JyhhPermissions.ts';
import type { JyhhStudent } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { JyhhConstraintFailure } from '../service/JyhhSnapshotService.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';
import { jyhhCan, JyhhForbiddenError, type JyhhActor } from './JyhhActor.ts';

export const JYHH_COLLECTION_MANAGE: Record<JyhhCollectionName, JyhhPermissionKey | null> = {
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

export function jyhhLinkedStudentValid(jyhhCtx: JyhhDbContext, jyhhStudentId: string | null): boolean {
  if (!jyhhStudentId) return false;
  const jyhhR = jyhhCtx.repos.students.getById(jyhhStudentId);
  return Boolean(jyhhR && !jyhhR.deleted);
}

export function jyhhRecordingOwner(jyhhCtx: JyhhDbContext, jyhhId: string): string | null | undefined {
  const jyhhRow = jyhhCtx.db.prepare('SELECT owner_user_id AS o FROM recordings WHERE id = ?').get(jyhhId) as { o: string | null } | undefined;
  return jyhhRow ? jyhhRow.o : undefined;
}

export function jyhhLinkedStudentIds(jyhhCtx: JyhhDbContext): Set<string> {
  if (jyhhGetSchemaVersion(jyhhCtx.db) < 2) return new Set();
  return new Set(
    (jyhhCtx.db.prepare('SELECT student_id AS s FROM users WHERE student_id IS NOT NULL AND deleted_at IS NULL').all() as Array<{ s: string }>).map((jyhhR) => jyhhR.s)
  );
}

export function jyhhAssertLinksPreserved(jyhhCtx: JyhhDbContext, jyhhRemovedStudentIds: string[]): void {
  const jyhhLinked = jyhhLinkedStudentIds(jyhhCtx);
  const jyhhBroken = jyhhRemovedStudentIds.filter((jyhhId) => jyhhLinked.has(jyhhId));
  if (jyhhBroken.length) {
    throw new JyhhConstraintFailure(
      jyhhBroken.map((jyhhId) => ({ collection: 'students' as const, id: jyhhId, issues: ['la ficha está vinculada a una cuenta de usuario: desvincúlala antes de eliminarla'] }))
    );
  }
}

export function jyhhAuthorizeCommand(jyhhCtx: JyhhDbContext, jyhhActor: JyhhActor | null, jyhhCommand: JyhhDomainCommand): void {
  if (!jyhhActor) throw new JyhhForbiddenError('Operación sin autor: se rechaza.');
  if (jyhhActor.kind === 'upgrade') {
    if (jyhhGetSchemaVersion(jyhhCtx.db) >= 2) throw new JyhhForbiddenError('Operación sin autor: se rechaza.');
    return;
  }
  const jyhhNeeded = JYHH_COMMAND_PERMISSIONS[jyhhCommand.type];
  if (jyhhNeeded === null) throw new JyhhForbiddenError('Esta operación ya no está disponible: el rol lo determina la sesión iniciada.');
  if (!jyhhCan(jyhhActor, jyhhNeeded)) throw new JyhhForbiddenError();
  switch (jyhhCommand.type) {
    case 'recordings.add':
      if (jyhhActor.role === 'estudiante' && !jyhhLinkedStudentValid(jyhhCtx, jyhhActor.studentId)) {
        throw new JyhhForbiddenError('Tu cuenta no tiene una ficha de estudiante vinculada. Pide al Administrador que la vincule.');
      }
      break;
    case 'recordings.send': {
      const jyhhOwner = jyhhRecordingOwner(jyhhCtx, jyhhCommand.payload.id);
      if (jyhhOwner === undefined) break;
      const jyhhMine = jyhhOwner === jyhhActor.userId;
      const jyhhLegacyReviewable = jyhhOwner === null && jyhhCan(jyhhActor, 'recordings.viewAll');
      if (!jyhhMine && !jyhhLegacyReviewable) throw new JyhhForbiddenError('Solo puedes enviar tus propias grabaciones.');
      break;
    }
    default:
      break;
  }
}

export function jyhhAuthorizeBatch(jyhhCtx: JyhhDbContext, jyhhActor: JyhhActor | null, jyhhBatch: JyhhChangeBatch): JyhhChangeBatch {
  if (!jyhhActor) throw new JyhhForbiddenError('Operación sin autor: se rechaza.');
  if (jyhhActor.kind === 'upgrade') {
    if (jyhhGetSchemaVersion(jyhhCtx.db) >= 2) throw new JyhhForbiddenError('Operación sin autor: se rechaza.');
    return jyhhBatch;
  }
  if (jyhhBatch.settings && Object.keys(jyhhBatch.settings).length) throw new JyhhForbiddenError('El rol activo lo determina la sesión iniciada.');
  const jyhhTouched = new Set<JyhhCollectionName>([
    ...(Object.keys(jyhhBatch.upserts) as JyhhCollectionName[]).filter((jyhhC) => (jyhhBatch.upserts[jyhhC] ?? []).length),
    ...(Object.keys(jyhhBatch.deletes) as JyhhCollectionName[]).filter((jyhhC) => (jyhhBatch.deletes[jyhhC] ?? []).length),
    ...(Object.keys(jyhhBatch.order) as JyhhCollectionName[]),
  ]);
  for (const jyhhC of jyhhTouched) {
    const jyhhNeeded = JYHH_COLLECTION_MANAGE[jyhhC];
    if (!jyhhNeeded || !jyhhCan(jyhhActor, jyhhNeeded)) throw new JyhhForbiddenError(`No tienes permiso para modificar ${jyhhC}.`);
  }
  if (jyhhBatch.deletes.students?.length) jyhhAssertLinksPreserved(jyhhCtx, jyhhBatch.deletes.students);
  if (!jyhhBatch.upserts.students?.length || jyhhCan(jyhhActor, 'students.editSensitive')) return jyhhBatch;
  return { ...jyhhBatch, upserts: { ...jyhhBatch.upserts, students: jyhhBatch.upserts.students.map((jyhhS) => jyhhProtectSensitive(jyhhCtx, jyhhS)) } };
}

export function jyhhProtectSensitive(jyhhCtx: JyhhDbContext, jyhhIncoming: JyhhStudent): JyhhStudent {
  const jyhhStored = jyhhCtx.repos.students.getById(jyhhIncoming.id);
  const jyhhOut = { ...jyhhIncoming } as unknown as Record<string, unknown>;
  for (const jyhhF of JYHH_SENSITIVE_STUDENT_FIELDS) {
    jyhhOut[jyhhF] = jyhhStored ? (jyhhStored.entity as unknown as Record<string, unknown>)[jyhhF] : jyhhF === 'age' ? 0 : '';
  }
  return jyhhOut as unknown as JyhhStudent;
}

export function jyhhChangedSensitiveFields(jyhhCtx: JyhhDbContext, jyhhIncoming: JyhhStudent): string[] {
  const jyhhStored = jyhhCtx.repos.students.getById(jyhhIncoming.id)?.entity as unknown as Record<string, unknown> | undefined;
  return JYHH_SENSITIVE_STUDENT_FIELDS.filter((jyhhF) => jyhhStored && jyhhStored[jyhhF] !== (jyhhIncoming as unknown as Record<string, unknown>)[jyhhF]);
}
