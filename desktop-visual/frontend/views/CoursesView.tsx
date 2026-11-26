// Puno MusicLab · Autor: JYHH · 2026
import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  BookOpen,
  Users,
  Clock,
  ArrowRight,
  Pencil,
  SlidersHorizontal,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { MediaImage } from '../components/MediaImage';
import { useCan } from '../core/auth/session';

export const CoursesView: React.FC = () => {
  const { courses, openCourseDetail, openCourseEditor, setRoute } = useMusicLab();
  const can = useCan();
  const [search, setSearch] = useState('');
  const [instrumentFilter, setInstrumentFilter] = useState('Todos');
  const [levelFilter, setLevelFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');

  const instrumentsList = useMemo(() => {
    const unique = Array.from(new Set(courses.map((c) => c.instrument)));
    return ['Todos', ...unique];
  }, [courses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (instrumentFilter !== 'Todos' && c.instrument !== instrumentFilter) return false;
      if (levelFilter !== 'Todos' && c.level !== levelFilter) return false;
      if (statusFilter !== 'Todos' && c.status !== statusFilter) return false;
      if (
        q &&
        !c.title.toLowerCase().includes(q) &&
        !c.code.toLowerCase().includes(q) &&
        !c.teacher.toLowerCase().includes(q) &&
        !c.instrument.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [courses, search, instrumentFilter, levelFilter, statusFilter]);

  const statusBadge = (status: 'Activo' | 'Borrador' | 'Finalizado') => {
    if (status === 'Activo') {
      return 'bg-success-muted text-success border border-success/30';
    }
    if (status === 'Finalizado') {
      return 'bg-primary-muted text-primary border border-primary/30';
    }
    return 'bg-surface-elevated text-on-surface-muted border border-outline';
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Gestión de cursos
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Administra asignaturas instrumentales, módulos de estudio, docentes y avance académico.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('lessons')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span>Editor de lecciones</span>
          </button>
          {can('courses.manage') && (
            <button
              type="button"
              onClick={() => openCourseEditor()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Crear curso</span>
            </button>
          )}
        </div>
      </section>

      {/* Filters Toolbar */}
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar curso, código o docente..."
            className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface placeholder:text-on-surface-subtle font-body text-[13px] focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-on-surface-muted mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="font-label text-[12px] font-semibold">Filtros:</span>
          </div>

          <select
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            aria-label="Filtrar por instrumento"
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] focus:outline-none focus:border-primary"
          >
            {instrumentsList.map((inst) => (
              <option key={inst} value={inst}>
                Instrumento: {inst}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filtrar por nivel"
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] focus:outline-none focus:border-primary"
          >
            <option value="Todos">Nivel: Todos</option>
            <option value="Básico">Nivel: Básico</option>
            <option value="Intermedio">Nivel: Intermedio</option>
            <option value="Avanzado">Nivel: Avanzado</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por estado"
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] focus:outline-none focus:border-primary"
          >
            <option value="Todos">Estado: Todos</option>
            <option value="Activo">Estado: Activo</option>
            <option value="Borrador">Estado: Borrador</option>
            <option value="Finalizado">Estado: Finalizado</option>
          </select>
        </div>
      </section>

      {/* Courses Grid */}
      {filtered.length === 0 ? (
        <div className="bg-surface-panel border border-outline rounded-lg p-10 text-center flex flex-col items-center gap-3">
          <BookOpen className="w-8 h-8 text-on-surface-muted" />
          <p className="font-headline text-[16px] font-bold text-on-surface">
            No se encontraron cursos con esos filtros
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setInstrumentFilter('Todos');
              setLevelFilter('Todos');
              setStatusFilter('Todos');
            }}
            className="px-3 py-1.5 rounded bg-surface-elevated border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
          {filtered.map((course) => (
            <article
              key={course.id}
              className="bg-surface-panel border border-outline rounded-lg overflow-hidden flex flex-col justify-between hover:border-primary/60 transition-colors"
            >
              <div>
                <div className="h-36 w-full bg-surface relative overflow-hidden border-b border-outline-subtle">
                  <MediaImage
                    src={course.image}
                    alt={course.title}
                    fallbackLabel={course.instrument}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-surface-panel/90 via-transparent to-transparent" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-surface/90 border border-outline font-mono text-[11px] font-semibold text-on-surface tabular-nums">
                      {course.code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${statusBadge(
                        course.status
                      )}`}
                    >
                      {course.status}
                    </span>
                  </div>
                </div>

                <div className="p-5 flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-label font-semibold text-primary">
                      <span>{course.instrument}</span>
                      <span className="text-on-surface-muted">{course.level}</span>
                    </div>
                    <h3 className="font-headline text-[17px] font-bold text-on-surface leading-snug">
                      {course.title}
                    </h3>
                    <p className="font-body text-[13px] text-on-surface-muted line-clamp-2">
                      {course.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-surface-muted pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      <span className="tabular-nums">{course.studentsCount} estudiantes</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-on-surface-muted" />
                      <span>{course.duration}</span>
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-label">
                      <span className="text-on-surface-muted">{course.teacher}</span>
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        {course.progress}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden border border-outline-subtle">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${course.progress}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <footer className="px-5 py-3 bg-surface border-t border-outline-subtle flex items-center justify-between gap-2">
                {can('courses.manage') && (
                  <button
                    type="button"
                    onClick={() => openCourseEditor(course.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCourseDetail(course.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
                >
                  <span>Ver curso</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </footer>
            </article>
          ))}
        </section>
      )}
    </div>
  );
};
