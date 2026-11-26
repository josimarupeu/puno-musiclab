// Puno MusicLab · Autor: JYHH · 2026
import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Pencil,
  Plus,
  ChevronDown,
  ChevronRight,
  Clock,
  CheckCircle2,
  Circle,
  Users,
  ClipboardCheck,
  Target,
  Play,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { MediaImage } from '../components/MediaImage';
import { useCan } from '../core/auth/session';

export const CourseDetailView: React.FC = () => {
  const {
    courses,
    lessons,
    students,
    assessments,
    selectedCourseId,
    setRoute,
    openCourseEditor,
    openLessonEditor,
    openStudentDetail,
    setClassroomTab,
    setAssessmentTab,
  } = useMusicLab();
  const can = useCan();

  const course = courses.find((c) => c.id === selectedCourseId) ?? courses[0];

  const courseLessons = useMemo(
    () => lessons.filter((l) => l.courseId === course.id),
    [lessons, course.id]
  );

  const groupedModules = useMemo(() => {
    const map = new Map<string, typeof courseLessons>();
    courseLessons.forEach((l) => {
      const existing = map.get(l.moduleTitle) ?? [];
      existing.push(l);
      map.set(l.moduleTitle, existing);
    });
    return Array.from(map.entries());
  }, [courseLessons]);

  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});

  const toggleModule = (modTitle: string) => {
    setExpandedModules((prev) => ({ ...prev, [modTitle]: prev[modTitle] === false }));
  };

  const enrolledStudents = useMemo(
    () => students.filter((s) => s.course.toLowerCase() === course.title.toLowerCase()),
    [students, course.title]
  );

  const relatedAssessments = useMemo(
    () => assessments.filter((a) => a.course.toLowerCase() === course.title.toLowerCase()),
    [assessments, course.title]
  );

  if (!course) return null;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Action Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRoute('courses')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a cursos</span>
          </button>
          <span className="font-mono text-[12px] font-semibold px-2.5 py-1 rounded bg-primary-muted text-primary tabular-nums">
            {course.code}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {can('courses.manage') && (
            <button
              type="button"
              onClick={() => openCourseEditor(course.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              <span>Editar curso</span>
            </button>
          )}
          {can('courses.manage') && (
            <button
              type="button"
              onClick={() => openLessonEditor()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva lección</span>
            </button>
          )}
        </div>
      </section>

      {/* Main 12-Col Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Course Overview Banner */}
          <article className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-4 h-44 md:h-auto bg-surface border-b md:border-b-0 md:border-r border-outline-subtle">
                <MediaImage
                  src={course.image}
                  alt={course.title}
                  fallbackLabel={course.instrument}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-[12px] font-label font-semibold">
                    <span className="text-primary">{course.instrument}</span>
                    <span className="text-on-surface-subtle">·</span>
                    <span className="text-on-surface-muted">{course.level}</span>
                    <span className="text-on-surface-subtle">·</span>
                    <span className="text-success">{course.status}</span>
                  </div>
                  <h2 className="font-display text-[24px] leading-tight font-bold text-on-surface">
                    {course.title}
                  </h2>
                  <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                    {course.description}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-subtle">
                  <div className="flex items-center justify-between text-[12px] font-label">
                    <span className="text-on-surface-muted">Progreso promedio del grupo</span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {course.progress}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-surface rounded-full overflow-hidden border border-outline-subtle">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${course.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </article>

          {/* Learning Objectives */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-primary" />
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Objetivos de aprendizaje
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {course.objectives.map((obj, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-2"
                >
                  <span className="font-mono text-[11px] font-semibold text-primary tabular-nums">
                    OBJETIVO 0{idx + 1}
                  </span>
                  <p className="font-body text-[13px] text-on-surface leading-snug">{obj}</p>
                </div>
              ))}
            </div>
          </article>

          {/* Modules and Lessons */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <header className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Módulos y lecciones ({courseLessons.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setClassroomTab('principal');
                  setRoute('classroom');
                }}
                className="inline-flex items-center gap-1.5 text-[12px] font-label font-semibold text-primary hover:text-primary-hover"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Abrir en Aula</span>
              </button>
            </header>

            {groupedModules.length === 0 ? (
              <div className="p-6 rounded bg-surface border border-outline-subtle text-center flex flex-col items-center gap-2">
                <p className="font-body text-[13px] text-on-surface-muted">
                  Aún no hay lecciones publicadas en este curso.
                </p>
                {can('courses.manage') && (
                  <button
                    type="button"
                    onClick={() => openLessonEditor()}
                    className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold"
                  >
                    Crear primera lección
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {groupedModules.map(([modTitle, modLessons]) => {
                  const isOpen = expandedModules[modTitle] !== false;
                  return (
                    <div
                      key={modTitle}
                      className="rounded border border-outline-subtle bg-surface overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleModule(modTitle)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-surface-elevated/60 hover:bg-surface-elevated transition-colors text-left"
                      >
                        <div className="flex items-center gap-2">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-primary" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-on-surface-muted" />
                          )}
                          <span className="font-headline text-[14px] font-bold text-on-surface">
                            {modTitle}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                          {modLessons.length} lecciones
                        </span>
                      </button>

                      {isOpen && (
                        <div className="divide-y divide-outline-subtle">
                          {modLessons.map((les) => (
                            <div
                              key={les.id}
                              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-panel/60"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                {les.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                                ) : (
                                  <Circle className="w-4 h-4 text-on-surface-muted shrink-0 mt-0.5" />
                                )}
                                <div className="flex flex-col min-w-0">
                                  <span className="font-label text-[13px] font-semibold text-on-surface">
                                    {les.title}
                                  </span>
                                  <span className="font-body text-[12px] text-on-surface-muted truncate">
                                    {les.description}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted tabular-nums">
                                  <Clock className="w-3.5 h-3.5" />
                                  {les.durationMin} min
                                </span>
                                {can('courses.manage') && (
                                  <button
                                    type="button"
                                    onClick={() => openLessonEditor(les.id)}
                                    className="px-2.5 py-1 rounded bg-surface-panel border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary hover:text-primary transition-colors"
                                  >
                                    Editar lección
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        </div>

        {/* Right 4 Cols */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Course Metadata */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface pb-2 border-b border-outline-subtle">
              Ficha técnica del curso
            </h3>
            <dl className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Código</dt>
                <dd className="font-mono font-semibold text-on-surface tabular-nums">
                  {course.code}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Docente titular</dt>
                <dd className="font-semibold text-on-surface">{course.teacher}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Instrumento</dt>
                <dd className="text-primary font-semibold">{course.instrument}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Duración</dt>
                <dd className="text-on-surface">{course.duration}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Estudiantes</dt>
                <dd className="font-mono font-semibold text-on-surface tabular-nums">
                  {course.studentsCount} matriculados
                </dd>
              </div>
            </dl>
          </article>

          {/* Enrolled Students */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Estudiantes inscritos
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRoute('students')}
                className="font-label text-[11px] font-semibold text-primary hover:underline"
              >
                Ver todos
              </button>
            </header>

            {enrolledStudents.length === 0 ? (
              <p className="font-body text-[12px] text-on-surface-muted">
                Sin estudiantes asignados en el registro demo para este curso.
              </p>
            ) : (
              <ul className="divide-y divide-outline-subtle">
                {enrolledStudents.map((st) => (
                  <li key={st.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                        {st.name}
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {st.code} · {st.group}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openStudentDetail(st.id)}
                      className="px-2.5 py-1 rounded bg-surface border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary hover:text-primary shrink-0"
                    >
                      Ficha
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>

          {/* Related Assessments */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Evaluaciones asociadas
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAssessmentTab('panel');
                  setRoute('assessments');
                }}
                className="font-label text-[11px] font-semibold text-primary hover:underline"
              >
                Ir a panel
              </button>
            </header>

            {relatedAssessments.length === 0 ? (
              <p className="font-body text-[12px] text-on-surface-muted">
                No hay evaluaciones activas vinculadas aún.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {relatedAssessments.map((ev) => (
                  <li
                    key={ev.id}
                    className="p-3 rounded bg-surface border border-outline-subtle flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[13px] font-semibold text-on-surface">
                        {ev.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold ${
                          ev.status === 'Pendiente'
                            ? 'bg-warning-muted text-warning'
                            : 'bg-success-muted text-success'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </div>
                    <span className="font-body text-[11px] text-on-surface-muted">
                      {ev.type} · {ev.dueDate}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      </div>
    </div>
  );
};
