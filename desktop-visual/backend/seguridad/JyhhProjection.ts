import { JYHH_COLLECTIONS, type JyhhCollectionName, type JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhCommandResult } from '../../frontend/shared/JyhhCommands.ts';
import { JYHH_REDACTED_TEXT, JYHH_SENSITIVE_STUDENT_FIELDS, jyhhViewRoleOf, type JyhhPermissionKey } from '../../frontend/shared/JyhhPermissions.ts';
import type { JyhhNotificationItem, JyhhPracticeSubmission, JyhhRecordingTake, JyhhStudent } from '../../frontend/types/JyhhMusiclab.ts';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { jyhhLoadSnapshot } from '../service/JyhhSnapshotService.ts';
import { jyhhCan, type JyhhUserActor } from './JyhhActor.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';

const JYHH_VIEW: Partial<Record<JyhhCollectionName, JyhhPermissionKey>> = {
  instruments: 'instruments.view',
  courses: 'courses.view',
  lessons: 'courses.view',
  repertoire: 'courses.view',
  assessments: 'assessments.view',
  exercises: 'exercises.view',
  collections: 'media.view',
  media: 'media.view',
  culture: 'culture.view',
  aiMaterials: 'ai.materials',
  offlinePacks: 'offline.view',
  notifications: 'notifications.view',
  activities: 'activity.feed',
};

export function jyhhRedactStudent(jyhhS: JyhhStudent): JyhhStudent {
  const jyhhOut = { ...jyhhS } as unknown as Record<string, unknown>;
  for (const jyhhF of JYHH_SENSITIVE_STUDENT_FIELDS) jyhhOut[jyhhF] = jyhhF === 'age' ? 0 : JYHH_REDACTED_TEXT;
  return jyhhOut as unknown as JyhhStudent;
}

function jyhhOwnRecordingIds(jyhhCtx: JyhhDbContext, jyhhUserId: string): Set<string> {
  if (jyhhGetSchemaVersion(jyhhCtx.db) < 2) return new Set();
  return new Set(
    (jyhhCtx.db.prepare('SELECT id FROM recordings WHERE owner_user_id = ? AND deleted_at IS NULL').all(jyhhUserId) as Array<{ id: string }>).map((jyhhR) => jyhhR.id)
  );
}

export function jyhhNormalizeText(jyhhT: string): string {
  return jyhhT
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ-]+/g, ' ')
    .trim();
}

export function jyhhStudentMentionKeys(jyhhSt: Pick<JyhhStudent, 'name' | 'code'>): string[] {
  const jyhhWords = jyhhNormalizeText(jyhhSt.name).split(' ').filter(Boolean);
  const jyhhKeys = new Set<string>();
  if (jyhhWords.length) jyhhKeys.add(jyhhWords.join(' '));
  if (jyhhWords.length >= 2) jyhhKeys.add(`${jyhhWords[0]} ${jyhhWords[1]}`);
  if (jyhhSt.code) jyhhKeys.add(jyhhNormalizeText(jyhhSt.code));
  return [...jyhhKeys].filter((jyhhK) => jyhhK.length >= 5);
}

const JYHH_ACTIVITY = /\b(envi[oa]|enviad[oa]s?|subi[oa]|subid[oa]|entreg[oa]|entregad[oa]|entrega|calific[oa]|calificad[oa]|matricul[oa]|matriculad[oa]|grab[oa]|practic[oa])\b/;

function jyhhMentions(jyhhText: string, jyhhKey: string): boolean {
  return ` ${jyhhText} `.includes(` ${jyhhKey} `);
}

export function jyhhNotificationFilterFor(jyhhCtx: JyhhDbContext, jyhhActor: JyhhUserActor): (n: JyhhNotificationItem) => boolean {
  const jyhhAll = jyhhCtx.db.prepare('SELECT id, name, code FROM students').all() as Array<{ id: string; name: string; code: string }>;
  const jyhhOwn = jyhhAll.filter((jyhhSt) => jyhhActor.studentId && jyhhSt.id === jyhhActor.studentId).flatMap(jyhhStudentMentionKeys);
  const jyhhOthers = jyhhAll.filter((jyhhSt) => jyhhSt.id !== jyhhActor.studentId).flatMap(jyhhStudentMentionKeys).filter((jyhhK) => !jyhhOwn.includes(jyhhK));
  return (jyhhN) => {
    const jyhhText = jyhhNormalizeText(`${jyhhN.title} ${jyhhN.detail}`);
    if (jyhhOthers.some((jyhhK) => jyhhMentions(jyhhText, jyhhK))) return false;
    if (JYHH_ACTIVITY.test(jyhhText) && !jyhhOwn.some((jyhhK) => jyhhMentions(jyhhText, jyhhK))) return false;
    return true;
  };
}

export function jyhhVisibilityFilter(jyhhCtx: JyhhDbContext, jyhhActor: JyhhUserActor): Record<JyhhCollectionName, (e: { id: string }) => boolean> {
  const jyhhOut = {} as Record<JyhhCollectionName, (e: { id: string }) => boolean>;
  for (const jyhhC of JYHH_COLLECTIONS) {
    const jyhhV = JYHH_VIEW[jyhhC];
    jyhhOut[jyhhC] = jyhhV ? () => jyhhCan(jyhhActor, jyhhV) : () => false;
  }
  jyhhOut.students = jyhhCan(jyhhActor, 'students.view') ? () => true : (jyhhE) => Boolean(jyhhActor.studentId && jyhhE.id === jyhhActor.studentId);
  jyhhOut.submissions = jyhhCan(jyhhActor, 'submissions.viewAll')
    ? () => true
    : jyhhCan(jyhhActor, 'submissions.viewOwn') && jyhhActor.studentId
      ? (jyhhE) => (jyhhE as unknown as JyhhPracticeSubmission).studentId === jyhhActor.studentId
      : () => false;
  if (jyhhCan(jyhhActor, 'recordings.viewAll')) jyhhOut.recordings = () => true;
  else if (jyhhCan(jyhhActor, 'recordings.own')) {
    const jyhhMine = jyhhOwnRecordingIds(jyhhCtx, jyhhActor.userId);
    jyhhOut.recordings = (jyhhE) => jyhhMine.has(jyhhE.id) || false;
  } else jyhhOut.recordings = () => false;
  if (jyhhCan(jyhhActor, 'notifications.view') && !jyhhCan(jyhhActor, 'students.view')) {
    const jyhhSafe = jyhhNotificationFilterFor(jyhhCtx, jyhhActor);
    jyhhOut.notifications = (jyhhE) => jyhhSafe(jyhhE as unknown as JyhhNotificationItem);
  }
  return jyhhOut;
}

const JYHH_PER_RECORD: readonly JyhhCollectionName[] = ['students', 'submissions', 'recordings', 'notifications'];

function jyhhShapeEntity(jyhhActor: JyhhUserActor, jyhhC: JyhhCollectionName, jyhhE: unknown): unknown {
  if (jyhhC === 'students' && !jyhhCan(jyhhActor, 'students.viewSensitive')) return jyhhRedactStudent(jyhhE as JyhhStudent);
  if (jyhhC === 'recordings') {
    return jyhhE as JyhhRecordingTake;
  }
  return jyhhE;
}

export function jyhhProjectSnapshot(jyhhCtx: JyhhDbContext, jyhhActor: JyhhUserActor, jyhhSnapshot: JyhhPersistedSnapshot = jyhhLoadSnapshot(jyhhCtx)): JyhhPersistedSnapshot {
  const jyhhVisible = jyhhVisibilityFilter(jyhhCtx, jyhhActor);
  const jyhhOut = {} as JyhhPersistedSnapshot;
  for (const jyhhC of JYHH_COLLECTIONS) {
    const jyhhList = (jyhhSnapshot as unknown as Record<JyhhCollectionName, Array<{ id: string }>>)[jyhhC] ?? [];
    (jyhhOut as unknown as Record<JyhhCollectionName, unknown[]>)[jyhhC] = jyhhList.filter(jyhhVisible[jyhhC]).map((jyhhE) => jyhhShapeEntity(jyhhActor, jyhhC, jyhhE));
  }
  jyhhOut.activeRole = jyhhViewRoleOf(jyhhActor.role);
  return jyhhOut;
}

export function jyhhProjectResult(jyhhCtx: JyhhDbContext, jyhhActor: JyhhUserActor, jyhhR: JyhhCommandResult): JyhhCommandResult {
  const jyhhVisible = jyhhVisibilityFilter(jyhhCtx, jyhhActor);
  const jyhhUpserts: JyhhCommandResult['upserts'] = {};
  for (const [jyhhC, jyhhList] of Object.entries(jyhhR.upserts) as Array<[JyhhCollectionName, Array<{ id: string }>]>) {
    const jyhhKept = jyhhList.filter(jyhhVisible[jyhhC]).map((jyhhE) => jyhhShapeEntity(jyhhActor, jyhhC, jyhhE));
    if (jyhhKept.length) (jyhhUpserts as Record<string, unknown[]>)[jyhhC] = jyhhKept;
  }
  const jyhhOrder: JyhhCommandResult['order'] = {};
  for (const [jyhhC, jyhhIds] of Object.entries(jyhhR.order) as Array<[JyhhCollectionName, string[]]>) {
    if (!jyhhCan(jyhhActor, JYHH_VIEW[jyhhC] ?? ('__' as JyhhPermissionKey)) && !JYHH_PER_RECORD.includes(jyhhC)) continue;
    if (JYHH_PER_RECORD.includes(jyhhC)) {
      const jyhhRepo = jyhhCtx.repos[jyhhC];
      jyhhOrder[jyhhC] = jyhhIds.filter((jyhhId) => {
        const jyhhRow = jyhhRepo.getById(jyhhId);
        return jyhhRow ? jyhhVisible[jyhhC](jyhhRow.entity as { id: string }) : false;
      });
    } else jyhhOrder[jyhhC] = jyhhIds;
  }
  const { settings: _settings, ...jyhhRest } = jyhhR;
  return { ...jyhhRest, upserts: jyhhUpserts, order: jyhhOrder, ...(jyhhR.settings?.activeRole ? { settings: { activeRole: jyhhViewRoleOf(jyhhActor.role) } } : {}) };
}
