import React, { useMemo, useState } from 'react';
import {
  Search,
  UserPlus,
  Eye,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { JyhhStudent } from '../types/JyhhMusiclab';
import { jyhhUseCan } from '../core/auth/JyhhSession';

export const JyhhStudentsView: React.FC = () => {
  const { students: jyhhStudents, courses: jyhhCourses, instruments: jyhhInstruments, addStudent: jyhhAddStudent, openStudentDetail: jyhhOpenStudentDetail } = jyhhUseMusicLab();
  const jyhhCan = jyhhUseCan();
  const jyhhCanSensitive = jyhhCan('students.editSensitive');

  const [jyhhSearch, jyhhSetSearch] = useState('');
  const [jyhhCourseFilter, jyhhSetCourseFilter] = useState('Todos');
  const [jyhhGroupFilter, jyhhSetGroupFilter] = useState('Todos');
  const [jyhhLevelFilter, jyhhSetLevelFilter] = useState('Todos');
  const [jyhhStatusFilter, jyhhSetStatusFilter] = useState('Todos');
  const [jyhhModalOpen, jyhhSetModalOpen] = useState(false);

  const [jyhhName, jyhhSetName] = useState('');
  const [jyhhInstrument, jyhhSetInstrument] = useState('Zampoña / Siku');
  const [jyhhCourse, jyhhSetCourse] = useState(jyhhCourses[0]?.title ?? 'Zampoña básica');
  const [jyhhGroup, jyhhSetGroup] = useState<JyhhStudent['group']>('Grupo A');
  const [jyhhLevel, jyhhSetLevel] = useState<JyhhStudent['level']>('Básico');
  const [jyhhEmail, jyhhSetEmail] = useState('');
  const [jyhhPhone, jyhhSetPhone] = useState('');
  const [jyhhDni, jyhhSetDni] = useState('');
  const [jyhhAge, jyhhSetAge] = useState(18);
  const [jyhhAddress, jyhhSetAddress] = useState('Jr. Puno 120, Puno');

  const jyhhFiltered = useMemo(() => {
    const jyhhQ = jyhhSearch.trim().toLowerCase();
    return jyhhStudents.filter((jyhhSt) => {
      if (jyhhCourseFilter !== 'Todos' && jyhhSt.course !== jyhhCourseFilter) return false;
      if (jyhhGroupFilter !== 'Todos' && jyhhSt.group !== jyhhGroupFilter) return false;
      if (jyhhLevelFilter !== 'Todos' && jyhhSt.level !== jyhhLevelFilter) return false;
      if (jyhhStatusFilter !== 'Todos' && jyhhSt.status !== jyhhStatusFilter) return false;
      if (
        jyhhQ &&
        !jyhhSt.name.toLowerCase().includes(jyhhQ) &&
        !jyhhSt.code.toLowerCase().includes(jyhhQ) &&
        !jyhhSt.instrument.toLowerCase().includes(jyhhQ)
      ) {
        return false;
      }
      return true;
    });
  }, [jyhhStudents, jyhhSearch, jyhhCourseFilter, jyhhGroupFilter, jyhhLevelFilter, jyhhStatusFilter]);

  const jyhhHandleCreate = (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (!jyhhName.trim()) return;
    jyhhAddStudent({
      name: jyhhName.trim(),
      instrument: jyhhInstrument,
      course: jyhhCourse,
      group: jyhhGroup,
      level: jyhhLevel,
      status: 'Activo',
      email: jyhhEmail.trim() || `${jyhhName.trim().toLowerCase().replace(/\s+/g, '.')}@punomusiclab.pe`,
      phone: jyhhPhone.trim() || '+51 951 000 120',
      age: jyhhAge,
      dni: jyhhDni.trim() || '76123456',
      address: jyhhAddress.trim() || 'Puno, Perú',
      attendancePct: 100,
      attendanceSummary: 'Recién matriculado · 0 faltas',
      observations: 'Estudiante incorporado en el ciclo 2026-II.',
    });
    jyhhSetModalOpen(false);
    jyhhSetName('');
    jyhhSetEmail('');
    jyhhSetPhone('');
    jyhhSetDni('');
  };

  const jyhhStatusPill = (jyhhStatus: JyhhStudent['status']) => {
    if (jyhhStatus === 'Activo') return 'bg-success-muted text-success';
    if (jyhhStatus === 'En pausa') return 'bg-warning-muted text-warning';
    return 'bg-surface border border-outline text-on-surface-muted';
  };

  return (
    <div className="flex flex-col gap-5">
      { }
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Gestión de estudiantes
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Padrón de alumnos matriculados, asistencia, grupos instrumentales y seguimiento académico.
          </p>
        </div>

        {jyhhCan('students.manage') && (
          <button
            type="button"
            onClick={() => jyhhSetModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Registrar estudiante</span>
          </button>
        )}
      </section>

      { }
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={jyhhSearch}
            onChange={(jyhhE) => jyhhSetSearch(jyhhE.target.value)}
            placeholder="Buscar por nombre, código o instrumento..."
            className="w-full pl-9 pr-3 py-2 rounded bg-surface border border-outline text-on-surface placeholder:text-on-surface-subtle font-body text-[13px] focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-on-surface-muted mr-1" />
          <select
            value={jyhhCourseFilter}
            onChange={(jyhhE) => jyhhSetCourseFilter(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Curso: Todos</option>
            {jyhhCourses.map((jyhhC) => (
              <option key={jyhhC.id} value={jyhhC.title}>
                {jyhhC.title}
              </option>
            ))}
          </select>

          <select
            value={jyhhGroupFilter}
            onChange={(jyhhE) => jyhhSetGroupFilter(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Grupo: Todos</option>
            <option value="Grupo A">Grupo A</option>
            <option value="Grupo B">Grupo B</option>
            <option value="Grupo C">Grupo C</option>
          </select>

          <select
            value={jyhhLevelFilter}
            onChange={(jyhhE) => jyhhSetLevelFilter(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Nivel: Todos</option>
            <option value="Básico">Básico</option>
            <option value="Intermedio">Intermedio</option>
            <option value="Avanzado">Avanzado</option>
          </select>

          <select
            value={jyhhStatusFilter}
            onChange={(jyhhE) => jyhhSetStatusFilter(jyhhE.target.value)}
            className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px]"
          >
            <option value="Todos">Estado: Todos</option>
            <option value="Activo">Activo</option>
            <option value="En pausa">En pausa</option>
            <option value="Egresado">Egresado</option>
          </select>
        </div>
      </section>

      { }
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
              {jyhhFiltered.map((jyhhSt) => (
                <tr key={jyhhSt.id} className="hover:bg-surface-elevated/50 transition-colors">
                  <td className="py-3 px-4 font-mono text-[12px] text-primary tabular-nums whitespace-nowrap">
                    {jyhhSt.code}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <JyhhMediaImage
                        src={jyhhSt.image}
                        alt={jyhhSt.name}
                        fallbackLabel={jyhhSt.name}
                        variant="avatar"
                        className="w-8 h-8 rounded-full object-cover border border-outline shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-label font-semibold text-on-surface truncate">
                          {jyhhSt.name}
                        </p>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {jyhhSt.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-on-surface whitespace-nowrap">{jyhhSt.instrument}</td>
                  <td className="py-3 px-4">
                    <span className="text-on-surface block">{jyhhSt.course}</span>
                    <span className="font-mono text-[11px] text-on-surface-muted">{jyhhSt.group}</span>
                  </td>
                  <td className="py-3 px-4 text-on-surface-muted whitespace-nowrap">{jyhhSt.level}</td>
                  <td className="py-3 px-4 font-mono text-[12px] text-on-surface tabular-nums whitespace-nowrap">
                    {jyhhSt.attendancePct}%
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${jyhhStatusPill(
                        jyhhSt.status
                      )}`}
                    >
                      {jyhhSt.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => jyhhOpenStudentDetail(jyhhSt.id)}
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

      { }
      {jyhhModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={jyhhHandleCreate}
            className="w-full max-w-lg bg-surface-panel border border-outline rounded-lg shadow-2xl overflow-hidden"
          >
            <header className="px-5 py-3.5 bg-surface-elevated border-b border-outline flex items-center justify-between">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Registrar nuevo estudiante
              </h3>
              <button
                type="button"
                onClick={() => jyhhSetModalOpen(false)}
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
                  value={jyhhName}
                  onChange={(jyhhE) => jyhhSetName(jyhhE.target.value)}
                  placeholder="Ej. Andrés Quispe Condori"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Instrumento principal
                </label>
                <select
                  value={jyhhInstrument}
                  onChange={(jyhhE) => jyhhSetInstrument(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {jyhhInstruments
                    .filter((jyhhI) => !jyhhI.archived)
                    .map((jyhhI) => (
                      <option key={jyhhI.id} value={jyhhI.name}>
                        {jyhhI.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Curso asignado
                </label>
                <select
                  value={jyhhCourse}
                  onChange={(jyhhE) => jyhhSetCourse(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                >
                  {jyhhCourses.map((jyhhC) => (
                    <option key={jyhhC.id} value={jyhhC.title}>
                      {jyhhC.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">Grupo</label>
                <select
                  value={jyhhGroup}
                  onChange={(jyhhE) => jyhhSetGroup(jyhhE.target.value as JyhhStudent['group'])}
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
                  value={jyhhLevel}
                  onChange={(jyhhE) => jyhhSetLevel(jyhhE.target.value as JyhhStudent['level'])}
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
                  value={jyhhDni}
                  disabled={!jyhhCanSensitive}
                  title={jyhhCanSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(jyhhE) => jyhhSetDni(jyhhE.target.value)}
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
                  value={jyhhAge}
                  disabled={!jyhhCanSensitive}
                  title={jyhhCanSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(jyhhE) => jyhhSetAge(Number(jyhhE.target.value) || 18)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Correo institucional
                </label>
                <input
                  type="email"
                  value={jyhhEmail}
                  disabled={!jyhhCanSensitive}
                  title={jyhhCanSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(jyhhE) => jyhhSetEmail(jyhhE.target.value)}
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
                  value={jyhhPhone}
                  disabled={!jyhhCanSensitive}
                  title={jyhhCanSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(jyhhE) => jyhhSetPhone(jyhhE.target.value)}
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
                  value={jyhhAddress}
                  disabled={!jyhhCanSensitive}
                  title={jyhhCanSensitive ? undefined : 'Solo el Administrador registra estos datos'}
                  onChange={(jyhhE) => jyhhSetAddress(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
                />
              </div>
            </div>

            <footer className="px-5 py-3.5 bg-surface border-t border-outline flex justify-end gap-2">
              <button
                type="button"
                onClick={() => jyhhSetModalOpen(false)}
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
