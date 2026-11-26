import React, { useEffect, useState } from 'react';
import {
  Save,
  Eye,
  PlayCircle,
  Plus,
  Trash2,
  Bold,
  List,
  Music,
  FileAudio,
  Video,
  FileText,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhLessonItem } from '../types/JyhhMusiclab';
import { jyhhUseCan } from '../core/auth/JyhhSession';

export const JyhhLessonEditorView: React.FC = () => {
  const {
    lessons: jyhhLessons,
    courses: jyhhCourses,
    selectedLessonId: jyhhSelectedLessonId,
    saveLesson: jyhhSaveLesson,
    setRoute: jyhhSetRoute,
    setClassroomTab: jyhhSetClassroomTab,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();

  const [jyhhCurrentId, jyhhSetCurrentId] = useState(jyhhSelectedLessonId || jyhhLessons[0]?.id || 'lec-3');
  const jyhhCurrentLesson = jyhhLessons.find((jyhhL) => jyhhL.id === jyhhCurrentId) ?? jyhhLessons[0];

  const [jyhhTitle, jyhhSetTitle] = useState('');
  const [jyhhCourseId, jyhhSetCourseId] = useState('cur-1');
  const [jyhhModuleTitle, jyhhSetModuleTitle] = useState('Módulo 2 · Técnica de trenzado Ira y Arca');
  const [jyhhDescription, jyhhSetDescription] = useState('');
  const [jyhhEducationalText, jyhhSetEducationalText] = useState('');
  const [jyhhDurationMin, jyhhSetDurationMin] = useState(25);
  const [jyhhExercises, jyhhSetExercises] = useState<JyhhLessonItem['exercises']>([]);
  const [jyhhResources, jyhhSetResources] = useState<JyhhLessonItem['resources']>([]);
  const [jyhhLinkedEvaluation, jyhhSetLinkedEvaluation] = useState('');
  const [jyhhNewExTitle, jyhhSetNewExTitle] = useState('');
  const [jyhhNewExTag, jyhhSetNewExTag] = useState('Práctica guiada');
  const [jyhhNewResLabel, jyhhSetNewResLabel] = useState('');
  const [jyhhNewResType, jyhhSetNewResType] = useState<JyhhLessonItem['resources'][number]['type']>('audio');
  const [jyhhPreviewOpen, jyhhSetPreviewOpen] = useState(false);

  useEffect(() => {
    if (jyhhSelectedLessonId && jyhhLessons.some((jyhhL) => jyhhL.id === jyhhSelectedLessonId)) {
      jyhhSetCurrentId(jyhhSelectedLessonId);
    }
  }, [jyhhSelectedLessonId, jyhhLessons]);

  useEffect(() => {
    if (!jyhhCurrentLesson) return;
    jyhhSetTitle(jyhhCurrentLesson.title);
    jyhhSetCourseId(jyhhCurrentLesson.courseId);
    jyhhSetModuleTitle(jyhhCurrentLesson.moduleTitle);
    jyhhSetDescription(jyhhCurrentLesson.description);
    jyhhSetEducationalText(jyhhCurrentLesson.educationalText);
    jyhhSetDurationMin(jyhhCurrentLesson.durationMin);
    jyhhSetExercises(jyhhCurrentLesson.exercises);
    jyhhSetResources(jyhhCurrentLesson.resources);
    jyhhSetLinkedEvaluation(jyhhCurrentLesson.linkedEvaluation);
  }, [jyhhCurrentLesson]);

  const jyhhHandleSave = () => {
    if (!jyhhTitle.trim()) {
      jyhhShowToast('Escribe un título para la lección.');
      return;
    }
    const jyhhPayload: JyhhLessonItem = {
      id: jyhhCurrentId === 'new' ? `lec-${Date.now()}` : jyhhCurrentId,
      courseId: jyhhCourseId,
      moduleTitle: jyhhModuleTitle,
      title: jyhhTitle.trim(),
      description: jyhhDescription.trim(),
      educationalText: jyhhEducationalText.trim(),
      durationMin: jyhhDurationMin,
      completed: jyhhCurrentLesson?.completed ?? false,
      exercises: jyhhExercises,
      resources: jyhhResources,
      linkedEvaluation: jyhhLinkedEvaluation.trim() || 'Evaluación práctica (20 pts)',
    };
    jyhhSaveLesson(jyhhPayload);
    jyhhSetCurrentId(jyhhPayload.id);
  };

  const jyhhHandleNewLesson = () => {
    jyhhSetCurrentId('new');
    jyhhSetTitle('Nueva lección práctica');
    jyhhSetDescription('Descripción breve de los objetivos técnicos de la sesión.');
    jyhhSetEducationalText('Explica aquí la técnica instrumental, postura o lectura musical.');
    jyhhSetDurationMin(25);
    jyhhSetExercises([]);
    jyhhSetResources([]);
    jyhhSetLinkedEvaluation('Práctica evaluada (20 pts)');
  };

  const jyhhApplyFormat = (jyhhSnippet: string) => {
    jyhhSetEducationalText((jyhhPrev) => `${jyhhPrev}${jyhhPrev.endsWith('\n') || !jyhhPrev ? '' : '\n'}${jyhhSnippet}`);
  };

  const jyhhResourceIcon = (jyhhType: JyhhLessonItem['resources'][number]['type']) => {
    switch (jyhhType) {
      case 'audio':
        return <FileAudio className="w-4 h-4 text-primary" />;
      case 'video':
        return <Video className="w-4 h-4 text-primary" />;
      case 'partitura':
        return <Music className="w-4 h-4 text-primary" />;
      case 'imagen':
        return <ImageIcon className="w-4 h-4 text-primary" />;
      default:
        return <FileText className="w-4 h-4 text-primary" />;
    }
  };

  return (
    <div className="flex flex-col gap-5">
      { }
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Editor de lecciones
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Redacta contenidos pedagógicos, adjunta partituras o audios y vincula rúbricas de evaluación.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {jyhhCan('courses.manage') && (
            <button
              type="button"
              onClick={jyhhHandleNewLesson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva lección</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => jyhhSetPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            <span>Vista previa</span>
          </button>
          <button
            type="button"
            onClick={() => {
              jyhhSetClassroomTab('principal');
              jyhhSetRoute('classroom');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Ir al Aula</span>
          </button>
          {jyhhCan('courses.manage') && (
            <button
              type="button"
              onClick={jyhhHandleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>Guardar lección</span>
            </button>
          )}
        </div>
      </section>

      { }
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[240px] flex flex-col gap-1">
          <label className="font-label text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
            Seleccionar lección a editar
          </label>
          <select
            value={jyhhCurrentId}
            onChange={(jyhhE) => jyhhSetCurrentId(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
          >
            {jyhhCurrentId === 'new' && <option value="new">— Nueva lección sin guardar —</option>}
            {jyhhLessons.map((jyhhL) => (
              <option key={jyhhL.id} value={jyhhL.id}>
                {jyhhL.title} ({jyhhL.moduleTitle})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[200px] flex flex-col gap-1">
          <label className="font-label text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
            Curso asignado
          </label>
          <select
            value={jyhhCourseId}
            onChange={(jyhhE) => jyhhSetCourseId(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
          >
            {jyhhCourses.map((jyhhC) => (
              <option key={jyhhC.id} value={jyhhC.id}>
                {jyhhC.code} · {jyhhC.title}
              </option>
            ))}
          </select>
        </div>

        <div className="w-32 flex flex-col gap-1">
          <label className="font-label text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
            Duración (min)
          </label>
          <input
            type="number"
            min={5}
            max={180}
            value={jyhhDurationMin}
            onChange={(jyhhE) => jyhhSetDurationMin(Number(jyhhE.target.value) || 20)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px] tabular-nums focus:outline-none focus:border-primary"
          />
        </div>
      </section>

      { }
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        { }
        <div className="lg:col-span-7 flex flex-col gap-5">
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Título de la lección
              </label>
              <input
                type="text"
                value={jyhhTitle}
                onChange={(jyhhE) => jyhhSetTitle(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Módulo temático
              </label>
              <input
                type="text"
                value={jyhhModuleTitle}
                onChange={(jyhhE) => jyhhSetModuleTitle(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Resumen / Descripción breve
              </label>
              <textarea
                rows={2}
                value={jyhhDescription}
                onChange={(jyhhE) => jyhhSetDescription(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Texto educativo y guía de interpretación
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => jyhhApplyFormat('**Consejo técnico:** ')}
                    title="Insertar texto destacado"
                    className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jyhhApplyFormat('- Paso práctico: ')}
                    title="Insertar lista"
                    className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                rows={6}
                value={jyhhEducationalText}
                onChange={(jyhhE) => jyhhSetEducationalText(jyhhE.target.value)}
                className="px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-body text-[13px] leading-relaxed focus:outline-none focus:border-primary"
              />
            </div>
          </article>
        </div>

        { }
        <div className="lg:col-span-5 flex flex-col gap-5">
          { }
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface">
              Ejercicios y actividades ({jyhhExercises.length})
            </h3>

            <div className="flex flex-col gap-2">
              {jyhhExercises.map((jyhhEx) => (
                <div
                  key={jyhhEx.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-label text-[13px] font-semibold text-on-surface truncate">
                      {jyhhEx.title}
                    </p>
                    <span className="font-label text-[11px] text-primary">{jyhhEx.tag}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => jyhhSetExercises((jyhhPrev) => jyhhPrev.filter((jyhhItem) => jyhhItem.id !== jyhhEx.id))}
                    className="p-1 rounded text-on-surface-muted hover:text-danger"
                    aria-label="Quitar ejercicio"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
              <input
                type="text"
                value={jyhhNewExTitle}
                onChange={(jyhhE) => jyhhSetNewExTitle(jyhhE.target.value)}
                placeholder="Nuevo ejercicio o actividad..."
                className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={jyhhNewExTag}
                  onChange={(jyhhE) => jyhhSetNewExTag(jyhhE.target.value)}
                  placeholder="Etiqueta"
                  className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!jyhhNewExTitle.trim()) return;
                    jyhhSetExercises((jyhhPrev) => [
                      ...jyhhPrev,
                      { id: `ex-${Date.now()}`, title: jyhhNewExTitle.trim(), tag: jyhhNewExTag.trim() || 'Práctica' },
                    ]);
                    jyhhSetNewExTitle('');
                  }}
                  className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
                >
                  Añadir
                </button>
              </div>
            </div>
          </article>

          { }
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface">
              Recursos multimedia ({jyhhResources.length})
            </h3>

            <div className="flex flex-col gap-2">
              {jyhhResources.map((jyhhRes) => (
                <div
                  key={jyhhRes.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {jyhhResourceIcon(jyhhRes.type)}
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                        {jyhhRes.label}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">{jyhhRes.meta}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => jyhhSetResources((jyhhPrev) => jyhhPrev.filter((jyhhItem) => jyhhItem.id !== jyhhRes.id))}
                    className="p-1 rounded text-on-surface-muted hover:text-danger shrink-0"
                    aria-label="Eliminar recurso"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-2 border-t border-outline-subtle">
              <select
                value={jyhhNewResType}
                onChange={(jyhhE) =>
                  jyhhSetNewResType(jyhhE.target.value as JyhhLessonItem['resources'][number]['type'])
                }
                className="px-2.5 py-1.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
              >
                <option value="audio">Audio</option>
                <option value="partitura">Partitura</option>
                <option value="video">Video</option>
                <option value="imagen">Imagen</option>
                <option value="pdf">PDF</option>
              </select>
              <input
                type="text"
                value={jyhhNewResLabel}
                onChange={(jyhhE) => jyhhSetNewResLabel(jyhhE.target.value)}
                placeholder="Nombre del recurso..."
                className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => {
                  if (!jyhhNewResLabel.trim()) return;
                  jyhhSetResources((jyhhPrev) => [
                    ...jyhhPrev,
                    {
                      id: `res-${Date.now()}`,
                      type: jyhhNewResType,
                      label: jyhhNewResLabel.trim(),
                      meta: `${jyhhNewResType.toUpperCase()} · Adjunto`,
                    },
                  ]);
                  jyhhSetNewResLabel('');
                }}
                className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
              >
                Adjuntar
              </button>
            </div>
          </article>

          { }
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2">
            <label className="font-headline text-[14px] font-bold text-on-surface">
              Evaluación vinculada
            </label>
            <input
              type="text"
              value={jyhhLinkedEvaluation}
              onChange={(jyhhE) => jyhhSetLinkedEvaluation(jyhhE.target.value)}
              placeholder="Ej. Rúbrica · Precisión rítmica Ira/Arca (20 pts)"
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </article>
        </div>
      </div>

      { }
      {jyhhPreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-surface-panel border border-outline rounded-lg shadow-2xl overflow-hidden">
            <header className="px-5 py-3.5 bg-surface-elevated border-b border-outline flex items-center justify-between">
              <span className="font-label text-[12px] font-semibold text-primary">
                VISTA PREVIA DEL ESTUDIANTE · {jyhhModuleTitle}
              </span>
              <button
                type="button"
                onClick={() => jyhhSetPreviewOpen(false)}
                className="p-1 rounded text-on-surface-muted hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
              <div>
                <h3 className="font-display text-[22px] font-bold text-on-surface">{jyhhTitle}</h3>
                <p className="font-body text-[13px] text-on-surface-muted mt-1">{jyhhDescription}</p>
              </div>
              <div className="p-4 rounded bg-surface border border-outline-subtle font-body text-[13px] text-on-surface whitespace-pre-line leading-relaxed">
                {jyhhEducationalText}
              </div>
              {jyhhExercises.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-[12px] font-semibold text-primary">
                    Actividades asignadas
                  </span>
                  {jyhhExercises.map((jyhhE) => (
                    <div key={jyhhE.id} className="text-[13px] text-on-surface">
                      • {jyhhE.title} <span className="text-on-surface-muted">({jyhhE.tag})</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 border-t border-outline-subtle flex items-center justify-between text-[12px] text-on-surface-muted">
                <span>Duración: {jyhhDurationMin} min</span>
                <span>Evaluación: {jyhhLinkedEvaluation}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
