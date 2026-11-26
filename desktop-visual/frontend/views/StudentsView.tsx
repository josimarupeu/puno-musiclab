// Puno MusicLab · Autor: JYHH · 2026
import React, { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  Eye,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { MediaImage } from '../components/MediaImage';
import { Student } from '../types/musiclab';
import { useCan } from '../core/auth/session';

export const StudentsView: React.FC = () => {
  const { students, courses, instruments, addStudent, openStudentDetail } = useMusicLab();
  const can = useCan();
  // Etapa 3 (decisión 6): DNI, edad, correo, teléfono y dirección solo los registra el Administrador
  const canSensitive = can('students.editSensitive');

  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('Todos');
  const [groupFilter, setGroupFilter] = useState('Todos');
  const [levelFilter, setLevelFilter] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [modalOpen, setModalOpen] = useState(false);

  // New Student Form State
  const [name, setName] = useState('');
  const [instrument, setInstrument] = useState('Zampoña / Siku');
  const [course, setCourse] = useState(courses[0]?.title ?? 'Zampoña básica');
  const [group, setGroup] = useState<Student['group']>('Grupo A');
  const [level, setLevel] = useState<Student['level']>('Básico');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dni, setDni] = useState('');
  const [age, setAge] = useState(18);
  const [address, setAddress] = useState('Jr. Puno 120, Puno');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      if (courseFilter !== 'Todos' && st.course !== courseFilter) return false;
      if (groupFilter !== 'Todos' && st.group !== groupFilter) return false;
      if (levelFilter !== 'Todos' && st.level !== levelFilter) return false;
      if (statusFilter !== 'Todos' && st.status !== statusFilter) return false;
      if (
        q &&
        !st.name.toLowerCase().includes(q) &&
        !st.code.toLowerCase().includes(q) &&
        !st.instrument.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [students, search, courseFilter, groupFilter, levelFilter, statusFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addStudent({
      name: name.trim(),
      instrument,
      course,
      group,
      level,
      status: 'Activo',
      email: email.trim() || `${name.trim().toLowerCase().replace(/\s+/g, '.')}@punomusiclab.pe`,
      phone: phone.trim() || '+51 951 000 120',
      age,
      dni: dni.trim() || '76123456',
      address: address.trim() || 'Puno, Perú',
      attendancePct: 100,
      attendanceSummary: 'Recién matriculado · 0 faltas',
      observations: 'Estudiante incorporado en el ciclo 2026-II.',
    });
    setModalOpen(false);
    setName('');
    setEmail('');
    setPhone('');
    setDni('');
  };

  const statusPill = (status: Student['status']) => {
    if (status === 'Activo') return 'bg-success-muted text-success';
    if (status === 'En pausa') return 'bg-warning-muted text-warning';
    return 'bg-surface border border-outline text-on-surface-muted';
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Gestión de estudiantes
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Padrón de alumnos matriculados, asistencia, grupos instrumentales y seguimiento académico.
          </p>
        </div>

        {can('students.manage') && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Registrar estudiante</span>
          </button>
        )}
      </section>

      {/* Filters */}
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, código o instrumento..."
            className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface placeholder:text-on-surface-subtle font-body text-[13px] focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-on-surface-muted mr-1" />
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Curso: Todos</option>
            {courses.map((c) => (
              <option key={c.id} value={c.title}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Grupo: Todos</option>
            <option value="Grupo A">Grupo A</option>
            <option value="Grupo B">Grupo B</option>
            <option value="Grupo C">Grupo C</option>
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Nivel: Todos</option>
            <option value="Básico">Básico</option>
            <option value="Intermedio">Intermedio</option>
            <option value="Avanzado">Avanzado</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Estado: Todos</option>
            <option value="Activo">Activo</option>
            <option value="En pausa">En pausa</option>
            <option value="Egresado">Egresado</option>
          </select>
        </div>
      </section>

      {/* Dense Students Table */}
      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface border-b border-outline text-[11px] font-label font-semibold uppercase tracking-wider text-on-surface-muted">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Estudiante</th>
                <th className="py-3 px-4">Instrumento</th>
                <th className="py-3 px-4">Curso / Grupo</th>
                <th className="py-3 px-4">Nivel</th>
                <th className="py-3 px-4">Asistencia</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[13px]">
              {filtered.map((st) => (
                <tr key={st.id} className="hover:bg-surface-elevated/50 transition-colors">
                  <td className="py-3 px-4 font-mono text-[12px] text-primary tabular-nums whitespace-nowrap">
                    {st.code}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <MediaImage
                        src={st.image}
                        alt={st.name}
                        fallbackLabel={st.name}
                        variant="avatar"
                        className="w-8 h-8 rounded-full object-cover border border-outline shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-label font-semibold text-on-surface truncate">
                          {st.name}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {st.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-on-surface whitespace-nowrap">{st.instrument}</td>
                  <td className="py-3 px-4">
                    <span className="text-on-surface block">{st.course}</span>
                    <span className="font-mono text-[11px] text-on-surface-muted">{st.group}</span>
                  </td>
                  <td className="py-3 px-4 text-on-surface-muted whitespace-nowrap">{st.level}</td>
                  <td className="py-3 px-4 font-mono text-[12px] text-on-surface tabular-nums whitespace-nowrap">
                    {st.attendancePct}%
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${statusPill(
                        st.status
                      )}`}
                    >
                      {st.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openStudentDetail(st.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver detalle</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Register Student Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg bg-surface-panel border border-outline rounded-lg shadow-2xl overflow-hidden"
          >
            <header className="px-5 py-3.5 bg-surface-elevated border-b border-outline flex items-center justify-between">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Registrar nuevo estudiante
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-on-surface-muted hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre completo *
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Andrés Quispe Condori"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Instrumento principal
                </label>
                <select
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {instruments
                    .filter((i) => !i.archived)
                    .map((i) => (
                      <option key={i.id} value={i.name}>
                        {i.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Curso asignado
                </label>
                <select
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.title}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">Grupo</label>
                <select
                  value={group}
                  onChange={(e) => setGroup(e.target.value as Student['group'])}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  <option value="Grupo A">Grupo A</option>
                  <option value="Grupo B">Grupo B</option>
                  <option value="Grupo C">Grupo C</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">Nivel</label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as Student['level'])}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  <option value="Básico">Básico</option>
                  <option value="Intermedio">Intermedio</option>
                  <option value="Avanzado">Avanzado</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">DNI</label>
                <input
                  type="text"
                  value={dni}
                  disabled={!canSensitive}
                  title={canSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(e) => setDni(e.target.value)}
                  placeholder="74829104"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">Edad</label>
                <input
                  type="number"
                  min={8}
                  max={80}
                  value={age}
                  disabled={!canSensitive}
                  title={canSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(e) => setAge(Number(e.target.value) || 18)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Correo institucional
                </label>
                <input
                  type="email"
                  value={email}
                  disabled={!canSensitive}
                  title={canSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nombre@punomusiclab.pe"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Teléfono
                </label>
                <input
                  type="text"
                  value={phone}
                  disabled={!canSensitive}
                  title={canSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+51 951 000 000"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Dirección en Puno
                </label>
                <input
                  type="text"
                  value={address}
                  disabled={!canSensitive}
                  title={canSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(e) => setAddress(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
            </div>

            <footer className="px-5 py-3.5 bg-surface border-t border-outline flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
              >
                Guardar matrícula
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
};
