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
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { jyhhUseCan } from '../core/auth/JyhhSession';

export const JyhhCourseDetailView: React.FC = () => {
  const {
    courses: jyhhCourses,
    lessons: jyhhLessons,
    students: jyhhStudents,
    assessments: jyhhAssessments,
    selectedCourseId: jyhhSelectedCourseId,
    setRoute: jyhhSetRoute,
    openCourseEditor: jyhhOpenCourseEditor,
    openLessonEditor: jyhhOpenLessonEditor,
    openStudentDetail: jyhhOpenStudentDetail,
    setClassroomTab: jyhhSetClassroomTab,
    setAssessmentTab: jyhhSetAssessmentTab,
  } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();

  const jyhhCourse = jyhhCourses.find((jyhhC) => jyhhC.id === jyhhSelectedCourseId) ?? jyhhCourses[0];

  const jyhhCourseLessons = useMemo(
    () => jyhhLessons.filter((jyhhL) => jyhhL.courseId === jyhhCourse.id),
    [jyhhLessons, jyhhCourse.id]
  );

  const jyhhGroupedModules = useMemo(() => {
    const jyhhMap = new Map<string, typeof jyhhCourseLessons>();
    jyhhCourseLessons.forEach((jyhhL) => {
      const jyhhExisting = jyhhMap.get(jyhhL.moduleTitle) ?? [];
      jyhhExisting.push(jyhhL);
      jyhhMap.set(jyhhL.moduleTitle, jyhhExisting);
    });
    return Array.from(jyhhMap.entries());
  }, [jyhhCourseLessons]);

  const [jyhhExpandedModules, jyhhSetExpandedModules] = useState<Record<string, boolean>>({});

  const jyhhToggleModule = (jyhhModTitle: string) => {
    jyhhSetExpandedModules((jyhhPrev) => ({ ...jyhhPrev, [jyhhModTitle]: jyhhPrev[jyhhModTitle] === false }));
  };

  const jyhhEnrolledStudents = useMemo(
    () => jyhhStudents.filter((jyhhS) => jyhhS.course.toLowerCase() === jyhhCourse.title.toLowerCase()),
    [jyhhStudents, jyhhCourse.title]
  );

  const jyhhRelatedAssessments = useMemo(
    () => jyhhAssessments.filter((jyhhA) => jyhhA.course.toLowerCase() === jyhhCourse.title.toLowerCase()),
    [jyhhAssessments, jyhhCourse.title]
  );

  if (!jyhhCourse) return null;

  return (
    <div className="flex flex-col gap-5">
      
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => jyhhSetRoute('courses')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a cursos</span>
          </button>
          <span className="font-mono text-[12px] font-semibold px-2.5 py-1 rounded bg-primary-muted text-primary tabular-nums">
            {jyhhCourse.code}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {jyhhCan('courses.manage') && (
            <button
              type="button"
              onClick={() => jyhhOpenCourseEditor(jyhhCourse.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              <span>Editar curso</span>
            </button>
          )}
          {jyhhCan('courses.manage') && (
            <button
              type="button"
              onClick={() => jyhhOpenLessonEditor()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva lección</span>
            </button>
          )}
        </div>
      </section>

      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        <div className="lg:col-span-8 flex flex-col gap-5">
          
          <article className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-4 h-44 md:h-auto bg-surface border-b md:border-b-0 md:border-r border-outline-subtle">
                <JyhhMediaImage
                  src={jyhhCourse.image}
                  alt={jyhhCourse.title}
                  fallbackLabel={jyhhCourse.instrument}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-[12px] font-label font-semibold">
                    <span className="text-primary">{jyhhCourse.instrument}</span>
                    <span className="text-on-surface-subtle">·</span>
                    <span className="text-on-surface-muted">{jyhhCourse.level}</span>
                    <span className="text-on-surface-subtle">·</span>
                    <span className="text-success">{jyhhCourse.status}</span>
                  </div>
                  <h2 className="font-display text-[24px] leading-tight font-bold text-on-surface">
                    {jyhhCourse.title}
                  </h2>
                  <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                    {jyhhCourse.description}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-subtle">
                  <div className="flex items-center justify-between text-[12px] font-label">
                    <span className="text-on-surface-muted">Progreso promedio del grupo</span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {jyhhCourse.progress}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-surface rounded-full overflow-hidden border border-outline-subtle">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${jyhhCourse.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </article>

          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-primary" />
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Objetivos de aprendizaje
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {jyhhCourse.objectives.map((jyhhObj, jyhhIdx) => (
                <div
                  key={jyhhIdx}
                  className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-2"
                >
                  <span className="font-mono text-[11px] font-semibold text-primary tabular-nums">
                    OBJETIVO 0{jyhhIdx + 1}
                  </span>
                  <p className="font-body text-[13px] text-on-surface leading-snug">{jyhhObj}</p>
                </div>
              ))}
            </div>
          </article>

          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <header className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Módulos y lecciones ({jyhhCourseLessons.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  jyhhSetClassroomTab('principal');
                  jyhhSetRoute('classroom');
                }}
                className="inline-flex items-center gap-1.5 text-[12px] font-label font-semibold text-primary hover:text-primary-hover"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Abrir en Aula</span>
              </button>
            </header>

            {jyhhGroupedModules.length === 0 ? (
              <div className="p-6 rounded bg-surface border border-outline-subtle text-center flex flex-col items-center gap-2">
                <p className="font-body text-[13px] text-on-surface-muted">
                  Aún no hay lecciones publicadas en este curso.
                </p>
                {jyhhCan('courses.manage') && (
                  <button
                    type="button"
                    onClick={() => jyhhOpenLessonEditor()}
                    className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold"
                  >
                    Crear primera lección
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {jyhhGroupedModules.map(([jyhhModTitle, jyhhModLessons]) => {
                  const jyhhIsOpen = jyhhExpandedModules[jyhhModTitle] !== false;
                  return (
                    <div
                      key={jyhhModTitle}
                      className="rounded border border-outline-subtle bg-surface overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => jyhhToggleModule(jyhhModTitle)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-surface-elevated/60 hover:bg-surface-elevated transition-colors text-left"
                      >
                        <div className="flex items-center gap-2">
                          {jyhhIsOpen ? (
                            <ChevronDown className="w-4 h-4 text-primary" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-on-surface-muted" />
                          )}
                          <span className="font-headline text-[14px] font-bold text-on-surface">
                            {jyhhModTitle}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                          {jyhhModLessons.length} lecciones
                        </span>
                      </button>

                      {jyhhIsOpen && (
                        <div className="divide-y divide-outline-subtle">
                          {jyhhModLessons.map((jyhhLes) => (
                            <div
                              key={jyhhLes.id}
                              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-panel/60"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                {jyhhLes.completed ? (
                                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                                ) : (
                                  <Circle className="w-4 h-4 text-on-surface-muted shrink-0 mt-0.5" />
                                )}
                                <div className="flex flex-col min-w-0">
                                  <span className="font-label text-[13px] font-semibold text-on-surface">
                                    {jyhhLes.title}
                                  </span>
                                  <span className="font-body text-[12px] text-on-surface-muted truncate">
                                    {jyhhLes.description}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted tabular-nums">
                                  <Clock className="w-3.5 h-3.5" />
                                  {jyhhLes.durationMin} min
                                </span>
                                {jyhhCan('courses.manage') && (
                                  <button
                                    type="button"
                                    onClick={() => jyhhOpenLessonEditor(jyhhLes.id)}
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

        
        <div className="lg:col-span-4 flex flex-col gap-5">
          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface pb-2 border-b border-outline-subtle">
              Ficha técnica del curso
            </h3>
            <dl className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Código</dt>
                <dd className="font-mono font-semibold text-on-surface tabular-nums">
                  {jyhhCourse.code}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Docente titular</dt>
                <dd className="font-semibold text-on-surface">{jyhhCourse.teacher}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Instrumento</dt>
                <dd className="text-primary font-semibold">{jyhhCourse.instrument}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Duración</dt>
                <dd className="text-on-surface">{jyhhCourse.duration}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-on-surface-muted">Estudiantes</dt>
                <dd className="font-mono font-semibold text-on-surface tabular-nums">
                  {jyhhCourse.studentsCount} matriculados
                </dd>
              </div>
            </dl>
          </article>

          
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
                onClick={() => jyhhSetRoute('students')}
                className="font-label text-[11px] font-semibold text-primary hover:underline"
              >
                Ver todos
              </button>
            </header>

            {jyhhEnrolledStudents.length === 0 ? (
              <p className="font-body text-[12px] text-on-surface-muted">
                Sin estudiantes asignados en el registro demo para este curso.
              </p>
            ) : (
              <ul className="divide-y divide-outline-subtle">
                {jyhhEnrolledStudents.map((jyhhSt) => (
                  <li key={jyhhSt.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-[13px] font-semibold text-on-surface truncate">
                        {jyhhSt.name}
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {jyhhSt.code} · {jyhhSt.group}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => jyhhOpenStudentDetail(jyhhSt.id)}
                      className="px-2.5 py-1 rounded bg-surface border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary hover:text-primary shrink-0"
                    >
                      Ficha
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>

          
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
                  jyhhSetAssessmentTab('panel');
                  jyhhSetRoute('assessments');
                }}
                className="font-label text-[11px] font-semibold text-primary hover:underline"
              >
                Ir a panel
              </button>
            </header>

            {jyhhRelatedAssessments.length === 0 ? (
              <p className="font-body text-[12px] text-on-surface-muted">
                No hay evaluaciones activas vinculadas aún.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {jyhhRelatedAssessments.map((jyhhEv) => (
                  <li
                    key={jyhhEv.id}
                    className="p-3 rounded bg-surface border border-outline-subtle flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-[13px] font-semibold text-on-surface">
                        {jyhhEv.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-label text-[10px] font-semibold ${
                          jyhhEv.status === 'Pendiente'
                            ? 'bg-warning-muted text-warning'
                            : 'bg-success-muted text-success'
                        }`}
                      >
                        {jyhhEv.status}
                      </span>
                    </div>
                    <span className="font-body text-[11px] text-on-surface-muted">
                      {jyhhEv.type} · {jyhhEv.dueDate}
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
