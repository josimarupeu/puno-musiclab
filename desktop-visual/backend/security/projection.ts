// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Proyección: TODO dato que sale del proceso principal hacia la interfaz pasa por aquí
// (arranque, resultados de comandos, conciliaciones y exportaciones). Las búsquedas, filtros y estadísticas
// de la interfaz se calculan sobre estos datos, así que nunca pueden mostrar más de lo permitido.
import { COLLECTIONS, type CollectionName, type PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import type { CommandResult } from '../../frontend/shared/commands.ts';
import { REDACTED_TEXT, SENSITIVE_STUDENT_FIELDS, viewRoleOf, type PermissionKey } from '../../frontend/shared/permissions.ts';
import type { NotificationItem, PracticeSubmission, RecordingTake, Student } from '../../frontend/types/musiclab.ts';
import type { DbContext } from '../services/context.ts';
import { loadSnapshot } from '../services/snapshotService.ts';
import { can, type UserActor } from './actor.ts';
import { getSchemaVersion } from '../database/migrator.ts';

/** Permiso de lectura por colección (estudiantes, entregas y grabaciones tienen reglas propias). */
const VIEW: Partial<Record<CollectionName, PermissionKey>> = {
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

export function redactStudent(s: Student): Student {
  const out = { ...s } as unknown as Record<string, unknown>;
  for (const f of SENSITIVE_STUDENT_FIELDS) out[f] = f === 'age' ? 0 : REDACTED_TEXT;
  return out as unknown as Student;
}

/** Ids de grabaciones propias del actor. */
function ownRecordingIds(ctx: DbContext, userId: string): Set<string> {
  if (getSchemaVersion(ctx.db) < 2) return new Set();
  return new Set(
    (ctx.db.prepare('SELECT id FROM recordings WHERE owner_user_id = ? AND deleted_at IS NULL').all(userId) as Array<{ id: string }>).map((r) => r.id)
  );
}

// ------------------------------------------------------------------ notificaciones (C1)
// Las notificaciones son globales y pueden describir actividad de estudiantes («Mateo Apaza envió…»).
// Quien NO puede ver el directorio de estudiantes (el estudiante) solo recibe las que no mencionan a otros
// estudiantes y, si describen actividad de un estudiante, solo las que hablan de SU propia ficha.
// Se aplica en cada petición: también en instalaciones existentes, sin cambiar datos ni permisos.

/** Minúsculas, sin tildes y con espacios simples (para comparar nombres escritos de distintas formas). */
export function normalizeText(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ-]+/g, ' ')
    .trim();
}

/** Formas con las que una notificación puede nombrar a un estudiante: nombre completo, nombre + primer apellido y código. */
export function studentMentionKeys(st: Pick<Student, 'name' | 'code'>): string[] {
  const words = normalizeText(st.name).split(' ').filter(Boolean);
  const keys = new Set<string>();
  if (words.length) keys.add(words.join(' '));
  if (words.length >= 2) keys.add(`${words[0]} ${words[1]}`);
  if (st.code) keys.add(normalizeText(st.code));
  return [...keys].filter((k) => k.length >= 5);
}

/** Verbos de actividad de una persona (envíos, entregas, calificaciones, matrículas…). */
const ACTIVITY = /\b(envi[oa]|enviad[oa]s?|subi[oa]|subid[oa]|entreg[oa]|entregad[oa]|entrega|calific[oa]|calificad[oa]|matricul[oa]|matriculad[oa]|grab[oa]|practic[oa])\b/;

function mentions(text: string, key: string): boolean {
  return ` ${text} `.includes(` ${key} `);
}

export function notificationFilterFor(ctx: DbContext, actor: UserActor): (n: NotificationItem) => boolean {
  // Todas las fichas (también borradas): una notificación antigua puede nombrar a alguien que ya no figura
  const all = ctx.db.prepare('SELECT id, name, code FROM students').all() as Array<{ id: string; name: string; code: string }>;
  const own = all.filter((st) => actor.studentId && st.id === actor.studentId).flatMap(studentMentionKeys);
  const others = all.filter((st) => st.id !== actor.studentId).flatMap(studentMentionKeys).filter((k) => !own.includes(k));
  return (n) => {
    const text = normalizeText(`${n.title} ${n.detail}`);
    if (others.some((k) => mentions(text, k))) return false; // nombra a otro estudiante
    if (ACTIVITY.test(text) && !own.some((k) => mentions(text, k))) return false; // actividad que no es suya
    return true;
  };
}

/** Filtro de visibilidad por colección (true = el actor puede ver ese registro). */
export function visibilityFilter(ctx: DbContext, actor: UserActor): Record<CollectionName, (e: { id: string }) => boolean> {
  const out = {} as Record<CollectionName, (e: { id: string }) => boolean>;
  for (const c of COLLECTIONS) {
    const v = VIEW[c];
    out[c] = v ? () => can(actor, v) : () => false;
  }
  out.students = can(actor, 'students.view') ? () => true : (e) => Boolean(actor.studentId && e.id === actor.studentId);
  out.submissions = can(actor, 'submissions.viewAll')
    ? () => true
    : can(actor, 'submissions.viewOwn') && actor.studentId
      ? (e) => (e as unknown as PracticeSubmission).studentId === actor.studentId
      : () => false;
  if (can(actor, 'recordings.viewAll')) out.recordings = () => true;
  else if (can(actor, 'recordings.own')) {
    const mine = ownRecordingIds(ctx, actor.userId);
    // Las grabaciones históricas sin dueño NUNCA llegan a un estudiante
    out.recordings = (e) => mine.has(e.id) || false;
  } else out.recordings = () => false;
  if (can(actor, 'notifications.view') && !can(actor, 'students.view')) {
    const safe = notificationFilterFor(ctx, actor);
    out.notifications = (e) => safe(e as unknown as NotificationItem);
  }
  return out;
}

/** Colecciones filtradas registro a registro (también sus listas de orden). */
const PER_RECORD: readonly CollectionName[] = ['students', 'submissions', 'recordings', 'notifications'];

function shapeEntity(actor: UserActor, c: CollectionName, e: unknown): unknown {
  if (c === 'students' && !can(actor, 'students.viewSensitive')) return redactStudent(e as Student);
  if (c === 'recordings') {
    // La propiedad no viaja en la entidad (columna aparte): nada que ocultar aquí
    return e as RecordingTake;
  }
  return e;
}

export function projectSnapshot(ctx: DbContext, actor: UserActor, snapshot: PersistedSnapshot = loadSnapshot(ctx)): PersistedSnapshot {
  const visible = visibilityFilter(ctx, actor);
  const out = {} as PersistedSnapshot;
  for (const c of COLLECTIONS) {
    const list = (snapshot as unknown as Record<CollectionName, Array<{ id: string }>>)[c] ?? [];
    (out as unknown as Record<CollectionName, unknown[]>)[c] = list.filter(visible[c]).map((e) => shapeEntity(actor, c, e));
  }
  out.activeRole = viewRoleOf(actor.role);
  return out;
}

/** Filtra el resultado de un comando: registros, borrados y órdenes solo de lo visible. */
export function projectResult(ctx: DbContext, actor: UserActor, r: CommandResult): CommandResult {
  const visible = visibilityFilter(ctx, actor);
  const upserts: CommandResult['upserts'] = {};
  for (const [c, list] of Object.entries(r.upserts) as Array<[CollectionName, Array<{ id: string }>]>) {
    const kept = list.filter(visible[c]).map((e) => shapeEntity(actor, c, e));
    if (kept.length) (upserts as Record<string, unknown[]>)[c] = kept;
  }
  const order: CommandResult['order'] = {};
  for (const [c, ids] of Object.entries(r.order) as Array<[CollectionName, string[]]>) {
    if (!can(actor, VIEW[c] ?? ('__' as PermissionKey)) && !PER_RECORD.includes(c)) continue;
    if (PER_RECORD.includes(c)) {
      const repo = ctx.repos[c];
      order[c] = ids.filter((id) => {
        const row = repo.getById(id);
        return row ? visible[c](row.entity as { id: string }) : false;
      });
    } else order[c] = ids;
  }
  const { settings: _settings, ...rest } = r;
  return { ...rest, upserts, order, ...(r.settings?.activeRole ? { settings: { activeRole: viewRoleOf(actor.role) } } : {}) };
}
