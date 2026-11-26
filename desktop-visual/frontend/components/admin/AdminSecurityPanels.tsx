// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Administración real (solo Electron): usuarios, roles y permisos, auditoría y seguridad.
// Mismo sistema de diseño que las pestañas existentes (tablas, filtros, botones y casillas).
// Todo se valida y se audita en el proceso principal; aquí solo se muestran resultados.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, KeyRound, Lock, Pencil, Plus, RotateCcw, ShieldCheck, Unlock, UserX } from 'lucide-react';
import type { AccountInput, AccountSummary, AuditRow, HeldOperationSummary, RoleMatrixRow } from '../../shared/auth';
import { IDLE_MINUTES_MAX, IDLE_MINUTES_MIN } from '../../shared/auth';
import { ROLE_LABELS, type RoleKey } from '../../shared/permissions';
import type { Student } from '../../types/musiclab';
import { useMusicLab } from '../../store/useMusicLabStore';
import { exportViaMain } from '../../core/platform/exportFile';
import { AuthDialog, ErrorNote } from '../auth/AuthScreens';

const api = () => window.punoDesktop!.admin!;
const INPUT = 'px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:border-primary focus:outline-none';
const PRIMARY = 'inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover disabled:opacity-60';
const SECONDARY = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary disabled:opacity-50';
const TH = 'border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted';

const roleBadge = (r: RoleKey) =>
  r === 'admin' ? 'bg-primary-muted/60 text-primary' : r === 'docente' ? 'bg-info/15 text-info' : 'bg-surface border border-outline text-on-surface-muted';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Contraseña temporal: se muestra UNA vez. */
const TemporaryPasswordDialog: React.FC<{ user: string; password: string; onClose: () => void }> = ({ user, password, onClose }) => (
  <AuthDialog title="Contraseña temporal" onClose={onClose}>
    <p className="font-body text-[13px] text-on-surface">
      Entrega esta contraseña a <strong>{user}</strong>. Se muestra <strong>una sola vez</strong> y deberá cambiarla al iniciar sesión.
    </p>
    <p className="font-mono text-[15px] tracking-wider text-primary bg-surface border border-outline rounded px-3 py-2 select-all" aria-label="Contraseña temporal">
      {password}
    </p>
    <button type="button" className={PRIMARY} onClick={onClose}>
      Entendido
    </button>
  </AuthDialog>
);

// ------------------------------------------------------------------ usuarios
export const UsersPanel: React.FC<{ onChanged?: (users: AccountSummary[]) => void }> = ({ onChanged }) => {
  const { students, showToast } = useMusicLab();
  const [users, setUsers] = useState<AccountSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<(AccountInput & { id?: string }) | null>(null);
  const [temp, setTemp] = useState<{ user: string; password: string } | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    const res = await api().listUsers();
    if (!res.ok) setError(res.error.message);
    else {
      setUsers(res.value);
      onChanged?.(res.value);
    }
  }, [onChanged]);
  useEffect(() => {
    void load();
  }, [load]);

  const linkable = useMemo(() => {
    const taken = new Set(users.filter((u) => u.studentId && u.id !== form?.id).map((u) => u.studentId));
    return students.filter((s: Student) => !taken.has(s.id));
  }, [students, users, form?.id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError(null);
    const input: AccountInput = { username: form.username, displayName: form.displayName, role: form.role, groupOrDept: form.groupOrDept || null, email: form.email || null, studentId: form.role === 'estudiante' ? form.studentId || null : null };
    if (form.id) {
      const res = await api().updateUser({ ...input, id: form.id });
      if (!res.ok) return setError(res.error.message);
      showToast(`Usuario "${res.value.displayName}" actualizado.`);
    } else {
      const res = await api().createUser(input);
      if (!res.ok) return setError(res.error.message);
      setTemp({ user: res.value.user.username, password: res.value.temporaryPassword });
      showToast(`Usuario "${res.value.user.displayName}" registrado con rol ${ROLE_LABELS[res.value.user.role]}.`);
    }
    setForm(null);
    await load();
  };

  const act = async (fn: () => Promise<{ ok: boolean; error?: { message: string } }>, done: string) => {
    setError(null);
    const res = await fn();
    if (!res.ok) setError(res.error!.message);
    else showToast(done);
    await load();
  };

  const visible = users.filter((u) => {
    const q = query.trim().toLowerCase();
    return !q || u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || (u.groupOrDept ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <input aria-label="Buscar usuarios" className={`${INPUT} w-72`} placeholder="Buscar por nombre, usuario o grupo" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className={PRIMARY} onClick={() => setForm({ username: '', displayName: '', role: 'docente', groupOrDept: '', email: '', studentId: null })}>
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo usuario</span>
        </button>
      </section>
      <ErrorNote message={error} />

      {form && (
        <form onSubmit={submit} className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-3" aria-label={form.id ? 'Editar usuario' : 'Nuevo usuario'}>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Nombre completo</span>
            <input className={INPUT} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Usuario</span>
            <input className={INPUT} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Rol</span>
            <select className={INPUT} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as RoleKey })}>
              <option value="admin">Administrador</option>
              <option value="docente">Docente</option>
              <option value="estudiante">Estudiante</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Área / Grupo</span>
            <input className={INPUT} value={form.groupOrDept ?? ''} onChange={(e) => setForm({ ...form, groupOrDept: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Correo (opcional)</span>
            <input className={INPUT} type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          {form.role === 'estudiante' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold text-on-surface">Ficha de estudiante (obligatoria)</span>
              <select className={INPUT} value={form.studentId ?? ''} onChange={(e) => setForm({ ...form, studentId: e.target.value || null })} required>
                <option value="">Selecciona una ficha…</option>
                {linkable.map((s: Student) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.code}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="md:col-span-3 flex justify-end gap-2">
            <button type="button" className={SECONDARY} onClick={() => setForm(null)}>
              Cancelar
            </button>
            <button type="submit" className={PRIMARY}>
              {form.id ? 'Actualizar' : 'Crear usuario'}
            </button>
          </div>
        </form>
      )}

      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={TH}>
                <th className="px-5 py-3">Usuario</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Área / Grupo</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Último acceso</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[13px]">
              {visible.map((u) => (
                <tr key={u.id} className="hover:bg-surface-elevated/40">
                  <td className="px-5 py-3.5">
                    <span className="font-headline font-bold text-on-surface block">{u.displayName}</span>
                    <span className="font-mono text-[11px] text-on-surface-muted block">
                      {u.username}
                      {u.studentName ? ` · ficha: ${u.studentName}` : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${roleBadge(u.role)}`}>{ROLE_LABELS[u.role]}</span>
                  </td>
                  <td className="px-4 py-3.5 text-on-surface-muted">{u.groupOrDept ?? '—'}</td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${u.status === 'activo' ? 'bg-success/15 text-success' : 'bg-surface border border-outline text-on-surface-muted'}`}>
                      {u.status === 'activo' ? 'Activo' : 'Inactivo'}
                    </span>
                    {u.mustChangePassword && <span className="block font-body text-[11px] text-on-surface-muted mt-1">Cambio de contraseña pendiente</span>}
                    {u.lockedUntil && <span className="block font-body text-[11px] text-error mt-1">Bloqueada por intentos</span>}
                    {u.securityHold && <span className="block font-body text-[11px] text-error mt-1">Retenida tras restaurar una copia</span>}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-on-surface-muted">{fmt(u.lastLoginAt)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" aria-label={`Editar ${u.username}`} className={SECONDARY} onClick={() => setForm({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, groupOrDept: u.groupOrDept ?? '', email: u.email ?? '', studentId: u.studentId })}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Restablecer contraseña de ${u.username}`}
                        className={SECONDARY}
                        onClick={async () => {
                          setError(null);
                          const res = await api().resetPassword({ id: u.id });
                          if (!res.ok) setError(res.error.message);
                          else setTemp({ user: u.username, password: res.value.temporaryPassword });
                          await load();
                        }}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      {u.lockedUntil && (
                        <button type="button" aria-label={`Desbloquear ${u.username}`} className={SECONDARY} onClick={() => void act(() => api().unlockUser({ id: u.id }), `Cuenta ${u.username} desbloqueada.`)}>
                          <Unlock className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={u.status === 'activo' ? `Desactivar ${u.username}` : `Activar ${u.username}`}
                        className={SECONDARY}
                        onClick={() =>
                          void act(
                            () => api().setUserStatus({ id: u.id, status: u.status === 'activo' ? 'desactivado' : 'activo' }),
                            u.status === 'activo' ? `Cuenta ${u.username} desactivada.` : `Cuenta ${u.username} activada.`
                          )
                        }
                      >
                        {u.status === 'activo' ? <UserX className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {temp && <TemporaryPasswordDialog user={temp.user} password={temp.password} onClose={() => setTemp(null)} />}
    </div>
  );
};

// ------------------------------------------------------------------ roles y permisos
export const RolesPanel: React.FC = () => {
  const { showToast } = useMusicLab();
  const [rows, setRows] = useState<RoleMatrixRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api().getRoles().then((res) => (res.ok ? setRows(res.value) : setError(res.error.message)));
  }, []);

  const toggle = async (row: RoleMatrixRow, role: RoleKey) => {
    setError(null);
    const res = await api().setPermission({ role, permission: row.key, granted: !row.granted[role] });
    if (!res.ok) setError(res.error.message);
    else {
      setRows(res.value);
      showToast(`Permiso «${row.label}» ${!row.granted[role] ? 'concedido a' : 'retirado de'} ${ROLE_LABELS[role]}.`);
    }
  };

  let lastModule = '';
  return (
    <div className="flex flex-col gap-5">
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
        <p className="font-body text-[12px] text-on-surface-muted">
          Los cambios se aplican al momento y quedan en la auditoría. El Administrador tiene siempre todos los permisos; los marcados con <Lock className="inline w-3 h-3" /> están reservados al Administrador.
        </p>
      </section>
      <ErrorNote message={error} />
      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={TH}>
                <th className="px-5 py-3.5">Capacidad del sistema</th>
                <th className="px-4 py-3.5 text-center">Administrador</th>
                <th className="px-4 py-3.5 text-center">Docente</th>
                <th className="px-4 py-3.5 text-center">Estudiante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[13px]">
              {rows.map((row) => {
                const header = row.module !== lastModule;
                lastModule = row.module;
                return (
                  <React.Fragment key={row.key}>
                    {header && (
                      <tr className="bg-surface-subtle/60">
                        <td colSpan={4} className="px-5 py-2 font-label text-[11px] uppercase tracking-wider text-primary">
                          {row.module}
                        </td>
                      </tr>
                    )}
                    <tr className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3 font-medium text-on-surface">
                        {row.label} {row.adminOnly && <Lock className="inline w-3 h-3 text-on-surface-muted" aria-label="Reservado al Administrador" />}
                      </td>
                      {(['admin', 'docente', 'estudiante'] as const).map((role) => (
                        <td key={role} className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${row.label} — ${ROLE_LABELS[role]}`}
                            checked={row.granted[role]}
                            disabled={role === 'admin' || row.adminOnly}
                            onChange={() => void toggle(row, role)}
                            className="w-4 h-4 accent-[#F5C518] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                          />
                        </td>
                      ))}
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ------------------------------------------------------------------ auditoría
const OUTCOME_LABEL: Record<AuditRow['outcome'], string> = { ok: 'Correcto', denied: 'Rechazado', error: 'Fallido', cancelled: 'Cancelado' };

export const AuditPanel: React.FC = () => {
  const { showToast } = useMusicLab();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [outcome, setOutcome] = useState<'' | AuditRow['outcome']>('');
  const [error, setError] = useState<string | null>(null);
  const [verify, setVerify] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldOperationSummary[]>([]);

  const load = useCallback(
    async (before?: number) => {
      const res = await api().listAudit({ action: action || undefined, actor: actor || undefined, outcome: outcome || undefined, limit: 50, before });
      if (!res.ok) return setError(res.error.message);
      setRows((prev) => (before ? [...prev, ...res.value.rows] : res.value.rows));
      setNext(res.value.next);
    },
    [action, actor, outcome]
  );
  useEffect(() => {
    void load();
    void api().heldOperations().then((r) => r.ok && setHeld(r.value));
  }, [load]);

  return (
    <div className="flex flex-col gap-5">
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Acción</span>
          <input className={INPUT} placeholder="p. ej. auth. o command." value={action} onChange={(e) => setAction(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Usuario</span>
          <input className={INPUT} value={actor} onChange={(e) => setActor(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Resultado</span>
          <select className={INPUT} value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
            <option value="">Todos</option>
            <option value="ok">Correcto</option>
            <option value="denied">Rechazado</option>
            <option value="error">Fallido</option>
            <option value="cancelled">Cancelado</option>
          </select>
        </label>
        <div className="flex gap-2 ml-auto">
          <button
            type="button"
            className={SECONDARY}
            onClick={async () => {
              const r = await api().verifyAudit();
              setVerify(r.ok ? (r.value.ok ? `Cadena verificada: ${r.value.checked} registro(s), ${r.value.gaps} discontinuidad(es) declarada(s).` : `ALTERACIÓN DETECTADA en el registro ${r.value.brokenAt}.`) : r.error.message);
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Verificar integridad</span>
          </button>
          <button
            type="button"
            className={PRIMARY}
            onClick={async () => {
              const r = await exportViaMain('audit');
              if (r.handled) showToast(r.saved ? `Auditoría exportada (${r.fileName}).` : r.error ?? 'Exportación cancelada.');
            }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar</span>
          </button>
        </div>
      </section>
      {verify && <p className="font-body text-[12px] text-on-surface bg-surface-panel border border-outline rounded px-3 py-2">{verify}</p>}
      <p className="font-body text-[11px] text-on-surface-muted">
        La cadena SHA-256 detecta alteraciones o borrados parciales, pero no hace la auditoría inviolable frente a quien controle por completo el archivo de la base.
      </p>
      <ErrorNote message={error} />
      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" aria-label="Registros de auditoría">
            <thead>
              <tr className={TH}>
                <th className="px-5 py-3">Fecha</th>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Acción</th>
                <th className="px-4 py-3">Objeto</th>
                <th className="px-4 py-3">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[12px]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-elevated/40" title={r.details ? JSON.stringify(r.details) : undefined}>
                  <td className="px-5 py-2.5 font-mono text-on-surface-muted whitespace-nowrap">{fmt(r.occurredAt)}</td>
                  <td className="px-4 py-2.5 text-on-surface">{r.actorUsername ?? '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-on-surface">{r.action}</td>
                  <td className="px-4 py-2.5 text-on-surface-muted">{r.targetType ? `${r.targetType} ${r.targetId ?? ''}` : '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${r.outcome === 'ok' ? 'bg-success/15 text-success' : r.outcome === 'cancelled' ? 'bg-surface border border-outline text-on-surface-muted' : 'bg-error/15 text-error'}`}>
                      {OUTCOME_LABEL[r.outcome]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {next && (
          <div className="p-3 border-t border-outline flex justify-center">
            <button type="button" className={SECONDARY} onClick={() => void load(next)}>
              Cargar más
            </button>
          </div>
        )}
      </section>
      <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
        <h3 className="font-headline text-[16px] font-bold text-on-surface">Operaciones retenidas y rechazadas</h3>
        <p className="font-body text-[12px] text-on-surface-muted">Nunca se descartan: se conservan en el diario local con su autor. Las retenidas se aplicarán cuando su autor vuelva a iniciar sesión con una cuenta activa.</p>
        {held.length === 0 ? (
          <p className="font-body text-[12px] text-on-surface-muted">No hay operaciones retenidas ni rechazadas.</p>
        ) : (
          <ul className="divide-y divide-outline-subtle text-[12px]">
            {held.map((h) => (
              <li key={`${h.state}-${h.id}`} className="py-2 flex justify-between gap-3">
                <span className="text-on-surface">
                  <span className="font-mono">{h.type}</span> · {h.actorUsername ?? 'sin autor'} · {h.reason ?? ''}
                </span>
                <span className="font-label font-semibold text-on-surface-muted whitespace-nowrap">{h.state === 'retenida' ? 'Retenida' : 'Rechazada'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

// ------------------------------------------------------------------ seguridad (Configuración)
export const SecurityPanel: React.FC = () => {
  const { showToast } = useMusicLab();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void api().getSecurity().then((r) => (r.ok ? setMinutes(r.value.idleMinutes) : setError(r.error.message)));
  }, []);
  return (
    <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3" aria-label="Seguridad de la sesión">
      <h3 className="font-headline text-[16px] font-bold text-on-surface flex items-center gap-2">
        <Lock className="w-4 h-4 text-primary" />
        Seguridad de la sesión
      </h3>
      <ErrorNote message={error} />
      {minutes !== null && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await api().setSecurity({ idleMinutes: minutes });
            if (!r.ok) setError(r.error.message);
            else {
              setError(null);
              showToast(`Bloqueo por inactividad: ${r.value.idleMinutes} minutos.`);
            }
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Bloquear la sesión tras (minutos de inactividad)</span>
            <input className={`${INPUT} w-32`} type="number" min={IDLE_MINUTES_MIN} max={IDLE_MINUTES_MAX} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </label>
          <button type="submit" className={PRIMARY}>
            Guardar
          </button>
          <span className="font-body text-[11px] text-on-surface-muted">También se bloquea al bloquear Windows, al suspender el equipo y tras ese tiempo fuera de la aplicación.</span>
        </form>
      )}
    </section>
  );
};
