import type { Instrument } from '../../frontend/types/musiclab.ts';
import { stableStringify } from '../../frontend/shared/stableStringify.ts';
import type { CommandHandler } from './commandBus.ts';
import { emptyOutput } from './commandBus.ts';
import { pushActivity } from './activities.ts';
import { nextUniqueCode, pad3 } from './codes.ts';
import { DomainConflict } from './errors.ts';

const withoutCode = (i: Instrument) => stableStringify({ ...i, code: undefined });

export const addInstrument: CommandHandler<'instruments.add'> = (ctx, { instrument, activityId }, now) => {
  const repo = ctx.repos.instruments;
  const existing = repo.getById(instrument.id);
  if (existing) {
    if (!existing.deleted && withoutCode(existing.entity) === withoutCode(instrument)) {
      return { ...emptyOutput(), touched: { instruments: [instrument.id], activities: [activityId] } };
    }
    throw new DomainConflict('instruments', instrument.id, 'ya existe un instrumento distinto con ese id');
  }

  const n = repo.countActive() + 1;
  const code = nextUniqueCode(ctx.db, 'instruments', (k) => `INST-${pad3(k)}`, n);
  const notices = code !== instrument.code ? [`El código del instrumento se ajustó a ${code} para evitar duplicados.`] : [];
  const entity: Instrument = { ...instrument, code };
  repo.upsertAtStart(entity, now);

  const activity = pushActivity(
    ctx,
    { id: activityId, title: `${entity.name} registrado`, subtitle: `Inventario · Código ${code}`, icon: 'inventory' },
    now
  );
  return {
    changed: true,
    touched: { instruments: [entity.id], activities: [activityId] },
    deleted: activity.trimmed.length ? { activities: activity.trimmed } : {},
    orderChanged: ['instruments', 'activities'],
    notices,
  };
};

export const updateInstrument: CommandHandler<'instruments.update'> = (ctx, { instrument }, now) => {
  const repo = ctx.repos.instruments;
  const existing = repo.getById(instrument.id);
  if (!existing || existing.deleted) return emptyOutput();
  const entity: Instrument = { ...instrument, code: existing.entity.code };
  const notices =
    instrument.code !== existing.entity.code ? [`El código de un instrumento no se puede cambiar; se conserva ${existing.entity.code}.`] : [];
  if (stableStringify(entity) === stableStringify(existing.entity)) {
    return { ...emptyOutput(), touched: { instruments: [entity.id] }, notices };
  }
  repo.upsert(entity, now);
  return { ...emptyOutput(), changed: true, touched: { instruments: [entity.id] }, notices };
};

export const setInstrumentArchived: CommandHandler<'instruments.setArchived'> = (ctx, { id, archived }, now) => {
  const repo = ctx.repos.instruments;
  const existing = repo.getById(id);
  if (!existing || existing.deleted) return emptyOutput();
  if (existing.entity.archived === archived) return { ...emptyOutput(), touched: { instruments: [id] } };
  repo.upsert({ ...existing.entity, archived }, now);
  return { ...emptyOutput(), changed: true, touched: { instruments: [id] } };
};
