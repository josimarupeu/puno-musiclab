// Puno MusicLab · Autor: JYHH · 2026
import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Plus,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  BarChart3,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { soundEngine, TRACK_MELODIES } from '../audio/soundEngine';
import { Assessment, AssessmentTab } from '../types/musiclab';
import { ASSETS } from '../data/seedData';
import { MediaImage } from '../components/MediaImage';
import { useCan } from '../core/auth/session';

const ASSESSMENT_TYPES: Assessment['type'][] = [
  'Opción múltiple',
  'Verdadero o falso',
  'Preguntas teóricas',
  'Ejercicios auditivos',
  'Prácticas instrumentales',
  'Entrega de grabaciones',
];

export const AssessmentsView: React.FC = () => {
  const {
    assessmentTab,
    setAssessmentTab,
    assessments,
    submissions,
    courses,
    students,
    addAssessment,
    gradeSubmission,
    showToast,
  } = useMusicLab();
  const can = useCan();

  // Panel general filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Todos');

  // Create form state (CrearEvaluacion.html)
  const [newTitle, setNewTitle] = useState('Interpretación de Sikuri de Taquile — Nivel I');
  const [newCourse, setNewCourse] = useState(courses[0]?.title ?? 'Zampoña básica');
  const [newInstrument, setNewInstrument] = useState('Zampoña / Siku');
  const [newType, setNewType] = useState<Assessment['type']>('Entrega de grabaciones');
  const [newDueDate, setNewDueDate] = useState('2026-11-30');
  const [newMaxScore, setNewMaxScore] = useState(20);
  const [newObjectives, setNewObjectives] = useState(
    'Evaluar la estabilidad del pulso en compás de 2/4 y la limpieza de ataque en la frase inicial del Sikuri de Taquile.'
  );
  const [newInstructions, setNewInstructions] = useState(
    'Graba una toma continua de 16 compases a 72 BPM usando el metrónomo del Aula de Música y envía tu audio para revisión del docente.'
  );
  const [questions, setQuestions] = useState<
    Array<{ id: string; title: string; detail: string; points: number }>
  >([
    {
      id: 'q-1',
      title: '1. Grabación de melodía guía (72 BPM)',
      detail: 'Compases 1 al 16 con respiración controlada.',
      points: 12,
    },
    {
      id: 'q-2',
      title: '2. Identificación de notas Ira y Arca',
      detail: 'Pregunta teórica sobre alternancia de cañas.',
      points: 8,
    },
  ]);
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [qTitle, setQTitle] = useState('');
  const [qDetail, setQDetail] = useState('');
  const [qPoints, setQPoints] = useState(4);

  const [criteria, setCriteria] = useState<Array<{ id: string; label: string; points: number }>>([
    { id: 'c-1', label: 'Afinación y emisión de sonido', points: 6 },
    { id: 'c-2', label: 'Precisión rítmica y pulso 2/4', points: 6 },
    { id: 'c-3', label: 'Diálogo Ira / Arca y fraseo', points: 4 },
    { id: 'c-4', label: 'Respuesta teórica escrita', points: 4 },
  ]);

  // Review state (RevisionPracticas.html)
  const [selectedSubId, setSelectedSubId] = useState(submissions[0]?.id ?? 'sub-1');
  const activeSubIndex = Math.max(
    0,
    submissions.findIndex((s) => s.id === selectedSubId)
  );
  const activeSub = submissions[activeSubIndex] ?? submissions[0];

  const [afinacion, setAfinacion] = useState(5);
  const [ritmo, setRitmo] = useState(4);
  const [tecnica, setTecnica] = useState(4);
  const [expresion, setExpresion] = useState(4);
  const [feedback, setFeedback] = useState('');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<'0.75x' | '1.0x'>('1.0x');
  const [playProgress, setPlayProgress] = useState(42);
  const [volumePct, setVolumePct] = useState(85);

  // Results filter (ResultadosProgreso.html)
  const [resultsCourseFilter, setResultsCourseFilter] = useState('Todos los cursos');

  useEffect(() => {
    if (!activeSub) return;
    setAfinacion(activeSub.rubric.afinacion);
    setRitmo(activeSub.rubric.ritmo);
    setTecnica(activeSub.rubric.tecnica);
    setExpresion(activeSub.rubric.expresion);
    setFeedback(
      activeSub.feedback ||
        'Muy buen control del pulso en todo el fragmento. Cuida ligeramente la entrada del compás 9 para evitar pérdida de aire en las notas agudas.'
    );
    setIsPlayingAudio(false);
    soundEngine.stopSequence();
    setPlayProgress(42);
  }, [activeSub]);

  useEffect(() => {
    if (!isPlayingAudio) return;
    const interval = window.setInterval(() => {
      setPlayProgress((prev) => {
        if (prev >= 78) {
          setIsPlayingAudio(false);
          return 0;
        }
        return prev + 1;
      });
    }, playbackSpeed === '0.75x' ? 400 : 280);
    return () => window.clearInterval(interval);
  }, [isPlayingAudio, playbackSpeed]);

  useEffect(() => {
    return () => {
      soundEngine.stopSequence();
    };
  }, []);

  const totalPending = useMemo(
    () => assessments.reduce((sum, a) => sum + a.pendingCount, 0),
    [assessments]
  );

  const pendingSubmissionsCount = useMemo(
    () => submissions.filter((s) => s.status === 'Pendiente').length,
    [submissions]
  );

  const filteredAssessments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assessments.filter((a) => {
      if (statusFilter !== 'Todos' && a.status !== statusFilter) return false;
      if (q && !a.title.toLowerCase().includes(q) && !a.course.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [assessments, search, statusFilter]);

  const totalCriteriaPoints = useMemo(
    () => criteria.reduce((sum, c) => sum + c.points, 0),
    [criteria]
  );

  const handleSaveAssessment = (status: 'Pendiente' | 'Borrador') => {
    if (!newTitle.trim()) {
      showToast('Ingresa un nombre para la evaluación.');
      return;
    }
    addAssessment({
      title: newTitle.trim(),
      course: newCourse,
      instrument: newInstrument,
      type: newType,
      dueDate: `Cierre: ${newDueDate}`,
      pendingCount: status === 'Borrador' ? 0 : 18,
      totalCount: 18,
      status,
      maxScore: newMaxScore,
      objectives: newObjectives,
      instructions: newInstructions,
      questions,
      criteria,
    });
    setAssessmentTab('panel');
  };

  const handleAddQuestion = () => {
    if (!qTitle.trim()) return;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}`,
        title: `${prev.length + 1}. ${qTitle.trim()}`,
        detail: qDetail.trim() || 'Consigna práctica de evaluación.',
        points: Math.max(1, qPoints),
      },
    ]);
    setQTitle('');
    setQDetail('');
    setQPoints(4);
    setShowAddQuestion(false);
  };

  const handleTogglePlay = () => {
    if (!activeSub) return;
    if (isPlayingAudio) {
      soundEngine.stopSequence();
      setIsPlayingAudio(false);
      return;
    }
    const track = TRACK_MELODIES[activeSub.trackId] ?? TRACK_MELODIES['sikuri-taquile'];
    soundEngine.playDemoForTimbre(track.timbre);
    setIsPlayingAudio(true);
  };

  const totalRubric = afinacion + ritmo + tecnica + expresion;
  const activeStudent = students.find((s) => s.id === activeSub?.studentId);
  const waveformHeights = [28, 48, 36, 56, 40, 64, 44, 32, 56, 40, 48, 32, 56, 24, 40, 32];
  const activeBarsCount = Math.round((playProgress / 78) * waveformHeights.length);

  const coursePerformance = useMemo(() => {
    const base = [
      { course: 'Ensamble de sikuris', avg: 18.2, barColor: 'bg-success', textColor: 'text-success' },
      { course: 'Zampoña básica', avg: 17.1, barColor: 'bg-primary', textColor: 'text-primary' },
      { course: 'Charango intermedio', avg: 16.4, barColor: 'bg-info', textColor: 'text-on-surface' },
      { course: 'Percusión tradicional puneña', avg: 15.8, barColor: 'bg-primary', textColor: 'text-on-surface' },
    ];
    if (resultsCourseFilter === 'Todos los cursos') return base;
    return base.filter((b) => b.course === resultsCourseFilter);
  }, [resultsCourseFilter]);

  const studentGradesRows = useMemo(() => {
    const defaults: Record<string, { lastEval: string; avg: number; note: string }> = {
      'Lucía Condori Quispe': {
        lastEval: 'Escala pentatónica · 18 Nov',
        avg: 18.0,
        note: 'Sólida emisión de sonido y estabilidad rítmica.',
      },
      'Mateo Apaza Mamani': {
        lastEval: 'Rasgueo huayño · 16 Nov',
        avg: 16.5,
        note: 'Mejoró limpieza en cambio de acordes menores.',
      },
      'Valeria Huanca Ticona': {
        lastEval: 'Ensamble sikuri · 14 Nov',
        avg: 19.0,
        note: 'Destaca guiando la fila Arca en tempo lento.',
      },
      'Camila Pari Ccahuana': {
        lastEval: 'Patrón bombo 2/4 · 12 Nov',
        avg: 15.8,
        note: 'Reforzar acento en tiempo fuerte con baqueta.',
      },
      'Diego Flores Choque': {
        lastEval: 'Embocadura básica · 10 Nov',
        avg: 15.0,
        note: 'Mantener columna de aire continua en notas graves.',
      },
    };
    return students
      .filter((st) => resultsCourseFilter === 'Todos los cursos' || st.course === resultsCourseFilter)
      .map((st) => {
        const sub = submissions.find((s) => s.studentId === st.id && s.status === 'Calificada');
        const subScore = sub
          ? sub.rubric.afinacion + sub.rubric.ritmo + sub.rubric.tecnica + sub.rubric.expresion
          : null;
        const fallback = defaults[st.name] ?? {
          lastEval: 'Evaluación continua · Nov',
          avg: 17.0,
          note: st.observations,
        };
        return {
          id: st.id,
          name: st.name,
          course: st.course,
          lastEval: sub ? `${sub.assessmentTitle} · ${sub.submittedAt}` : fallback.lastEval,
          avg: subScore ?? fallback.avg,
          note: sub?.feedback || fallback.note,
        };
      });
  }, [students, submissions, resultsCourseFilter]);

  const tabs: Array<{ id: AssessmentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'panel', label: 'Panel general', icon: ClipboardList },
    { id: 'crear', label: 'Crear evaluación', icon: Plus },
    { id: 'revision', label: 'Revisión de prácticas', icon: CheckCircle2 },
    { id: 'resultados', label: 'Resultados y progreso', icon: BarChart3 },
  ];

  const formatSec = (sec: number) => `00:${String(sec).padStart(2, '0')}`;

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-navigation + Contextual Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Herramientas de evaluación"
          className="flex flex-wrap items-center gap-1.5 bg-surface-panel border border-outline rounded-lg p-1.5"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = assessmentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAssessmentTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
                {t.id === 'revision' && totalPending > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-sm font-mono text-[11px] tabular-nums ${
                      active ? 'bg-surface text-primary' : 'bg-primary-muted text-primary'
                    }`}
                  >
                    {totalPending}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {assessmentTab === 'panel' && (
          can('assessments.manage') ? (
            <button
              type="button"
              onClick={() => setAssessmentTab('crear')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva evaluación</span>
            </button>
          ) : null
        )}

        {assessmentTab === 'crear' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSaveAssessment('Borrador')}
              className="px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Guardar borrador
            </button>
            <button
              type="button"
              onClick={() => handleSaveAssessment('Pendiente')}
              className="px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Publicar evaluación
            </button>
          </div>
        )}

        {assessmentTab === 'revision' && (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
              Entrega {activeSubIndex + 1} de {submissions.length} ({pendingSubmissionsCount} pendientes)
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="Entrega anterior"
                onClick={() => {
                  const prevIdx = (activeSubIndex - 1 + submissions.length) % submissions.length;
                  setSelectedSubId(submissions[prevIdx].id);
                }}
                className="p-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Siguiente entrega"
                onClick={() => {
                  const nextIdx = (activeSubIndex + 1) % submissions.length;
                  setSelectedSubId(submissions[nextIdx].id);
                }}
                className="p-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {assessmentTab === 'resultados' && (
          <select
            aria-label="Filtrar resultados por curso"
            value={resultsCourseFilter}
            onChange={(e) => setResultsCourseFilter(e.target.value)}
            className="bg-surface-panel border border-outline rounded text-[13px] text-on-surface py-2 px-3 focus:border-primary focus:outline-none"
          >
            <option value="Todos los cursos">Todos los cursos</option>
            {courses.map((c) => (
              <option key={c.id} value={c.title}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* TAB 1: PANEL GENERAL */}
      {assessmentTab === 'panel' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Evaluaciones activas</span>
              <span className="font-headline text-[26px] font-bold text-on-surface tabular-nums">
                {assessments.length}
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Entregas por calificar</span>
              <span className="font-headline text-[26px] font-bold text-warning tabular-nums">
                {totalPending}
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Promedio del ciclo</span>
              <span className="font-headline text-[26px] font-bold text-primary tabular-nums">
                18.2 / 20
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Tasa de entrega</span>
              <span className="font-headline text-[26px] font-bold text-success tabular-nums">
                91.4%
              </span>
            </article>
          </div>

          <div className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar evaluación o curso..."
                className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
            >
              <option value="Todos">Estado: Todos</option>
              <option value="Pendiente">Pendiente</option>
              <option value="Calificada">Calificada</option>
              <option value="Borrador">Borrador</option>
            </select>
          </div>

          <div className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-surface border-b border-outline text-[11px] font-label font-semibold uppercase text-on-surface-muted">
                    <th className="py-3 px-4">Evaluación</th>
                    <th className="py-3 px-4">Curso / Instrumento</th>
                    <th className="py-3 px-4">Modalidad</th>
                    <th className="py-3 px-4">Fecha límite</th>
                    <th className="py-3 px-4">Pendientes</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {filteredAssessments.map((ev) => (
                    <tr key={ev.id} className="hover:bg-surface-elevated/50">
                      <td className="py-3 px-4 font-label font-semibold text-on-surface">
                        {ev.title}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-on-surface block">{ev.course}</span>
                        <span className="text-[11px] text-primary">{ev.instrument}</span>
                      </td>
                      <td className="py-3 px-4 text-on-surface-muted">{ev.type}</td>
                      <td className="py-3 px-4 font-mono text-[12px] text-on-surface-muted tabular-nums">
                        {ev.dueDate}
                      </td>
                      <td className="py-3 px-4 font-mono text-[12px] tabular-nums">
                        <span className={ev.pendingCount > 0 ? 'text-warning font-bold' : 'text-on-surface-muted'}>
                          {ev.pendingCount} / {ev.totalCount}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                            ev.status === 'Pendiente'
                              ? 'bg-warning text-on-warning'
                              : ev.status === 'Borrador'
                              ? 'bg-surface-subtle border border-outline text-on-surface-muted'
                              : 'bg-success text-on-success'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => setAssessmentTab('revision')}
                            className="px-3 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold hover:bg-primary-hover"
                          >
                            Revisar
                          </button>
                          <button
                            type="button"
                            onClick={() => setAssessmentTab('resultados')}
                            className="px-3 py-1 rounded bg-surface border border-outline text-on-surface font-label text-[11px] font-semibold hover:border-primary"
                          >
                            Resultados
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CREAR EVALUACIÓN (CrearEvaluacion.html) */}
      {assessmentTab === 'crear' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: General Configuration */}
          <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <h2 className="font-headline text-[18px] font-bold text-on-surface">
              Configuración general
            </h2>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="eval-nombre" className="font-label text-[13px] font-semibold text-on-surface">
                Nombre de la evaluación
              </label>
              <input
                id="eval-nombre"
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="eval-curso" className="font-label text-[13px] font-semibold text-on-surface">
                  Curso relacionado
                </label>
                <select
                  id="eval-curso"
                  value={newCourse}
                  onChange={(e) => setNewCourse(e.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.title}>
                      {c.title}
                    </option>
                  ))}
                  <option value="Teoría musical">Teoría musical</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="eval-instrumento" className="font-label text-[13px] font-semibold text-on-surface">
                  Instrumento
                </label>
                <select
                  id="eval-instrumento"
                  value={newInstrument}
                  onChange={(e) => setNewInstrument(e.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="Zampoña / Siku">Zampoña / Siku</option>
                  <option value="Charango">Charango</option>
                  <option value="Bombo andino">Bombo andino</option>
                  <option value="Saxofón">Saxofón</option>
                  <option value="General (Teoría)">General (Teoría)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="font-label text-[13px] font-semibold text-on-surface">
                Tipo de evaluación
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ASSESSMENT_TYPES.map((t) => {
                  const selected = newType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewType(t)}
                      className={`px-3 py-2 rounded border font-label text-[12px] font-semibold text-left transition-colors ${
                        selected
                          ? 'bg-primary-muted border-primary text-primary'
                          : 'bg-surface-subtle border-outline text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="eval-fecha" className="font-label text-[13px] font-semibold text-on-surface">
                  Fecha límite
                </label>
                <input
                  id="eval-fecha"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 font-mono text-[12px] text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="eval-puntaje" className="font-label text-[13px] font-semibold text-on-surface">
                  Puntaje máximo
                </label>
                <input
                  id="eval-puntaje"
                  type="number"
                  min={10}
                  max={100}
                  value={newMaxScore}
                  onChange={(e) => setNewMaxScore(Number(e.target.value) || 20)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 font-mono text-[12px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="eval-objetivos" className="font-label text-[13px] font-semibold text-on-surface">
                Objetivos de aprendizaje
              </label>
              <textarea
                id="eval-objetivos"
                rows={2}
                value={newObjectives}
                onChange={(e) => setNewObjectives(e.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="eval-instrucciones" className="font-label text-[13px] font-semibold text-on-surface">
                Instrucciones para el estudiante
              </label>
              <textarea
                id="eval-instrucciones"
                rows={2}
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
          </section>

          {/* Right Column: Questions & Grading Rubric */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  Preguntas o consignas
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddQuestion((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-primary hover:border-primary font-label text-[12px] font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              </div>

              {showAddQuestion && (
                <div className="p-3 rounded bg-surface border border-primary/50 flex flex-col gap-2">
                  <input
                    type="text"
                    value={qTitle}
                    onChange={(e) => setQTitle(e.target.value)}
                    placeholder="Título de la consigna..."
                    className="px-2.5 py-1.5 rounded bg-surface-panel border border-outline text-[12px] text-on-surface"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={qDetail}
                      onChange={(e) => setQDetail(e.target.value)}
                      placeholder="Detalle breve..."
                      className="flex-1 px-2.5 py-1.5 rounded bg-surface-panel border border-outline text-[12px] text-on-surface"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={qPoints}
                      onChange={(e) => setQPoints(Number(e.target.value) || 2)}
                      className="w-16 px-2 py-1.5 rounded bg-surface-panel border border-outline font-mono text-[12px] text-on-surface text-center"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddQuestion(false)}
                      className="px-2.5 py-1 rounded text-[11px] text-on-surface-muted hover:text-on-surface"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleAddQuestion}
                      className="px-3 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold"
                    >
                      Añadir
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded bg-surface-subtle border border-outline flex items-start justify-between gap-2"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-[13px] font-semibold text-on-surface">
                        {q.title}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted">{q.detail}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[12px] text-primary tabular-nums">
                        {q.points} pts
                      </span>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          aria-label="Quitar consigna"
                          onClick={() => setQuestions((prev) => prev.filter((item) => item.id !== q.id))}
                          className="text-on-surface-muted hover:text-error"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  Criterios de calificación
                </h2>
                <span
                  className={`font-mono text-[12px] font-semibold tabular-nums ${
                    totalCriteriaPoints === newMaxScore ? 'text-success' : 'text-warning'
                  }`}
                >
                  Total: {totalCriteriaPoints} pts
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {criteria.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded bg-surface-subtle border border-outline"
                  >
                    <span className="font-body text-[13px] text-on-surface">{c.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        aria-label={`Puntaje para ${c.label}`}
                        value={c.points}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setCriteria((prev) =>
                            prev.map((item) => (item.id === c.id ? { ...item, points: val } : item))
                          );
                        }}
                        className="w-12 bg-surface border border-outline rounded px-1.5 py-0.5 text-center font-mono text-[12px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="font-mono text-[12px] text-on-surface-muted">pts</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: REVISIÓN DE PRÁCTICAS (RevisionPracticas.html) */}
      {assessmentTab === 'revision' && (
        <div className="flex flex-col gap-4">
          {/* Quick Submissions Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {submissions.map((sub) => {
              const selected = sub.id === activeSub?.id;
              const score =
                sub.rubric.afinacion + sub.rubric.ritmo + sub.rubric.tecnica + sub.rubric.expresion;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubId(sub.id)}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-center gap-3 shrink-0 ${
                    selected
                      ? 'bg-primary-muted border-primary'
                      : 'bg-surface-panel border-outline hover:border-primary/60'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="font-label text-[12px] font-semibold text-on-surface whitespace-nowrap">
                      {sub.studentName}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                      {sub.instrument} · {sub.duration}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-[10px] font-semibold whitespace-nowrap ${
                      sub.status === 'Pendiente'
                        ? 'bg-warning text-on-warning'
                        : 'bg-success text-on-success'
                    }`}
                  >
                    {sub.status === 'Pendiente' ? 'Por calificar' : `${score.toFixed(1)}/20`}
                  </span>
                </button>
              );
            })}
          </div>

          {activeSub && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Student Info, Audio Player & Instructions */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <MediaImage
                      src={activeStudent?.image ?? ASSETS.studentLuciaAvatar}
                      alt={activeSub.studentName}
                      variant="avatar"
                      fallbackLabel={activeSub.studentName}
                      className="w-14 h-14 rounded-full object-cover border border-outline shrink-0"
                    />
                    <div className="flex flex-col gap-0.5">
                      <h2 className="font-headline text-[18px] font-bold text-on-surface">
                        {activeSub.studentName}
                      </h2>
                      <span className="font-body text-[13px] text-on-surface-muted">
                        Curso: {activeStudent?.course ?? 'Zampoña básica'} · Instrumento:{' '}
                        {activeSub.instrument}
                      </span>
                      <span className="font-mono text-[12px] text-primary tabular-nums">
                        Entregado: {activeSub.submittedAt}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full font-label text-[11px] font-semibold shrink-0 ${
                      activeSub.status === 'Pendiente'
                        ? 'bg-warning text-on-warning'
                        : 'bg-success text-on-success'
                    }`}
                  >
                    {activeSub.status === 'Pendiente' ? 'Por calificar' : 'Calificada'}
                  </span>
                </section>

                {/* Integrated Audio Player for Student Recording */}
                <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-[15px] font-semibold text-on-surface">
                      Grabación enviada: {activeSub.assessmentTitle}
                    </span>
                    <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                      {formatSec(playProgress)} / {activeSub.duration}
                    </span>
                  </div>

                  {/* Waveform */}
                  <div className="bg-surface-subtle border border-outline rounded-md p-4 flex items-center justify-center gap-1.5 h-24">
                    {waveformHeights.map((h, idx) => (
                      <span
                        key={idx}
                        style={{ height: `${h}px` }}
                        className={`w-1.5 rounded-full transition-colors ${
                          idx < activeBarsCount ? 'bg-primary' : 'bg-outline'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={isPlayingAudio ? 'Pausar grabación' : 'Reproducir grabación'}
                        onClick={handleTogglePlay}
                        className="w-11 h-11 rounded-full bg-primary text-on-primary hover:bg-primary-hover flex items-center justify-center"
                      >
                        {isPlayingAudio ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5 ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Retroceder 5 segundos"
                        onClick={() => setPlayProgress((p) => Math.max(0, p - 5))}
                        className="w-9 h-9 rounded bg-surface-subtle border border-outline text-on-surface hover:border-primary flex items-center justify-center"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <div className="flex items-center gap-1 bg-surface-subtle border border-outline rounded p-1">
                        {(['0.75x', '1.0x'] as const).map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPlaybackSpeed(spd)}
                            className={`px-2 py-1 rounded-sm font-mono text-[12px] ${
                              playbackSpeed === spd
                                ? 'bg-primary text-on-primary font-semibold'
                                : 'text-on-surface-muted hover:text-on-surface'
                            }`}
                          >
                            {spd}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Volume2 className="w-4 h-4 text-on-surface-muted" />
                      <input
                        type="range"
                        aria-label="Volumen de reproducción"
                        min={0}
                        max={100}
                        value={volumePct}
                        onChange={(e) => setVolumePct(Number(e.target.value))}
                        className="w-20 accent-[#F5C518]"
                      />
                    </div>
                  </div>
                </section>

                <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2">
                  <h3 className="font-headline text-[15px] font-semibold text-on-surface">
                    Instrucciones del ejercicio
                  </h3>
                  <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                    Ejecutar los primeros 16 compases del {activeSub.assessmentTitle} a 72 BPM en
                    compás de 2/4, cuidando la respiración diafragmática y el diálogo rítmico entre
                    las hileras Ira y Arca.
                  </p>
                </section>
              </div>

              {/* Right Column: Manual Teacher Evaluation & Feedback */}
              <section className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-[18px] font-bold text-on-surface">
                    Evaluación del docente
                  </h2>
                  <span className="font-mono text-[12px] text-primary tabular-nums">Máx. 20 pts</span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {[
                    {
                      label: 'Afinación y emisión',
                      sub: 'Claridad de ataque en cañas',
                      val: afinacion,
                      set: setAfinacion,
                    },
                    {
                      label: 'Pulso y compás 2/4',
                      sub: 'Estabilidad a 72 BPM',
                      val: ritmo,
                      set: setRitmo,
                    },
                    {
                      label: 'Diálogo Ira y Arca',
                      sub: 'Alternancia limpia de notas',
                      val: tecnica,
                      set: setTecnica,
                    },
                    {
                      label: 'Fraseo tradicional',
                      sub: 'Expresión y cierre de frase',
                      val: expresion,
                      set: setExpresion,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-3 rounded bg-surface-subtle border border-outline flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col">
                          <span className="font-label text-[13px] font-semibold text-on-surface">
                            {item.label}
                          </span>
                          <span className="font-body text-[12px] text-on-surface-muted">
                            {item.sub}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            aria-label={`Puntaje ${item.label}`}
                            value={item.val}
                            min={0}
                            max={5}
                            step={0.5}
                            onChange={(e) =>
                              item.set(Math.min(5, Math.max(0, Number(e.target.value) || 0)))
                            }
                            className="w-14 bg-surface border border-outline rounded px-2 py-1 text-center font-mono text-[12px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
                          />
                          <span className="font-mono text-[12px] text-on-surface-muted">/ 5</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        aria-label={`Deslizador ${item.label}`}
                        min={0}
                        max={5}
                        step={0.5}
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-[#F5C518]"
                      />
                    </div>
                  ))}
                </div>

                {/* Final Grade */}
                <div className="flex items-center justify-between p-3.5 rounded bg-primary-muted border border-primary">
                  <span className="font-headline text-[15px] font-semibold text-on-surface">
                    Calificación final
                  </span>
                  <span className="font-display text-[22px] font-bold text-primary tabular-nums">
                    {totalRubric % 1 === 0 ? totalRubric : totalRubric.toFixed(1)} / 20
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="retroalimentacion"
                    className="font-label text-[13px] font-semibold text-on-surface"
                  >
                    Observaciones y retroalimentación
                  </label>
                  <textarea
                    id="retroalimentacion"
                    rows={3}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    gradeSubmission(
                      activeSub.id,
                      { afinacion, ritmo, tecnica, expresion },
                      feedback.trim() || 'Buen desempeño general en la interpretación.'
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Guardar evaluación</span>
                </button>
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RESULTADOS Y PROGRESO (ResultadosProgreso.html) */}
      {assessmentTab === 'resultados' && (
        <div className="flex flex-col gap-5">
          {/* Top Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Rendimiento por curso */}
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  Rendimiento por curso
                </h2>
                <span className="font-mono text-[12px] text-on-surface-muted">
                  Promedio sobre 20
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {coursePerformance.map((item) => {
                  const pct = Math.round((item.avg / 20) * 100);
                  return (
                    <div key={item.course} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="font-body text-[13px] text-on-surface">{item.course}</span>
                        <span className={`font-mono text-[12px] tabular-nums ${item.textColor}`}>
                          {item.avg.toFixed(1)} / 20
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-surface-subtle overflow-hidden">
                        <div className={`h-full ${item.barColor} rounded-full`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Gráfico de progreso mensual */}
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  Evolución de calificaciones
                </h2>
                <span className="font-mono text-[12px] text-success tabular-nums">
                  +1.4 pts en 5 meses
                </span>
              </div>

              <svg
                viewBox="0 0 480 150"
                className="w-full h-36"
                role="img"
                aria-label="Gráfico de progreso mensual"
              >
                <line x1="20" y1="30" x2="460" y2="30" stroke="#333333" strokeDasharray="4 4" />
                <line x1="20" y1="75" x2="460" y2="75" stroke="#333333" strokeDasharray="4 4" />
                <line x1="20" y1="120" x2="460" y2="120" stroke="#333333" />
                <polyline
                  fill="none"
                  stroke="#F5C518"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points="40,104 140,90 240,76 340,56 440,38"
                />
                {[
                  { x: 40, y: 104, label: 'Jul', val: '15.8' },
                  { x: 140, y: 90, label: 'Ago', val: '16.2' },
                  { x: 240, y: 76, label: 'Sep', val: '16.8' },
                  { x: 340, y: 56, label: 'Oct', val: '17.4' },
                  { x: 440, y: 38, label: 'Nov', val: '18.2' },
                ].map((pt, idx) => (
                  <g key={pt.label}>
                    <circle cx={pt.x} cy={pt.y} r="5" fill="#F5C518" />
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      fill={idx === 4 ? '#F5C518' : '#AAAAAA'}
                      fontSize="10"
                    >
                      {pt.val}
                    </text>
                    <text
                      x={pt.x}
                      y="140"
                      textAnchor="middle"
                      fill={idx === 4 ? '#F5C518' : '#AAAAAA'}
                      fontSize="11"
                      fontWeight={idx === 4 ? '600' : '400'}
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}
              </svg>
            </section>
          </div>

          {/* Bottom Row: Student Grades & Teacher Observations */}
          <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-outline flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-on-surface">
                Calificaciones por estudiante e historial reciente
              </h2>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                Ciclo 2026-II
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-subtle border-b border-outline text-on-surface-muted">
                    <th className="py-2.5 px-5 font-label text-[11px] uppercase">Estudiante</th>
                    <th className="py-2.5 px-4 font-label text-[11px] uppercase">Última evaluación</th>
                    <th className="py-2.5 px-4 font-label text-[11px] uppercase">Promedio</th>
                    <th className="py-2.5 px-5 font-label text-[11px] uppercase">
                      Observación del docente
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {studentGradesRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-elevated">
                      <td className="py-3 px-5 font-label text-[13px] font-semibold text-on-surface">
                        {row.name}
                      </td>
                      <td className="py-3 px-4 font-body text-[13px] text-on-surface-muted">
                        {row.lastEval}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-[12px] tabular-nums font-semibold ${
                          row.avg >= 18
                            ? 'text-success'
                            : row.avg >= 16
                            ? 'text-primary'
                            : 'text-on-surface'
                        }`}
                      >
                        {row.avg.toFixed(1)} / 20
                      </td>
                      <td className="py-3 px-5 font-body text-[13px] text-on-surface-muted">
                        {row.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
