// Puno MusicLab · Autor: JYHH · 2026
// 2.6 — Cultura.
import type { CulturalEntry } from '../../frontend/types/musiclab.ts';
import type { CommandHandler } from './commandBus.ts';
import { activity, insertNew, mergeOutputs, replaceExisting } from './helpers.ts';
import { nextUniqueCode, pad3 } from './codes.ts';

/**
 * culture.save — alta: al principio; código el indicado o CUL-PUN-{n+1}; si está ocupado se asigna uno
 * libre (el renderer usaba el indicado sin comprobar). Actividad «Contenido cultural».
 * Modificación: combinación con lo existente (como el store), código conservado.
 */
export const saveCulture: CommandHandler<'culture.save'> = (ctx, { entry, isNew, activityId }, now) => {
  if (!isNew) return replaceExisting(ctx, 'culture', entry, now, ['code']);
  const existing = ctx.repos.culture.getById(entry.id);
  let created: CulturalEntry = entry;
  const notices: string[] = [];
  if (!existing) {
    const taken = (code: string) => Boolean(ctx.db.prepare('SELECT 1 FROM culture WHERE code = ? AND deleted_at IS NULL').get(code));
    let code = entry.code;
    if (!code || taken(code)) {
      code = nextUniqueCode(ctx.db, 'culture', (k) => `CUL-PUN-${pad3(k)}`, ctx.repos.culture.countActive() + 1);
    }
    if (code !== entry.code) notices.push(`El código de la ficha cultural se ajustó a ${code} para evitar duplicados.`);
    created = { ...entry, code };
  }
  const added = insertNew(ctx, 'culture', created, now, { at: 'start', serverFields: ['code'] });
  if (!activityId) return { ...added.output, notices };
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  return mergeOutputs(
    { ...added.output, notices },
    activity(ctx, { id: activityId, title: `Contenido cultural: ${created.title}`, subtitle: `${created.province} · ${created.status ?? 'Publicado'}`, icon: 'course' }, now)
  );
};
