// Puno MusicLab · Autor: JYHH · 2026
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
import { useMusicLab } from '../store/useMusicLabStore';
import { LessonItem } from '../types/musiclab';
import { useCan } from '../core/auth/session';

export const LessonEditorView: React.FC = () => {
  const {
    lessons,
    courses,
    selectedLessonId,
    saveLesson,
    setRoute,
    setClassroomTab,
    showToast,
  } = useMusicLab();
  const can = useCan();

  const [currentId, setCurrentId] = useState(selectedLessonId || lessons[0]?.id || 'lec-3');
  const currentLesson = lessons.find((l) => l.id === currentId) ?? lessons[0];

  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState('cur-1');
  const [moduleTitle, setModuleTitle] = useState('Módulo 2 · Técnica de trenzado Ira y Arca');
  const [description, setDescription] = useState('');
  const [educationalText, setEducationalText] = useState('');
  const [durationMin, setDurationMin] = useState(25);
  const [exercises, setExercises] = useState<LessonItem['exercises']>([]);
  const [resources, setResources] = useState<LessonItem['resources']>([]);
  const [linkedEvaluation, setLinkedEvaluation] = useState('');
  const [newExTitle, setNewExTitle] = useState('');
  const [newExTag, setNewExTag] = useState('Práctica guiada');
  const [newResLabel, setNewResLabel] = useState('');
  const [newResType, setNewResType] = useState<LessonItem['resources'][number]['type']>('audio');
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (selectedLessonId && lessons.some((l) => l.id === selectedLessonId)) {
      setCurrentId(selectedLessonId);
    }
  }, [selectedLessonId, lessons]);

  useEffect(() => {
    if (!currentLesson) return;
    setTitle(currentLesson.title);
    setCourseId(currentLesson.courseId);
    setModuleTitle(currentLesson.moduleTitle);
    setDescription(currentLesson.description);
    setEducationalText(currentLesson.educationalText);
    setDurationMin(currentLesson.durationMin);
    setExercises(currentLesson.exercises);
    setResources(currentLesson.resources);
    setLinkedEvaluation(currentLesson.linkedEvaluation);
  }, [currentLesson]);

  const handleSave = () => {
    if (!title.trim()) {
      showToast('Escribe un título para la lección.');
      return;
    }
    const payload: LessonItem = {
      id: currentId === 'new' ? `lec-${Date.now()}` : currentId,
      courseId,
      moduleTitle,
      title: title.trim(),
      description: description.trim(),
      educationalText: educationalText.trim(),
      durationMin,
      completed: currentLesson?.completed ?? false,
      exercises,
      resources,
      linkedEvaluation: linkedEvaluation.trim() || 'Evaluación práctica (20 pts)',
    };
    saveLesson(payload);
    setCurrentId(payload.id);
  };

  const handleNewLesson = () => {
    setCurrentId('new');
    setTitle('Nueva lección práctica');
    setDescription('Descripción breve de los objetivos técnicos de la sesión.');
    setEducationalText('Explica aquí la técnica instrumental, postura o lectura musical.');
    setDurationMin(25);
    setExercises([]);
    setResources([]);
    setLinkedEvaluation('Práctica evaluada (20 pts)');
  };

  const applyFormat = (snippet: string) => {
    setEducationalText((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}`);
  };

  const resourceIcon = (type: LessonItem['resources'][number]['type']) => {
    switch (type) {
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
      {/* Header */}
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
          {can('courses.manage') && (
            <button
              type="button"
              onClick={handleNewLesson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva lección</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            <span>Vista previa</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setClassroomTab('principal');
              setRoute('classroom');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Ir al Aula</span>
          </button>
          {can('courses.manage') && (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>Guardar lección</span>
            </button>
          )}
        </div>
      </section>

      {/* Selector Bar */}
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[240px] flex flex-col gap-1">
          <label className="font-label text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
            Seleccionar lección a editar
          </label>
          <select
            value={currentId}
            onChange={(e) => setCurrentId(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
          >
            {currentId === 'new' && <option value="new">— Nueva lección sin guardar —</option>}
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} ({l.moduleTitle})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[200px] flex flex-col gap-1">
          <label className="font-label text-[11px] font-semibold text-on-surface-muted uppercase tracking-wider">
            Curso asignado
          </label>
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.title}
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
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value) || 20)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px] tabular-nums focus:outline-none focus:border-primary"
          />
        </div>
      </section>

      {/* Main Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Cols */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Título de la lección
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Módulo temático
              </label>
              <input
                type="text"
                value={moduleTitle}
                onChange={(e) => setModuleTitle(e.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12px] font-semibold text-on-surface">
                Resumen / Descripción breve
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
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
                    onClick={() => applyFormat('**Consejo técnico:** ')}
                    title="Insertar texto destacado"
                    className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('- Paso práctico: ')}
                    title="Insertar lista"
                    className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-primary hover:border-primary"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                rows={6}
                value={educationalText}
                onChange={(e) => setEducationalText(e.target.value)}
                className="px-3.5 py-2.5 rounded bg-surface border border-outline text-on-surface font-body text-[13px] leading-relaxed focus:outline-none focus:border-primary"
              />
            </div>
          </article>
        </div>

        {/* Right 5 Cols */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Exercises Builder */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface">
              Ejercicios y actividades ({exercises.length})
            </h3>

            <div className="flex flex-col gap-2">
              {exercises.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-label text-[13px] font-semibold text-on-surface truncate">
                      {ex.title}
                    </p>
                    <span className="font-label text-[11px] text-primary">{ex.tag}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExercises((prev) => prev.filter((item) => item.id !== ex.id))}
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
                value={newExTitle}
                onChange={(e) => setNewExTitle(e.target.value)}
                placeholder="Nuevo ejercicio o actividad..."
                className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newExTag}
                  onChange={(e) => setNewExTag(e.target.value)}
                  placeholder="Etiqueta"
                  className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newExTitle.trim()) return;
                    setExercises((prev) => [
                      ...prev,
                      { id: `ex-${Date.now()}`, title: newExTitle.trim(), tag: newExTag.trim() || 'Práctica' },
                    ]);
                    setNewExTitle('');
                  }}
                  className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
                >
                  Añadir
                </button>
              </div>
            </div>
          </article>

          {/* Multimedia Resources */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <h3 className="font-headline text-[15px] font-bold text-on-surface">
              Recursos multimedia ({resources.length})
            </h3>

            <div className="flex flex-col gap-2">
              {resources.map((res) => (
                <div
                  key={res.id}
                  className="p-3 rounded bg-surface border border-outline-subtle flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {resourceIcon(res.type)}
                    <div className="min-w-0">
                      <p className="font-label text-[12px] font-semibold text-on-surface truncate">
                        {res.label}
                      </p>
                      <span className="font-mono text-[11px] text-on-surface-muted">{res.meta}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setResources((prev) => prev.filter((item) => item.id !== res.id))}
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
                value={newResType}
                onChange={(e) =>
                  setNewResType(e.target.value as LessonItem['resources'][number]['type'])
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
                value={newResLabel}
                onChange={(e) => setNewResLabel(e.target.value)}
                placeholder="Nombre del recurso..."
                className="flex-1 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-body text-[12px] focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newResLabel.trim()) return;
                  setResources((prev) => [
                    ...prev,
                    {
                      id: `res-${Date.now()}`,
                      type: newResType,
                      label: newResLabel.trim(),
                      meta: `${newResType.toUpperCase()} · Adjunto`,
                    },
                  ]);
                  setNewResLabel('');
                }}
                className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
              >
                Adjuntar
              </button>
            </div>
          </article>

          {/* Linked Evaluation */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2">
            <label className="font-headline text-[14px] font-bold text-on-surface">
              Evaluación vinculada
            </label>
            <input
              type="text"
              value={linkedEvaluation}
              onChange={(e) => setLinkedEvaluation(e.target.value)}
              placeholder="Ej. Rúbrica · Precisión rítmica Ira/Arca (20 pts)"
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
            />
          </article>
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-surface-panel border border-outline rounded-lg shadow-2xl overflow-hidden">
            <header className="px-5 py-3.5 bg-surface-elevated border-b border-outline flex items-center justify-between">
              <span className="font-label text-[12px] font-semibold text-primary">
                VISTA PREVIA DEL ESTUDIANTE · {moduleTitle}
              </span>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-1 rounded text-on-surface-muted hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto">
              <div>
                <h3 className="font-display text-[22px] font-bold text-on-surface">{title}</h3>
                <p className="font-body text-[13px] text-on-surface-muted mt-1">{description}</p>
              </div>
              <div className="p-4 rounded bg-surface border border-outline-subtle font-body text-[13px] text-on-surface whitespace-pre-line leading-relaxed">
                {educationalText}
              </div>
              {exercises.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-[12px] font-semibold text-primary">
                    Actividades asignadas
                  </span>
                  {exercises.map((e) => (
                    <div key={e.id} className="text-[13px] text-on-surface">
                      • {e.title} <span className="text-on-surface-muted">({e.tag})</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 border-t border-outline-subtle flex items-center justify-between text-[12px] text-on-surface-muted">
                <span>Duración: {durationMin} min</span>
                <span>Evaluación: {linkedEvaluation}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
