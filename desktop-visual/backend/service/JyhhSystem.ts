import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhRestoreSnapshot } from '../../frontend/shared/JyhhCommands.ts';
import type { JyhhCommandHandler, JyhhHandlerOutput } from './JyhhCommandBus.ts';
import { jyhhActivity, jyhhEmptyOutput, jyhhInsertNew, jyhhMergeOutputs, jyhhSetFields, jyhhSoftDeleteMany } from './JyhhHelpers.ts';
import { JYHH_ACTIVE_ROLE_KEY } from './JyhhSnapshotService.ts';
import { jyhhStableStringify } from '../../frontend/shared/JyhhStableStringify.ts';
import { jyhhAssertLinksPreserved } from '../seguridad/JyhhAuthorization.ts';

export const jyhhSaveAiMaterial: JyhhCommandHandler<'aiMaterials.save'> = (jyhhCtx, { material: jyhhMaterial }, jyhhNow) =>
  jyhhInsertNew(jyhhCtx, 'aiMaterials', jyhhMaterial, jyhhNow, { at: 'start' }).output;

export const jyhhDeleteAiMaterial: JyhhCommandHandler<'aiMaterials.delete'> = (jyhhCtx, { id: jyhhId }, jyhhNow) => jyhhSoftDeleteMany(jyhhCtx, 'aiMaterials', [jyhhId], jyhhNow);

export const jyhhDeleteAiMaterials: JyhhCommandHandler<'aiMaterials.deleteMany'> = (jyhhCtx, { ids: jyhhIds }, jyhhNow) => jyhhSoftDeleteMany(jyhhCtx, 'aiMaterials', jyhhIds, jyhhNow);

export const jyhhSetOfflinePackDownloaded: JyhhCommandHandler<'offlinePacks.setDownloaded'> = (jyhhCtx, { id: jyhhId, downloaded: jyhhDownloaded, lastSynced: jyhhLastSynced }, jyhhNow) =>
  jyhhSetFields(jyhhCtx, 'offlinePacks', jyhhId, { downloaded: jyhhDownloaded, lastSynced: jyhhLastSynced }, jyhhNow);

export const jyhhMarkNotificationsRead: JyhhCommandHandler<'notifications.markAllRead'> = (jyhhCtx, { ids: jyhhIds }, jyhhNow) =>
  jyhhMergeOutputs(jyhhEmptyOutput(), ...jyhhIds.map((jyhhId) => jyhhSetFields(jyhhCtx, 'notifications', jyhhId, { unread: false }, jyhhNow)));

export const jyhhSetRole: JyhhCommandHandler<'settings.setRole'> = (jyhhCtx, { role: jyhhRole }, jyhhNow) => {
  const jyhhCurrent = jyhhCtx.system.setting<string>(JYHH_ACTIVE_ROLE_KEY);
  if (jyhhCurrent === jyhhRole) return { ...jyhhEmptyOutput(), settings: { activeRole: jyhhRole } };
  jyhhCtx.system.putSetting(JYHH_ACTIVE_ROLE_KEY, jyhhRole, jyhhNow);
  return { ...jyhhEmptyOutput(), changed: true, settings: { activeRole: jyhhRole } };
};

const JYHH_RESTORE_ORDER: Array<keyof JyhhRestoreSnapshot & JyhhCollectionName> = ['courses', 'lessons', 'students', 'assessments', 'culture', 'media'];

export const jyhhRestoreData: JyhhCommandHandler<'data.restore'> = (jyhhCtx, { snapshot: jyhhSnapshot, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhOutputs: JyhhHandlerOutput[] = [];
  let jyhhChanged = false;
  for (const jyhhC of JYHH_RESTORE_ORDER) {
    const jyhhList = jyhhSnapshot[jyhhC] as Array<{ id: string }> | undefined;
    if (!jyhhList) continue;
    const jyhhKeep = new Set(jyhhList.map((jyhhX) => jyhhX.id));
    const jyhhDrop = jyhhCtx.repos[jyhhC].activeIds().filter((jyhhId) => !jyhhKeep.has(jyhhId));
    if (jyhhC === 'students') jyhhAssertLinksPreserved(jyhhCtx, jyhhDrop);
    jyhhOutputs.push(jyhhSoftDeleteMany(jyhhCtx, jyhhC, jyhhDrop, jyhhNow));
  }
  for (const jyhhC of JYHH_RESTORE_ORDER) {
    const jyhhList = jyhhSnapshot[jyhhC] as Array<{ id: string }> | undefined;
    if (!jyhhList) continue;
    const jyhhR = jyhhCtx.repos[jyhhC] as unknown as {
      getById(id: string): { entity: unknown; deleted: boolean } | null;
      upsert(e: unknown, now: string, position?: number): number;
      setOrder(ids: string[]): number;
    };
    const jyhhTouched: string[] = [];
    jyhhList.forEach((jyhhItem, jyhhIndex) => {
      const jyhhExisting = jyhhR.getById(jyhhItem.id);
      if (!jyhhExisting || jyhhExisting.deleted || jyhhStableStringify(jyhhExisting.entity) !== jyhhStableStringify(jyhhItem)) {
        jyhhR.upsert(jyhhItem, jyhhNow, jyhhIndex);
        jyhhChanged = true;
      }
      jyhhTouched.push(jyhhItem.id);
    });
    if (jyhhR.setOrder(jyhhList.map((jyhhX) => jyhhX.id)) > 0) jyhhChanged = true;
    jyhhOutputs.push({ ...jyhhEmptyOutput(), changed: jyhhChanged, touched: { [jyhhC]: jyhhTouched }, orderChanged: [jyhhC] });
  }
  jyhhOutputs.push(jyhhActivity(jyhhCtx, { id: jyhhActivityId, title: 'Restauración de copia local', subtitle: 'Base de datos verificada', icon: 'check' }, jyhhNow));
  return jyhhMergeOutputs(...jyhhOutputs);
};
