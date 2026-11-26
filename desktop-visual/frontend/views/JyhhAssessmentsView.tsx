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
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { jyhhSoundEngine, JYHH_TRACK_MELODIES } from '../audio/JyhhSoundEngine';
import { JyhhAssessment, JyhhAssessmentTab } from '../types/JyhhMusiclab';
import { JYHH_ASSETS } from '../data/JyhhSeedData';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { jyhhUseCan } from '../core/auth/JyhhSession';

const JYHH_ASSESSMENT_TYPES: JyhhAssessment['type'][] = [
  'Opción múltiple',
  'Verdadero o falso',
  'Preguntas teóricas',
  'Ejercicios auditivos',
  'Prácticas instrumentales',
  'Entrega de grabaciones',
];

export const JyhhAssessmentsView: React.FC = () => {
  const {
    assessmentTab: jyhhAssessmentTab,
    setAssessmentTab: jyhhSetAssessmentTab,
    assessments: jyhhAssessments,
    submissions: jyhhSubmissions,
    courses: jyhhCourses,
    students: jyhhStudents,
    addAssessment: jyhhAddAssessment,
    gradeSubmission: jyhhGradeSubmission,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();

  const [jyhhSearch, jyhhSetSearch] = useState('');
  const [jyhhStatusFilter, jyhhSetStatusFilter] = useState('Todos');

  const [jyhhNewTitle, jyhhSetNewTitle] = useState('Interpretación de Sikuri de Taquile — Nivel I');
  const [jyhhNewCourse, jyhhSetNewCourse] = useState(jyhhCourses[0]?.title ?? 'Zampoña básica');
  const [jyhhNewInstrument, jyhhSetNewInstrument] = useState('Zampoña / Siku');
  const [jyhhNewType, jyhhSetNewType] = useState<JyhhAssessment['type']>('Entrega de grabaciones');
  const [jyhhNewDueDate, jyhhSetNewDueDate] = useState('2026-11-30');
  const [jyhhNewMaxScore, jyhhSetNewMaxScore] = useState(20);
  const [jyhhNewObjectives, jyhhSetNewObjectives] = useState(
    'Evaluar la estabilidad del pulso en compás de 2/4 y la limpieza de ataque en la frase inicial del Sikuri de Taquile.'
  );
  const [jyhhNewInstructions, jyhhSetNewInstructions] = useState(
    'Graba una toma continua de 16 compases a 72 BPM usando el metrónomo del Aula de Música y envía tu audio para revisión del docente.'
  );
  const [jyhhQuestions, jyhhSetQuestions] = useState<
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
  const [jyhhShowAddQuestion, jyhhSetShowAddQuestion] = useState(false);
  const [jyhhQTitle, jyhhSetQTitle] = useState('');
  const [jyhhQDetail, jyhhSetQDetail] = useState('');
  const [jyhhQPoints, jyhhSetQPoints] = useState(4);

  const [jyhhCriteria, jyhhSetCriteria] = useState<Array<{ id: string; label: string; points: number }>>([
    { id: 'c-1', label: 'Afinación y emisión de sonido', points: 6 },
    { id: 'c-2', label: 'Precisión rítmica y pulso 2/4', points: 6 },
    { id: 'c-3', label: 'Diálogo Ira / Arca y fraseo', points: 4 },
    { id: 'c-4', label: 'Respuesta teórica escrita', points: 4 },
  ]);

  const [jyhhSelectedSubId, jyhhSetSelectedSubId] = useState(jyhhSubmissions[0]?.id ?? 'sub-1');
  const jyhhActiveSubIndex = Math.max(
    0,
    jyhhSubmissions.findIndex((jyhhS) => jyhhS.id === jyhhSelectedSubId)
  );
  const jyhhActiveSub = jyhhSubmissions[jyhhActiveSubIndex] ?? jyhhSubmissions[0];

  const [jyhhAfinacion, jyhhSetAfinacion] = useState(5);
  const [jyhhRitmo, jyhhSetRitmo] = useState(4);
  const [jyhhTecnica, jyhhSetTecnica] = useState(4);
  const [jyhhExpresion, jyhhSetExpresion] = useState(4);
  const [jyhhFeedback, jyhhSetFeedback] = useState('');
  const [jyhhIsPlayingAudio, jyhhSetIsPlayingAudio] = useState(false);
  const [jyhhPlaybackSpeed, jyhhSetPlaybackSpeed] = useState<'0.75x' | '1.0x'>('1.0x');
  const [jyhhPlayProgress, jyhhSetPlayProgress] = useState(42);
  const [jyhhVolumePct, jyhhSetVolumePct] = useState(85);

  const [jyhhResultsCourseFilter, jyhhSetResultsCourseFilter] = useState('Todos los cursos');

  useEffect(() => {
    if (!jyhhActiveSub) return;
    jyhhSetAfinacion(jyhhActiveSub.rubric.afinacion);
    jyhhSetRitmo(jyhhActiveSub.rubric.ritmo);
    jyhhSetTecnica(jyhhActiveSub.rubric.tecnica);
    jyhhSetExpresion(jyhhActiveSub.rubric.expresion);
    jyhhSetFeedback(
      jyhhActiveSub.feedback ||
        'Muy buen control del pulso en todo el fragmento. Cuida ligeramente la entrada del compás 9 para evitar pérdida de aire en las notas agudas.'
    );
    jyhhSetIsPlayingAudio(false);
    jyhhSoundEngine.stopSequence();
    jyhhSetPlayProgress(42);
  }, [jyhhActiveSub]);

  useEffect(() => {
    if (!jyhhIsPlayingAudio) return;
    const jyhhInterval = window.setInterval(() => {
      jyhhSetPlayProgress((jyhhPrev) => {
        if (jyhhPrev >= 78) {
          jyhhSetIsPlayingAudio(false);
          return 0;
        }
        return jyhhPrev + 1;
      });
    }, jyhhPlaybackSpeed === '0.75x' ? 400 : 280);
    return () => window.clearInterval(jyhhInterval);
  }, [jyhhIsPlayingAudio, jyhhPlaybackSpeed]);

  useEffect(() => {
    return () => {
      jyhhSoundEngine.stopSequence();
    };
  }, []);

  const jyhhTotalPending = useMemo(
    () => jyhhAssessments.reduce((jyhhSum, jyhhA) => jyhhSum + jyhhA.pendingCount, 0),
    [jyhhAssessments]
  );

  const jyhhPendingSubmissionsCount = useMemo(
    () => jyhhSubmissions.filter((jyhhS) => jyhhS.status === 'Pendiente').length,
    [jyhhSubmissions]
  );

  const jyhhFilteredAssessments = useMemo(() => {
    const jyhhQ = jyhhSearch.trim().toLowerCase();
    return jyhhAssessments.filter((jyhhA) => {
      if (jyhhStatusFilter !== 'Todos' && jyhhA.status !== jyhhStatusFilter) return false;
      if (jyhhQ && !jyhhA.title.toLowerCase().includes(jyhhQ) && !jyhhA.course.toLowerCase().includes(jyhhQ)) {
        return false;
      }
      return true;
    });
  }, [jyhhAssessments, jyhhSearch, jyhhStatusFilter]);

  const jyhhTotalCriteriaPoints = useMemo(
    () => jyhhCriteria.reduce((jyhhSum, jyhhC) => jyhhSum + jyhhC.points, 0),
    [jyhhCriteria]
  );

  const jyhhHandleSaveAssessment = (jyhhStatus: 'Pendiente' | 'Borrador') => {
    if (!jyhhNewTitle.trim()) {
      jyhhShowToast('Ingresa un nombre para la evaluación.');
      return;
    }
    jyhhAddAssessment({
      title: jyhhNewTitle.trim(),
      course: jyhhNewCourse,
      instrument: jyhhNewInstrument,
      type: jyhhNewType,
      dueDate: `Cierre: ${jyhhNewDueDate}`,
      pendingCount: jyhhStatus === 'Borrador' ? 0 : 18,
      totalCount: 18,
      status: jyhhStatus,
      maxScore: jyhhNewMaxScore,
      objectives: jyhhNewObjectives,
      instructions: jyhhNewInstructions,
      questions: jyhhQuestions,
      criteria: jyhhCriteria,
    });
    jyhhSetAssessmentTab('panel');
  };

  const jyhhHandleAddQuestion = () => {
    if (!jyhhQTitle.trim()) return;
    jyhhSetQuestions((jyhhPrev) => [
      ...jyhhPrev,
      {
        id: `q-${Date.now()}`,
        title: `${jyhhPrev.length + 1}. ${jyhhQTitle.trim()}`,
        detail: jyhhQDetail.trim() || 'Consigna práctica de evaluación.',
        points: Math.max(1, jyhhQPoints),
      },
    ]);
    jyhhSetQTitle('');
    jyhhSetQDetail('');
    jyhhSetQPoints(4);
    jyhhSetShowAddQuestion(false);
  };

  const jyhhHandleTogglePlay = () => {
    if (!jyhhActiveSub) return;
    if (jyhhIsPlayingAudio) {
      jyhhSoundEngine.stopSequence();
      jyhhSetIsPlayingAudio(false);
      return;
    }
    const jyhhTrack = JYHH_TRACK_MELODIES[jyhhActiveSub.trackId] ?? JYHH_TRACK_MELODIES['sikuri-taquile'];
    jyhhSoundEngine.playDemoForTimbre(jyhhTrack.timbre);
    jyhhSetIsPlayingAudio(true);
  };

  const jyhhTotalRubric = jyhhAfinacion + jyhhRitmo + jyhhTecnica + jyhhExpresion;
  const jyhhActiveStudent = jyhhStudents.find((jyhhS) => jyhhS.id === jyhhActiveSub?.studentId);
  const jyhhWaveformHeights = [28, 48, 36, 56, 40, 64, 44, 32, 56, 40, 48, 32, 56, 24, 40, 32];
  const jyhhActiveBarsCount = Math.round((jyhhPlayProgress / 78) * jyhhWaveformHeights.length);

  const jyhhCoursePerformance = useMemo(() => {
    const jyhhBase = [
      { course: 'Ensamble de sikuris', avg: 18.2, barColor: 'bg-success', textColor: 'text-success' },
      { course: 'Zampoña básica', avg: 17.1, barColor: 'bg-primary', textColor: 'text-primary' },
      { course: 'Charango intermedio', avg: 16.4, barColor: 'bg-info', textColor: 'text-on-surface' },
      { course: 'Percusión tradicional puneña', avg: 15.8, barColor: 'bg-primary', textColor: 'text-on-surface' },
    ];
    if (jyhhResultsCourseFilter === 'Todos los cursos') return jyhhBase;
    return jyhhBase.filter((jyhhB) => jyhhB.course === jyhhResultsCourseFilter);
  }, [jyhhResultsCourseFilter]);

  const jyhhStudentGradesRows = useMemo(() => {
    const jyhhDefaults: Record<string, { lastEval: string; avg: number; note: string }> = {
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
    return jyhhStudents
      .filter((jyhhSt) => jyhhResultsCourseFilter === 'Todos los cursos' || jyhhSt.course === jyhhResultsCourseFilter)
      .map((jyhhSt) => {
        const jyhhSub = jyhhSubmissions.find((jyhhS) => jyhhS.studentId === jyhhSt.id && jyhhS.status === 'Calificada');
        const jyhhSubScore = jyhhSub
          ? jyhhSub.rubric.afinacion + jyhhSub.rubric.ritmo + jyhhSub.rubric.tecnica + jyhhSub.rubric.expresion
          : null;
        const jyhhFallback = jyhhDefaults[jyhhSt.name] ?? {
          lastEval: 'Evaluación continua · Nov',
          avg: 17.0,
          note: jyhhSt.observations,
        };
        return {
          id: jyhhSt.id,
          name: jyhhSt.name,
          course: jyhhSt.course,
          lastEval: jyhhSub ? `${jyhhSub.assessmentTitle} · ${jyhhSub.submittedAt}` : jyhhFallback.lastEval,
          avg: jyhhSubScore ?? jyhhFallback.avg,
          note: jyhhSub?.feedback || jyhhFallback.note,
        };
      });
  }, [jyhhStudents, jyhhSubmissions, jyhhResultsCourseFilter]);

  const jyhhTabs: Array<{ id: JyhhAssessmentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'panel', label: 'Panel general', icon: ClipboardList },
    { id: 'crear', label: 'Crear evaluación', icon: Plus },
    { id: 'revision', label: 'Revisión de prácticas', icon: CheckCircle2 },
    { id: 'resultados', label: 'Resultados y progreso', icon: BarChart3 },
  ];

  const jyhhFormatSec = (jyhhSec: number) => `00:${String(jyhhSec).padStart(2, '0')}`;

  return (
    <div className="flex flex-col gap-5">
      
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Herramientas de evaluación"
          className="flex flex-wrap items-center gap-1.5 bg-surface-panel border border-outline rounded-lg p-1.5"
        >
          {jyhhTabs.map((jyhhT) => {
            const JyhhIcon = jyhhT.icon;
            const jyhhActive = jyhhAssessmentTab === jyhhT.id;
            return (
              <button
                key={jyhhT.id}
                type="button"
                onClick={() => jyhhSetAssessmentTab(jyhhT.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded font-label text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  jyhhActive
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated'
                }`}
              >
                <JyhhIcon className="w-4 h-4" />
                <span>{jyhhT.label}</span>
                {jyhhT.id === 'revision' && jyhhTotalPending > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-sm font-mono text-[11px] tabular-nums ${
                      jyhhActive ? 'bg-surface text-primary' : 'bg-primary-muted text-primary'
                    }`}
                  >
                    {jyhhTotalPending}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {jyhhAssessmentTab === 'panel' && (
          jyhhCan('assessments.manage') ? (
            <button
              type="button"
              onClick={() => jyhhSetAssessmentTab('crear')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva evaluación</span>
            </button>
          ) : null
        )}

        {jyhhAssessmentTab === 'crear' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => jyhhHandleSaveAssessment('Borrador')}
              className="px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Guardar borrador
            </button>
            <button
              type="button"
              onClick={() => jyhhHandleSaveAssessment('Pendiente')}
              className="px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover font-label text-[13px] font-semibold whitespace-nowrap"
            >
              Publicar evaluación
            </button>
          </div>
        )}

        {jyhhAssessmentTab === 'revision' && (
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
              Entrega {jyhhActiveSubIndex + 1} de {jyhhSubmissions.length} ({jyhhPendingSubmissionsCount} pendientes)
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="Entrega anterior"
                onClick={() => {
                  const jyhhPrevIdx = (jyhhActiveSubIndex - 1 + jyhhSubmissions.length) % jyhhSubmissions.length;
                  jyhhSetSelectedSubId(jyhhSubmissions[jyhhPrevIdx].id);
                }}
                className="p-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Siguiente entrega"
                onClick={() => {
                  const jyhhNextIdx = (jyhhActiveSubIndex + 1) % jyhhSubmissions.length;
                  jyhhSetSelectedSubId(jyhhSubmissions[jyhhNextIdx].id);
                }}
                className="p-1.5 rounded bg-surface-panel border border-outline text-on-surface hover:border-primary"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {jyhhAssessmentTab === 'resultados' && (
          <select
            aria-label="Filtrar resultados por curso"
            value={jyhhResultsCourseFilter}
            onChange={(jyhhE) => jyhhSetResultsCourseFilter(jyhhE.target.value)}
            className="bg-surface-panel border border-outline rounded text-[13px] text-on-surface py-2 px-3 focus:border-primary focus:outline-none"
          >
            <option value="Todos los cursos">Todos los cursos</option>
            {jyhhCourses.map((jyhhC) => (
              <option key={jyhhC.id} value={jyhhC.title}>
                {jyhhC.title}
              </option>
            ))}
          </select>
        )}
      </div>

      
      {jyhhAssessmentTab === 'panel' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Evaluaciones activas</span>
              <span className="font-headline text-[26px] font-bold text-on-surface tabular-nums">
                {jyhhAssessments.length}
              </span>
            </article>
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-2">
              <span className="font-body text-[12px] text-on-surface-muted">Entregas por calificar</span>
              <span className="font-headline text-[26px] font-bold text-warning tabular-nums">
                {jyhhTotalPending}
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
                value={jyhhSearch}
                onChange={(jyhhE) => jyhhSetSearch(jyhhE.target.value)}
                placeholder="Buscar evaluación o curso..."
                className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={jyhhStatusFilter}
              onChange={(jyhhE) => jyhhSetStatusFilter(jyhhE.target.value)}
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
                  {jyhhFilteredAssessments.map((jyhhEv) => (
                    <tr key={jyhhEv.id} className="hover:bg-surface-elevated/50">
                      <td className="py-3 px-4 font-label font-semibold text-on-surface">
                        {jyhhEv.title}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-on-surface block">{jyhhEv.course}</span>
                        <span className="text-[11px] text-primary">{jyhhEv.instrument}</span>
                      </td>
                      <td className="py-3 px-4 text-on-surface-muted">{jyhhEv.type}</td>
                      <td className="py-3 px-4 font-mono text-[12px] text-on-surface-muted tabular-nums">
                        {jyhhEv.dueDate}
                      </td>
                      <td className="py-3 px-4 font-mono text-[12px] tabular-nums">
                        <span className={jyhhEv.pendingCount > 0 ? 'text-warning font-bold' : 'text-on-surface-muted'}>
                          {jyhhEv.pendingCount} / {jyhhEv.totalCount}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                            jyhhEv.status === 'Pendiente'
                              ? 'bg-warning text-on-warning'
                              : jyhhEv.status === 'Borrador'
                              ? 'bg-surface-subtle border border-outline text-on-surface-muted'
                              : 'bg-success text-on-success'
                          }`}
                        >
                          {jyhhEv.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => jyhhSetAssessmentTab('revision')}
                            className="px-3 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold hover:bg-primary-hover"
                          >
                            Revisar
                          </button>
                          <button
                            type="button"
                            onClick={() => jyhhSetAssessmentTab('resultados')}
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

      
      {jyhhAssessmentTab === 'crear' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          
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
                value={jyhhNewTitle}
                onChange={(jyhhE) => jyhhSetNewTitle(jyhhE.target.value)}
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
                  value={jyhhNewCourse}
                  onChange={(jyhhE) => jyhhSetNewCourse(jyhhE.target.value)}
                  className="w-full bg-surface border border-outline rounded px-3 py-2 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                >
                  {jyhhCourses.map((jyhhC) => (
                    <option key={jyhhC.id} value={jyhhC.title}>
                      {jyhhC.title}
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
                  value={jyhhNewInstrument}
                  onChange={(jyhhE) => jyhhSetNewInstrument(jyhhE.target.value)}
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
                {JYHH_ASSESSMENT_TYPES.map((jyhhT) => {
                  const jyhhSelected = jyhhNewType === jyhhT;
                  return (
                    <button
                      key={jyhhT}
                      type="button"
                      onClick={() => jyhhSetNewType(jyhhT)}
                      className={`px-3 py-2 rounded border font-label text-[12px] font-semibold text-left transition-colors ${
                        jyhhSelected
                          ? 'bg-primary-muted border-primary text-primary'
                          : 'bg-surface-subtle border-outline text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {jyhhT}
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
                  value={jyhhNewDueDate}
                  onChange={(jyhhE) => jyhhSetNewDueDate(jyhhE.target.value)}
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
                  value={jyhhNewMaxScore}
                  onChange={(jyhhE) => jyhhSetNewMaxScore(Number(jyhhE.target.value) || 20)}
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
                value={jyhhNewObjectives}
                onChange={(jyhhE) => jyhhSetNewObjectives(jyhhE.target.value)}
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
                value={jyhhNewInstructions}
                onChange={(jyhhE) => jyhhSetNewInstructions(jyhhE.target.value)}
                className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
              />
            </div>
          </section>

          
          <div className="lg:col-span-5 flex flex-col gap-5">
            <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-[18px] font-bold text-on-surface">
                  Preguntas o consignas
                </h2>
                <button
                  type="button"
                  onClick={() => jyhhSetShowAddQuestion((jyhhV) => !jyhhV)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-primary hover:border-primary font-label text-[12px] font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              </div>

              {jyhhShowAddQuestion && (
                <div className="p-3 rounded bg-surface border border-primary/50 flex flex-col gap-2">
                  <input
                    type="text"
                    value={jyhhQTitle}
                    onChange={(jyhhE) => jyhhSetQTitle(jyhhE.target.value)}
                    placeholder="Título de la consigna..."
                    className="px-2.5 py-1.5 rounded bg-surface-panel border border-outline text-[12px] text-on-surface"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={jyhhQDetail}
                      onChange={(jyhhE) => jyhhSetQDetail(jyhhE.target.value)}
                      placeholder="Detalle breve..."
                      className="flex-1 px-2.5 py-1.5 rounded bg-surface-panel border border-outline text-[12px] text-on-surface"
                    />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={jyhhQPoints}
                      onChange={(jyhhE) => jyhhSetQPoints(Number(jyhhE.target.value) || 2)}
                      className="w-16 px-2 py-1.5 rounded bg-surface-panel border border-outline font-mono text-[12px] text-on-surface text-center"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => jyhhSetShowAddQuestion(false)}
                      className="px-2.5 py-1 rounded text-[11px] text-on-surface-muted hover:text-on-surface"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={jyhhHandleAddQuestion}
                      className="px-3 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold"
                    >
                      Añadir
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                {jyhhQuestions.map((jyhhQ) => (
                  <div
                    key={jyhhQ.id}
                    className="p-3 rounded bg-surface-subtle border border-outline flex items-start justify-between gap-2"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-[13px] font-semibold text-on-surface">
                        {jyhhQ.title}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted">{jyhhQ.detail}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[12px] text-primary tabular-nums">
                        {jyhhQ.points} pts
                      </span>
                      {jyhhQuestions.length > 1 && (
                        <button
                          type="button"
                          aria-label="Quitar consigna"
                          onClick={() => jyhhSetQuestions((jyhhPrev) => jyhhPrev.filter((jyhhItem) => jyhhItem.id !== jyhhQ.id))}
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
                    jyhhTotalCriteriaPoints === jyhhNewMaxScore ? 'text-success' : 'text-warning'
                  }`}
                >
                  Total: {jyhhTotalCriteriaPoints} pts
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {jyhhCriteria.map((jyhhC) => (
                  <div
                    key={jyhhC.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded bg-surface-subtle border border-outline"
                  >
                    <span className="font-body text-[13px] text-on-surface">{jyhhC.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        aria-label={`Puntaje para ${jyhhC.label}`}
                        value={jyhhC.points}
                        onChange={(jyhhE) => {
                          const jyhhVal = Math.max(0, Number(jyhhE.target.value) || 0);
                          jyhhSetCriteria((jyhhPrev) =>
                            jyhhPrev.map((jyhhItem) => (jyhhItem.id === jyhhC.id ? { ...jyhhItem, points: jyhhVal } : jyhhItem))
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

      
      {jyhhAssessmentTab === 'revision' && (
        <div className="flex flex-col gap-4">
          
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {jyhhSubmissions.map((jyhhSub) => {
              const jyhhSelected = jyhhSub.id === jyhhActiveSub?.id;
              const jyhhScore =
                jyhhSub.rubric.afinacion + jyhhSub.rubric.ritmo + jyhhSub.rubric.tecnica + jyhhSub.rubric.expresion;
              return (
                <button
                  key={jyhhSub.id}
                  type="button"
                  onClick={() => jyhhSetSelectedSubId(jyhhSub.id)}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-center gap-3 shrink-0 ${
                    jyhhSelected
                      ? 'bg-primary-muted border-primary'
                      : 'bg-surface-panel border-outline hover:border-primary/60'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="font-label text-[12px] font-semibold text-on-surface whitespace-nowrap">
                      {jyhhSub.studentName}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                      {jyhhSub.instrument} · {jyhhSub.duration}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-[10px] font-semibold whitespace-nowrap ${
                      jyhhSub.status === 'Pendiente'
                        ? 'bg-warning text-on-warning'
                        : 'bg-success text-on-success'
                    }`}
                  >
                    {jyhhSub.status === 'Pendiente' ? 'Por calificar' : `${jyhhScore.toFixed(1)}/20`}
                  </span>
                </button>
              );
            })}
          </div>

          {jyhhActiveSub && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              
              <div className="lg:col-span-7 flex flex-col gap-4">
                <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <JyhhMediaImage
                      src={jyhhActiveStudent?.image ?? JYHH_ASSETS.studentLuciaAvatar}
                      alt={jyhhActiveSub.studentName}
                      variant="avatar"
                      fallbackLabel={jyhhActiveSub.studentName}
                      className="w-14 h-14 rounded-full object-cover border border-outline shrink-0"
                    />
                    <div className="flex flex-col gap-0.5">
                      <h2 className="font-headline text-[18px] font-bold text-on-surface">
                        {jyhhActiveSub.studentName}
                      </h2>
                      <span className="font-body text-[13px] text-on-surface-muted">
                        Curso: {jyhhActiveStudent?.course ?? 'Zampoña básica'} · Instrumento:{' '}
                        {jyhhActiveSub.instrument}
                      </span>
                      <span className="font-mono text-[12px] text-primary tabular-nums">
                        Entregado: {jyhhActiveSub.submittedAt}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full font-label text-[11px] font-semibold shrink-0 ${
                      jyhhActiveSub.status === 'Pendiente'
                        ? 'bg-warning text-on-warning'
                        : 'bg-success text-on-success'
                    }`}
                  >
                    {jyhhActiveSub.status === 'Pendiente' ? 'Por calificar' : 'Calificada'}
                  </span>
                </section>

                
                <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-[15px] font-semibold text-on-surface">
                      Grabación enviada: {jyhhActiveSub.assessmentTitle}
                    </span>
                    <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                      {jyhhFormatSec(jyhhPlayProgress)} / {jyhhActiveSub.duration}
                    </span>
                  </div>

                  
                  <div className="bg-surface-subtle border border-outline rounded-md p-4 flex items-center justify-center gap-1.5 h-24">
                    {jyhhWaveformHeights.map((jyhhH, jyhhIdx) => (
                      <span
                        key={jyhhIdx}
                        style={{ height: `${jyhhH}px` }}
                        className={`w-1.5 rounded-full transition-colors ${
                          jyhhIdx < jyhhActiveBarsCount ? 'bg-primary' : 'bg-outline'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label={jyhhIsPlayingAudio ? 'Pausar grabación' : 'Reproducir grabación'}
                        onClick={jyhhHandleTogglePlay}
                        className="w-11 h-11 rounded-full bg-primary text-on-primary hover:bg-primary-hover flex items-center justify-center"
                      >
                        {jyhhIsPlayingAudio ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5 ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Retroceder 5 segundos"
                        onClick={() => jyhhSetPlayProgress((jyhhP) => Math.max(0, jyhhP - 5))}
                        className="w-9 h-9 rounded bg-surface-subtle border border-outline text-on-surface hover:border-primary flex items-center justify-center"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <div className="flex items-center gap-1 bg-surface-subtle border border-outline rounded p-1">
                        {(['0.75x', '1.0x'] as const).map((jyhhSpd) => (
                          <button
                            key={jyhhSpd}
                            type="button"
                            onClick={() => jyhhSetPlaybackSpeed(jyhhSpd)}
                            className={`px-2 py-1 rounded-sm font-mono text-[12px] ${
                              jyhhPlaybackSpeed === jyhhSpd
                                ? 'bg-primary text-on-primary font-semibold'
                                : 'text-on-surface-muted hover:text-on-surface'
                            }`}
                          >
                            {jyhhSpd}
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
                        value={jyhhVolumePct}
                        onChange={(jyhhE) => jyhhSetVolumePct(Number(jyhhE.target.value))}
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
                    Ejecutar los primeros 16 compases del {jyhhActiveSub.assessmentTitle} a 72 BPM en
                    compás de 2/4, cuidando la respiración diafragmática y el diálogo rítmico entre
                    las hileras Ira y Arca.
                  </p>
                </section>
              </div>

              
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
                      val: jyhhAfinacion,
                      set: jyhhSetAfinacion,
                    },
                    {
                      label: 'Pulso y compás 2/4',
                      sub: 'Estabilidad a 72 BPM',
                      val: jyhhRitmo,
                      set: jyhhSetRitmo,
                    },
                    {
                      label: 'Diálogo Ira y Arca',
                      sub: 'Alternancia limpia de notas',
                      val: jyhhTecnica,
                      set: jyhhSetTecnica,
                    },
                    {
                      label: 'Fraseo tradicional',
                      sub: 'Expresión y cierre de frase',
                      val: jyhhExpresion,
                      set: jyhhSetExpresion,
                    },
                  ].map((jyhhItem) => (
                    <div
                      key={jyhhItem.label}
                      className="p-3 rounded bg-surface-subtle border border-outline flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col">
                          <span className="font-label text-[13px] font-semibold text-on-surface">
                            {jyhhItem.label}
                          </span>
                          <span className="font-body text-[12px] text-on-surface-muted">
                            {jyhhItem.sub}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            aria-label={`Puntaje ${jyhhItem.label}`}
                            value={jyhhItem.val}
                            min={0}
                            max={5}
                            step={0.5}
                            onChange={(jyhhE) =>
                              jyhhItem.set(Math.min(5, Math.max(0, Number(jyhhE.target.value) || 0)))
                            }
                            className="w-14 bg-surface border border-outline rounded px-2 py-1 text-center font-mono text-[12px] text-on-surface tabular-nums focus:border-primary focus:outline-none"
                          />
                          <span className="font-mono text-[12px] text-on-surface-muted">/ 5</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        aria-label={`Deslizador ${jyhhItem.label}`}
                        min={0}
                        max={5}
                        step={0.5}
                        value={jyhhItem.val}
                        onChange={(jyhhE) => jyhhItem.set(Number(jyhhE.target.value))}
                        className="w-full accent-[#F5C518]"
                      />
                    </div>
                  ))}
                </div>

                
                <div className="flex items-center justify-between p-3.5 rounded bg-primary-muted border border-primary">
                  <span className="font-headline text-[15px] font-semibold text-on-surface">
                    Calificación final
                  </span>
                  <span className="font-display text-[22px] font-bold text-primary tabular-nums">
                    {jyhhTotalRubric % 1 === 0 ? jyhhTotalRubric : jyhhTotalRubric.toFixed(1)} / 20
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
                    value={jyhhFeedback}
                    onChange={(jyhhE) => jyhhSetFeedback(jyhhE.target.value)}
                    className="w-full bg-surface border border-outline rounded p-3 text-[13px] text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() =>
                    jyhhGradeSubmission(
                      jyhhActiveSub.id,
                      { afinacion: jyhhAfinacion, ritmo: jyhhRitmo, tecnica: jyhhTecnica, expresion: jyhhExpresion },
                      jyhhFeedback.trim() || 'Buen desempeño general en la interpretación.'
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

      
      {jyhhAssessmentTab === 'resultados' && (
        <div className="flex flex-col gap-5">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            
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
                {jyhhCoursePerformance.map((jyhhItem) => {
                  const jyhhPct = Math.round((jyhhItem.avg / 20) * 100);
                  return (
                    <div key={jyhhItem.course} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="font-body text-[13px] text-on-surface">{jyhhItem.course}</span>
                        <span className={`font-mono text-[12px] tabular-nums ${jyhhItem.textColor}`}>
                          {jyhhItem.avg.toFixed(1)} / 20
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-surface-subtle overflow-hidden">
                        <div className={`h-full ${jyhhItem.barColor} rounded-full`} style={{ width: `${jyhhPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            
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
                ].map((jyhhPt, jyhhIdx) => (
                  <g key={jyhhPt.label}>
                    <circle cx={jyhhPt.x} cy={jyhhPt.y} r="5" fill="#F5C518" />
                    <text
                      x={jyhhPt.x}
                      y={jyhhPt.y - 11}
                      textAnchor="middle"
                      fill={jyhhIdx === 4 ? '#F5C518' : '#AAAAAA'}
                      fontSize="10"
                    >
                      {jyhhPt.val}
                    </text>
                    <text
                      x={jyhhPt.x}
                      y="140"
                      textAnchor="middle"
                      fill={jyhhIdx === 4 ? '#F5C518' : '#AAAAAA'}
                      fontSize="11"
                      fontWeight={jyhhIdx === 4 ? '600' : '400'}
                    >
                      {jyhhPt.label}
                    </text>
                  </g>
                ))}
              </svg>
            </section>
          </div>

          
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
                  {jyhhStudentGradesRows.map((jyhhRow) => (
                    <tr key={jyhhRow.id} className="hover:bg-surface-elevated">
                      <td className="py-3 px-5 font-label text-[13px] font-semibold text-on-surface">
                        {jyhhRow.name}
                      </td>
                      <td className="py-3 px-4 font-body text-[13px] text-on-surface-muted">
                        {jyhhRow.lastEval}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-[12px] tabular-nums font-semibold ${
                          jyhhRow.avg >= 18
                            ? 'text-success'
                            : jyhhRow.avg >= 16
                            ? 'text-primary'
                            : 'text-on-surface'
                        }`}
                      >
                        {jyhhRow.avg.toFixed(1)} / 20
                      </td>
                      <td className="py-3 px-5 font-body text-[13px] text-on-surface-muted">
                        {jyhhRow.note}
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
