// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Exportaciones centralizadas en el proceso principal (decisión 8).
//
// - El contenido se GENERA aquí a partir de consultas autorizadas y datos proyectados para la sesión
//   (React solo indica el tipo y opciones acotadas: ids y casillas). No se acepta contenido, rutas ni
//   nombres de archivo de React: el nombre lo calcula el proceso principal y la ruta la elige la persona
//   en el diálogo nativo.
// - Se revalida la sesión y el permiso DESPUÉS del diálogo y antes de escribir.
// - Auditoría: 'ok', 'cancelled' o 'error'.
// - Cualquier otra descarga del renderer se cancela (will-download en main.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { EXPORT_KINDS, EXPORT_PERMISSIONS, type ExportKind } from '../../frontend/shared/permissions.ts';
import type { DbContext } from '../services/context.ts';
import { ForbiddenError, can, type UserActor } from '../security/actor.ts';
import { projectSnapshot } from '../security/projection.ts';
import { sqliteVersion, quickCheck } from '../database/connection.ts';
import { getSchemaVersion } from '../database/migrator.ts';
import { AuthError, type AuthService } from '../auth/authService.ts';

export interface SaveDialog {
  (wcId: number, opts: { defaultName: string; filters: Array<{ name: string; extensions: string[] }> }): Promise<string | null>;
}

/** Perfil institucional y licencia de demostración (no se guardan en la base en esta etapa). */
export const INSTITUTION_PROFILE = {
  name: 'Conservatorio Regional de Música de Puno',
  modality: 'Presencial y Semipresencial (Altiplano)',
  responsible: 'Prof. Carlos Mamani Quispe',
  address: 'Jr. Deustua 418, Cercado de Puno, Perú',
  phone: '+51 (051) 364-820',
  email: 'academico@conservatoriopuno.edu.pe',
  cycle: 'Ciclo 2026 - II',
};
const LICENSE_LABEL = 'Institucional (PML-DEMO-****-4821)';

const MANUAL_TEXT = [
  'MANUAL DE USUARIO — PUNO MUSICLAB DESKTOP v2.4.1',
  '==================================================',
  '1. Gestión de Cursos y Lecciones: Crea planes de estudio por instrumento andino.',
  '2. Aula de Música: Usa el reproductor multi-timbre, metrónomo, partituras y grabadora.',
  '3. Funcionamiento Offline: Exporta cursos (.pmcourse), progreso (.pmlprogress) y copias (.pmlbak).',
  '4. Administración: Configura roles (Administrador, Docente, Estudiante) y preferencias de audio.',
].join('\n');

const ids = (v: unknown, max = 500): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200).slice(0, max) : [];
const flag = (v: unknown): boolean => v === true;

interface Built {
  name: string;
  content: string;
  filters: Array<{ name: string; extensions: string[] }>;
  summary: Record<string, unknown>;
}

export class ExportService {
  constructor(
    private readonly ctx: DbContext,
    private readonly auth: AuthService,
    private readonly saveDialog: SaveDialog,
  ) {}

  async save(wcId: number, request: unknown): Promise<{ saved: boolean; fileName: string | null }> {
    const actor = this.auth.requireActor(wcId);
    const kind = (request as { kind?: unknown })?.kind;
    if (typeof kind !== 'string' || !(EXPORT_KINDS as readonly string[]).includes(kind)) throw new AuthError('VALIDATION', 'Tipo de exportación desconocido.');
    const k = kind as ExportKind;
    const options = ((request as { options?: unknown })?.options ?? {}) as Record<string, unknown>;
    const deny = (a: UserActor) => {
      this.ctx.audit!.record({ action: `export.${k}`, outcome: 'denied', actor: a });
      return new ForbiddenError('No tienes permiso para esta exportación.');
    };
    if (!can(actor, EXPORT_PERMISSIONS[k])) throw deny(actor);
    // Nombre y filtros a partir de los datos autorizados (antes del diálogo)
    const preview = this.build(k, actor, options);
    let target: string | null;
    try {
      target = await this.saveDialog(wcId, { defaultName: preview.name, filters: preview.filters });
    } catch (err) {
      this.ctx.audit!.record({ action: `export.${k}`, outcome: 'error', actor, details: { motivo: (err as Error).message } });
      throw err;
    }
    if (!target) {
      this.ctx.audit!.record({ action: `export.${k}`, outcome: 'cancelled', actor });
      return { saved: false, fileName: null };
    }
    // Revalidación DESPUÉS del diálogo: misma sesión, activa y con el permiso
    let fresh: UserActor;
    try {
      fresh = this.auth.requireActor(wcId);
    } catch (err) {
      this.ctx.audit!.record({ action: `export.${k}`, outcome: 'denied', actor, details: { motivo: 'la sesión terminó durante el diálogo' } });
      throw err;
    }
    if (fresh.sessionId !== actor.sessionId || !can(fresh, EXPORT_PERMISSIONS[k])) throw deny(fresh);
    const built = this.build(k, fresh, options); // datos actuales, ya proyectados para esta sesión
    try {
      const tmp = `${target}.tmp-${process.pid}`;
      const fd = fs.openSync(tmp, 'w');
      try {
        fs.writeSync(fd, built.content, null, 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, target);
    } catch (err) {
      this.ctx.audit!.record({ action: `export.${k}`, outcome: 'error', actor: fresh, details: { motivo: (err as Error).message } });
      throw err;
    }
    this.ctx.audit!.record({ action: `export.${k}`, outcome: 'ok', actor: fresh, details: { ...built.summary, archivo: path.basename(target) } });
    return { saved: true, fileName: path.basename(target) };
  }

  build(kind: ExportKind, actor: UserActor, options: Record<string, unknown>): Built {
    const now = new Date().toISOString();
    switch (kind) {
      case 'manual':
        return { name: 'Manual_Usuario_PunoMusicLab_v2.4.1.txt', content: MANUAL_TEXT, filters: [{ name: 'Texto', extensions: ['txt'] }], summary: {} };
      case 'courses': {
        const snap = projectSnapshot(this.ctx, actor);
        const wanted = new Set(ids(options.courseIds));
        const courses = snap.courses.filter((c) => wanted.has(c.id));
        if (!courses.length) throw new AuthError('VALIDATION', 'Selecciona al menos un curso para exportar.');
        const slug = courses.length === 1 ? courses[0].title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28) : `Paquete_${courses.length}_Cursos`;
        const content = JSON.stringify(
          {
            format: 'pmcourse-v2',
            exportedAt: now,
            destination: options.destination === 'usb' ? 'Memoria USB' : 'Carpeta local',
            options: { includeMedia: flag(options.includeMedia), includeAssessments: flag(options.includeAssessments), includePdfs: flag(options.includePdfs) },
            courses,
            lessons: snap.lessons.filter((l) => wanted.has(l.courseId)),
          },
          null,
          2
        );
        return { name: `${slug || 'Curso'}.pmcourse`, content, filters: [{ name: 'Paquete de curso', extensions: ['pmcourse'] }], summary: { cursos: courses.length } };
      }
      case 'students': {
        const snap = projectSnapshot(this.ctx, actor); // sin campos sensibles salvo students.viewSensitive
        const wanted = new Set(ids(options.studentIds));
        const students = snap.students.filter((s) => wanted.has(s.id));
        if (!students.length) throw new AuthError('VALIDATION', 'Selecciona al menos un estudiante para exportar su progreso.');
        const courseIds = new Set(ids(options.courseIds));
        const include = (options.include ?? {}) as Record<string, unknown>;
        const content = JSON.stringify(
          {
            format: 'pmlprogress-v1',
            exportedAt: now,
            includes: { grades: flag(include.grades), attendance: flag(include.attendance), teacherNotes: flag(include.teacherNotes), progressHistory: flag(include.progressHistory) },
            students,
            courses: snap.courses.filter((c) => courseIds.has(c.id)).map((c) => ({ id: c.id, code: c.code, title: c.title, progress: c.progress })),
          },
          null,
          2
        );
        return { name: `Progreso_Puno_${students.length}_Estudiantes.pmlprogress`, content, filters: [{ name: 'Progreso académico', extensions: ['pmlprogress'] }], summary: { estudiantes: students.length } };
      }
      case 'institutional': {
        const count = (t: string) => (this.ctx.db.prepare(`SELECT count(*) AS n FROM ${t} WHERE deleted_at IS NULL`).get() as { n: number }).n;
        // Sin cuentas, hashes ni códigos: solo el número de cuentas
        const content = JSON.stringify(
          {
            exportedAt: now,
            institution: INSTITUTION_PROFILE,
            usersCount: this.auth.repo.countUsers(),
            counts: { instruments: count('instruments'), courses: count('courses'), students: count('students'), assessments: count('assessments') },
          },
          null,
          2
        );
        return { name: 'puno-musiclab-respaldo-institucional-2026.json', content, filters: [{ name: 'JSON', extensions: ['json'] }], summary: {} };
      }
      case 'technicalLog': {
        const head = this.ctx.audit!.head();
        const content = [
          'PUNO MUSICLAB DESKTOP — REGISTRO TÉCNICO LOCAL (v2.4.1)',
          `Institución: ${INSTITUTION_PROFILE.name}`,
          `Edición de licencia: ${LICENSE_LABEL}`,
          '------------------------------------------------------------',
          `[${now}] Motor: better-sqlite3-multiple-ciphers · SQLite ${sqliteVersion(this.ctx.db)} · esquema v${getSchemaVersion(this.ctx.db)}`,
          `[${now}] Comprobación rápida de integridad: ${quickCheck(this.ctx.db)}`,
          `[${now}] Auditoría: ${head.count} registro(s); última huella ${head.hash.slice(0, 16)}…`,
          `[${now}] Modo de datos: ${this.ctx.paths.mode}`,
        ].join('\n');
        return { name: 'puno-musiclab-registro-tecnico.log', content, filters: [{ name: 'Registro', extensions: ['log', 'txt'] }], summary: {} };
      }
      case 'backup': {
        const snap = projectSnapshot(this.ctx, actor); // Administrador: datos completos
        const stamp = now.slice(0, 10).replace(/-/g, '_');
        const content = JSON.stringify(
          { format: 'pmlbak-v2', createdAt: now, courses: snap.courses, lessons: snap.lessons, students: snap.students, assessments: snap.assessments, culture: snap.culture, media: snap.media },
          null,
          2
        );
        return { name: `PML_Respaldo_Manual_${stamp}.pmlbak`, content, filters: [{ name: 'Copia Puno MusicLab', extensions: ['pmlbak'] }], summary: { estudiantes: snap.students.length, cursos: snap.courses.length } };
      }
      case 'aiHistory': {
        // Solo los borradores proyectados para esta sesión. Las conversaciones del asistente viven en la memoria
        // de la interfaz y NO se incorporan al archivo (decisión I1): React no aporta contenido.
        const materials = projectSnapshot(this.ctx, actor).aiMaterials;
        const content = JSON.stringify({ format: 'pml-ai-history-v1', exportedAt: now, totalMaterials: materials.length, materials }, null, 2);
        return { name: 'puno-musiclab-historial-ia.json', content, filters: [{ name: 'JSON', extensions: ['json'] }], summary: { borradores: materials.length } };
      }
      case 'audit': {
        const rows = this.ctx.audit!.list({ limit: 500 }).rows;
        const all: unknown[] = [...rows];
        let next = this.ctx.audit!.list({ limit: 500 }).next;
        while (next) {
          const page = this.ctx.audit!.list({ limit: 500, before: next });
          all.push(...page.rows);
          next = page.next;
        }
        const verify = this.ctx.audit!.verify();
        const content = JSON.stringify({ format: 'pml-audit-v1', exportedAt: now, verification: verify, rows: all }, null, 2);
        return { name: `auditoria-puno-musiclab-${now.slice(0, 10)}.json`, content, filters: [{ name: 'JSON', extensions: ['json'] }], summary: { registros: all.length } };
      }
    }
  }
}
