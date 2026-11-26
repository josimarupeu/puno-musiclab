import React, { useMemo, useState } from 'react';
import {
  Plus,
  UserPlus,
  Music,
  Library,
  Users,
  Piano,
  ClipboardList,
  Clock,
  History,
  Mic,
  Package,
  CheckCircle2,
  ArrowRight,
  Waves,
  ListMusic,
  Wind,
  Disc,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';

const JYHH_SIX_MONTHS_DATA = [
  { label: 'Jun', pct: 62, x: 80, y: 69, h: 103 },
  { label: 'Jul', pct: 66, x: 174, y: 63, h: 109 },
  { label: 'Ago', pct: 70, x: 268, y: 57, h: 115 },
  { label: 'Sep', pct: 76, x: 362, y: 49, h: 123 },
  { label: 'Oct', pct: 81, x: 456, y: 44, h: 128 },
  { label: 'Nov', pct: 89, x: 550, y: 37, h: 135 },
];

const JYHH_CYCLE_DATA = [
  { label: 'Sem 1', pct: 58, x: 80, y: 76, h: 96 },
  { label: 'Sem 2', pct: 65, x: 174, y: 64, h: 108 },
  { label: 'Sem 3', pct: 73, x: 268, y: 53, h: 119 },
  { label: 'Sem 4', pct: 79, x: 362, y: 46, h: 126 },
  { label: 'Sem 5', pct: 85, x: 456, y: 40, h: 132 },
  { label: 'Sem 6', pct: 92, x: 550, y: 31, h: 141 },
];

export const JyhhDashboardView: React.FC = () => {
  const {
    courses: jyhhCourses,
    students: jyhhStudents,
    instruments: jyhhInstruments,
    assessments: jyhhAssessments,
    activities: jyhhActivities,
    setRoute: jyhhSetRoute,
    setClassroomTab: jyhhSetClassroomTab,
    openCourseEditor: jyhhOpenCourseEditor,
    openInstrumentDetail: jyhhOpenInstrumentDetail,
  } = jyhhUseMusicLab();

  const [jyhhChartRange, jyhhSetChartRange] = useState<'6m' | 'cycle'>('6m');
  const [jyhhHoveredIdx, jyhhSetHoveredIdx] = useState<number | null>(5);

  const jyhhChartData = jyhhChartRange === '6m' ? JYHH_SIX_MONTHS_DATA : JYHH_CYCLE_DATA;

  const jyhhActiveCoursesCount = useMemo(
    () => jyhhCourses.filter((jyhhC) => jyhhC.status === 'Activo').length,
    [jyhhCourses]
  );
  const jyhhAvailableInstrumentsTotal = useMemo(
    () => jyhhInstruments.filter((jyhhI) => !jyhhI.archived).reduce((jyhhSum, jyhhI) => jyhhSum + jyhhI.availableCount, 0),
    [jyhhInstruments]
  );
  const jyhhPendingAssessmentsTotal = useMemo(
    () => jyhhAssessments.reduce((jyhhSum, jyhhA) => jyhhSum + jyhhA.pendingCount, 0),
    [jyhhAssessments]
  );

  const jyhhTraditionalQuickList = [
    { id: 'inst-1', name: 'Zampoña / Siku', count: 18, icon: Waves },
    { id: 'inst-5', name: 'Charango', count: 14, icon: ListMusic },
    { id: 'inst-4', name: 'Quena', count: 12, icon: Wind },
    { id: 'inst-6', name: 'Bombo Andino', count: 8, icon: Disc },
  ];

  const jyhhActivePoint = jyhhHoveredIdx !== null ? jyhhChartData[jyhhHoveredIdx] : jyhhChartData[jyhhChartData.length - 1];
  const jyhhPolylinePoints = jyhhChartData.map((jyhhD) => `${jyhhD.x + 20},${jyhhD.y}`).join(' ');
  const jyhhAreaPoints = `${jyhhPolylinePoints} ${jyhhChartData[jyhhChartData.length - 1].x + 20},172 ${
    jyhhChartData[0].x + 20
  },172`;

  return (
    <div className="flex flex-col gap-5">
      
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Bienvenido a Puno MusicLab
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Martes, 24 de noviembre · 3 sesiones de enseñanza programadas para hoy
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => jyhhOpenCourseEditor()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Crear curso</span>
          </button>

          <button
            type="button"
            onClick={() => jyhhSetRoute('students')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Registrar estudiante</span>
          </button>

          <button
            type="button"
            onClick={() => jyhhSetRoute('instruments')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Music className="w-4 h-4" />
            <span>Agregar instrumento</span>
          </button>
        </div>
      </section>

      
      <section aria-label="Estadísticas principales" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
        <article className="h-full bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between">
            <span className="font-body text-[13px] text-on-surface-muted">Cursos activos</span>
            <div className="w-8 h-8 rounded bg-primary-muted text-on-primary-muted flex items-center justify-center">
              <Library className="w-4 h-4" />
            </div>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-[28px] leading-[34px] font-bold text-on-surface tabular-nums">
              {jyhhActiveCoursesCount + 10}
            </span>
            <span className="font-label text-[11px] font-semibold text-success">+2 este ciclo</span>
          </div>
        </article>

        <article className="h-full bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between">
            <span className="font-body text-[13px] text-on-surface-muted">Estudiantes</span>
            <div className="w-8 h-8 rounded bg-primary-muted text-on-primary-muted flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-[28px] leading-[34px] font-bold text-on-surface tabular-nums">
              {137 + jyhhStudents.length}
            </span>
            <span className="font-label text-[11px] font-semibold text-success">94% asistencia</span>
          </div>
        </article>

        <article className="h-full bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between">
            <span className="font-body text-[13px] text-on-surface-muted">Instrumentos</span>
            <div className="w-8 h-8 rounded bg-primary-muted text-on-primary-muted flex items-center justify-center">
              <Piano className="w-4 h-4" />
            </div>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-[28px] leading-[34px] font-bold text-on-surface tabular-nums">
              {jyhhInstruments.filter((jyhhI) => !jyhhI.archived).length}
            </span>
            <span className="font-label text-[11px] font-semibold text-on-surface-muted">
              {jyhhAvailableInstrumentsTotal} unidades disponibles
            </span>
          </div>
        </article>

        <article className="h-full bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between">
            <span className="font-body text-[13px] text-on-surface-muted">Evaluaciones pendientes</span>
            <div className="w-8 h-8 rounded bg-primary-muted text-on-primary-muted flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </div>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-[28px] leading-[34px] font-bold text-primary tabular-nums">
              {jyhhPendingAssessmentsTotal}
            </span>
            <button
              type="button"
              onClick={() => jyhhSetRoute('assessments')}
              className="font-label text-[11px] font-semibold text-warning hover:underline"
            >
              5 para hoy
            </button>
          </div>
        </article>
      </section>

      
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        <div className="lg:col-span-7 flex flex-col gap-5">
          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col justify-between gap-4">
            <header className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-[18px] font-bold text-on-surface">
                  Progreso de estudiantes
                </h3>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary inline-block" aria-hidden="true" />
                    <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                      Práctica instrumental
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full border-2 border-primary-hover inline-block" aria-hidden="true" />
                    <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                      Tendencia general
                    </span>
                  </span>
                </div>
              </div>
              <div className="inline-flex items-center bg-surface border border-outline rounded p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => jyhhSetChartRange('6m')}
                  className={`font-label text-[11px] font-semibold px-2.5 py-1 rounded-sm transition-colors whitespace-nowrap ${
                    jyhhChartRange === '6m'
                      ? 'bg-surface-elevated text-primary'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  Últimos 6 meses
                </button>
                <button
                  type="button"
                  onClick={() => jyhhSetChartRange('cycle')}
                  className={`font-label text-[11px] font-semibold px-2.5 py-1 rounded-sm transition-colors whitespace-nowrap ${
                    jyhhChartRange === 'cycle'
                      ? 'bg-surface-elevated text-primary'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  Ciclo actual
                </button>
              </div>
            </header>

            <div className="w-full py-1">
              <svg
                viewBox="0 0 640 205"
                className="w-full h-auto"
                role="img"
                aria-label="Gráfico de progreso mensual de estudiantes"
              >
                <defs>
                  <linearGradient id="punoAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F5C518" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#F5C518" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                <line x1="48" y1="20" x2="620" y2="20" stroke="#2A2A2A" strokeWidth="1" />
                <line x1="48" y1="58" x2="620" y2="58" stroke="#2A2A2A" strokeWidth="1" />
                <line x1="48" y1="96" x2="620" y2="96" stroke="#2A2A2A" strokeWidth="1" />
                <line x1="48" y1="134" x2="620" y2="134" stroke="#2A2A2A" strokeWidth="1" />
                <line x1="48" y1="172" x2="620" y2="172" stroke="#333333" strokeWidth="1" />

                <text x="36" y="24" textAnchor="end" fill="#AAAAAA" fontFamily="Source Code Pro, monospace" fontSize="11">100%</text>
                <text x="36" y="62" textAnchor="end" fill="#AAAAAA" fontFamily="Source Code Pro, monospace" fontSize="11">75%</text>
                <text x="36" y="100" textAnchor="end" fill="#AAAAAA" fontFamily="Source Code Pro, monospace" fontSize="11">50%</text>
                <text x="36" y="138" textAnchor="end" fill="#AAAAAA" fontFamily="Source Code Pro, monospace" fontSize="11">25%</text>
                <text x="36" y="176" textAnchor="end" fill="#AAAAAA" fontFamily="Source Code Pro, monospace" fontSize="11">0%</text>

                <polygon points={jyhhAreaPoints} fill="url(#punoAreaGrad)" />

                {jyhhChartData.map((jyhhD, jyhhIdx) => {
                  const jyhhIsActive = (jyhhHoveredIdx ?? jyhhChartData.length - 1) === jyhhIdx;
                  return (
                    <g
                      key={jyhhD.label}
                      onMouseEnter={() => jyhhSetHoveredIdx(jyhhIdx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={jyhhD.x}
                        y={jyhhD.y}
                        width="40"
                        height={jyhhD.h}
                        rx="4"
                        fill={jyhhIsActive ? '#F5C518' : jyhhIdx >= 3 ? '#3D2F00' : '#333333'}
                        stroke={jyhhIdx >= 3 && !jyhhIsActive ? '#F5C518' : 'none'}
                        strokeWidth="1"
                      />
                      <text
                        x={jyhhD.x + 20}
                        y="194"
                        textAnchor="middle"
                        fill={jyhhIsActive ? '#F5C518' : '#AAAAAA'}
                        fontFamily="Instrument Sans, sans-serif"
                        fontSize="12"
                        fontWeight={jyhhIsActive ? '600' : '400'}
                      >
                        {jyhhD.label}
                      </text>
                    </g>
                  );
                })}

                <polyline
                  points={jyhhPolylinePoints}
                  fill="none"
                  stroke="#FFE08B"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {jyhhChartData.map((jyhhD, jyhhIdx) => {
                  const jyhhIsActive = (jyhhHoveredIdx ?? jyhhChartData.length - 1) === jyhhIdx;
                  return (
                    <circle
                      key={`pt-${jyhhD.label}`}
                      cx={jyhhD.x + 20}
                      cy={jyhhD.y}
                      r={jyhhIsActive ? 4.5 : 3.5}
                      fill={jyhhIsActive ? '#FFFFFF' : '#151515'}
                      stroke={jyhhIsActive ? '#F5C518' : '#FFE08B'}
                      strokeWidth={jyhhIsActive ? 2.5 : 2}
                    />
                  );
                })}

                <rect
                  x={jyhhActivePoint.x - 8}
                  y={Math.max(4, jyhhActivePoint.y - 27)}
                  width="56"
                  height="20"
                  rx="4"
                  fill="#2A2A2A"
                  stroke="#F5C518"
                  strokeWidth="1"
                />
                <text
                  x={jyhhActivePoint.x + 20}
                  y={Math.max(18, jyhhActivePoint.y - 13)}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontFamily="Source Code Pro, monospace"
                  fontSize="11"
                  fontWeight="600"
                >
                  {jyhhActivePoint.pct}%
                </text>
              </svg>
            </div>

            <footer className="grid grid-cols-3 gap-4 pt-3 border-t border-outline-subtle">
              <div className="flex flex-col">
                <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Promedio general
                </span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  {jyhhChartRange === '6m' ? '89.0%' : '92.0%'}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Lecciones completadas
                </span>
                <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                  1,420
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                  Tasa de aprobación
                </span>
                <span className="font-headline text-[18px] font-bold text-success tabular-nums">
                  92.4%
                </span>
              </div>
            </footer>
          </article>

          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <header className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Music className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[15px] font-bold text-on-surface">
                  Instrumentos tradicionales de Puno
                </h3>
              </div>
              <button
                type="button"
                onClick={() => jyhhSetRoute('instruments')}
                className="font-label text-[11px] font-semibold text-primary hover:text-primary-hover whitespace-nowrap"
              >
                Abrir catálogo
              </button>
            </header>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-stretch">
              {jyhhTraditionalQuickList.map((jyhhItem) => {
                const JyhhIcon = jyhhItem.icon;
                return (
                  <button
                    key={jyhhItem.id}
                    type="button"
                    onClick={() => jyhhOpenInstrumentDetail(jyhhItem.id)}
                    className="h-full text-left p-3 rounded bg-surface border border-outline-subtle hover:border-primary hover:bg-surface-elevated transition-colors flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between w-full">
                      <JyhhIcon className="w-[18px] h-[18px] text-primary" />
                      <ArrowRight className="w-3.5 h-3.5 text-on-surface-muted" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label text-[13px] font-semibold text-on-surface">
                        {jyhhItem.name}
                      </span>
                      <span className="font-label text-[11px] text-on-surface-muted">
                        {jyhhItem.count} en aula
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </article>
        </div>

        
        <div className="lg:col-span-5 flex flex-col gap-5">
          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[18px] font-bold text-on-surface">
                  Próximas clases
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  jyhhSetClassroomTab('principal');
                  jyhhSetRoute('classroom');
                }}
                className="font-label text-[11px] font-semibold text-primary hover:text-primary-hover whitespace-nowrap"
              >
                Ver horario
              </button>
            </header>

            <div className="flex flex-col divide-y divide-outline-subtle border border-outline-subtle rounded bg-surface">
              <button
                type="button"
                onClick={() => {
                  jyhhSetClassroomTab('principal');
                  jyhhSetRoute('classroom');
                }}
                className="p-3 flex items-center justify-between gap-3 text-left hover:bg-surface-elevated transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 py-1 rounded-sm bg-primary-muted text-center shrink-0">
                    <span className="font-mono text-[12px] font-medium text-primary tabular-nums">
                      15:00
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      Zampoña y Sikus II
                    </span>
                    <span className="font-body text-[13px] text-on-surface-muted">
                      Aula 102 · 18 alumnos
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-primary text-on-primary font-label text-[11px] font-semibold shrink-0">
                  En vivo
                </span>
              </button>

              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 py-1 rounded-sm bg-surface-elevated text-center shrink-0">
                    <span className="font-mono text-[12px] font-medium text-on-surface tabular-nums">
                      16:30
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      Armonía y Composición
                    </span>
                    <span className="font-body text-[13px] text-on-surface-muted">
                      Laboratorio MIDI · 12 alumnos
                    </span>
                  </div>
                </div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted shrink-0 whitespace-nowrap">
                  En 25 min
                </span>
              </div>

              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 py-1 rounded-sm bg-surface-elevated text-center shrink-0">
                    <span className="font-mono text-[12px] font-medium text-on-surface tabular-nums">
                      18:00
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-[13px] font-semibold text-on-surface">
                      Ensamble de Charango
                    </span>
                    <span className="font-body text-[13px] text-on-surface-muted">
                      Auditorio Puno · 24 alumnos
                    </span>
                  </div>
                </div>
                <span className="font-label text-[11px] font-semibold text-on-surface-muted shrink-0 whitespace-nowrap">
                  Programada
                </span>
              </div>
            </div>
          </article>

          
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3 flex-1">
            <header className="flex items-center justify-between pb-1">
              <div className="flex items-center gap-2">
                <History className="w-[18px] h-[18px] text-primary" />
                <h3 className="font-headline text-[18px] font-bold text-on-surface">
                  Actividad reciente
                </h3>
              </div>
              <span className="font-label text-[11px] font-semibold text-on-surface-muted">
                Hoy
              </span>
            </header>

            <ul className="divide-y divide-outline-subtle">
              {jyhhActivities.slice(0, 4).map((jyhhAct) => (
                <li key={jyhhAct.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {jyhhAct.icon === 'mic' ? (
                      <Mic className="w-[18px] h-[18px] text-primary shrink-0" />
                    ) : jyhhAct.icon === 'inventory' ? (
                      <Package className="w-[18px] h-[18px] text-on-surface-muted shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-[18px] h-[18px] text-success shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-[13px] text-on-surface truncate">
                        {jyhhAct.title}
                      </span>
                      <span className="font-label text-[11px] text-on-surface-muted truncate">
                        {jyhhAct.subtitle}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-on-surface-muted shrink-0">
                    {jyhhAct.timeAgo}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>
    </div>
  );
};
