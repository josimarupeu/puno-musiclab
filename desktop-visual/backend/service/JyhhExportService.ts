import fs from 'node:fs';
import path from 'node:path';
import { JYHH_EXPORT_KINDS, JYHH_EXPORT_PERMISSIONS, type JyhhExportKind } from '../../frontend/shared/JyhhPermissions.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { JyhhForbiddenError, jyhhCan, type JyhhUserActor } from '../seguridad/JyhhActor.ts';
import { jyhhProjectSnapshot } from '../seguridad/JyhhProjection.ts';
import { jyhhSqliteVersion, jyhhQuickCheck } from '../repository/JyhhConnection.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';
import { JyhhAuthError, type JyhhAuthService } from './JyhhAuthService.ts';

export interface JyhhSaveDialog {
  (wcId: number, opts: { defaultName: string; filters: Array<{ name: string; extensions: string[] }> }): Promise<string | null>;
}

export const JYHH_INSTITUTION_PROFILE = {
  name: 'Conservatorio Regional de Música de Puno',
  modality: 'Presencial y Semipresencial (Altiplano)',
  responsible: 'Prof. Carlos Mamani Quispe',
  address: 'Jr. Deustua 418, Cercado de Puno, Perú',
  phone: '+51 (051) 364-820',
  email: 'academico@conservatoriopuno.edu.pe',
  cycle: 'Ciclo 2026 - II',
};
const JYHH_LICENSE_LABEL = 'Institucional (PML-DEMO-****-4821)';

const JYHH_MANUAL_TEXT = [
  'MANUAL DE USUARIO — PUNO MUSICLAB DESKTOP v2.4.1',
  '==================================================',
  '1. Gestión de Cursos y Lecciones: Crea planes de estudio por instrumento andino.',
  '2. Aula de Música: Usa el reproductor multi-timbre, metrónomo, partituras y grabadora.',
  '3. Funcionamiento Offline: Exporta cursos (.pmcourse), progreso (.pmlprogress) y copias (.pmlbak).',
  '4. Administración: Configura roles (Administrador, Docente, Estudiante) y preferencias de audio.',
].join('\n');

const jyhhIds = (jyhhV: unknown, jyhhMax = 500): string[] =>
  Array.isArray(jyhhV) ? jyhhV.filter((jyhhX): jyhhX is string => typeof jyhhX === 'string' && jyhhX.length > 0 && jyhhX.length <= 200).slice(0, jyhhMax) : [];
const jyhhFlag = (jyhhV: unknown): boolean => jyhhV === true;

interface JyhhBuilt {
  name: string;
  content: string;
  filters: Array<{ name: string; extensions: string[] }>;
  summary: Record<string, unknown>;
}

export class JyhhExportService {
  constructor(
    private readonly ctx: JyhhDbContext,
    private readonly auth: JyhhAuthService,
    private readonly saveDialog: JyhhSaveDialog,
  ) {}

  async save(jyhhWcId: number, jyhhRequest: unknown): Promise<{ saved: boolean; fileName: string | null }> {
    const jyhhActor = this.auth.requireActor(jyhhWcId);
    const jyhhKind = (jyhhRequest as { kind?: unknown })?.kind;
    if (typeof jyhhKind !== 'string' || !(JYHH_EXPORT_KINDS as readonly string[]).includes(jyhhKind)) throw new JyhhAuthError('VALIDATION', 'Tipo de exportación desconocido.');
    const jyhhK = jyhhKind as JyhhExportKind;
    const jyhhOptions = ((jyhhRequest as { options?: unknown })?.options ?? {}) as Record<string, unknown>;
    const jyhhDeny = (jyhhA: JyhhUserActor) => {
      this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'denied', actor: jyhhA });
      return new JyhhForbiddenError('No tienes permiso para esta exportación.');
    };
    if (!jyhhCan(jyhhActor, JYHH_EXPORT_PERMISSIONS[jyhhK])) throw jyhhDeny(jyhhActor);
    const jyhhPreview = this.build(jyhhK, jyhhActor, jyhhOptions);
    let jyhhTarget: string | null;
    try {
      jyhhTarget = await this.saveDialog(jyhhWcId, { defaultName: jyhhPreview.name, filters: jyhhPreview.filters });
    } catch (jyhhErr) {
      this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'error', actor: jyhhActor, details: { motivo: (jyhhErr as Error).message } });
      throw jyhhErr;
    }
    if (!jyhhTarget) {
      this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'cancelled', actor: jyhhActor });
      return { saved: false, fileName: null };
    }
    let jyhhFresh: JyhhUserActor;
    try {
      jyhhFresh = this.auth.requireActor(jyhhWcId);
    } catch (jyhhErr) {
      this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'denied', actor: jyhhActor, details: { motivo: 'la sesión terminó durante el diálogo' } });
      throw jyhhErr;
    }
    if (jyhhFresh.sessionId !== jyhhActor.sessionId || !jyhhCan(jyhhFresh, JYHH_EXPORT_PERMISSIONS[jyhhK])) throw jyhhDeny(jyhhFresh);
    const jyhhBuilt = this.build(jyhhK, jyhhFresh, jyhhOptions);
    try {
      const jyhhTmp = `${jyhhTarget}.tmp-${process.pid}`;
      const jyhhFd = fs.openSync(jyhhTmp, 'w');
      try {
        fs.writeSync(jyhhFd, jyhhBuilt.content, null, 'utf8');
        fs.fsyncSync(jyhhFd);
      } finally {
        fs.closeSync(jyhhFd);
      }
      fs.renameSync(jyhhTmp, jyhhTarget);
    } catch (jyhhErr) {
      this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'error', actor: jyhhFresh, details: { motivo: (jyhhErr as Error).message } });
      throw jyhhErr;
    }
    this.ctx.audit!.record({ action: `export.${jyhhK}`, outcome: 'ok', actor: jyhhFresh, details: { ...jyhhBuilt.summary, archivo: path.basename(jyhhTarget) } });
    return { saved: true, fileName: path.basename(jyhhTarget) };
  }

  build(jyhhKind: JyhhExportKind, jyhhActor: JyhhUserActor, jyhhOptions: Record<string, unknown>): JyhhBuilt {
    const jyhhNow = new Date().toISOString();
    switch (jyhhKind) {
      case 'manual':
        return { name: 'Manual_Usuario_PunoMusicLab_v2.4.1.txt', content: JYHH_MANUAL_TEXT, filters: [{ name: 'Texto', extensions: ['txt'] }], summary: {} };
      case 'courses': {
        const jyhhSnap = jyhhProjectSnapshot(this.ctx, jyhhActor);
        const jyhhWanted = new Set(jyhhIds(jyhhOptions.courseIds));
        const jyhhCourses = jyhhSnap.courses.filter((jyhhC) => jyhhWanted.has(jyhhC.id));
        if (!jyhhCourses.length) throw new JyhhAuthError('VALIDATION', 'Selecciona al menos un curso para exportar.');
        const jyhhSlug = jyhhCourses.length === 1 ? jyhhCourses[0].title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28) : `Paquete_${jyhhCourses.length}_Cursos`;
        const jyhhContent = JSON.stringify(
          {
            format: 'pmcourse-v2',
            exportedAt: jyhhNow,
            destination: jyhhOptions.destination === 'usb' ? 'Memoria USB' : 'Carpeta local',
            options: { includeMedia: jyhhFlag(jyhhOptions.includeMedia), includeAssessments: jyhhFlag(jyhhOptions.includeAssessments), includePdfs: jyhhFlag(jyhhOptions.includePdfs) },
            courses: jyhhCourses,
            lessons: jyhhSnap.lessons.filter((jyhhL) => jyhhWanted.has(jyhhL.courseId)),
          },
          null,
          2
        );
        return { name: `${jyhhSlug || 'Curso'}.pmcourse`, content: jyhhContent, filters: [{ name: 'Paquete de curso', extensions: ['pmcourse'] }], summary: { cursos: jyhhCourses.length } };
      }
      case 'students': {
        const jyhhSnap = jyhhProjectSnapshot(this.ctx, jyhhActor);
        const jyhhWanted = new Set(jyhhIds(jyhhOptions.studentIds));
        const jyhhStudents = jyhhSnap.students.filter((jyhhS) => jyhhWanted.has(jyhhS.id));
        if (!jyhhStudents.length) throw new JyhhAuthError('VALIDATION', 'Selecciona al menos un estudiante para exportar su progreso.');
        const jyhhCourseIds = new Set(jyhhIds(jyhhOptions.courseIds));
        const jyhhInclude = (jyhhOptions.include ?? {}) as Record<string, unknown>;
        const jyhhContent = JSON.stringify(
          {
            format: 'pmlprogress-v1',
            exportedAt: jyhhNow,
            includes: { grades: jyhhFlag(jyhhInclude.grades), attendance: jyhhFlag(jyhhInclude.attendance), teacherNotes: jyhhFlag(jyhhInclude.teacherNotes), progressHistory: jyhhFlag(jyhhInclude.progressHistory) },
            students: jyhhStudents,
            courses: jyhhSnap.courses.filter((jyhhC) => jyhhCourseIds.has(jyhhC.id)).map((jyhhC) => ({ id: jyhhC.id, code: jyhhC.code, title: jyhhC.title, progress: jyhhC.progress })),
          },
          null,
          2
        );
        return { name: `Progreso_Puno_${jyhhStudents.length}_Estudiantes.pmlprogress`, content: jyhhContent, filters: [{ name: 'Progreso académico', extensions: ['pmlprogress'] }], summary: { estudiantes: jyhhStudents.length } };
      }
      case 'institutional': {
        const jyhhCount = (jyhhT: string) => (this.ctx.db.prepare(`SELECT count(*) AS n FROM ${jyhhT} WHERE deleted_at IS NULL`).get() as { n: number }).n;
        const jyhhContent = JSON.stringify(
          {
            exportedAt: jyhhNow,
            institution: JYHH_INSTITUTION_PROFILE,
            usersCount: this.auth.repo.countUsers(),
            counts: { instruments: jyhhCount('instruments'), courses: jyhhCount('courses'), students: jyhhCount('students'), assessments: jyhhCount('assessments') },
          },
          null,
          2
        );
        return { name: 'puno-musiclab-respaldo-institucional-2026.json', content: jyhhContent, filters: [{ name: 'JSON', extensions: ['json'] }], summary: {} };
      }
      case 'technicalLog': {
        const jyhhHead = this.ctx.audit!.head();
        const jyhhContent = [
          'PUNO MUSICLAB DESKTOP — REGISTRO TÉCNICO LOCAL (v2.4.1)',
          `Institución: ${JYHH_INSTITUTION_PROFILE.name}`,
          `Edición de licencia: ${JYHH_LICENSE_LABEL}`,
          '------------------------------------------------------------',
          `[${jyhhNow}] Motor: better-sqlite3-multiple-ciphers · SQLite ${jyhhSqliteVersion(this.ctx.db)} · esquema v${jyhhGetSchemaVersion(this.ctx.db)}`,
          `[${jyhhNow}] Comprobación rápida de integridad: ${jyhhQuickCheck(this.ctx.db)}`,
          `[${jyhhNow}] Auditoría: ${jyhhHead.count} registro(s); última huella ${jyhhHead.hash.slice(0, 16)}…`,
          `[${jyhhNow}] Modo de datos: ${this.ctx.paths.mode}`,
        ].join('\n');
        return { name: 'puno-musiclab-registro-tecnico.log', content: jyhhContent, filters: [{ name: 'Registro', extensions: ['log', 'txt'] }], summary: {} };
      }
      case 'backup': {
        const jyhhSnap = jyhhProjectSnapshot(this.ctx, jyhhActor);
        const jyhhStamp = jyhhNow.slice(0, 10).replace(/-/g, '_');
        const jyhhContent = JSON.stringify(
          { format: 'pmlbak-v2', createdAt: jyhhNow, courses: jyhhSnap.courses, lessons: jyhhSnap.lessons, students: jyhhSnap.students, assessments: jyhhSnap.assessments, culture: jyhhSnap.culture, media: jyhhSnap.media },
          null,
          2
        );
        return { name: `PML_Respaldo_Manual_${jyhhStamp}.pmlbak`, content: jyhhContent, filters: [{ name: 'Copia Puno MusicLab', extensions: ['pmlbak'] }], summary: { estudiantes: jyhhSnap.students.length, cursos: jyhhSnap.courses.length } };
      }
      case 'aiHistory': {
        const jyhhMaterials = jyhhProjectSnapshot(this.ctx, jyhhActor).aiMaterials;
        const jyhhContent = JSON.stringify({ format: 'pml-ai-history-v1', exportedAt: jyhhNow, totalMaterials: jyhhMaterials.length, materials: jyhhMaterials }, null, 2);
        return { name: 'puno-musiclab-historial-ia.json', content: jyhhContent, filters: [{ name: 'JSON', extensions: ['json'] }], summary: { borradores: jyhhMaterials.length } };
      }
      case 'audit': {
        const jyhhRows = this.ctx.audit!.list({ limit: 500 }).rows;
        const jyhhAll: unknown[] = [...jyhhRows];
        let jyhhNext = this.ctx.audit!.list({ limit: 500 }).next;
        while (jyhhNext) {
          const jyhhPage = this.ctx.audit!.list({ limit: 500, before: jyhhNext });
          jyhhAll.push(...jyhhPage.rows);
          jyhhNext = jyhhPage.next;
        }
        const jyhhVerify = this.ctx.audit!.verify();
        const jyhhContent = JSON.stringify({ format: 'pml-audit-v1', exportedAt: jyhhNow, verification: jyhhVerify, rows: jyhhAll }, null, 2);
        return { name: `auditoria-puno-musiclab-${jyhhNow.slice(0, 10)}.json`, content: jyhhContent, filters: [{ name: 'JSON', extensions: ['json'] }], summary: { registros: jyhhAll.length } };
      }
    }
  }
}
