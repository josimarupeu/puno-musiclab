import React, { useEffect, useMemo, useRef, useState } from 'react';
import { creditoJYHH } from '../shared/JyhhAutor';
import {
  LayoutDashboard,
  Piano,
  Library,
  BookOpen,
  AudioLines,
  Globe,
  Users,
  ClipboardCheck,
  Sparkles,
  FolderOpen,
  WifiOff,
  Shield,
  Settings,
  Search,
  Bell,
  ChevronDown,
  Minus,
  Square,
  X,
  Check,
  KeyRound,
  LogOut,
} from 'lucide-react';
import { jyhhUseSession } from '../core/auth/JyhhSession';
import { jyhhRouteAllowed } from '../core/auth/JyhhRoutes';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JYHH_ASSETS } from '../data/JyhhSeedData';
import { JyhhAppRoute } from '../types/JyhhMusiclab';
import { JyhhMediaImage } from './JyhhMediaImage';
import { JYHH_ROUTE_META } from '../core/features/JyhhModuleRegistry';
import { jyhhDesktopBridge } from '../core/platform/JyhhDesktopBridge';

interface JyhhDesktopShellProps {
  children: React.ReactNode;
}

export const JyhhDesktopShell: React.FC<JyhhDesktopShellProps> = ({ children: jyhhChildren }) => {
  const {
    route: jyhhRoute,
    setRoute: jyhhSetRoute,
    classroomTab: jyhhClassroomTab,
    assessmentTab: jyhhAssessmentTab,
    assessments: jyhhAssessments,
    courses: jyhhCourses,
    students: jyhhStudents,
    instruments: jyhhInstruments,
    lessons: jyhhLessons,
    notifications: jyhhNotifications,
    markAllNotificationsRead: jyhhMarkAllNotificationsRead,
    activeRole: jyhhActiveRole,
    setActiveRole: jyhhSetActiveRole,
    openCourseDetail: jyhhOpenCourseDetail,
    openInstrumentDetail: jyhhOpenInstrumentDetail,
    openStudentDetail: jyhhOpenStudentDetail,
    openLessonEditor: jyhhOpenLessonEditor,
    toastMessage: jyhhToastMessage,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();
  const jyhhSession = jyhhUseSession();
  const jyhhSessionUser = jyhhSession.user;
  const jyhhCan = jyhhSession.can;

  const [jyhhSearchQuery, jyhhSetSearchQuery] = useState('');
  const [jyhhSearchFocused, jyhhSetSearchFocused] = useState(false);
  const [jyhhNotifOpen, jyhhSetNotifOpen] = useState(false);
  const [jyhhRoleMenuOpen, jyhhSetRoleMenuOpen] = useState(false);
  const [jyhhSidebarCompact, jyhhSetSidebarCompact] = useState(false);
  const jyhhSearchInputRef = useRef<HTMLInputElement>(null);

  const jyhhPendingAssessmentsCount = useMemo(
    () => jyhhAssessments.reduce((jyhhSum, jyhhA) => jyhhSum + jyhhA.pendingCount, 0),
    [jyhhAssessments]
  );

  const jyhhUnreadNotifCount = useMemo(
    () => jyhhNotifications.filter((jyhhN) => jyhhN.unread).length,
    [jyhhNotifications]
  );

  useEffect(() => {
    const jyhhHandleKeyDown = (jyhhE: KeyboardEvent) => {
      if ((jyhhE.ctrlKey || jyhhE.metaKey) && jyhhE.key.toLowerCase() === 'k') {
        jyhhE.preventDefault();
        jyhhSearchInputRef.current?.focus();
      }
      if (jyhhE.key === 'Escape') {
        jyhhSetSearchFocused(false);
        jyhhSetNotifOpen(false);
        jyhhSetRoleMenuOpen(false);
      }
    };
    window.addEventListener('keydown', jyhhHandleKeyDown);
    return () => window.removeEventListener('keydown', jyhhHandleKeyDown);
  }, []);

  const jyhhSearchResults = useMemo(() => {
    const jyhhQ = jyhhSearchQuery.trim().toLowerCase();
    if (!jyhhQ) return [];
    const jyhhResults: Array<{ id: string; label: string; meta: string; onSelect: () => void }> = [];

    jyhhCourses.forEach((jyhhC) => {
      if (jyhhC.title.toLowerCase().includes(jyhhQ) || jyhhC.teacher.toLowerCase().includes(jyhhQ)) {
        jyhhResults.push({
          id: `c-${jyhhC.id}`,
          label: jyhhC.title,
          meta: `Curso · ${jyhhC.instrument}`,
          onSelect: () => jyhhOpenCourseDetail(jyhhC.id),
        });
      }
    });

    jyhhStudents.forEach((jyhhS) => {
      if (jyhhS.name.toLowerCase().includes(jyhhQ) || jyhhS.code.toLowerCase().includes(jyhhQ)) {
        jyhhResults.push({
          id: `s-${jyhhS.id}`,
          label: jyhhS.name,
          meta: `Estudiante · ${jyhhS.code}`,
          onSelect: () => jyhhOpenStudentDetail(jyhhS.id),
        });
      }
    });

    jyhhInstruments.forEach((jyhhInst) => {
      if (jyhhInst.name.toLowerCase().includes(jyhhQ) || jyhhInst.family.toLowerCase().includes(jyhhQ)) {
        jyhhResults.push({
          id: `i-${jyhhInst.id}`,
          label: jyhhInst.name,
          meta: `Instrumento · ${jyhhInst.family}`,
          onSelect: () => jyhhOpenInstrumentDetail(jyhhInst.id),
        });
      }
    });

    jyhhLessons.forEach((jyhhL) => {
      if (jyhhL.title.toLowerCase().includes(jyhhQ)) {
        jyhhResults.push({
          id: `l-${jyhhL.id}`,
          label: jyhhL.title,
          meta: 'Lección',
          onSelect: () => jyhhOpenLessonEditor(jyhhL.id),
        });
      }
    });

    return jyhhResults.slice(0, 8);
  }, [jyhhSearchQuery, jyhhCourses, jyhhStudents, jyhhInstruments, jyhhLessons, jyhhOpenCourseDetail, jyhhOpenStudentDetail, jyhhOpenInstrumentDetail, jyhhOpenLessonEditor]);

  const jyhhToggleFullscreen = async () => {
    const jyhhHandledByElectron = await jyhhDesktopBridge.toggleMaximizeWindow();
    if (jyhhHandledByElectron) return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        jyhhShowToast('Modo pantalla completa disponible en ventana independiente.');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const jyhhIsNavActive = (jyhhTarget: JyhhAppRoute): boolean => {
    if (jyhhTarget === 'instruments') return jyhhRoute === 'instruments' || jyhhRoute === 'instrument-detail';
    if (jyhhTarget === 'courses')
      return jyhhRoute === 'courses' || jyhhRoute === 'course-detail' || jyhhRoute === 'course-editor';
    if (jyhhTarget === 'students') return jyhhRoute === 'students' || jyhhRoute === 'student-detail';
    return jyhhRoute === jyhhTarget;
  };

  const jyhhMeta = useMemo(() => {
    const jyhhBase = JYHH_ROUTE_META[jyhhRoute];
    if (jyhhRoute === 'classroom') {
      const jyhhSubMap: Record<typeof jyhhClassroomTab, string> = {
        principal: 'Espacio de práctica',
        reproductor: 'Reproductor musical',
        metronomo: 'Metrónomo musical',
        partituras: 'Visualizador de partituras',
        grabacion: 'Grabación de prácticas',
        ejercicios: 'Ejercicios musicales',
      };
      return { section: jyhhBase.section, sub: jyhhSubMap[jyhhClassroomTab] };
    }
    if (jyhhRoute === 'assessments') {
      const jyhhSubMap: Record<typeof jyhhAssessmentTab, string> = {
        panel: 'Panel general',
        crear: 'Crear evaluación',
        revision: 'Revisión de prácticas',
        resultados: 'Resultados y progreso',
      };
      return { section: jyhhBase.section, sub: jyhhSubMap[jyhhAssessmentTab] };
    }
    return jyhhBase;
  }, [jyhhRoute, jyhhClassroomTab, jyhhAssessmentTab]);

  const jyhhPrimaryNav: Array<{
    route: JyhhAppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { route: 'dashboard', label: 'Panel principal', icon: LayoutDashboard },
    { route: 'instruments', label: 'Instrumentos', icon: Piano },
    { route: 'courses', label: 'Cursos', icon: Library },
    { route: 'lessons', label: 'Lecciones', icon: BookOpen },
    { route: 'classroom', label: 'Aula de Música', icon: AudioLines },
    { route: 'culture', label: 'Cultura Musical', icon: Globe },
    { route: 'students', label: 'Estudiantes', icon: Users },
    {
      route: 'assessments',
      label: 'Evaluaciones',
      icon: ClipboardCheck,
      badge: jyhhPendingAssessmentsCount,
    },
    { route: 'ai', label: 'Asistente IA', icon: Sparkles },
    { route: 'media', label: 'Biblioteca Multimedia', icon: FolderOpen },
  ];

  const jyhhSystemNav: Array<{
    route: JyhhAppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { route: 'offline', label: 'Funcionamiento Offline', icon: WifiOff },
    { route: 'admin', label: 'Administración', icon: Shield },
    { route: 'settings', label: 'Configuración', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      { }
      <div className="h-9 bg-surface-subtle border-b border-outline flex items-center justify-between px-3 select-none shrink-0 [-webkit-app-region:drag]">
        <div className="flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="4" fill="#F5C518" />
            <path
              d="M9 16.5V8.5L16 7V15"
              stroke="#151515"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="7.5" cy="16.5" r="2" fill="#151515" />
            <circle cx="14.5" cy="15" r="2" fill="#151515" />
          </svg>
          <span className="font-label text-[11px] font-semibold tracking-wide text-on-surface-muted">
            Puno MusicLab Desktop — v2.4.1 · {creditoJYHH()}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              void jyhhDesktopBridge.minimizeWindow().then((jyhhHandled) => {
                if (!jyhhHandled) jyhhSetSidebarCompact((jyhhV) => !jyhhV);
              });
            }}
            title="Contraer barra lateral o minimizar ventana"
            aria-label="Minimizar barra lateral"
            className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              void jyhhToggleFullscreen();
            }}
            title="Alternar pantalla completa"
            aria-label="Maximizar ventana"
            className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface transition-colors [-webkit-app-region:no-drag]"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              void jyhhDesktopBridge.closeWindow().then((jyhhHandled) => {
                if (!jyhhHandled) {
                  jyhhSetRoute('dashboard');
                  jyhhShowToast('Has vuelto al Panel principal.');
                }
              });
            }}
            title="Volver al Panel principal"
            aria-label="Cerrar vista actual"
            className="w-8 h-7 rounded-sm flex items-center justify-center text-on-surface-muted hover:bg-error hover:text-on-error transition-colors [-webkit-app-region:no-drag]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      { }
      <div className="flex flex-1 min-h-0">
        { }
        <aside
          className={`${
            jyhhSidebarCompact ? 'w-18' : 'w-64'
          } shrink-0 bg-surface-panel border-r border-outline flex flex-col justify-between py-4 px-3 transition-all duration-150`}
        >
          <div className="flex flex-col gap-4">
            { }
            <button
              type="button"
              onClick={() => jyhhSetRoute('dashboard')}
              className="flex items-center gap-3 px-2 py-1 text-left rounded hover:bg-surface-elevated/50 transition-colors"
            >
              <div className="w-9 h-9 rounded-md bg-primary flex items-center justify-center shrink-0">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 14V10M8 17V7M12 19V5M16 16V8M20 13V11"
                    stroke="#151515"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              {!jyhhSidebarCompact && (
                <div className="flex flex-col min-w-0">
                  <span className="font-headline text-[15px] font-bold text-on-surface-panel tracking-tight whitespace-nowrap">
                    PUNO MUSICLAB
                  </span>
                  <span className="font-label text-[11px] font-semibold text-on-surface-muted whitespace-nowrap">
                    Conservatorio Digital
                  </span>
                </div>
              )}
            </button>

            { }
            <nav aria-label="Menú principal">
              <ul className="flex flex-col gap-1">
                {jyhhPrimaryNav.filter((jyhhItem) => jyhhRouteAllowed(jyhhItem.route, jyhhCan)).map((jyhhItem) => {
                  const JyhhIcon = jyhhItem.icon;
                  const jyhhActive = jyhhIsNavActive(jyhhItem.route);
                  return (
                    <li key={jyhhItem.route}>
                      <button
                        type="button"
                        onClick={() => jyhhSetRoute(jyhhItem.route)}
                        title={jyhhSidebarCompact ? jyhhItem.label : undefined}
                        aria-current={jyhhActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded transition-colors duration-100 ${
                          jyhhActive
                            ? 'bg-primary text-on-primary font-semibold'
                            : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <JyhhIcon className="w-[18px] h-[18px] shrink-0" />
                          {!jyhhSidebarCompact && (
                            <span className="font-body text-[13px] whitespace-nowrap truncate">
                              {jyhhItem.label}
                            </span>
                          )}
                        </span>
                        {!jyhhSidebarCompact && typeof jyhhItem.badge === 'number' && jyhhItem.badge > 0 && (
                          <span
                            className={`font-mono text-[12px] px-1.5 py-0.5 rounded-sm tabular-nums ${
                              jyhhActive
                                ? 'bg-surface text-primary'
                                : 'bg-primary-muted text-primary'
                            }`}
                          >
                            {jyhhItem.badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          { }
          <div className="pt-3 border-t border-outline">
            <ul className="flex flex-col gap-1">
              {jyhhSystemNav.filter((jyhhItem) => jyhhRouteAllowed(jyhhItem.route, jyhhCan)).map((jyhhItem) => {
                const JyhhIcon = jyhhItem.icon;
                const jyhhActive = jyhhIsNavActive(jyhhItem.route);
                return (
                  <li key={jyhhItem.route}>
                    <button
                      type="button"
                      onClick={() => jyhhSetRoute(jyhhItem.route)}
                      title={jyhhSidebarCompact ? jyhhItem.label : undefined}
                      aria-current={jyhhActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded transition-colors duration-100 ${
                        jyhhActive
                          ? 'bg-primary text-on-primary font-semibold'
                          : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
                      }`}
                    >
                      <JyhhIcon className="w-[18px] h-[18px] shrink-0" />
                      {!jyhhSidebarCompact && (
                        <span className="font-body text-[13px] whitespace-nowrap truncate">
                          {jyhhItem.label}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        { }
        <div className="flex-1 flex flex-col min-w-0">
          { }
          <header className="h-16 bg-surface-panel border-b border-outline px-6 flex items-center justify-between gap-5 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="font-headline text-[18px] font-bold text-on-surface whitespace-nowrap">
                {jyhhMeta.section}
              </h1>
              <span className="text-outline" aria-hidden="true">
                /
              </span>
              <span className="font-body text-[13px] text-on-surface-muted truncate">
                {jyhhMeta.sub}
              </span>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              { }
              <div className="relative">
                <form
                  onSubmit={(jyhhE) => {
                    jyhhE.preventDefault();
                    if (jyhhSearchResults[0]) {
                      jyhhSearchResults[0].onSelect();
                      jyhhSetSearchQuery('');
                      jyhhSetSearchFocused(false);
                    }
                  }}
                  role="search"
                  className="relative flex items-center w-64 xl:w-80 bg-surface border border-outline rounded focus-within:border-primary transition-colors"
                >
                  <Search className="w-4 h-4 text-on-surface-muted ml-3 pointer-events-none shrink-0" />
                  <input
                    ref={jyhhSearchInputRef}
                    type="search"
                    value={jyhhSearchQuery}
                    onFocus={() => jyhhSetSearchFocused(true)}
                    onBlur={() => window.setTimeout(() => jyhhSetSearchFocused(false), 180)}
                    onChange={(jyhhE) => jyhhSetSearchQuery(jyhhE.target.value)}
                    aria-label="Buscar en Puno MusicLab"
                    placeholder="Buscar cursos, alumnos..."
                    className="w-full bg-transparent border-0 text-[13px] text-on-surface placeholder-on-surface-muted focus:outline-none py-1.5 px-2.5"
                  />
                  <span className="pr-3 font-mono text-[11px] text-on-surface-muted shrink-0">
                    Ctrl+K
                  </span>
                </form>

                {jyhhSearchFocused && jyhhSearchQuery.trim().length > 0 && (
                  <div className="absolute right-0 mt-1.5 w-80 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 overflow-hidden">
                    {jyhhSearchResults.length === 0 ? (
                      <div className="p-3 text-[13px] text-on-surface-muted">
                        Sin resultados para &ldquo;{jyhhSearchQuery}&rdquo;
                      </div>
                    ) : (
                      <ul className="divide-y divide-outline-subtle max-h-72 overflow-y-auto">
                        {jyhhSearchResults.map((jyhhRes) => (
                          <li key={jyhhRes.id}>
                            <button
                              type="button"
                              onMouseDown={() => {
                                jyhhRes.onSelect();
                                jyhhSetSearchQuery('');
                                jyhhSetSearchFocused(false);
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-surface-elevated flex flex-col gap-0.5"
                            >
                              <span className="font-label text-[13px] font-semibold text-on-surface">
                                {jyhhRes.label}
                              </span>
                              <span className="font-body text-[11px] text-primary">{jyhhRes.meta}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              { }
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetNotifOpen((jyhhO) => !jyhhO);
                    jyhhSetRoleMenuOpen(false);
                  }}
                  aria-label={`Notificaciones: ${jyhhUnreadNotifCount} sin leer`}
                  className="inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                >
                  <Bell className="w-[18px] h-[18px]" />
                </button>
                {jyhhUnreadNotifCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-primary text-on-primary font-label text-[11px] font-bold tabular-nums border border-surface-panel"
                  >
                    {jyhhUnreadNotifCount}
                  </span>
                )}

                {jyhhNotifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-outline flex items-center justify-between">
                      <span className="font-headline text-[14px] font-bold text-on-surface">
                        Notificaciones
                      </span>
                      {jyhhCan('notifications.manage') && (
                        <button
                          type="button"
                          onClick={jyhhMarkAllNotificationsRead}
                          className="text-[11px] font-label font-semibold text-primary hover:text-primary-hover"
                        >
                          Marcar leídas
                        </button>
                      )}
                    </div>
                    <ul className="divide-y divide-outline-subtle max-h-72 overflow-y-auto">
                      {jyhhNotifications.map((jyhhN) => (
                        <li key={jyhhN.id}>
                          <button
                            type="button"
                            onClick={() => {
                              jyhhSetRoute(jyhhN.route);
                              jyhhSetNotifOpen(false);
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-surface-elevated flex flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label text-[13px] font-semibold text-on-surface">
                                {jyhhN.title}
                              </span>
                              <span className="font-mono text-[11px] text-on-surface-muted">
                                {jyhhN.timeAgo}
                              </span>
                            </div>
                            <span className="font-body text-[12px] text-on-surface-muted">
                              {jyhhN.detail}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              { }
              <div className="relative pl-4 border-l border-outline" data-visual-change={jyhhSessionUser ? 'etapa3-cuenta-de-sesion' : undefined}>
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetRoleMenuOpen((jyhhO) => !jyhhO);
                    jyhhSetNotifOpen(false);
                  }}
                  className="flex items-center gap-3 text-left rounded py-1 px-1.5 hover:bg-surface-elevated transition-colors"
                >
                  <JyhhMediaImage
                    src={
                      jyhhActiveRole === 'docente' ? JYHH_ASSETS.teacherAvatar : JYHH_ASSETS.studentLuciaAvatar
                    }
                    alt={jyhhSessionUser ? jyhhSessionUser.displayName : jyhhActiveRole === 'docente' ? 'Prof. Carlos Mamani' : 'Lucía Condori'}
                    fallbackTitle={
                      jyhhSessionUser ? jyhhSessionUser.displayName : jyhhActiveRole === 'docente' ? 'Carlos Mamani' : 'Lucía Condori'
                    }
                    variant="avatar"
                    className="w-9 h-9 rounded-full object-cover border border-outline shrink-0"
                  />
                  <div className="flex flex-col">
                    <span className="font-label text-[13px] font-semibold text-on-surface whitespace-nowrap">
                      {jyhhSessionUser ? jyhhSessionUser.displayName : jyhhActiveRole === 'docente' ? 'Prof. Carlos Mamani' : 'Lucía Condori'}
                    </span>
                    <span className="font-label text-[11px] font-semibold text-on-surface-muted whitespace-nowrap">
                      {jyhhSessionUser
                        ? `Rol activo: ${jyhhSessionUser.roleName}`
                        : jyhhActiveRole === 'docente'
                          ? 'Rol activo: Docente'
                          : 'Estudiante · Nivel II'}
                    </span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-on-surface-muted" />
                </button>

                {jyhhRoleMenuOpen && jyhhSessionUser && (
                  <div className="absolute right-0 mt-2 w-64 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 p-1.5">
                    <div className="px-2.5 py-1.5 flex flex-col">
                      <span className="font-label text-[13px] font-semibold text-on-surface">{jyhhSessionUser.displayName}</span>
                      <span className="font-body text-[11px] text-on-surface-muted">
                        {jyhhSessionUser.username} · {jyhhSessionUser.roleName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        jyhhSetRoleMenuOpen(false);
                        jyhhSession.openChangePassword();
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center gap-2 font-label text-[13px] font-semibold text-on-surface"
                    >
                      <KeyRound className="w-4 h-4 text-primary" />
                      Cambiar contraseña
                    </button>
                    {jyhhSessionUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          jyhhSetRoleMenuOpen(false);
                          jyhhSession.openRecoveryCodes();
                        }}
                        className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center gap-2 font-label text-[13px] font-semibold text-on-surface"
                      >
                        <Shield className="w-4 h-4 text-primary" />
                        Códigos de recuperación
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        jyhhSetRoleMenuOpen(false);
                        void jyhhSession.logout();
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center gap-2 font-label text-[13px] font-semibold text-on-surface"
                    >
                      <LogOut className="w-4 h-4 text-primary" />
                      Cerrar sesión / Cambiar de usuario
                    </button>
                  </div>
                )}

                {jyhhRoleMenuOpen && !jyhhSessionUser && (
                  <div className="absolute right-0 mt-2 w-64 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 p-1.5">
                    <div className="px-2.5 py-1.5 text-[11px] font-label font-semibold text-on-surface-muted">
                      Cambiar perfil de vista
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        jyhhSetActiveRole('docente');
                        jyhhSetRoleMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center justify-between"
                    >
                      <div className="flex flex-col">
                        <span className="font-label text-[13px] font-semibold text-on-surface">
                          Prof. Carlos Mamani
                        </span>
                        <span className="font-body text-[11px] text-on-surface-muted">
                          Docente · Gestión y revisión
                        </span>
                      </div>
                      {jyhhActiveRole === 'docente' && <Check className="w-4 h-4 text-primary" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        jyhhSetActiveRole('estudiante');
                        jyhhSetRoleMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center justify-between"
                    >
                      <div className="flex flex-col">
                        <span className="font-label text-[13px] font-semibold text-on-surface">
                          Lucía Condori Quispe
                        </span>
                        <span className="font-body text-[11px] text-on-surface-muted">
                          Estudiante · Aula y práctica
                        </span>
                      </div>
                      {jyhhActiveRole === 'estudiante' && <Check className="w-4 h-4 text-primary" />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          { }
          <main className="flex-1 p-6 flex flex-col gap-5 min-w-0">{jyhhChildren}</main>
        </div>
      </div>

      { }
      {jyhhToastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-surface-elevated border border-primary text-on-surface px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 max-w-md"
        >
          <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
          <span className="font-body text-[13px]">{jyhhToastMessage}</span>
        </div>
      )}
    </div>
  );
};
