// Puno MusicLab · Autor: JYHH · 2026
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { creditoJYHH } from '../shared/autor';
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
import { useSession } from '../core/auth/session';
import { routeAllowed } from '../core/auth/routes';
import { useMusicLab } from '../store/useMusicLabStore';
import { ASSETS } from '../data/seedData';
import { AppRoute } from '../types/musiclab';
import { MediaImage } from './MediaImage';
import { ROUTE_META } from '../core/features/moduleRegistry';
import { desktopBridge } from '../core/platform/desktopBridge';

interface DesktopShellProps {
  children: React.ReactNode;
}

export const DesktopShell: React.FC<DesktopShellProps> = ({ children }) => {
  const {
    route,
    setRoute,
    classroomTab,
    assessmentTab,
    assessments,
    courses,
    students,
    instruments,
    lessons,
    notifications,
    markAllNotificationsRead,
    activeRole,
    setActiveRole,
    openCourseDetail,
    openInstrumentDetail,
    openStudentDetail,
    openLessonEditor,
    toastMessage,
    showToast,
  } = useMusicLab();
  // Etapa 3: cuenta real de la sesión (Electron). En el modo navegador (desarrollo) se conserva el selector anterior.
  const session = useSession();
  const sessionUser = session.user;
  const can = session.can;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const pendingAssessmentsCount = useMemo(
    () => assessments.reduce((sum, a) => sum + a.pendingCount, 0),
    [assessments]
  );

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotifOpen(false);
        setRoleMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ id: string; label: string; meta: string; onSelect: () => void }> = [];

    courses.forEach((c) => {
      if (c.title.toLowerCase().includes(q) || c.teacher.toLowerCase().includes(q)) {
        results.push({
          id: `c-${c.id}`,
          label: c.title,
          meta: `Curso · ${c.instrument}`,
          onSelect: () => openCourseDetail(c.id),
        });
      }
    });

    students.forEach((s) => {
      if (s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)) {
        results.push({
          id: `s-${s.id}`,
          label: s.name,
          meta: `Estudiante · ${s.code}`,
          onSelect: () => openStudentDetail(s.id),
        });
      }
    });

    instruments.forEach((inst) => {
      if (inst.name.toLowerCase().includes(q) || inst.family.toLowerCase().includes(q)) {
        results.push({
          id: `i-${inst.id}`,
          label: inst.name,
          meta: `Instrumento · ${inst.family}`,
          onSelect: () => openInstrumentDetail(inst.id),
        });
      }
    });

    lessons.forEach((l) => {
      if (l.title.toLowerCase().includes(q)) {
        results.push({
          id: `l-${l.id}`,
          label: l.title,
          meta: 'Lección',
          onSelect: () => openLessonEditor(l.id),
        });
      }
    });

    return results.slice(0, 8);
  }, [searchQuery, courses, students, instruments, lessons, openCourseDetail, openStudentDetail, openInstrumentDetail, openLessonEditor]);

  const toggleFullscreen = async () => {
    const handledByElectron = await desktopBridge.toggleMaximizeWindow();
    if (handledByElectron) return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast('Modo pantalla completa disponible en ventana independiente.');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const isNavActive = (target: AppRoute): boolean => {
    if (target === 'instruments') return route === 'instruments' || route === 'instrument-detail';
    if (target === 'courses')
      return route === 'courses' || route === 'course-detail' || route === 'course-editor';
    if (target === 'students') return route === 'students' || route === 'student-detail';
    return route === target;
  };

  const meta = useMemo(() => {
    const base = ROUTE_META[route];
    if (route === 'classroom') {
      const subMap: Record<typeof classroomTab, string> = {
        principal: 'Espacio de práctica',
        reproductor: 'Reproductor musical',
        metronomo: 'Metrónomo musical',
        partituras: 'Visualizador de partituras',
        grabacion: 'Grabación de prácticas',
        ejercicios: 'Ejercicios musicales',
      };
      return { section: base.section, sub: subMap[classroomTab] };
    }
    if (route === 'assessments') {
      const subMap: Record<typeof assessmentTab, string> = {
        panel: 'Panel general',
        crear: 'Crear evaluación',
        revision: 'Revisión de prácticas',
        resultados: 'Resultados y progreso',
      };
      return { section: base.section, sub: subMap[assessmentTab] };
    }
    return base;
  }, [route, classroomTab, assessmentTab]);

  const primaryNav: Array<{
    route: AppRoute;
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
      badge: pendingAssessmentsCount,
    },
    { route: 'ai', label: 'Asistente IA', icon: Sparkles },
    { route: 'media', label: 'Biblioteca Multimedia', icon: FolderOpen },
  ];

  const systemNav: Array<{
    route: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { route: 'offline', label: 'Funcionamiento Offline', icon: WifiOff },
    { route: 'admin', label: 'Administración', icon: Shield },
    { route: 'settings', label: 'Configuración', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Native-style Windows Title Bar */}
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
              void desktopBridge.minimizeWindow().then((handled) => {
                if (!handled) setSidebarCompact((v) => !v);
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
              void toggleFullscreen();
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
              void desktopBridge.closeWindow().then((handled) => {
                if (!handled) {
                  setRoute('dashboard');
                  showToast('Has vuelto al Panel principal.');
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

      {/* Main Desktop Workspace */}
      <div className="flex flex-1 min-h-0">
        {/* Left Sidebar */}
        <aside
          className={`${
            sidebarCompact ? 'w-18' : 'w-64'
          } shrink-0 bg-surface-panel border-r border-outline flex flex-col justify-between py-4 px-3 transition-all duration-150`}
        >
          <div className="flex flex-col gap-4">
            {/* Brand Logo */}
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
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
              {!sidebarCompact && (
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

            {/* Primary Navigation */}
            <nav aria-label="Menú principal">
              <ul className="flex flex-col gap-1">
                {primaryNav.filter((item) => routeAllowed(item.route, can)).map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item.route);
                  return (
                    <li key={item.route}>
                      <button
                        type="button"
                        onClick={() => setRoute(item.route)}
                        title={sidebarCompact ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded transition-colors duration-100 ${
                          active
                            ? 'bg-primary text-on-primary font-semibold'
                            : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon className="w-[18px] h-[18px] shrink-0" />
                          {!sidebarCompact && (
                            <span className="font-body text-[13px] whitespace-nowrap truncate">
                              {item.label}
                            </span>
                          )}
                        </span>
                        {!sidebarCompact && typeof item.badge === 'number' && item.badge > 0 && (
                          <span
                            className={`font-mono text-[12px] px-1.5 py-0.5 rounded-sm tabular-nums ${
                              active
                                ? 'bg-surface text-primary'
                                : 'bg-primary-muted text-primary'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          {/* System Navigation */}
          <div className="pt-3 border-t border-outline">
            <ul className="flex flex-col gap-1">
              {systemNav.filter((item) => routeAllowed(item.route, can)).map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.route);
                return (
                  <li key={item.route}>
                    <button
                      type="button"
                      onClick={() => setRoute(item.route)}
                      title={sidebarCompact ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded transition-colors duration-100 ${
                        active
                          ? 'bg-primary text-on-primary font-semibold'
                          : 'text-on-surface-muted hover:bg-surface-elevated hover:text-on-surface'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      {!sidebarCompact && (
                        <span className="font-body text-[13px] whitespace-nowrap truncate">
                          {item.label}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="h-16 bg-surface-panel border-b border-outline px-6 flex items-center justify-between gap-5 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="font-headline text-[18px] font-bold text-on-surface whitespace-nowrap">
                {meta.section}
              </h1>
              <span className="text-outline" aria-hidden="true">
                /
              </span>
              <span className="font-body text-[13px] text-on-surface-muted truncate">
                {meta.sub}
              </span>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {/* Global Search */}
              <div className="relative">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (searchResults[0]) {
                      searchResults[0].onSelect();
                      setSearchQuery('');
                      setSearchFocused(false);
                    }
                  }}
                  role="search"
                  className="relative flex items-center w-64 xl:w-80 bg-surface border border-outline rounded focus-within:border-primary transition-colors"
                >
                  <Search className="w-4 h-4 text-on-surface-muted ml-3 pointer-events-none shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Buscar en Puno MusicLab"
                    placeholder="Buscar cursos, alumnos..."
                    className="w-full bg-transparent border-0 text-[13px] text-on-surface placeholder-on-surface-muted focus:outline-none py-1.5 px-2.5"
                  />
                  <span className="pr-3 font-mono text-[11px] text-on-surface-muted shrink-0">
                    Ctrl+K
                  </span>
                </form>

                {searchFocused && searchQuery.trim().length > 0 && (
                  <div className="absolute right-0 mt-1.5 w-80 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 overflow-hidden">
                    {searchResults.length === 0 ? (
                      <div className="p-3 text-[13px] text-on-surface-muted">
                        Sin resultados para &ldquo;{searchQuery}&rdquo;
                      </div>
                    ) : (
                      <ul className="divide-y divide-outline-subtle max-h-72 overflow-y-auto">
                        {searchResults.map((res) => (
                          <li key={res.id}>
                            <button
                              type="button"
                              onMouseDown={() => {
                                res.onSelect();
                                setSearchQuery('');
                                setSearchFocused(false);
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-surface-elevated flex flex-col gap-0.5"
                            >
                              <span className="font-label text-[13px] font-semibold text-on-surface">
                                {res.label}
                              </span>
                              <span className="font-body text-[11px] text-primary">{res.meta}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Notifications */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setRoleMenuOpen(false);
                  }}
                  aria-label={`Notificaciones: ${unreadNotifCount} sin leer`}
                  className="inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                >
                  <Bell className="w-[18px] h-[18px]" />
                </button>
                {unreadNotifCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-primary text-on-primary font-label text-[11px] font-bold tabular-nums border border-surface-panel"
                  >
                    {unreadNotifCount}
                  </span>
                )}

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-outline flex items-center justify-between">
                      <span className="font-headline text-[14px] font-bold text-on-surface">
                        Notificaciones
                      </span>
                      {can('notifications.manage') && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="text-[11px] font-label font-semibold text-primary hover:text-primary-hover"
                        >
                          Marcar leídas
                        </button>
                      )}
                    </div>
                    <ul className="divide-y divide-outline-subtle max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setRoute(n.route);
                              setNotifOpen(false);
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-surface-elevated flex flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label text-[13px] font-semibold text-on-surface">
                                {n.title}
                              </span>
                              <span className="font-mono text-[11px] text-on-surface-muted">
                                {n.timeAgo}
                              </span>
                            </div>
                            <span className="font-body text-[12px] text-on-surface-muted">
                              {n.detail}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Active User Profile & Role Switcher */}
              <div className="relative pl-4 border-l border-outline" data-visual-change={sessionUser ? 'etapa3-cuenta-de-sesion' : undefined}>
                <button
                  type="button"
                  onClick={() => {
                    setRoleMenuOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-3 text-left rounded py-1 px-1.5 hover:bg-surface-elevated transition-colors"
                >
                  <MediaImage
                    src={
                      activeRole === 'docente' ? ASSETS.teacherAvatar : ASSETS.studentLuciaAvatar
                    }
                    alt={sessionUser ? sessionUser.displayName : activeRole === 'docente' ? 'Prof. Carlos Mamani' : 'Lucía Condori'}
                    fallbackTitle={
                      sessionUser ? sessionUser.displayName : activeRole === 'docente' ? 'Carlos Mamani' : 'Lucía Condori'
                    }
                    variant="avatar"
                    className="w-9 h-9 rounded-full object-cover border border-outline shrink-0"
                  />
                  <div className="flex flex-col">
                    <span className="font-label text-[13px] font-semibold text-on-surface whitespace-nowrap">
                      {sessionUser ? sessionUser.displayName : activeRole === 'docente' ? 'Prof. Carlos Mamani' : 'Lucía Condori'}
                    </span>
                    <span className="font-label text-[11px] font-semibold text-on-surface-muted whitespace-nowrap">
                      {sessionUser
                        ? `Rol activo: ${sessionUser.roleName}`
                        : activeRole === 'docente'
                          ? 'Rol activo: Docente'
                          : 'Estudiante · Nivel II'}
                    </span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-on-surface-muted" />
                </button>

                {roleMenuOpen && sessionUser && (
                  <div className="absolute right-0 mt-2 w-64 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 p-1.5">
                    <div className="px-2.5 py-1.5 flex flex-col">
                      <span className="font-label text-[13px] font-semibold text-on-surface">{sessionUser.displayName}</span>
                      <span className="font-body text-[11px] text-on-surface-muted">
                        {sessionUser.username} · {sessionUser.roleName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRoleMenuOpen(false);
                        session.openChangePassword();
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center gap-2 font-label text-[13px] font-semibold text-on-surface"
                    >
                      <KeyRound className="w-4 h-4 text-primary" />
                      Cambiar contraseña
                    </button>
                    {sessionUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRoleMenuOpen(false);
                          session.openRecoveryCodes();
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
                        setRoleMenuOpen(false);
                        void session.logout();
                      }}
                      className="w-full px-2.5 py-2 rounded text-left hover:bg-surface-elevated flex items-center gap-2 font-label text-[13px] font-semibold text-on-surface"
                    >
                      <LogOut className="w-4 h-4 text-primary" />
                      Cerrar sesión / Cambiar de usuario
                    </button>
                  </div>
                )}

                {roleMenuOpen && !sessionUser && (
                  <div className="absolute right-0 mt-2 w-64 bg-surface-panel border border-outline rounded-lg shadow-xl z-40 p-1.5">
                    <div className="px-2.5 py-1.5 text-[11px] font-label font-semibold text-on-surface-muted">
                      Cambiar perfil de vista
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRole('docente');
                        setRoleMenuOpen(false);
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
                      {activeRole === 'docente' && <Check className="w-4 h-4 text-primary" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRole('estudiante');
                        setRoleMenuOpen(false);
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
                      {activeRole === 'estudiante' && <Check className="w-4 h-4 text-primary" />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="flex-1 p-6 flex flex-col gap-5 min-w-0">{children}</main>
        </div>
      </div>

      {/* Live Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-surface-elevated border border-primary text-on-surface px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 max-w-md"
        >
          <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
          <span className="font-body text-[13px]">{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
