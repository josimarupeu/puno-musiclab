// Puno MusicLab · Autor: JYHH · 2026
// 2.8 — Aula: grabaciones y ejercicios. (Las grabaciones guardan la URL blob: de la sesión; etapa 4.)
import type { CommandHandler } from './commandBus.ts';
import { activity, emptyOutput, insertNew, mergeOutputs, setFields } from './helpers.ts';
import { getSchemaVersion } from '../database/migrator.ts';

/**
 * recordings.add — al principio; si se envía al docente, actividad «<nombre> envió grabación».
 * Etapa 3: el DUEÑO es la cuenta de la sesión (lo fija el proceso principal, nunca la interfaz) y el nombre
 * de la actividad es el de esa cuenta (antes era fijo: «Lucía Condori»).
 */
export const addRecording: CommandHandler<'recordings.add'> = (ctx, { recording, activityId }, now) => {
  const added = insertNew(ctx, 'recordings', recording, now, { at: 'start' });
  if (!added.replay && ctx.actor?.kind === 'user' && getSchemaVersion(ctx.db) >= 2) {
    ctx.db.prepare('UPDATE recordings SET owner_user_id = ? WHERE id = ? AND owner_user_id IS NULL').run(ctx.actor.userId, recording.id);
  }
  if (!activityId) return added.output;
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  const who = ctx.actor?.kind === 'user' ? ctx.actor.displayName : 'Lucía Condori';
  return mergeOutputs(added.output, activity(ctx, { id: activityId, title: `${who} envió grabación`, subtitle: recording.title, icon: 'mic' }, now));
};

/** recordings.send — estado «Enviada al docente» (explícito) y actividad «Grabación enviada al docente». */
export const sendRecording: CommandHandler<'recordings.send'> = (ctx, { id, activityId }, now) => {
  const current = ctx.repos.recordings.getById(id);
  if (!current || current.deleted) return emptyOutput();
  return mergeOutputs(
    setFields(ctx, 'recordings', id, { status: 'Enviada al docente' }, now),
    activity(ctx, { id: activityId, title: 'Grabación enviada al docente', subtitle: current.entity.title, icon: 'mic' }, now)
  );
};

export const addExercise: CommandHandler<'exercises.add'> = (ctx, { exercise, activityId }, now) => {
  const added = insertNew(ctx, 'exercises', exercise, now, { at: 'start' });
  if (added.replay) return { ...added.output, touched: { ...added.output.touched, activities: [activityId] } };
  return mergeOutputs(
    added.output,
    activity(ctx, { id: activityId, title: `Ejercicio añadido: ${exercise.title}`, subtitle: `${exercise.instrument} · ${exercise.level}`, icon: 'course' }, now)
  );
};

export const setExerciseStatus: CommandHandler<'exercises.setStatus'> = (ctx, { id, status }, now) =>
  setFields(ctx, 'exercises', id, { status }, now);
