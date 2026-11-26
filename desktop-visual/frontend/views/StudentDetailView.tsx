// Puno MusicLab · Autor: JYHH · 2026
import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Pencil,
  Save,
  Mail,
  Phone,
  MapPin,
  Music,
  CalendarCheck,
  Award,
} from 'lucide-react';
import { useMusicLab } from '../store/useMusicLabStore';
import { MediaImage } from '../components/MediaImage';
import { Student } from '../types/musiclab';
import { useCan } from '../core/auth/session';

export const StudentDetailView: React.FC = () => {
  const { students, courses, selectedStudentId, setRoute, updateStudent } = useMusicLab();
  const can = useCan();
  const student = students.find((s) => s.id === selectedStudentId) ?? students[0];

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<Student['status']>('Activo');
  const [observations, setObservations] = useState('');

  useEffect(() => {
    if (!student) return;
    setName(student.name);
    setEmail(student.email);
    setPhone(student.phone);
    setAddress(student.address);
    setStatus(student.status);
    setObservations(student.observations);
  }, [student]);

  if (!student) return null;

  const handleSave = () => {
    updateStudent({
      ...student,
      name: name.trim() || student.name,
      email: email.trim() || student.email,
      phone: phone.trim() || student.phone,
      address: address.trim() || student.address,
      status,
      observations,
    });
    setEditing(false);
  };

  const enrolledCourse = courses.find(
    (c) => c.title.toLowerCase() === student.course.toLowerCase()
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setRoute('students')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al padrón</span>
          </button>
          <span className="font-mono text-[12px] font-semibold px-2.5 py-1 rounded bg-primary-muted text-primary tabular-nums">
            {student.code}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!can('students.manage') ? null : !editing ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[13px] font-semibold hover:border-primary hover:text-primary"
            >
              <Pencil className="w-4 h-4" />
              <span>Editar datos</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
            >
              <Save className="w-4 h-4" />
              <span>Guardar ficha</span>
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 4 Cols: Profile */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <MediaImage
                src={student.image}
                alt={student.name}
                fallbackLabel={student.name}
                variant="avatar"
                className="w-16 h-16 rounded-full object-cover border-2 border-primary shrink-0"
              />
              <div className="min-w-0">
                {editing && can('students.editSensitive') ? (
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-2.5 py-1 rounded bg-surface border border-outline text-on-surface font-headline text-[16px] font-bold"
                  />
                ) : (
                  <h2 className="font-headline text-[18px] font-bold text-on-surface">
                    {student.name}
                  </h2>
                )}
                <p className="font-label text-[12px] text-primary font-semibold">
                  {student.course} · {student.group}
                </p>
                <div className="mt-1">
                  {editing ? (
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as Student['status'])}
                      className="px-2 py-0.5 rounded bg-surface border border-outline text-on-surface font-label text-[11px]"
                    >
                      <option value="Activo">Activo</option>
                      <option value="En pausa">En pausa</option>
                      <option value="Egresado">Egresado</option>
                    </select>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded bg-success-muted text-success font-label text-[11px] font-semibold">
                      {student.status}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-outline-subtle flex flex-col gap-2.5 text-[13px]">
              <div className="flex items-center gap-2.5 text-on-surface-muted">
                <Mail className="w-4 h-4 text-primary shrink-0" />
                {editing && can('students.editSensitive') ? (
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="flex-1 px-2 py-1 rounded bg-surface border border-outline text-on-surface text-[12px]"
                  />
                ) : (
                  <span className="truncate text-on-surface">{student.email}</span>
                )}
              </div>
              <div className="flex items-center gap-2.5 text-on-surface-muted">
                <Phone className="w-4 h-4 text-primary shrink-0" />
                {editing && can('students.editSensitive') ? (
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="flex-1 px-2 py-1 rounded bg-surface border border-outline text-on-surface font-mono text-[12px]"
                  />
                ) : (
                  <span className="font-mono text-on-surface">{student.phone}</span>
                )}
              </div>
              <div className="flex items-center gap-2.5 text-on-surface-muted">
                <MapPin className="w-4 h-4 text-primary shrink-0" />
                {editing && can('students.editSensitive') ? (
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="flex-1 px-2 py-1 rounded bg-surface border border-outline text-on-surface text-[12px]"
                  />
                ) : (
                  <span className="text-on-surface">{student.address}</span>
                )}
              </div>
              <div className="flex justify-between pt-2 border-t border-outline-subtle text-[12px]">
                <span className="text-on-surface-muted">DNI: {student.dni}</span>
                <span className="text-on-surface-muted">Edad: {can('students.viewSensitive') ? `${student.age} años` : 'Restringido'}</span>
              </div>
            </div>
          </article>

          {/* Instruments Learned */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-primary" />
              <h3 className="font-headline text-[15px] font-bold text-on-surface">
                Instrumentos asignados
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="px-3 py-1.5 rounded bg-primary-muted text-primary font-label text-[12px] font-semibold">
                Principal: {student.instrument}
              </span>
              {student.secondaryInstrument && (
                <span className="px-3 py-1.5 rounded bg-surface border border-outline text-on-surface font-label text-[12px]">
                  Complementario: {student.secondaryInstrument}
                </span>
              )}
            </div>
          </article>
        </div>

        {/* Right 8 Cols */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Attendance & Progress */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-primary" />
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Asistencia y permanencia
                </h3>
              </div>
              <span className="font-mono text-[18px] font-bold text-success tabular-nums">
                {student.attendancePct}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-surface rounded-full overflow-hidden border border-outline-subtle">
              <div
                className="h-full bg-success transition-all"
                style={{ width: `${student.attendancePct}%` }}
              />
            </div>
            <p className="font-body text-[12px] text-on-surface-muted">
              {student.attendanceSummary}
            </p>
          </article>

          {/* Teacher Observations */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Observaciones del docente
              </h3>
              {can('students.manage') && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-surface border border-outline text-primary font-label text-[12px] font-semibold hover:border-primary"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar nota</span>
                </button>
              )}
            </div>
            <textarea
              rows={3}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              className="w-full p-3 rounded bg-surface border border-outline text-on-surface font-body text-[13px] leading-relaxed focus:outline-none focus:border-primary"
            />
          </article>

          {/* Enrolled Course & History */}
          <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-primary" />
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Progreso en cursos e historial académico
              </h3>
            </div>

            {enrolledCourse && (
              <div className="p-4 rounded bg-surface border border-outline-subtle flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[13px] font-semibold text-on-surface">
                    {enrolledCourse.code} · {enrolledCourse.title}
                  </span>
                  <span className="font-mono text-[12px] font-bold text-primary tabular-nums">
                    {enrolledCourse.progress}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-surface-panel rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${enrolledCourse.progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="overflow-x-auto border border-outline-subtle rounded">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-surface border-b border-outline-subtle text-on-surface-muted font-label uppercase">
                    <th className="py-2.5 px-3">Evaluación</th>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Nota</th>
                    <th className="py-2.5 px-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  <tr>
                    <td className="py-2.5 px-3 text-on-surface">Práctica 1 · Embocadura en Siku</td>
                    <td className="py-2.5 px-3 font-mono text-on-surface-muted">12 Nov 2026</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-success tabular-nums">
                      18.5 / 20
                    </td>
                    <td className="py-2.5 px-3 text-success font-semibold">Aprobado</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-on-surface">Escala pentatónica andina</td>
                    <td className="py-2.5 px-3 font-mono text-on-surface-muted">18 Nov 2026</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-success tabular-nums">
                      19.0 / 20
                    </td>
                    <td className="py-2.5 px-3 text-success font-semibold">Aprobado</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 text-on-surface">Práctica: Sikuri de Taquile</td>
                    <td className="py-2.5 px-3 font-mono text-on-surface-muted">24 Nov 2026</td>
                    <td className="py-2.5 px-3 font-mono text-on-surface-muted tabular-nums">--</td>
                    <td className="py-2.5 px-3 text-warning font-semibold">Pendiente revisión</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
