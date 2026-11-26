import type { JyhhInstrument } from '../../frontend/types/JyhhMusiclab.ts';
import { jyhhStableStringify } from '../../frontend/shared/JyhhStableStringify.ts';
import type { JyhhCommandHandler } from './JyhhCommandBus.ts';
import { jyhhEmptyOutput } from './JyhhCommandBus.ts';
import { jyhhPushActivity } from './JyhhActivities.ts';
import { jyhhNextUniqueCode, jyhhPad3 } from './JyhhCodes.ts';
import { JyhhDomainConflict } from '../exception/JyhhErrors.ts';

const jyhhWithoutCode = (jyhhI: JyhhInstrument) => jyhhStableStringify({ ...jyhhI, code: undefined });

export const jyhhAddInstrument: JyhhCommandHandler<'instruments.add'> = (jyhhCtx, { instrument: jyhhInstrument, activityId: jyhhActivityId }, jyhhNow) => {
  const jyhhRepo = jyhhCtx.repos.instruments;
  const jyhhExisting = jyhhRepo.getById(jyhhInstrument.id);
  if (jyhhExisting) {
    if (!jyhhExisting.deleted && jyhhWithoutCode(jyhhExisting.entity) === jyhhWithoutCode(jyhhInstrument)) {
      return { ...jyhhEmptyOutput(), touched: { instruments: [jyhhInstrument.id], activities: [jyhhActivityId] } };
    }
    throw new JyhhDomainConflict('instruments', jyhhInstrument.id, 'ya existe un instrumento distinto con ese id');
  }

  const jyhhN = jyhhRepo.countActive() + 1;
  const jyhhCode = jyhhNextUniqueCode(jyhhCtx.db, 'instruments', (jyhhK) => `INST-${jyhhPad3(jyhhK)}`, jyhhN);
  const jyhhNotices = jyhhCode !== jyhhInstrument.code ? [`El código del instrumento se ajustó a ${jyhhCode} para evitar duplicados.`] : [];
  const jyhhEntity: JyhhInstrument = { ...jyhhInstrument, code: jyhhCode };
  jyhhRepo.upsertAtStart(jyhhEntity, jyhhNow);

  const jyhhActivity = jyhhPushActivity(
    jyhhCtx,
    { id: jyhhActivityId, title: `${jyhhEntity.name} registrado`, subtitle: `Inventario · Código ${jyhhCode}`, icon: 'inventory' },
    jyhhNow
  );
  return {
    changed: true,
    touched: { instruments: [jyhhEntity.id], activities: [jyhhActivityId] },
    deleted: jyhhActivity.trimmed.length ? { activities: jyhhActivity.trimmed } : {},
    orderChanged: ['instruments', 'activities'],
    notices: jyhhNotices,
  };
};

export const jyhhUpdateInstrument: JyhhCommandHandler<'instruments.update'> = (jyhhCtx, { instrument: jyhhInstrument }, jyhhNow) => {
  const jyhhRepo = jyhhCtx.repos.instruments;
  const jyhhExisting = jyhhRepo.getById(jyhhInstrument.id);
  if (!jyhhExisting || jyhhExisting.deleted) return jyhhEmptyOutput();
  const jyhhEntity: JyhhInstrument = { ...jyhhInstrument, code: jyhhExisting.entity.code };
  const jyhhNotices =
    jyhhInstrument.code !== jyhhExisting.entity.code ? [`El código de un instrumento no se puede cambiar; se conserva ${jyhhExisting.entity.code}.`] : [];
  if (jyhhStableStringify(jyhhEntity) === jyhhStableStringify(jyhhExisting.entity)) {
    return { ...jyhhEmptyOutput(), touched: { instruments: [jyhhEntity.id] }, notices: jyhhNotices };
  }
  jyhhRepo.upsert(jyhhEntity, jyhhNow);
  return { ...jyhhEmptyOutput(), changed: true, touched: { instruments: [jyhhEntity.id] }, notices: jyhhNotices };
};

export const jyhhSetInstrumentArchived: JyhhCommandHandler<'instruments.setArchived'> = (jyhhCtx, { id: jyhhId, archived: jyhhArchived }, jyhhNow) => {
  const jyhhRepo = jyhhCtx.repos.instruments;
  const jyhhExisting = jyhhRepo.getById(jyhhId);
  if (!jyhhExisting || jyhhExisting.deleted) return jyhhEmptyOutput();
  if (jyhhExisting.entity.archived === jyhhArchived) return { ...jyhhEmptyOutput(), touched: { instruments: [jyhhId] } };
  jyhhRepo.upsert({ ...jyhhExisting.entity, archived: jyhhArchived }, jyhhNow);
  return { ...jyhhEmptyOutput(), changed: true, touched: { instruments: [jyhhId] } };
};
