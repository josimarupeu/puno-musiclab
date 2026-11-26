import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Save,
  Send,
  Plus,
  Trash2,
  BookOpen,
  Users,
  FileText,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhCourse } from '../types/JyhhMusiclab';

export const JyhhCourseEditorView: React.FC = () => {
  const {
    courses: jyhhCourses,
    lessons: jyhhLessons,
    students: jyhhStudents,
    instruments: jyhhInstruments,
    selectedCourseId: jyhhSelectedCourseId,
    saveCourse: jyhhSaveCourse,
    setRoute: jyhhSetRoute,
    openLessonEditor: jyhhOpenLessonEditor,
    openStudentDetail: jyhhOpenStudentDetail,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const jyhhExistingCourse = jyhhCourses.find((jyhhC) => jyhhC.id === jyhhSelectedCourseId);
  const jyhhIsEditing = Boolean(jyhhExistingCourse);

  const [jyhhActiveTab, jyhhSetActiveTab] = useState<'general' | 'modulos' | 'estudiantes'>('general');
  const [jyhhTitle, jyhhSetTitle] = useState('');
  const [jyhhInstrument, jyhhSetInstrument] = useState('Zampoña / Siku');
  const [jyhhLevel, jyhhSetLevel] = useState<JyhhCourse['level']>('Básico');
  const [jyhhTeacher, jyhhSetTeacher] = useState('Prof. Carlos Mamani');
  const [jyhhDuration, jyhhSetDuration] = useState('8 semanas (24 horas)');
  const [jyhhDescription, jyhhSetDescription] = useState('');
  const [jyhhObjectivesText, jyhhSetObjectivesText] = useState(
    'Emitir sonido limpio y afinado.\nDominar lectura rítmica en 2/4.\nInterpretar repertorio puneño tradicional.'
  );
  const [jyhhDraftModules, jyhhSetDraftModules] = useState<string[]>([
    'Módulo 1 · Embocadura y respiración',
    'Módulo 2 · Técnica de trenzado Ira y Arca',
  ]);
  const [jyhhNewModuleName, jyhhSetNewModuleName] = useState('');

  useEffect(() => {
    if (jyhhExistingCourse) {
      jyhhSetTitle(jyhhExistingCourse.title);
      jyhhSetInstrument(jyhhExistingCourse.instrument);
      jyhhSetLevel(jyhhExistingCourse.level);
      jyhhSetTeacher(jyhhExistingCourse.teacher);
      jyhhSetDuration(jyhhExistingCourse.duration);
      jyhhSetDescription(jyhhExistingCourse.description);
      jyhhSetObjectivesText(jyhhExistingCourse.objectives.join('\n'));
    } else {
      jyhhSetTitle('');
      jyhhSetInstrument('Zampoña / Siku');
      jyhhSetLevel('Básico');
      jyhhSetTeacher('Prof. Carlos Mamani');
      jyhhSetDuration('8 semanas (24 horas)');
      jyhhSetDescription('');
      jyhhSetObjectivesText(
        'Emitir sonido limpio y afinado.\nDominar la lectura rítmica básica.\nInterpretar 3 temas del repertorio regional.'
      );
    }
  }, [jyhhExistingCourse]);

  const jyhhHandleSave = (jyhhStatus: JyhhCourse['status']) => {
    if (!jyhhTitle.trim()) {
      jyhhShowToast('Ingresa un título para el curso antes de guardar.');
      jyhhSetActiveTab('general');
      return;
    }

    const jyhhParsedObjectives = jyhhObjectivesText
      .split('\n')
      .map((jyhhS) => jyhhS.trim())
      .filter(Boolean);

    jyhhSaveCourse({
      id: jyhhExistingCourse?.id,
      title: jyhhTitle.trim(),
      instrument: jyhhInstrument,
      level: jyhhLevel,
      teacher: jyhhTeacher.trim() || 'Prof. Carlos Mamani',
      duration: jyhhDuration.trim() || '8 semanas (24 horas)',
      description:
        jyhhDescription.trim() ||
        'Programa formativo de música tradicional y académica del Conservatorio Digital de Puno.',
      objectives:
        jyhhParsedObjectives.length > 0
          ? jyhhParsedObjectives
          : ['Dominar los fundamentos técnicos del instrumento.'],
      studentsCount: jyhhExistingCourse?.studentsCount ?? 0,
      progress: jyhhExistingCourse?.progress ?? 0,
      status: jyhhStatus,
      image: jyhhExistingCourse?.image,
    });
    jyhhSetRoute('courses');
  };

  const jyhhCourseLessons = jyhhExistingCourse
    ? jyhhLessons.filter((jyhhL) => jyhhL.courseId === jyhhExistingCourse.id)
    : [];

  const jyhhEnrolledStudents = jyhhExistingCourse
    ? jyhhStudents.filter((jyhhS) => jyhhS.course.toLowerCase() === jyhhExistingCourse.title.toLowerCase())
    : [];

  return (
    <div className="flex flex-col gap-5">
      { }
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => jyhhSetRoute('courses')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver</span>
          </button>
          <div className="flex flex-col">
            <h2 className="font-display text-[24px] font-bold text-on-surface">
              {jyhhIsEditing ? `Editar curso: ${jyhhExistingCourse?.title}` : 'Crear nuevo curso'}
            </h2>
            <p className="font-body text-[12px] text-on-surface-muted">
              Configura la estructura curricular, docente asignado y estado de publicación.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => jyhhHandleSave('Borrador')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>Guardar borrador</span>
          </button>
          <button
            type="button"
            onClick={() => jyhhHandleSave('Activo')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Publicar curso</span>
          </button>
        </div>
      </section>

      { }
      <div className="flex items-center gap-1 border-b border-outline">
        <button
          type="button"
          onClick={() => jyhhSetActiveTab('general')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            jyhhActiveTab === 'general'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Datos generales</span>
        </button>
        <button
          type="button"
          onClick={() => jyhhSetActiveTab('modulos')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            jyhhActiveTab === 'modulos'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Módulos y lecciones</span>
        </button>
        <button
          type="button"
          onClick={() => jyhhSetActiveTab('estudiantes')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            jyhhActiveTab === 'estudiantes'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Estudiantes inscritos</span>
        </button>
      </div>

      { }
      {jyhhActiveTab === 'general' && (
        <section className="bg-surface-panel border border-outline rounded-lg p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Título del curso *
            </label>
            <input
              type="text"
              value={jyhhTitle}
              onChange={(jyhhE) => jyhhSetTitle(jyhhE.target.value)}
              placeholder="Ej. Zampoña avanzada e interpretación de sikuris"
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Instrumento principal
            </label>
            <select
              value={jyhhInstrument}
              onChange={(jyhhE) => jyhhSetInstrument(jyhhE.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            >
              <option value="General">General / Teoría</option>
              {jyhhInstruments
                .filter((jyhhI) => !jyhhI.archived)
                .map((jyhhI) => (
                  <option key={jyhhI.id} value={jyhhI.name}>
                    {jyhhI.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">Nivel</label>
            <select
              value={jyhhLevel}
              onChange={(jyhhE) => jyhhSetLevel(jyhhE.target.value as JyhhCourse['level'])}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            >
              <option value="Básico">Básico</option>
              <option value="Intermedio">Intermedio</option>
              <option value="Avanzado">Avanzado</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Docente responsable
            </label>
            <input
              type="text"
              value={jyhhTeacher}
              onChange={(jyhhE) => jyhhSetTeacher(jyhhE.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Duración estimada
            </label>
            <input
              type="text"
              value={jyhhDuration}
              onChange={(jyhhE) => jyhhSetDuration(jyhhE.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Descripción académica
            </label>
            <textarea
              rows={3}
              value={jyhhDescription}
              onChange={(jyhhE) => jyhhSetDescription(jyhhE.target.value)}
              placeholder="Resume el enfoque pedagógico, repertorio y competencias del curso..."
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Objetivos de aprendizaje (uno por línea)
            </label>
            <textarea
              rows={4}
              value={jyhhObjectivesText}
              onChange={(jyhhE) => jyhhSetObjectivesText(jyhhE.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>
        </section>
      )}

      {jyhhActiveTab === 'modulos' && (
        <section className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Planificación de módulos y lecciones
              </h3>
              <p className="font-body text-[12px] text-on-surface-muted">
                Organiza los bloques temáticos o abre cualquier lección en el editor multimedia.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jyhhOpenLessonEditor()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Abrir editor de lecciones</span>
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={jyhhNewModuleName}
              onChange={(jyhhE) => jyhhSetNewModuleName(jyhhE.target.value)}
              placeholder="Ej. Módulo 3 · Repertorio de Candelaria"
              className="flex-1 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => {
                if (!jyhhNewModuleName.trim()) return;
                jyhhSetDraftModules((jyhhPrev) => [...jyhhPrev, jyhhNewModuleName.trim()]);
                jyhhSetNewModuleName('');
              }}
              className="px-4 py-2 rounded bg-surface-elevated border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary"
            >
              Agregar módulo
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {jyhhDraftModules.map((jyhhMod, jyhhIdx) => (
              <div
                key={`${jyhhMod}-${jyhhIdx}`}
                className="p-3.5 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
              >
                <span className="font-label text-[13px] font-semibold text-on-surface">{jyhhMod}</span>
                <button
                  type="button"
                  onClick={() => jyhhSetDraftModules((jyhhPrev) => jyhhPrev.filter((_, jyhhI) => jyhhI !== jyhhIdx))}
                  aria-label="Eliminar módulo"
                  className="p-1.5 rounded text-on-surface-muted hover:text-danger hover:bg-surface-elevated"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {jyhhCourseLessons.length > 0 && (
            <div className="flex flex-col gap-2 pt-3 border-t border-outline-subtle">
              <span className="font-label text-[12px] font-semibold text-on-surface-muted">
                Lecciones existentes ({jyhhCourseLessons.length})
              </span>
              {jyhhCourseLessons.map((jyhhL) => (
                <div
                  key={jyhhL.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-label text-[13px] font-semibold text-on-surface">{jyhhL.title}</p>
                    <p className="font-body text-[11px] text-on-surface-muted">{jyhhL.moduleTitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => jyhhOpenLessonEditor(jyhhL.id)}
                    className="px-3 py-1 rounded bg-surface-panel border border-outline text-primary font-label text-[11px] font-semibold hover:border-primary"
                  >
                    Editar contenido
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {jyhhActiveTab === 'estudiantes' && (
        <section className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Estudiantes matriculados ({jyhhEnrolledStudents.length})
            </h3>
            <button
              type="button"
              onClick={() => jyhhSetRoute('students')}
              className="font-label text-[12px] font-semibold text-primary hover:underline"
            >
              Gestionar directorio completo
            </button>
          </div>

          {jyhhEnrolledStudents.length === 0 ? (
            <p className="font-body text-[13px] text-on-surface-muted py-4">
              {jyhhIsEditing
                ? 'Aún no hay estudiantes vinculados a este curso en el padrón actual.'
                : 'Guarda o publica el curso primero para matricular estudiantes desde el padrón.'}
            </p>
          ) : (
            <div className="divide-y divide-outline-subtle border border-outline-subtle rounded bg-surface">
              {jyhhEnrolledStudents.map((jyhhSt) => (
                <div key={jyhhSt.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-label text-[13px] font-semibold text-on-surface">{jyhhSt.name}</p>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {jyhhSt.code} · {jyhhSt.group} · Asistencia {jyhhSt.attendancePct}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => jyhhOpenStudentDetail(jyhhSt.id)}
                    className="px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary"
                  >
                    Ver ficha
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
