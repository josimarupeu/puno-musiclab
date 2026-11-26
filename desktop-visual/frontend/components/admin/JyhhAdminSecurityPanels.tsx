import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, KeyRound, Lock, Pencil, Plus, RotateCcw, ShieldCheck, Unlock, UserX } from 'lucide-react';
import type { JyhhAccountInput, JyhhAccountSummary, JyhhAuditRow, JyhhHeldOperationSummary, JyhhRoleMatrixRow } from '../../shared/JyhhAuth';
import { JYHH_IDLE_MINUTES_MAX, JYHH_IDLE_MINUTES_MIN } from '../../shared/JyhhAuth';
import { JYHH_ROLE_LABELS, type JyhhRoleKey } from '../../shared/JyhhPermissions';
import type { JyhhStudent } from '../../types/JyhhMusiclab';
import { jyhhUseMusicLab } from '../../store/JyhhUseMusicLabStore';
import { jyhhExportViaMain } from '../../core/platform/JyhhExportFile';
import { JyhhAuthDialog, JyhhErrorNote } from '../auth/JyhhAuthScreens';

const jyhhApi = () => window.punoDesktop!.admin!;
const JYHH_INPUT = 'px-3 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px] focus:border-primary focus:outline-none';
const JYHH_PRIMARY = 'inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover disabled:opacity-60';
const JYHH_SECONDARY = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary disabled:opacity-50';
const JYHH_TH = 'border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted';

const jyhhRoleBadge = (jyhhR: JyhhRoleKey) =>
  jyhhR === 'admin' ? 'bg-primary-muted/60 text-primary' : jyhhR === 'docente' ? 'bg-info/15 text-info' : 'bg-surface border border-outline text-on-surface-muted';

const jyhhFmt = (jyhhIso: string | null) => (jyhhIso ? new Date(jyhhIso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const JyhhTemporaryPasswordDialog: React.FC<{ user: string; password: string; onClose: () => void }> = ({ user: jyhhUser, password: jyhhPassword, onClose: jyhhOnClose }) => (
  <JyhhAuthDialog title="Contraseña temporal" onClose={jyhhOnClose}>
    <p className="font-body text-[13px] text-on-surface">
      Entrega esta contraseña a <strong>{jyhhUser}</strong>. Se muestra <strong>una sola vez</strong> y deberá cambiarla al iniciar sesión.
    </p>
    <p className="font-mono text-[15px] tracking-wider text-primary bg-surface border border-outline rounded px-3 py-2 select-all" aria-label="Contraseña temporal">
      {jyhhPassword}
    </p>
    <button type="button" className={JYHH_PRIMARY} onClick={jyhhOnClose}>
      Entendido
    </button>
  </JyhhAuthDialog>
);

export const JyhhUsersPanel: React.FC<{ onChanged?: (users: JyhhAccountSummary[]) => void }> = ({ onChanged: jyhhOnChanged }) => {
  const { students: jyhhStudents, showToast: jyhhShowToast } = jyhhUseMusicLab();
  const [jyhhUsers, jyhhSetUsers] = useState<JyhhAccountSummary[]>([]);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const [jyhhForm, jyhhSetForm] = useState<(JyhhAccountInput & { id?: string }) | null>(null);
  const [jyhhTemp, jyhhSetTemp] = useState<{ user: string; password: string } | null>(null);
  const [jyhhQuery, jyhhSetQuery] = useState('');

  const jyhhLoad = useCallback(async () => {
    const jyhhRes = await jyhhApi().listUsers();
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else {
      jyhhSetUsers(jyhhRes.value);
      jyhhOnChanged?.(jyhhRes.value);
    }
  }, [jyhhOnChanged]);
  useEffect(() => {
    void jyhhLoad();
  }, [jyhhLoad]);

  const jyhhLinkable = useMemo(() => {
    const jyhhTaken = new Set(jyhhUsers.filter((jyhhU) => jyhhU.studentId && jyhhU.id !== jyhhForm?.id).map((jyhhU) => jyhhU.studentId));
    return jyhhStudents.filter((jyhhS: JyhhStudent) => !jyhhTaken.has(jyhhS.id));
  }, [jyhhStudents, jyhhUsers, jyhhForm?.id]);

  const jyhhSubmit = async (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (!jyhhForm) return;
    jyhhSetError(null);
    const jyhhInput: JyhhAccountInput = { username: jyhhForm.username, displayName: jyhhForm.displayName, role: jyhhForm.role, groupOrDept: jyhhForm.groupOrDept || null, email: jyhhForm.email || null, studentId: jyhhForm.role === 'estudiante' ? jyhhForm.studentId || null : null };
    if (jyhhForm.id) {
      const jyhhRes = await jyhhApi().updateUser({ ...jyhhInput, id: jyhhForm.id });
      if (!jyhhRes.ok) return jyhhSetError(jyhhRes.error.message);
      jyhhShowToast(`Usuario "${jyhhRes.value.displayName}" actualizado.`);
    } else {
      const jyhhRes = await jyhhApi().createUser(jyhhInput);
      if (!jyhhRes.ok) return jyhhSetError(jyhhRes.error.message);
      jyhhSetTemp({ user: jyhhRes.value.user.username, password: jyhhRes.value.temporaryPassword });
      jyhhShowToast(`Usuario "${jyhhRes.value.user.displayName}" registrado con rol ${JYHH_ROLE_LABELS[jyhhRes.value.user.role]}.`);
    }
    jyhhSetForm(null);
    await jyhhLoad();
  };

  const jyhhAct = async (jyhhFn: () => Promise<{ ok: boolean; error?: { message: string } }>, jyhhDone: string) => {
    jyhhSetError(null);
    const jyhhRes = await jyhhFn();
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error!.message);
    else jyhhShowToast(jyhhDone);
    await jyhhLoad();
  };

  const jyhhVisible = jyhhUsers.filter((jyhhU) => {
    const jyhhQ = jyhhQuery.trim().toLowerCase();
    return !jyhhQ || jyhhU.displayName.toLowerCase().includes(jyhhQ) || jyhhU.username.toLowerCase().includes(jyhhQ) || (jyhhU.groupOrDept ?? '').toLowerCase().includes(jyhhQ);
  });

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-wrap items-center justify-between gap-3">
        <input aria-label="Buscar usuarios" className={`${JYHH_INPUT} w-72`} placeholder="Buscar por nombre, usuario o grupo" value={jyhhQuery} onChange={(jyhhE) => jyhhSetQuery(jyhhE.target.value)} />
        <button type="button" className={JYHH_PRIMARY} onClick={() => jyhhSetForm({ username: '', displayName: '', role: 'docente', groupOrDept: '', email: '', studentId: null })}>
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo usuario</span>
        </button>
      </section>
      <JyhhErrorNote message={jyhhError} />

      {jyhhForm && (
        <form onSubmit={jyhhSubmit} className="bg-surface-panel border border-outline rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-3" aria-label={jyhhForm.id ? 'Editar usuario' : 'Nuevo usuario'}>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Nombre completo</span>
            <input className={JYHH_INPUT} value={jyhhForm.displayName} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, displayName: jyhhE.target.value })} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Usuario</span>
            <input className={JYHH_INPUT} value={jyhhForm.username} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, username: jyhhE.target.value })} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Rol</span>
            <select className={JYHH_INPUT} value={jyhhForm.role} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, role: jyhhE.target.value as JyhhRoleKey })}>
              <option value="admin">Administrador</option>
              <option value="docente">Docente</option>
              <option value="estudiante">Estudiante</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Área / Grupo</span>
            <input className={JYHH_INPUT} value={jyhhForm.groupOrDept ?? ''} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, groupOrDept: jyhhE.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Correo (opcional)</span>
            <input className={JYHH_INPUT} type="email" value={jyhhForm.email ?? ''} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, email: jyhhE.target.value })} />
          </label>
          {jyhhForm.role === 'estudiante' && (
            <label className="flex flex-col gap-1">
              <span className="font-label text-[12px] font-semibold text-on-surface">Ficha de estudiante (obligatoria)</span>
              <select className={JYHH_INPUT} value={jyhhForm.studentId ?? ''} onChange={(jyhhE) => jyhhSetForm({ ...jyhhForm, studentId: jyhhE.target.value || null })} required>
                <option value="">Selecciona una ficha…</option>
                {jyhhLinkable.map((jyhhS: JyhhStudent) => (
                  <option key={jyhhS.id} value={jyhhS.id}>
                    {jyhhS.name} · {jyhhS.code}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="md:col-span-3 flex justify-end gap-2">
            <button type="button" className={JYHH_SECONDARY} onClick={() => jyhhSetForm(null)}>
              Cancelar
            </button>
            <button type="submit" className={JYHH_PRIMARY}>
              {jyhhForm.id ? 'Actualizar' : 'Crear usuario'}
            </button>
          </div>
        </form>
      )}

      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={JYHH_TH}>
                <th className="px-5 py-3">Usuario</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Área / Grupo</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Último acceso</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[13px]">
              {jyhhVisible.map((jyhhU) => (
                <tr key={jyhhU.id} className="hover:bg-surface-elevated/40">
                  <td className="px-5 py-3.5">
                    <span className="font-headline font-bold text-on-surface block">{jyhhU.displayName}</span>
                    <span className="font-mono text-[11px] text-on-surface-muted block">
                      {jyhhU.username}
                      {jyhhU.studentName ? ` · ficha: ${jyhhU.studentName}` : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${jyhhRoleBadge(jyhhU.role)}`}>{JYHH_ROLE_LABELS[jyhhU.role]}</span>
                  </td>
                  <td className="px-4 py-3.5 text-on-surface-muted">{jyhhU.groupOrDept ?? '—'}</td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${jyhhU.status === 'activo' ? 'bg-success/15 text-success' : 'bg-surface border border-outline text-on-surface-muted'}`}>
                      {jyhhU.status === 'activo' ? 'Activo' : 'Inactivo'}
                    </span>
                    {jyhhU.mustChangePassword && <span className="block font-body text-[11px] text-on-surface-muted mt-1">Cambio de contraseña pendiente</span>}
                    {jyhhU.lockedUntil && <span className="block font-body text-[11px] text-error mt-1">Bloqueada por intentos</span>}
                    {jyhhU.securityHold && <span className="block font-body text-[11px] text-error mt-1">Retenida tras restaurar una copia</span>}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-on-surface-muted">{jyhhFmt(jyhhU.lastLoginAt)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" aria-label={`Editar ${jyhhU.username}`} className={JYHH_SECONDARY} onClick={() => jyhhSetForm({ id: jyhhU.id, username: jyhhU.username, displayName: jyhhU.displayName, role: jyhhU.role, groupOrDept: jyhhU.groupOrDept ?? '', email: jyhhU.email ?? '', studentId: jyhhU.studentId })}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Restablecer contraseña de ${jyhhU.username}`}
                        className={JYHH_SECONDARY}
                        onClick={async () => {
                          jyhhSetError(null);
                          const jyhhRes = await jyhhApi().resetPassword({ id: jyhhU.id });
                          if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
                          else jyhhSetTemp({ user: jyhhU.username, password: jyhhRes.value.temporaryPassword });
                          await jyhhLoad();
                        }}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      {jyhhU.lockedUntil && (
                        <button type="button" aria-label={`Desbloquear ${jyhhU.username}`} className={JYHH_SECONDARY} onClick={() => void jyhhAct(() => jyhhApi().unlockUser({ id: jyhhU.id }), `Cuenta ${jyhhU.username} desbloqueada.`)}>
                          <Unlock className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={jyhhU.status === 'activo' ? `Desactivar ${jyhhU.username}` : `Activar ${jyhhU.username}`}
                        className={JYHH_SECONDARY}
                        onClick={() =>
                          void jyhhAct(
                            () => jyhhApi().setUserStatus({ id: jyhhU.id, status: jyhhU.status === 'activo' ? 'desactivado' : 'activo' }),
                            jyhhU.status === 'activo' ? `Cuenta ${jyhhU.username} desactivada.` : `Cuenta ${jyhhU.username} activada.`
                          )
                        }
                      >
                        {jyhhU.status === 'activo' ? <UserX className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {jyhhTemp && <JyhhTemporaryPasswordDialog user={jyhhTemp.user} password={jyhhTemp.password} onClose={() => jyhhSetTemp(null)} />}
    </div>
  );
};

export const JyhhRolesPanel: React.FC = () => {
  const { showToast: jyhhShowToast } = jyhhUseMusicLab();
  const [jyhhRows, jyhhSetRows] = useState<JyhhRoleMatrixRow[]>([]);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  useEffect(() => {
    void jyhhApi().getRoles().then((jyhhRes) => (jyhhRes.ok ? jyhhSetRows(jyhhRes.value) : jyhhSetError(jyhhRes.error.message)));
  }, []);

  const jyhhToggle = async (jyhhRow: JyhhRoleMatrixRow, jyhhRole: JyhhRoleKey) => {
    jyhhSetError(null);
    const jyhhRes = await jyhhApi().setPermission({ role: jyhhRole, permission: jyhhRow.key, granted: !jyhhRow.granted[jyhhRole] });
    if (!jyhhRes.ok) jyhhSetError(jyhhRes.error.message);
    else {
      jyhhSetRows(jyhhRes.value);
      jyhhShowToast(`Permiso «${jyhhRow.label}» ${!jyhhRow.granted[jyhhRole] ? 'concedido a' : 'retirado de'} ${JYHH_ROLE_LABELS[jyhhRole]}.`);
    }
  };

  let jyhhLastModule = '';
  return (
    <div className="flex flex-col gap-5">
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
        <p className="font-body text-[12px] text-on-surface-muted">
          Los cambios se aplican al momento y quedan en la auditoría. El Administrador tiene siempre todos los permisos; los marcados con <Lock className="inline w-3 h-3" /> están reservados al Administrador.
        </p>
      </section>
      <JyhhErrorNote message={jyhhError} />
      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className={JYHH_TH}>
                <th className="px-5 py-3.5">Capacidad del sistema</th>
                <th className="px-4 py-3.5 text-center">Administrador</th>
                <th className="px-4 py-3.5 text-center">Docente</th>
                <th className="px-4 py-3.5 text-center">Estudiante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[13px]">
              {jyhhRows.map((jyhhRow) => {
                const jyhhHeader = jyhhRow.module !== jyhhLastModule;
                jyhhLastModule = jyhhRow.module;
                return (
                  <React.Fragment key={jyhhRow.key}>
                    {jyhhHeader && (
                      <tr className="bg-surface-subtle/60">
                        <td colSpan={4} className="px-5 py-2 font-label text-[11px] uppercase tracking-wider text-primary">
                          {jyhhRow.module}
                        </td>
                      </tr>
                    )}
                    <tr className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3 font-medium text-on-surface">
                        {jyhhRow.label} {jyhhRow.adminOnly && <Lock className="inline w-3 h-3 text-on-surface-muted" aria-label="Reservado al Administrador" />}
                      </td>
                      {(['admin', 'docente', 'estudiante'] as const).map((jyhhRole) => (
                        <td key={jyhhRole} className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${jyhhRow.label} — ${JYHH_ROLE_LABELS[jyhhRole]}`}
                            checked={jyhhRow.granted[jyhhRole]}
                            disabled={jyhhRole === 'admin' || jyhhRow.adminOnly}
                            onChange={() => void jyhhToggle(jyhhRow, jyhhRole)}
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

const JYHH_OUTCOME_LABEL: Record<JyhhAuditRow['outcome'], string> = { ok: 'Correcto', denied: 'Rechazado', error: 'Fallido', cancelled: 'Cancelado' };

export const JyhhAuditPanel: React.FC = () => {
  const { showToast: jyhhShowToast } = jyhhUseMusicLab();
  const [jyhhRows, jyhhSetRows] = useState<JyhhAuditRow[]>([]);
  const [jyhhNext, jyhhSetNext] = useState<number | null>(null);
  const [jyhhAction, jyhhSetAction] = useState('');
  const [jyhhActor, jyhhSetActor] = useState('');
  const [jyhhOutcome, jyhhSetOutcome] = useState<'' | JyhhAuditRow['outcome']>('');
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  const [jyhhVerify, jyhhSetVerify] = useState<string | null>(null);
  const [jyhhHeld, jyhhSetHeld] = useState<JyhhHeldOperationSummary[]>([]);

  const jyhhLoad = useCallback(
    async (jyhhBefore?: number) => {
      const jyhhRes = await jyhhApi().listAudit({ action: jyhhAction || undefined, actor: jyhhActor || undefined, outcome: jyhhOutcome || undefined, limit: 50, before: jyhhBefore });
      if (!jyhhRes.ok) return jyhhSetError(jyhhRes.error.message);
      jyhhSetRows((jyhhPrev) => (jyhhBefore ? [...jyhhPrev, ...jyhhRes.value.rows] : jyhhRes.value.rows));
      jyhhSetNext(jyhhRes.value.next);
    },
    [jyhhAction, jyhhActor, jyhhOutcome]
  );
  useEffect(() => {
    void jyhhLoad();
    void jyhhApi().heldOperations().then((jyhhR) => jyhhR.ok && jyhhSetHeld(jyhhR.value));
  }, [jyhhLoad]);

  return (
    <div className="flex flex-col gap-5">
      <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Acción</span>
          <input className={JYHH_INPUT} placeholder="p. ej. auth. o command." value={jyhhAction} onChange={(jyhhE) => jyhhSetAction(jyhhE.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Usuario</span>
          <input className={JYHH_INPUT} value={jyhhActor} onChange={(jyhhE) => jyhhSetActor(jyhhE.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-[12px] font-semibold text-on-surface">Resultado</span>
          <select className={JYHH_INPUT} value={jyhhOutcome} onChange={(jyhhE) => jyhhSetOutcome(jyhhE.target.value as typeof jyhhOutcome)}>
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
            className={JYHH_SECONDARY}
            onClick={async () => {
              const jyhhR = await jyhhApi().verifyAudit();
              jyhhSetVerify(jyhhR.ok ? (jyhhR.value.ok ? `Cadena verificada: ${jyhhR.value.checked} registro(s), ${jyhhR.value.gaps} discontinuidad(es) declarada(s).` : `ALTERACIÓN DETECTADA en el registro ${jyhhR.value.brokenAt}.`) : jyhhR.error.message);
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Verificar integridad</span>
          </button>
          <button
            type="button"
            className={JYHH_PRIMARY}
            onClick={async () => {
              const jyhhR = await jyhhExportViaMain('audit');
              if (jyhhR.handled) jyhhShowToast(jyhhR.saved ? `Auditoría exportada (${jyhhR.fileName}).` : jyhhR.error ?? 'Exportación cancelada.');
            }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar</span>
          </button>
        </div>
      </section>
      {jyhhVerify && <p className="font-body text-[12px] text-on-surface bg-surface-panel border border-outline rounded px-3 py-2">{jyhhVerify}</p>}
      <p className="font-body text-[11px] text-on-surface-muted">
        La cadena SHA-256 detecta alteraciones o borrados parciales, pero no hace la auditoría inviolable frente a quien controle por completo el archivo de la base.
      </p>
      <JyhhErrorNote message={jyhhError} />
      <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" aria-label="Registros de auditoría">
            <thead>
              <tr className={JYHH_TH}>
                <th className="px-5 py-3">Fecha</th>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Acción</th>
                <th className="px-4 py-3">Objeto</th>
                <th className="px-4 py-3">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-[12px]">
              {jyhhRows.map((jyhhR) => (
                <tr key={jyhhR.id} className="hover:bg-surface-elevated/40" title={jyhhR.details ? JSON.stringify(jyhhR.details) : undefined}>
                  <td className="px-5 py-2.5 font-mono text-on-surface-muted whitespace-nowrap">{jyhhFmt(jyhhR.occurredAt)}</td>
                  <td className="px-4 py-2.5 text-on-surface">{jyhhR.actorUsername ?? '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-on-surface">{jyhhR.action}</td>
                  <td className="px-4 py-2.5 text-on-surface-muted">{jyhhR.targetType ? `${jyhhR.targetType} ${jyhhR.targetId ?? ''}` : '—'}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${jyhhR.outcome === 'ok' ? 'bg-success/15 text-success' : jyhhR.outcome === 'cancelled' ? 'bg-surface border border-outline text-on-surface-muted' : 'bg-error/15 text-error'}`}>
                      {JYHH_OUTCOME_LABEL[jyhhR.outcome]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {jyhhNext && (
          <div className="p-3 border-t border-outline flex justify-center">
            <button type="button" className={JYHH_SECONDARY} onClick={() => void jyhhLoad(jyhhNext)}>
              Cargar más
            </button>
          </div>
        )}
      </section>
      <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
        <h3 className="font-headline text-[16px] font-bold text-on-surface">Operaciones retenidas y rechazadas</h3>
        <p className="font-body text-[12px] text-on-surface-muted">Nunca se descartan: se conservan en el diario local con su autor. Las retenidas se aplicarán cuando su autor vuelva a iniciar sesión con una cuenta activa.</p>
        {jyhhHeld.length === 0 ? (
          <p className="font-body text-[12px] text-on-surface-muted">No hay operaciones retenidas ni rechazadas.</p>
        ) : (
          <ul className="divide-y divide-outline-subtle text-[12px]">
            {jyhhHeld.map((jyhhH) => (
              <li key={`${jyhhH.state}-${jyhhH.id}`} className="py-2 flex justify-between gap-3">
                <span className="text-on-surface">
                  <span className="font-mono">{jyhhH.type}</span> · {jyhhH.actorUsername ?? 'sin autor'} · {jyhhH.reason ?? ''}
                </span>
                <span className="font-label font-semibold text-on-surface-muted whitespace-nowrap">{jyhhH.state === 'retenida' ? 'Retenida' : 'Rechazada'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export const JyhhSecurityPanel: React.FC = () => {
  const { showToast: jyhhShowToast } = jyhhUseMusicLab();
  const [jyhhMinutes, jyhhSetMinutes] = useState<number | null>(null);
  const [jyhhError, jyhhSetError] = useState<string | null>(null);
  useEffect(() => {
    void jyhhApi().getSecurity().then((jyhhR) => (jyhhR.ok ? jyhhSetMinutes(jyhhR.value.idleMinutes) : jyhhSetError(jyhhR.error.message)));
  }, []);
  return (
    <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3" aria-label="Seguridad de la sesión">
      <h3 className="font-headline text-[16px] font-bold text-on-surface flex items-center gap-2">
        <Lock className="w-4 h-4 text-primary" />
        Seguridad de la sesión
      </h3>
      <JyhhErrorNote message={jyhhError} />
      {jyhhMinutes !== null && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (jyhhE) => {
            jyhhE.preventDefault();
            const jyhhR = await jyhhApi().setSecurity({ idleMinutes: jyhhMinutes });
            if (!jyhhR.ok) jyhhSetError(jyhhR.error.message);
            else {
              jyhhSetError(null);
              jyhhShowToast(`Bloqueo por inactividad: ${jyhhR.value.idleMinutes} minutos.`);
            }
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-[12px] font-semibold text-on-surface">Bloquear la sesión tras (minutos de inactividad)</span>
            <input className={`${JYHH_INPUT} w-32`} type="number" min={JYHH_IDLE_MINUTES_MIN} max={JYHH_IDLE_MINUTES_MAX} value={jyhhMinutes} onChange={(jyhhE) => jyhhSetMinutes(Number(jyhhE.target.value))} />
          </label>
          <button type="submit" className={JYHH_PRIMARY}>
            Guardar
          </button>
          <span className="font-body text-[11px] text-on-surface-muted">También se bloquea al bloquear Windows, al suspender el equipo y tras ese tiempo fuera de la aplicación.</span>
        </form>
      )}
    </section>
  );
};
