// Puno MusicLab · Autor: JYHH · 2026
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
import { useMusicLab } from '../store/useMusicLabStore';
import { Course } from '../types/musiclab';

export const CourseEditorView: React.FC = () => {
  const {
    courses,
    lessons,
    students,
    instruments,
    selectedCourseId,
    saveCourse,
    setRoute,
    openLessonEditor,
    openStudentDetail,
    showToast,
  } = useMusicLab();

  const existingCourse = courses.find((c) => c.id === selectedCourseId);
  const isEditing = Boolean(existingCourse);

  const [activeTab, setActiveTab] = useState<'general' | 'modulos' | 'estudiantes'>('general');
  const [title, setTitle] = useState('');
  const [instrument, setInstrument] = useState('Zampoña / Siku');
  const [level, setLevel] = useState<Course['level']>('Básico');
  const [teacher, setTeacher] = useState('Prof. Carlos Mamani');
  const [duration, setDuration] = useState('8 semanas (24 horas)');
  const [description, setDescription] = useState('');
  const [objectivesText, setObjectivesText] = useState(
    'Emitir sonido limpio y afinado.\nDominar lectura rítmica en 2/4.\nInterpretar repertorio puneño tradicional.'
  );
  const [draftModules, setDraftModules] = useState<string[]>([
    'Módulo 1 · Embocadura y respiración',
    'Módulo 2 · Técnica de trenzado Ira y Arca',
  ]);
  const [newModuleName, setNewModuleName] = useState('');

  useEffect(() => {
    if (existingCourse) {
      setTitle(existingCourse.title);
      setInstrument(existingCourse.instrument);
      setLevel(existingCourse.level);
      setTeacher(existingCourse.teacher);
      setDuration(existingCourse.duration);
      setDescription(existingCourse.description);
      setObjectivesText(existingCourse.objectives.join('\n'));
    } else {
      setTitle('');
      setInstrument('Zampoña / Siku');
      setLevel('Básico');
      setTeacher('Prof. Carlos Mamani');
      setDuration('8 semanas (24 horas)');
      setDescription('');
      setObjectivesText(
        'Emitir sonido limpio y afinado.\nDominar la lectura rítmica básica.\nInterpretar 3 temas del repertorio regional.'
      );
    }
  }, [existingCourse]);

  const handleSave = (status: Course['status']) => {
    if (!title.trim()) {
      showToast('Ingresa un título para el curso antes de guardar.');
      setActiveTab('general');
      return;
    }

    const parsedObjectives = objectivesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    saveCourse({
      id: existingCourse?.id,
      title: title.trim(),
      instrument,
      level,
      teacher: teacher.trim() || 'Prof. Carlos Mamani',
      duration: duration.trim() || '8 semanas (24 horas)',
      description:
        description.trim() ||
        'Programa formativo de música tradicional y académica del Conservatorio Digital de Puno.',
      objectives:
        parsedObjectives.length > 0
          ? parsedObjectives
          : ['Dominar los fundamentos técnicos del instrumento.'],
      studentsCount: existingCourse?.studentsCount ?? 0,
      progress: existingCourse?.progress ?? 0,
      status,
      image: existingCourse?.image,
    });
    setRoute('courses');
  };

  const courseLessons = existingCourse
    ? lessons.filter((l) => l.courseId === existingCourse.id)
    : [];

  const enrolledStudents = existingCourse
    ? students.filter((s) => s.course.toLowerCase() === existingCourse.title.toLowerCase())
    : [];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRoute('courses')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver</span>
          </button>
          <div className="flex flex-col">
            <h2 className="font-display text-[24px] font-bold text-on-surface">
              {isEditing ? `Editar curso: ${existingCourse?.title}` : 'Crear nuevo curso'}
            </h2>
            <p className="font-body text-[12px] text-on-surface-muted">
              Configura la estructura curricular, docente asignado y estado de publicación.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSave('Borrador')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>Guardar borrador</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave('Activo')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Publicar curso</span>
          </button>
        </div>
      </section>

      {/* 3-Tab Switcher */}
      <div className="flex items-center gap-1 border-b border-outline">
        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'general'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Datos generales</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('modulos')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'modulos'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Módulos y lecciones</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('estudiantes')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 font-label text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'estudiantes'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Estudiantes inscritos</span>
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'general' && (
        <section className="bg-surface-panel border border-outline rounded-lg p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Título del curso *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Zampoña avanzada e interpretación de sikuris"
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Instrumento principal
            </label>
            <select
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            >
              <option value="General">General / Teoría</option>
              {instruments
                .filter((i) => !i.archived)
                .map((i) => (
                  <option key={i.id} value={i.name}>
                    {i.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">Nivel</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as Course['level'])}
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
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Duración estimada
            </label>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-on-surface">
              Descripción académica
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              value={objectivesText}
              onChange={(e) => setObjectivesText(e.target.value)}
              className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </div>
        </section>
      )}

      {activeTab === 'modulos' && (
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
              onClick={() => openLessonEditor()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Abrir editor de lecciones</span>
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newModuleName}
              onChange={(e) => setNewModuleName(e.target.value)}
              placeholder="Ej. Módulo 3 · Repertorio de Candelaria"
              className="flex-1 px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => {
                if (!newModuleName.trim()) return;
                setDraftModules((prev) => [...prev, newModuleName.trim()]);
                setNewModuleName('');
              }}
              className="px-4 py-2 rounded bg-surface-elevated border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary"
            >
              Agregar módulo
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {draftModules.map((mod, idx) => (
              <div
                key={`${mod}-${idx}`}
                className="p-3.5 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
              >
                <span className="font-label text-[13px] font-semibold text-on-surface">{mod}</span>
                <button
                  type="button"
                  onClick={() => setDraftModules((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Eliminar módulo"
                  className="p-1.5 rounded text-on-surface-muted hover:text-danger hover:bg-surface-elevated"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {courseLessons.length > 0 && (
            <div className="flex flex-col gap-2 pt-3 border-t border-outline-subtle">
              <span className="font-label text-[12px] font-semibold text-on-surface-muted">
                Lecciones existentes ({courseLessons.length})
              </span>
              {courseLessons.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-label text-[13px] font-semibold text-on-surface">{l.title}</p>
                    <p className="font-body text-[11px] text-on-surface-muted">{l.moduleTitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openLessonEditor(l.id)}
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

      {activeTab === 'estudiantes' && (
        <section className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-headline text-[16px] font-bold text-on-surface">
              Estudiantes matriculados ({enrolledStudents.length})
            </h3>
            <button
              type="button"
              onClick={() => setRoute('students')}
              className="font-label text-[12px] font-semibold text-primary hover:underline"
            >
              Gestionar directorio completo
            </button>
          </div>

          {enrolledStudents.length === 0 ? (
            <p className="font-body text-[13px] text-on-surface-muted py-4">
              {isEditing
                ? 'Aún no hay estudiantes vinculados a este curso en el padrón actual.'
                : 'Guarda o publica el curso primero para matricular estudiantes desde el padrón.'}
            </p>
          ) : (
            <div className="divide-y divide-outline-subtle border border-outline-subtle rounded bg-surface">
              {enrolledStudents.map((st) => (
                <div key={st.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-label text-[13px] font-semibold text-on-surface">{st.name}</p>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {st.code} · {st.group} · Asistencia {st.attendancePct}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openStudentDetail(st.id)}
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
