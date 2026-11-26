import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  Sliders,
  Building2,
  KeyRound,
  Info,
  Download,
  RotateCcw,
  Volume2,
  Keyboard,
  Plus,
  Search,
  HardDrive,
  Sparkles,
  Save,
  UserCheck,
  Edit3,
  Power,
  RefreshCw,
  BookOpen,
  HelpCircle,
  X,
} from 'lucide-react';
import { jyhhUseMusicLab } from '../store/JyhhUseMusicLabStore';
import { jyhhSoundEngine } from '../audio/JyhhSoundEngine';
import { JyhhMediaImage } from '../components/JyhhMediaImage';
import { JYHH_ASSETS } from '../data/JyhhSeedData';
import { jyhhExportViaMain } from '../core/platform/JyhhExportFile';
import { jyhhUseSession } from '../core/auth/JyhhSession';
import type { JyhhAuditRow } from '../shared/JyhhAuth';
import type { JyhhPermissionKey } from '../shared/JyhhPermissions';
import { JyhhAuditPanel, JyhhRolesPanel, JyhhSecurityPanel, JyhhUsersPanel } from '../components/admin/JyhhAdminSecurityPanels';

interface JyhhAdminSettingsViewProps {
  mode: 'admin' | 'settings';
}

type JyhhAdminTab =
  | 'panel'
  | 'usuarios'
  | 'roles'
  | 'configuracion'
  | 'instituciones'
  | 'licencias'
  | 'informacion'
  | 'auditoria';

interface JyhhSystemUser {
  id: string;
  name: string;
  email: string;
  role: 'Administrador' | 'Docente' | 'Estudiante';
  groupOrDept: string;
  status: 'Activo' | 'Inactivo';
  lastAccess: string;
  avatar?: string;
}

interface JyhhInstitutionProfile {
  name: string;
  modality: string;
  responsible: string;
  address: string;
  phone: string;
  email: string;
  cycle: string;
}

interface JyhhPermissionRow {
  id: string;
  capability: string;
  admin: boolean;
  docente: boolean;
  estudiante: boolean;
}

const JYHH_INITIAL_USERS: JyhhSystemUser[] = [
  {
    id: 'usr-1',
    name: 'Carlos Mamani Quispe',
    email: 'cmamani@conservatoriopuno.edu.pe',
    role: 'Administrador',
    groupOrDept: 'Dirección Académica · Vientos Andinos',
    status: 'Activo',
    lastAccess: 'Hoy · 10:15',
    avatar: JYHH_ASSETS.teacherAvatar,
  },
  {
    id: 'usr-2',
    name: 'Elena Quispe Flores',
    email: 'equispe@conservatoriopuno.edu.pe',
    role: 'Docente',
    groupOrDept: 'Cátedra de Charango y Cuerdas',
    status: 'Activo',
    lastAccess: 'Hoy · 09:42',
  },
  {
    id: 'usr-3',
    name: 'Lucía Condori Apaza',
    email: 'lcondori@conservatoriopuno.edu.pe',
    role: 'Estudiante',
    groupOrDept: 'Grupo A · Zampoña / Siku',
    status: 'Activo',
    lastAccess: 'Hoy · 09:30',
    avatar: JYHH_ASSETS.studentLuciaAvatar,
  },
  {
    id: 'usr-4',
    name: 'Camila Quispe Mendoza',
    email: 'cquispe@conservatoriopuno.edu.pe',
    role: 'Estudiante',
    groupOrDept: 'Grupo A · Charango',
    status: 'Activo',
    lastAccess: 'Ayer · 17:20',
  },
  {
    id: 'usr-5',
    name: 'Mateo Condori Vilca',
    email: 'mcondori@conservatoriopuno.edu.pe',
    role: 'Estudiante',
    groupOrDept: 'Grupo B · Bombo Andino',
    status: 'Activo',
    lastAccess: '22 Nov 2026',
  },
  {
    id: 'usr-6',
    name: 'Diego Apaza Huanca',
    email: 'dapaza@conservatoriopuno.edu.pe',
    role: 'Estudiante',
    groupOrDept: 'Grupo C · Saxofón',
    status: 'Inactivo',
    lastAccess: '14 Nov 2026',
  },
];

const JYHH_INITIAL_PERMISSIONS: JyhhPermissionRow[] = [
  { id: 'perm-1', capability: 'Crear y editar cursos y lecciones', admin: true, docente: true, estudiante: false },
  { id: 'perm-2', capability: 'Calificar grabaciones y rúbricas', admin: true, docente: true, estudiante: false },
  { id: 'perm-3', capability: 'Usar Aula Musical, metrónomo y partituras', admin: true, docente: true, estudiante: true },
  { id: 'perm-4', capability: 'Gestionar inventario de instrumentos', admin: true, docente: true, estudiante: false },
  { id: 'perm-5', capability: 'Exportar/Importar paquetes .pmcourse', admin: true, docente: true, estudiante: false },
  { id: 'perm-6', capability: 'Administrar usuarios, roles y licencias', admin: true, docente: false, estudiante: false },
];

const JYHH_INITIAL_INSTITUTION: JyhhInstitutionProfile = {
  name: 'Conservatorio Regional de Música de Puno',
  modality: 'Presencial y Semipresencial (Altiplano)',
  responsible: 'Prof. Carlos Mamani Quispe',
  address: 'Jr. Deustua 418, Cercado de Puno, Perú',
  phone: '+51 (051) 364-820',
  email: 'academico@conservatoriopuno.edu.pe',
  cycle: 'Ciclo 2026 - II',
};

function jyhhToSystemUser(jyhhU: import('../shared/JyhhAuth').JyhhAccountSummary): JyhhSystemUser {
  return {
    id: jyhhU.id,
    name: jyhhU.displayName,
    email: jyhhU.email ?? jyhhU.username,
    role: jyhhU.role === 'admin' ? 'Administrador' : jyhhU.role === 'docente' ? 'Docente' : 'Estudiante',
    groupOrDept: jyhhU.groupOrDept ?? '—',
    status: jyhhU.status === 'activo' ? 'Activo' : 'Inactivo',
    lastAccess: jyhhU.lastLoginAt ?? 'Sin acceso',
  };
}

export const JyhhAdminSettingsView: React.FC<JyhhAdminSettingsViewProps> = ({ mode: jyhhMode }) => {
  const {
    instruments: jyhhInstruments,
    courses: jyhhCourses,
    students: jyhhStudents,
    assessments: jyhhAssessments,
    activeRole: jyhhActiveRole,
    setActiveRole: jyhhSetActiveRole,
    setRoute: jyhhSetRoute,
    resetDemoData: jyhhResetDemoData,
    showToast: jyhhShowToast,
  } = jyhhUseMusicLab();

  const [jyhhTab, jyhhSetTab] = useState<JyhhAdminTab>(jyhhMode === 'settings' ? 'configuracion' : 'panel');
  const jyhhSession = jyhhUseSession();
  const jyhhSecure = jyhhSession.mode === 'electron';
  const [jyhhRecentAudit, jyhhSetRecentAudit] = useState<JyhhAuditRow[] | null>(null);

  useEffect(() => {
    jyhhSetTab(jyhhMode === 'settings' ? 'configuracion' : 'panel');
  }, [jyhhMode]);

  useEffect(() => {
    if (!jyhhSecure) return;
    const jyhhAdmin = window.punoDesktop?.admin;
    if (!jyhhAdmin) return;
    if (jyhhSession.can('users.manage')) {
      void jyhhAdmin.listUsers().then((jyhhR) => {
        if (jyhhR.ok) jyhhSetUsers(jyhhR.value.map(jyhhToSystemUser));
      });
    }
    if (jyhhSession.can('audit.view')) {
      void jyhhAdmin.listAudit({ limit: 4 }).then((jyhhR) => {
        if (jyhhR.ok) jyhhSetRecentAudit(jyhhR.value.rows);
      });
    }
  }, [jyhhSecure, jyhhTab]);

  const [jyhhInstitution, jyhhSetInstitution] = useState<JyhhInstitutionProfile>(JYHH_INITIAL_INSTITUTION);
  const [jyhhInstDraft, jyhhSetInstDraft] = useState<JyhhInstitutionProfile>(JYHH_INITIAL_INSTITUTION);

  const [jyhhUsers, jyhhSetUsers] = useState<JyhhSystemUser[]>(JYHH_INITIAL_USERS);
  const [jyhhUserSearch, jyhhSetUserSearch] = useState('');
  const [jyhhUserRoleFilter, jyhhSetUserRoleFilter] = useState<string>('Todos');
  const [jyhhUserStatusFilter, jyhhSetUserStatusFilter] = useState<string>('Todos');
  const [jyhhShowNewUserForm, jyhhSetShowNewUserForm] = useState(false);
  const [jyhhEditingUserId, jyhhSetEditingUserId] = useState<string | null>(null);
  const [jyhhNewUserName, jyhhSetNewUserName] = useState('');
  const [jyhhNewUserEmail, jyhhSetNewUserEmail] = useState('');
  const [jyhhNewUserRole, jyhhSetNewUserRole] = useState<JyhhSystemUser['role']>('Docente');
  const [jyhhNewUserGroup, jyhhSetNewUserGroup] = useState('Cátedra de Música Andina');

  const [jyhhRoleProfilePreset, jyhhSetRoleProfilePreset] = useState('Conservatorio Regional');
  const [jyhhPermissions, jyhhSetPermissions] = useState<JyhhPermissionRow[]>(JYHH_INITIAL_PERMISSIONS);

  const [jyhhThemeMode, jyhhSetThemeMode] = useState<'oscuro' | 'alto-contraste'>('oscuro');
  const [jyhhFontScale, jyhhSetFontScale] = useState<'compacta' | 'normal' | 'amplia'>('normal');
  const [jyhhAccentChoice, jyhhSetAccentChoice] = useState<'oro' | 'ambar'>('oro');
  const [jyhhUiLanguage, jyhhSetUiLanguage] = useState('Español (Perú)');
  const [jyhhRegionFormat, jyhhSetRegionFormat] = useState('Puno / América-Lima (UTC-5)');
  const [jyhhVolume, jyhhSetVolume] = useState(() => Math.round(jyhhSoundEngine.getVolume() * 100));
  const [jyhhAudioInput, jyhhSetAudioInput] = useState('Micrófono integrado Realtek');
  const [jyhhAudioOutput, jyhhSetAudioOutput] = useState('Altavoces / Salida de estudio');
  const [jyhhDefaultBpm, jyhhSetDefaultBpm] = useState(72);
  const [jyhhTuningRef, jyhhSetTuningRef] = useState('440');
  const [jyhhAutoOfflineBackup, jyhhSetAutoOfflineBackup] = useState(true);
  const [jyhhCompactSidebar, jyhhSetCompactSidebar] = useState(false);
  const [jyhhLocalStorageRoot, jyhhSetLocalStorageRoot] = useState('D:\\PunoMusicLab\\');

  const [jyhhLicenseEdition, jyhhSetLicenseEdition] = useState<'Individual' | 'Profesional' | 'Institucional'>('Institucional');
  const [jyhhLicenseType, jyhhSetLicenseType] = useState('Ejemplo demostrativo');
  const [jyhhLicenseId, jyhhSetLicenseId] = useState('PML-DEMO-****-4821');
  const [jyhhLicenseKeyInput, jyhhSetLicenseKeyInput] = useState('');

  const [jyhhSupportModal, jyhhSetSupportModal] = useState<'none' | 'manual' | 'faq'>('none');

  const jyhhHandleActivateLicense = (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    const jyhhCleaned = jyhhLicenseKeyInput.trim().toUpperCase();
    if (jyhhCleaned.length < 8 || !jyhhCleaned.startsWith('PML-')) {
      jyhhShowToast('Ingresa una clave válida con formato PML-XXXX-XXXX-XXXX.');
      return;
    }
    const jyhhNextEdition: 'Individual' | 'Profesional' | 'Institucional' = jyhhCleaned.includes('IND')
      ? 'Individual'
      : jyhhCleaned.includes('PRO')
      ? 'Profesional'
      : 'Institucional';
    const jyhhTail = jyhhCleaned.slice(-4).replace(/[^A-Z0-9]/g, 'X') || '2026';
    jyhhSetLicenseEdition(jyhhNextEdition);
    jyhhSetLicenseType('Activada localmente');
    jyhhSetLicenseId(`PML-ACTV-****-${jyhhTail}`);
    jyhhSetLicenseKeyInput('');
    jyhhShowToast(`Licencia ${jyhhNextEdition} activada correctamente en este equipo.`);
  };

  const jyhhHandleExportTechnicalLog = () => {
    void jyhhExportViaMain('technicalLog').then((jyhhR) => {
      if (jyhhR.handled) jyhhShowToast(jyhhR.saved ? 'Registro técnico exportado correctamente.' : jyhhR.error ?? 'Exportación cancelada.');
      else jyhhExportTechnicalLogInBrowser();
    });
  };

  const jyhhExportTechnicalLogInBrowser = () => {
    const jyhhLogContent = [
      'PUNO MUSICLAB DESKTOP — REGISTRO TÉCNICO LOCAL (v2.4.1)',
      `Institución: ${jyhhInstitution.name}`,
      `Edición de licencia: ${jyhhLicenseEdition} (${jyhhLicenseId})`,
      '------------------------------------------------------------',
      '[2026-11-24 07:10] Sistema iniciado en modo local.',
      '[2026-11-24 07:10] Base de datos SQLite verificada (0 errores críticos).',
      '[2026-11-24 07:11] Motor Web Audio API calibrado (440 Hz).',
      '[2026-11-24 07:12] Sin incidencias registradas.',
    ].join('\n');
    const jyhhBlob = new Blob([jyhhLogContent], { type: 'text/plain;charset=utf-8' });
    const jyhhUrl = URL.createObjectURL(jyhhBlob);
    const jyhhA = document.createElement('a');
    jyhhA.href = jyhhUrl;
    jyhhA.download = 'puno-musiclab-registro-tecnico.log';
    jyhhA.click();
    URL.revokeObjectURL(jyhhUrl);
    jyhhShowToast('Registro técnico exportado correctamente.');
  };

  const jyhhHandleDownloadLocalManual = () => {
    void jyhhExportViaMain('manual').then((jyhhR) => {
      if (jyhhR.handled) jyhhShowToast(jyhhR.saved ? 'Guía de usuario descargada localmente.' : jyhhR.error ?? 'Descarga cancelada.');
      else jyhhDownloadManualInBrowser();
    });
  };

  const jyhhDownloadManualInBrowser = () => {
    const jyhhManualText = [
      'MANUAL DE USUARIO — PUNO MUSICLAB DESKTOP v2.4.1',
      '==================================================',
      '1. Gestión de Cursos y Lecciones: Crea planes de estudio por instrumento andino.',
      '2. Aula de Música: Usa el reproductor multi-timbre, metrónomo, partituras y grabadora.',
      '3. Funcionamiento Offline: Exporta cursos (.pmcourse), progreso (.pmlprogress) y copias (.pmlbak).',
      '4. Administración: Configura roles (Administrador, Docente, Estudiante) y preferencias de audio.',
    ].join('\n');
    const jyhhBlob = new Blob([jyhhManualText], { type: 'text/plain;charset=utf-8' });
    const jyhhUrl = URL.createObjectURL(jyhhBlob);
    const jyhhA = document.createElement('a');
    jyhhA.href = jyhhUrl;
    jyhhA.download = 'Manual_Usuario_PunoMusicLab_v2.4.1.txt';
    jyhhA.click();
    URL.revokeObjectURL(jyhhUrl);
    jyhhShowToast('Guía de usuario descargada localmente.');
  };

  const jyhhTeachersCount = jyhhUsers.filter((jyhhU) => jyhhU.role === 'Docente' || jyhhU.role === 'Administrador').length;
  const jyhhStudentsCountTotal = jyhhStudents.length;

  const jyhhFilteredUsers = jyhhUsers.filter((jyhhU) => {
    const jyhhQ = jyhhUserSearch.trim().toLowerCase();
    const jyhhMatchQuery =
      !jyhhQ ||
      jyhhU.name.toLowerCase().includes(jyhhQ) ||
      jyhhU.email.toLowerCase().includes(jyhhQ) ||
      jyhhU.groupOrDept.toLowerCase().includes(jyhhQ);
    const jyhhMatchRole = jyhhUserRoleFilter === 'Todos' || jyhhU.role === jyhhUserRoleFilter;
    const jyhhMatchStatus = jyhhUserStatusFilter === 'Todos' || jyhhU.status === jyhhUserStatusFilter;
    return jyhhMatchQuery && jyhhMatchRole && jyhhMatchStatus;
  });

  const jyhhHandleSaveUserForm = (jyhhE: React.FormEvent) => {
    jyhhE.preventDefault();
    if (!jyhhNewUserName.trim() || !jyhhNewUserEmail.trim()) {
      jyhhShowToast('Completa el nombre completo y correo del usuario.');
      return;
    }
    if (jyhhEditingUserId) {
      jyhhSetUsers((jyhhPrev) =>
        jyhhPrev.map((jyhhU) =>
          jyhhU.id === jyhhEditingUserId
            ? {
                ...jyhhU,
                name: jyhhNewUserName.trim(),
                email: jyhhNewUserEmail.trim(),
                role: jyhhNewUserRole,
                groupOrDept: jyhhNewUserGroup.trim() || jyhhU.groupOrDept,
              }
            : jyhhU
        )
      );
      jyhhShowToast(`Usuario "${jyhhNewUserName.trim()}" actualizado.`);
    } else {
      const jyhhCreated: JyhhSystemUser = {
        id: `usr-${Date.now()}`,
        name: jyhhNewUserName.trim(),
        email: jyhhNewUserEmail.trim(),
        role: jyhhNewUserRole,
        groupOrDept: jyhhNewUserGroup.trim() || 'Conservatorio Puno',
        status: 'Activo',
        lastAccess: 'Recién creado',
      };
      jyhhSetUsers((jyhhPrev) => [jyhhCreated, ...jyhhPrev]);
      jyhhShowToast(`Usuario "${jyhhCreated.name}" registrado con rol ${jyhhCreated.role}.`);
    }
    jyhhSetEditingUserId(null);
    jyhhSetNewUserName('');
    jyhhSetNewUserEmail('');
    jyhhSetNewUserGroup('Cátedra de Música Andina');
    jyhhSetShowNewUserForm(false);
  };

  const jyhhHandleEditUser = (jyhhUser: JyhhSystemUser) => {
    jyhhSetEditingUserId(jyhhUser.id);
    jyhhSetNewUserName(jyhhUser.name);
    jyhhSetNewUserEmail(jyhhUser.email);
    jyhhSetNewUserRole(jyhhUser.role);
    jyhhSetNewUserGroup(jyhhUser.groupOrDept);
    jyhhSetShowNewUserForm(true);
  };

  const jyhhHandleToggleUserStatus = (jyhhId: string) => {
    jyhhSetUsers((jyhhPrev) =>
      jyhhPrev.map((jyhhU) =>
        jyhhU.id === jyhhId ? { ...jyhhU, status: jyhhU.status === 'Activo' ? 'Inactivo' : 'Activo' } : jyhhU
      )
    );
    jyhhShowToast('Estado de acceso actualizado.');
  };

  const jyhhTogglePermissionCell = (
    jyhhId: string,
    jyhhColumn: 'admin' | 'docente' | 'estudiante'
  ) => {
    jyhhSetPermissions((jyhhPrev) =>
      jyhhPrev.map((jyhhRow) => (jyhhRow.id === jyhhId ? { ...jyhhRow, [jyhhColumn]: !jyhhRow[jyhhColumn] } : jyhhRow))
    );
  };

  const jyhhHandleExportJson = () => {
    void jyhhExportViaMain('institutional').then((jyhhR) => {
      if (jyhhR.handled) jyhhShowToast(jyhhR.saved ? 'Respaldo institucional exportado en formato JSON.' : jyhhR.error ?? 'Exportación cancelada.');
      else jyhhExportInstitutionalInBrowser();
    });
  };

  const jyhhExportInstitutionalInBrowser = () => {
    const jyhhPayload = {
      exportedAt: new Date().toISOString(),
      institution: jyhhInstitution,
      usersCount: jyhhUsers.length,
      counts: {
        instruments: jyhhInstruments.length,
        courses: jyhhCourses.length,
        students: jyhhStudents.length,
        assessments: jyhhAssessments.length,
      },
    };
    const jyhhBlob = new Blob([JSON.stringify(jyhhPayload, null, 2)], { type: 'application/json' });
    const jyhhUrl = URL.createObjectURL(jyhhBlob);
    const jyhhA = document.createElement('a');
    jyhhA.href = jyhhUrl;
    jyhhA.download = 'puno-musiclab-respaldo-institucional-2026.json';
    jyhhA.click();
    URL.revokeObjectURL(jyhhUrl);
    jyhhShowToast('Respaldo institucional exportado en formato JSON.');
  };

  const JYHH_TAB_PERMISSION: Partial<Record<JyhhAdminTab, JyhhPermissionKey>> = {
    panel: 'users.manage',
    usuarios: 'users.manage',
    roles: 'roles.manage',
    instituciones: 'settings.manage',
    licencias: 'license.manage',
    auditoria: 'audit.view',
  };
  const JYHH_ALL_TABS: Array<{ id: JyhhAdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'panel', label: 'Panel', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'usuarios', label: 'Usuarios', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'roles', label: 'Roles y Permisos', icon: <Lock className="w-3.5 h-3.5" /> },
    { id: 'configuracion', label: 'Configuración', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'instituciones', label: 'Instituciones', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'licencias', label: 'Licencias', icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'informacion', label: 'Información', icon: <Info className="w-3.5 h-3.5" /> },
  ];
  if (jyhhSecure) JYHH_ALL_TABS.splice(3, 0, { id: 'auditoria', label: 'Auditoría', icon: <ShieldCheck className="w-3.5 h-3.5" /> });
  const JYHH_TABS = JYHH_ALL_TABS.filter((jyhhT) => !jyhhSecure || !JYHH_TAB_PERMISSION[jyhhT.id] || jyhhSession.can(JYHH_TAB_PERMISSION[jyhhT.id]!));

  return (
    <div className="flex flex-col gap-5">
      
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-on-surface">
            Administración y configuración del conservatorio
          </h2>
          <p className="font-body text-[13px] text-on-surface-muted">
            Control institucional de usuarios, permisos por rol, audio del sistema, sede académica y licenciamiento local.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded bg-surface-panel border border-outline font-label text-[12px] font-semibold text-on-surface whitespace-nowrap shrink-0">
            Vista activa: <strong className="text-primary">{jyhhSecure && jyhhSession.user ? jyhhSession.user.roleName : jyhhActiveRole === 'docente' ? 'Docente' : 'Estudiante'}</strong>
          </span>
        </div>
      </section>

      
      <nav
        aria-label="Secciones de administración y configuración"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-outline"
      >
        {JYHH_TABS.map((jyhhT) => {
          const jyhhActive = jyhhTab === jyhhT.id;
          return (
            <button
              key={jyhhT.id}
              type="button"
              onClick={() => jyhhSetTab(jyhhT.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                jyhhActive
                  ? 'bg-surface-panel text-primary border-primary'
                  : 'text-on-surface-muted border-transparent hover:text-on-surface hover:bg-surface-panel/50'
              }`}
            >
              {jyhhT.icon}
              <span>{jyhhT.label}</span>
            </button>
          );
        })}
      </nav>

      
      {jyhhTab === 'panel' && (
        <div className="flex flex-col gap-5">
          
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de usuarios</span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {jyhhUsers.length} cuentas
              </span>
              <span className="font-mono text-[11px] text-success tabular-nums">
                {jyhhUsers.filter((jyhhU) => jyhhU.status === 'Activo').length} activas
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de docentes</span>
              <span className="font-headline text-[24px] font-bold text-primary tabular-nums">
                {jyhhTeachersCount} docentes
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Vientos, Cuerdas y Percusión
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de estudiantes</span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {jyhhStudentsCountTotal} matriculados
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                {jyhhCourses.length} cursos activos
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Institución registrada</span>
              <span className="font-headline text-[16px] font-bold text-on-surface truncate">
                {jyhhInstitution.name}
              </span>
              <span className="font-mono text-[11px] text-primary">{jyhhInstitution.cycle}</span>
            </article>
          </section>

          
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted block">
                  Licencia institucional
                </span>
                <span className="font-headline text-[17px] font-bold text-success">
                  Licencia Activa · Perpetua
                </span>
                <span className="font-mono text-[11px] text-on-surface-muted">
                  Clave: PML-2026-PUNO-8841
                </span>
              </div>
              <KeyRound className="w-6 h-6 text-success" />
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted block">
                  Versión del sistema
                </span>
                <span className="font-headline text-[17px] font-bold text-on-surface">
                  v2.4.1 Desktop
                </span>
                <span className="font-mono text-[11px] text-on-surface-muted">
                  Compilación Windows estable
                </span>
              </div>
              <Sparkles className="w-6 h-6 text-primary" />
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex items-center justify-between">
              <div>
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted block">
                  Almacenamiento local
                </span>
                <span className="font-headline text-[17px] font-bold text-on-surface">
                  SQLite Local · 18.4 GB
                </span>
                <span className="font-mono text-[11px] text-on-surface-muted">
                  142.8 GB disponibles
                </span>
              </div>
              <HardDrive className="w-6 h-6 text-primary" />
            </article>
          </section>

          
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <section className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {[
                {
                  label: 'Gestión de Usuarios',
                  desc: 'Crear cuentas, editar docentes y activar o suspender accesos.',
                  action: () => jyhhSetTab('usuarios'),
                  icon: <Users className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Roles y Permisos',
                  desc: 'Definir capacidades de Administrador, Docente y Estudiante.',
                  action: () => jyhhSetTab('roles'),
                  icon: <Lock className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Instituciones y Sede',
                  desc: 'Actualizar datos del conservatorio, ciclo y docentes adscritos.',
                  action: () => jyhhSetTab('instituciones'),
                  icon: <Building2 className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Configuración de Sistema',
                  desc: 'Ajustar volumen maestro Web Audio, diapasón y apariencia.',
                  action: () => jyhhSetTab('configuracion'),
                  icon: <Sliders className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Licencias y Respaldo',
                  desc: 'Consultar puestos autorizados, exportar JSON o reiniciar demo.',
                  action: () => jyhhSetTab('licencias'),
                  icon: <KeyRound className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Centro de Funcionamiento Offline',
                  desc: 'Abrir exportación .pmcourse, copias .pmlbak y disco local.',
                  action: () => jyhhSetRoute('offline'),
                  icon: <HardDrive className="w-5 h-5 text-primary" />,
                },
              ].map((jyhhItem) => (
                <button
                  key={jyhhItem.label}
                  type="button"
                  onClick={jyhhItem.action}
                  className="text-left bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary transition-colors flex items-start gap-3"
                >
                  <div className="p-2 rounded bg-surface border border-outline shrink-0">
                    {jyhhItem.icon}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-headline text-[14px] font-bold text-on-surface">
                      {jyhhItem.label}
                    </span>
                    <span className="font-body text-[12px] text-on-surface-muted leading-snug">
                      {jyhhItem.desc}
                    </span>
                  </div>
                </button>
              ))}
            </section>

            <section className="xl:col-span-5 bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Actividad administrativa reciente
              </h3>
              <ul className="divide-y divide-outline-subtle text-[12px]">
                {(jyhhSecure && jyhhRecentAudit
                  ? jyhhRecentAudit.map((jyhhR) => ({
                      title: jyhhR.action,
                      meta: `${jyhhR.actorUsername ?? 'sistema'} · ${jyhhR.outcome === 'ok' ? 'correcto' : jyhhR.outcome === 'denied' ? 'rechazado' : jyhhR.outcome === 'error' ? 'fallido' : 'cancelado'}`,
                      time: new Date(jyhhR.occurredAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
                    }))
                  : [
                  {
                    title: 'Perfil de vista de prueba actualizado',
                    meta: `Rol activo actual: ${jyhhActiveRole === 'docente' ? 'Docente' : 'Estudiante'}`,
                    time: 'Hoy',
                  },
                  {
                    title: 'Copia automática .pmlbak verificada',
                    meta: 'PML_Respaldo_2026_11_24.pmlbak',
                    time: '09:40',
                  },
                  {
                    title: 'Ciclo académico validado',
                    meta: `${jyhhInstitution.cycle} · ${jyhhInstitution.name}`,
                    time: 'Ayer',
                  },
                  {
                    title: 'Matriz de permisos institucional confirmada',
                    meta: '6 capacidades activas en 3 roles',
                    time: '21 Nov',
                  },
                ]).map((jyhhAct) => (
                  <li key={jyhhAct.title} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <span className="font-label font-semibold text-on-surface block">
                        {jyhhAct.title}
                      </span>
                      <span className="text-on-surface-muted">{jyhhAct.meta}</span>
                    </div>
                    <span className="font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                      {jyhhAct.time}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      
      {jyhhSecure && jyhhTab === 'usuarios' && jyhhSession.can('users.manage') && <JyhhUsersPanel onChanged={(jyhhList) => jyhhSetUsers(jyhhList.map(jyhhToSystemUser))} />}
      {!jyhhSecure && jyhhTab === 'usuarios' && (
        <div className="flex flex-col gap-5">
          
          <section className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <UserCheck className="w-5 h-5 text-primary shrink-0" />
              <div>
                <span className="font-headline text-[14px] font-bold text-on-surface block">
                  Simulación rápida de vista por rol en la aplicación
                </span>
                <span className="font-body text-[12px] text-on-surface-muted">
                  Alterna entre la vista de Docente (Prof. Carlos Mamani) y Estudiante (Lucía Condori).
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => jyhhSetActiveRole('docente')}
                className={`px-3.5 py-1.5 rounded font-label text-[12px] font-semibold border whitespace-nowrap shrink-0 ${
                  jyhhActiveRole === 'docente'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface border-outline text-on-surface hover:border-primary'
                }`}
              >
                Vista Docente
              </button>
              <button
                type="button"
                onClick={() => jyhhSetActiveRole('estudiante')}
                className={`px-3.5 py-1.5 rounded font-label text-[12px] font-semibold border whitespace-nowrap shrink-0 ${
                  jyhhActiveRole === 'estudiante'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface border-outline text-on-surface hover:border-primary'
                }`}
              >
                Vista Estudiante
              </button>
            </div>
          </section>

          
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jyhhUserSearch}
                  onChange={(jyhhE) => jyhhSetUserSearch(jyhhE.target.value)}
                  placeholder="Buscar usuario, correo o grupo..."
                  className="w-full pl-9 pr-3 py-2 rounded bg-surface-panel border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <select
                value={jyhhUserRoleFilter}
                onChange={(jyhhE) => jyhhSetUserRoleFilter(jyhhE.target.value)}
                className="px-3 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px]"
              >
                <option value="Todos">Todos los roles</option>
                <option value="Administrador">Administrador</option>
                <option value="Docente">Docente</option>
                <option value="Estudiante">Estudiante</option>
              </select>

              <select
                value={jyhhUserStatusFilter}
                onChange={(jyhhE) => jyhhSetUserStatusFilter(jyhhE.target.value)}
                className="px-3 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px]"
              >
                <option value="Todos">Todos los estados</option>
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                jyhhSetEditingUserId(null);
                jyhhSetNewUserName('');
                jyhhSetNewUserEmail('');
                jyhhSetShowNewUserForm((jyhhPrev) => !jyhhPrev);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Crear usuario</span>
            </button>
          </section>

          
          {jyhhShowNewUserForm && (
            <form
              onSubmit={jyhhHandleSaveUserForm}
              className="bg-surface-panel border border-primary/50 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
            >
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre completo
                </label>
                <input
                  type="text"
                  value={jyhhNewUserName}
                  onChange={(jyhhE) => jyhhSetNewUserName(jyhhE.target.value)}
                  placeholder="Ej. Rosaura Choque Tito"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Correo institucional
                </label>
                <input
                  type="email"
                  value={jyhhNewUserEmail}
                  onChange={(jyhhE) => jyhhSetNewUserEmail(jyhhE.target.value)}
                  placeholder="usuario@conservatoriopuno.edu.pe"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Rol
                </label>
                <select
                  value={jyhhNewUserRole}
                  onChange={(jyhhE) => jyhhSetNewUserRole(jyhhE.target.value as JyhhSystemUser['role'])}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                >
                  <option value="Docente">Docente</option>
                  <option value="Estudiante">Estudiante</option>
                  <option value="Administrador">Administrador</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                >
                  {jyhhEditingUserId ? 'Actualizar' : 'Guardar usuario'}
                </button>
                <button
                  type="button"
                  onClick={() => jyhhSetShowNewUserForm(false)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface-muted text-[12px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          
          <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                    <th className="px-5 py-3">Usuario</th>
                    <th className="px-4 py-3">Rol</th>
                    <th className="px-4 py-3">Área / Grupo</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Último acceso</th>
                    <th className="px-5 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle text-[13px]">
                  {jyhhFilteredUsers.map((jyhhU) => (
                    <tr key={jyhhU.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <JyhhMediaImage
                            src={jyhhU.avatar}
                            alt={jyhhU.name}
                            fallbackTitle={jyhhU.name}
                            variant="avatar"
                            className="w-9 h-9 rounded-full object-cover shrink-0 border border-outline"
                          />
                          <div className="min-w-0">
                            <span className="font-headline font-bold text-on-surface block truncate">
                              {jyhhU.name}
                            </span>
                            <span className="font-mono text-[11px] text-on-surface-muted block truncate">
                              {jyhhU.email}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${
                            jyhhU.role === 'Administrador'
                              ? 'bg-primary-muted/60 text-primary'
                              : jyhhU.role === 'Docente'
                              ? 'bg-info/15 text-info'
                              : 'bg-surface border border-outline text-on-surface-muted'
                          }`}
                        >
                          {jyhhU.role}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-on-surface-muted">{jyhhU.groupOrDept}</td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                            jyhhU.status === 'Activo'
                              ? 'bg-success/15 text-success'
                              : 'bg-error/15 text-error'
                          }`}
                        >
                          {jyhhU.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                        {jyhhU.lastAccess}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => jyhhHandleEditUser(jyhhU)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label font-semibold text-on-surface hover:border-primary"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => jyhhHandleToggleUserStatus(jyhhU.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label font-semibold text-on-surface-muted hover:text-primary hover:border-primary"
                          >
                            <Power className="w-3 h-3" />
                            <span>{jyhhU.status === 'Activo' ? 'Desactivar' : 'Activar'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      
      {jyhhSecure && jyhhTab === 'roles' && jyhhSession.can('roles.manage') && <JyhhRolesPanel />}
      {jyhhSecure && jyhhTab === 'auditoria' && jyhhSession.can('audit.view') && <JyhhAuditPanel />}
      {!jyhhSecure && jyhhTab === 'roles' && (
        <div className="flex flex-col gap-5">
          <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="font-label text-[13px] font-semibold text-on-surface">
                Perfil institucional:
              </label>
              <select
                value={jyhhRoleProfilePreset}
                onChange={(jyhhE) => jyhhSetRoleProfilePreset(jyhhE.target.value)}
                className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-body text-[13px]"
              >
                <option value="Conservatorio Regional">Conservatorio Regional</option>
                <option value="Escuela de Música Rural">Escuela de Música Rural</option>
                <option value="Taller Comunitario Altiplano">Taller Comunitario Altiplano</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  jyhhSetPermissions(JYHH_INITIAL_PERMISSIONS);
                  jyhhShowToast('Permisos restaurados a valores base.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar permisos base</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  jyhhShowToast(`Matriz de permisos para "${jyhhRoleProfilePreset}" guardada.`)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar matriz de permisos</span>
              </button>
            </div>
          </section>

          <section className="bg-surface-panel border border-outline rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline bg-surface-subtle font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
                    <th className="px-5 py-3.5">Capacidad del sistema</th>
                    <th className="px-4 py-3.5 text-center">Administrador</th>
                    <th className="px-4 py-3.5 text-center">Docente</th>
                    <th className="px-4 py-3.5 text-center">Estudiante</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle text-[13px]">
                  {jyhhPermissions.map((jyhhRow) => (
                    <tr key={jyhhRow.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5 font-medium text-on-surface">
                        {jyhhRow.capability}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={jyhhRow.admin}
                          onChange={() => jyhhTogglePermissionCell(jyhhRow.id, 'admin')}
                          className="w-4 h-4 accent-[#F5C518] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={jyhhRow.docente}
                          onChange={() => jyhhTogglePermissionCell(jyhhRow.id, 'docente')}
                          className="w-4 h-4 accent-[#F5C518] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={jyhhRow.estudiante}
                          onChange={() => jyhhTogglePermissionCell(jyhhRow.id, 'estudiante')}
                          className="w-4 h-4 accent-[#F5C518] cursor-pointer"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      
      {jyhhSecure && jyhhTab === 'configuracion' && jyhhSession.can('settings.manage') && <JyhhSecurityPanel />}
      {jyhhTab === 'configuracion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 flex flex-col gap-5">
            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Apariencia visual
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Tema de interfaz
                  </label>
                  <select
                    value={jyhhThemeMode}
                    onChange={(jyhhE) => jyhhSetThemeMode(jyhhE.target.value as 'oscuro' | 'alto-contraste')}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="oscuro">Oscuro Estudio (Predeterminado)</option>
                    <option value="alto-contraste">Oscuro Alto Contraste</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Escala tipográfica
                  </label>
                  <select
                    value={jyhhFontScale}
                    onChange={(jyhhE) =>
                      jyhhSetFontScale(jyhhE.target.value as 'compacta' | 'normal' | 'amplia')
                    }
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="compacta">Compacta (95%)</option>
                    <option value="normal">Estándar (100%)</option>
                    <option value="amplia">Amplia (110%)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Color de acento
                  </label>
                  <select
                    value={jyhhAccentChoice}
                    onChange={(jyhhE) => jyhhSetAccentChoice(jyhhE.target.value as 'oro' | 'ambar')}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="oro">Oro Altiplano (#F5C518)</option>
                    <option value="ambar">Ámbar Solar</option>
                  </select>
                </div>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Idioma y región
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Idioma principal
                  </label>
                  <select
                    value={jyhhUiLanguage}
                    onChange={(jyhhE) => jyhhSetUiLanguage(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Español (Perú)">Español (Perú)</option>
                    <option value="Español / Quechua (Glosario)">Español + Glosario Quechua</option>
                    <option value="Español / Aimara (Glosario)">Español + Glosario Aimara</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Zona horaria y formato
                  </label>
                  <input
                    type="text"
                    value={jyhhRegionFormat}
                    onChange={(jyhhE) => jyhhSetRegionFormat(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Audio, afinación y grabación
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    jyhhSoundEngine.playDemoForTimbre('zampona');
                    jyhhShowToast('Prueba sonora Web Audio ejecutada.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-primary hover:border-primary"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Probar sonido</span>
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-label font-semibold text-on-surface">
                    Volumen maestro de estudio
                  </span>
                  <span className="font-mono font-bold text-primary tabular-nums">{jyhhVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={jyhhVolume}
                  onChange={(jyhhE) => {
                    const jyhhV = Number(jyhhE.target.value);
                    jyhhSetVolume(jyhhV);
                    jyhhSoundEngine.setVolume(jyhhV / 100);
                  }}
                  className="w-full accent-[#F5C518]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Dispositivo de entrada
                  </label>
                  <select
                    value={jyhhAudioInput}
                    onChange={(jyhhE) => jyhhSetAudioInput(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Micrófono integrado Realtek">Micrófono integrado Realtek</option>
                    <option value="Interfaz USB Focusrite Scarlett">Interfaz USB de estudio</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Dispositivo de salida
                  </label>
                  <select
                    value={jyhhAudioOutput}
                    onChange={(jyhhE) => jyhhSetAudioOutput(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="Altavoces / Salida de estudio">Altavoces / Salida de estudio</option>
                    <option value="Audífonos de monitoreo">Audífonos de monitoreo</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Tempo predeterminado (BPM)
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={200}
                    value={jyhhDefaultBpm}
                    onChange={(jyhhE) => jyhhSetDefaultBpm(Number(jyhhE.target.value) || 72)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Diapasón de referencia (La4)
                  </label>
                  <select
                    value={jyhhTuningRef}
                    onChange={(jyhhE) => jyhhSetTuningRef(jyhhE.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                  >
                    <option value="440">440 Hz (Estándar)</option>
                    <option value="442">442 Hz (Sinfónico)</option>
                    <option value="432">432 Hz (Tradicional)</option>
                  </select>
                </div>
              </div>
            </article>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-5">
            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Institución vinculada
                </h3>
                <button
                  type="button"
                  onClick={() => jyhhSetTab('instituciones')}
                  className="text-[12px] font-label font-semibold text-primary hover:underline"
                >
                  Editar sede
                </button>
              </div>
              <div className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-1 text-[12px]">
                <span className="font-headline text-[14px] font-bold text-on-surface">
                  {jyhhInstitution.name}
                </span>
                <span className="text-on-surface-muted">{jyhhInstitution.modality}</span>
                <span className="font-mono text-[11px] text-primary">{jyhhInstitution.cycle}</span>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Aplicación y rutas locales
              </h3>
              <label className="flex items-center justify-between gap-3 text-[13px] cursor-pointer">
                <span className="text-on-surface">Copia automática al cerrar sesión</span>
                <input
                  type="checkbox"
                  checked={jyhhAutoOfflineBackup}
                  onChange={(jyhhE) => jyhhSetAutoOfflineBackup(jyhhE.target.checked)}
                  className="w-4 h-4 accent-[#F5C518]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-[13px] cursor-pointer">
                <span className="text-on-surface">Barra lateral compacta por defecto</span>
                <input
                  type="checkbox"
                  checked={jyhhCompactSidebar}
                  onChange={(jyhhE) => jyhhSetCompactSidebar(jyhhE.target.checked)}
                  className="w-4 h-4 accent-[#F5C518]"
                />
              </label>
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Directorio raíz de almacenamiento local
                </label>
                <input
                  type="text"
                  value={jyhhLocalStorageRoot}
                  onChange={(jyhhE) => jyhhSetLocalStorageRoot(jyhhE.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-outline-subtle">
                <button
                  type="button"
                  onClick={() => {
                    jyhhSetVolume(80);
                    jyhhSoundEngine.setVolume(0.8);
                    jyhhSetDefaultBpm(72);
                    jyhhSetTuningRef('440');
                    jyhhSetThemeMode('oscuro');
                    jyhhShowToast('Configuración restaurada a valores predeterminados.');
                  }}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                >
                  Restaurar predeterminados
                </button>
                <button
                  type="button"
                  onClick={() =>
                    jyhhShowToast('Configuración visual, regional y de audio guardada.')
                  }
                  className="px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                >
                  Guardar configuración
                </button>
              </div>
            </article>

            
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Keyboard className="w-5 h-5 text-primary" />
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Atajos de teclado
                </h3>
              </div>
              <ul className="divide-y divide-outline-subtle text-[13px]">
                <li className="py-2 flex items-center justify-between">
                  <span className="text-on-surface">Búsqueda global rápida</span>
                  <kbd className="px-2 py-0.5 rounded bg-surface border border-outline font-mono text-[11px] text-primary">
                    Ctrl + K
                  </kbd>
                </li>
                <li className="py-2 flex items-center justify-between">
                  <span className="text-on-surface">Cerrar ventana / menú</span>
                  <kbd className="px-2 py-0.5 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface-muted">
                    Esc
                  </kbd>
                </li>
              </ul>
            </article>
          </div>
        </div>
      )}

      
      {jyhhTab === 'instituciones' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(jyhhE) => {
              jyhhE.preventDefault();
              jyhhSetInstitution(jyhhInstDraft);
              jyhhShowToast(`Información de "${jyhhInstDraft.name}" guardada.`);
            }}
            className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-[17px] font-bold text-on-surface">
                Ficha institucional del conservatorio
              </h3>
              <span className="px-2.5 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold">
                Sede verificada
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre de la institución
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.name}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, name: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Modalidad de uso
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.modality}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, modality: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Ciclo lectivo vigente
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.cycle}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, cycle: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Responsable académico
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.responsible}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, responsible: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Teléfono institucional
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.phone}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, phone: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Correo institucional
                </label>
                <input
                  type="email"
                  value={jyhhInstDraft.email}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, email: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Dirección física
                </label>
                <input
                  type="text"
                  value={jyhhInstDraft.address}
                  onChange={(jyhhE) => jyhhSetInstDraft((jyhhP) => ({ ...jyhhP, address: jyhhE.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-outline-subtle">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover"
              >
                <Save className="w-4 h-4" />
                <span>Guardar información institucional</span>
              </button>
            </div>
          </form>

          <section className="lg:col-span-5 flex flex-col gap-5">
            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Docentes registrados en sede
              </h3>
              <ul className="divide-y divide-outline-subtle">
                {[
                  {
                    name: 'Prof. Carlos Mamani',
                    area: 'Zampoña / Siku y Vientos del Altiplano',
                    avatar: JYHH_ASSETS.teacherAvatar,
                  },
                  {
                    name: 'Prof. Elena Quispe',
                    area: 'Charango Andino y Repertorio Tradicional',
                  },
                  {
                    name: 'Prof. Marco Flores',
                    area: 'Bombo Andino, Percusión y Ensamble',
                  },
                ].map((jyhhDoc) => (
                  <li key={jyhhDoc.name} className="py-3 flex items-center gap-3">
                    <JyhhMediaImage
                      src={jyhhDoc.avatar}
                      alt={jyhhDoc.name}
                      fallbackTitle={jyhhDoc.name}
                      variant="avatar"
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-outline"
                    />
                    <div className="min-w-0">
                      <span className="font-headline text-[13px] font-bold text-on-surface block truncate">
                        {jyhhDoc.name}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted block truncate">
                        {jyhhDoc.area}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-col gap-2.5">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Grupos académicos activos
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                {(['Grupo A', 'Grupo B', 'Grupo C'] as const).map((jyhhG) => (
                  <div key={jyhhG} className="p-3 rounded bg-surface border border-outline-subtle">
                    <span className="font-headline text-[13px] font-bold text-on-surface block">
                      {jyhhG}
                    </span>
                    <span className="font-mono text-[11px] text-primary tabular-nums">
                      {jyhhStudents.filter((jyhhS) => jyhhS.group === jyhhG).length} est.
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </div>
      )}

      
      {jyhhTab === 'licencias' && (
        <div className="flex flex-col gap-5">
          
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[13px] text-on-surface-muted">
              Licenciamiento local por estación Desktop sin verificación obligatoria en línea.
            </span>
            <div className="inline-flex items-center gap-2 text-[12px] text-on-surface-muted whitespace-nowrap shrink-0">
              <Info className="w-4 h-4 text-primary" />
              <span>Datos de demostración</span>
            </div>
          </div>

          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-7 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline pb-3">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Licencia actual (Demostración)
                </h3>
                <span className="px-2.5 py-0.5 rounded bg-success/15 text-success font-label text-[11px] font-semibold whitespace-nowrap shrink-0">
                  Activa (Demo)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">Edición</span>
                  <span className="font-label font-semibold text-primary">{jyhhLicenseEdition}</span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    Tipo de licencia
                  </span>
                  <span className="font-label text-on-surface">{jyhhLicenseType}</span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    ID de licencia
                  </span>
                  <span className="font-mono text-[12px] text-on-surface tabular-nums">
                    {jyhhLicenseId}
                  </span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    Activación
                  </span>
                  <span className="font-mono text-[12px] text-on-surface tabular-nums">
                    12 Oct 2026
                  </span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    Vencimiento
                  </span>
                  <span className="font-mono text-[12px] text-on-surface tabular-nums">
                    12 Oct 2027
                  </span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    Dispositivos
                  </span>
                  <span className="font-mono text-[12px] text-on-surface tabular-nums">
                    {jyhhLicenseEdition === 'Individual'
                      ? '1 de 1 equipo'
                      : jyhhLicenseEdition === 'Profesional'
                      ? '3 de 5 equipos'
                      : '4 de 15 equipos'}
                  </span>
                </div>
              </div>
            </section>

            <form
              onSubmit={jyhhHandleActivateLicense}
              className="lg:col-span-5 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3.5"
            >
              <h3 className="font-headline text-[16px] font-bold text-on-surface border-b border-outline pb-3">
                Activar nueva licencia
              </h3>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="clave-licencia"
                  className="font-label text-[12px] text-on-surface-muted"
                >
                  Clave de activación (formato de ejemplo)
                </label>
                <input
                  id="clave-licencia"
                  type="text"
                  value={jyhhLicenseKeyInput}
                  onChange={(jyhhE) => jyhhSetLicenseKeyInput(jyhhE.target.value)}
                  placeholder="PML-XXXX-XXXX-XXXX"
                  className="bg-surface border border-outline rounded px-3.5 py-2 font-mono text-[13px] text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-4 h-4" />
                <span>Activar licencia</span>
              </button>
              <span className="font-body text-[12px] text-on-surface-muted mt-auto">
                Soporte de licencias: soporte@punomusiclab.edu.pe
              </span>
            </form>
          </div>

          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                edition: 'Individual' as const,
                limit: '1 equipo',
                desc: 'Para docentes independientes o práctica personal sin conexión.',
                bullets: [
                  '1 dispositivo autorizado',
                  'Cursos, Aula de Música y Cultura Musical',
                  'Exportación e importación .pmcourse',
                ],
              },
              {
                edition: 'Profesional' as const,
                limit: 'Hasta 5 equipos',
                desc: 'Para academias pequeñas y talleres musicales regionales.',
                bullets: [
                  'Hasta 5 dispositivos autorizados',
                  'Gestión de estudiantes y evaluaciones',
                  'Transferencia .pmlprogress y copias locales',
                ],
              },
              {
                edition: 'Institucional' as const,
                limit: 'Hasta 15 equipos',
                desc: 'Para conservatorios, colegios y centros culturales de música.',
                bullets: [
                  'Hasta 15 dispositivos autorizados',
                  'Roles completos (Admin, Docente, Estudiante)',
                  'Soporte técnico dedicado y gestión multi-grupo',
                ],
              },
            ].map((jyhhPlan) => {
              const jyhhIsCurrent = jyhhLicenseEdition === jyhhPlan.edition;
              return (
                <section
                  key={jyhhPlan.edition}
                  className={`bg-surface-panel rounded-lg p-5 flex flex-col gap-3 border ${
                    jyhhIsCurrent ? 'border-primary/70' : 'border-outline'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-outline pb-2.5">
                    <h4
                      className={`font-headline text-[16px] font-bold ${
                        jyhhIsCurrent ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {jyhhPlan.edition}
                    </h4>
                    {jyhhIsCurrent ? (
                      <span className="px-2 py-0.5 rounded bg-primary-muted text-primary font-label text-[11px] font-semibold whitespace-nowrap shrink-0">
                        Actual (Demo)
                      </span>
                    ) : (
                      <span className="font-label text-[12px] text-on-surface-muted whitespace-nowrap shrink-0">
                        {jyhhPlan.limit}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                    {jyhhPlan.desc}
                  </p>
                  <ul
                    className={`flex flex-col gap-1.5 text-[13px] pt-1 ${
                      jyhhIsCurrent ? 'text-on-surface' : 'text-on-surface-muted'
                    }`}
                  >
                    {jyhhPlan.bullets.map((jyhhB) => (
                      <li key={jyhhB}>• {jyhhB}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>

          
          <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="font-headline text-[14px] font-bold text-on-surface">
                Respaldo institucional y mantenimiento de demostración
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                {jyhhCourses.length} cursos · {jyhhStudents.length} estudiantes · {jyhhInstruments.length} instrumentos registrados
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={jyhhHandleExportJson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Exportar respaldo JSON</span>
              </button>
              <button
                type="button"
                onClick={jyhhResetDemoData}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-error/15 border border-error/40 text-error font-label text-[12px] font-semibold hover:bg-error/25 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restaurar datos iniciales</span>
              </button>
            </div>
          </section>
        </div>
      )}

      
      {jyhhTab === 'informacion' && (
        <div className="flex flex-col gap-5">
          
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[13px] text-on-surface-muted">
              Identidad del software, manual local, preguntas frecuentes y diagnóstico técnico del equipo.
            </span>
            <button
              type="button"
              onClick={() => {
                jyhhSetRoute('offline');
                jyhhShowToast('Abriendo Centro Offline para consultar actualizaciones locales.');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Consultar actualizaciones</span>
            </button>
          </div>

          
          <section className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-lg bg-primary flex items-center justify-center shrink-0">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 14V10M8 17V7M12 19V5M16 16V8M20 13V11"
                    stroke="#151515"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div>
                <h3 className="font-headline text-[19px] font-bold text-on-surface">
                  PUNO MUSICLAB
                </h3>
                <p className="font-body text-[13px] text-on-surface-muted">
                  Software educativo de música andina y académica · Edición Windows Desktop
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="font-mono text-[13px] font-semibold text-primary block tabular-nums">
                Versión v2.4.1
              </span>
              <span className="font-body text-[13px] text-on-surface-muted">
                Desarrollado en Puno, Perú
              </span>
            </div>
          </section>

          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3.5">
              <h3 className="font-headline text-[16px] font-bold text-on-surface border-b border-outline pb-2.5">
                Ayuda y contacto
              </h3>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-label text-[13px] font-semibold text-on-surface block">
                    Manual de usuario (Local PDF)
                  </span>
                  <span className="font-body text-[12px] text-on-surface-muted">
                    Guía completa de cursos, aula, instrumentos y copias offline
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => jyhhSetSupportModal('manual')}
                  className="px-3.5 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                >
                  Abrir manual
                </button>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-label text-[13px] font-semibold text-on-surface block">
                    Preguntas frecuentes (FAQ)
                  </span>
                  <span className="font-body text-[12px] text-on-surface-muted">
                    Uso sin Internet, paquetes .pmcourse y permisos por rol
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => jyhhSetSupportModal('faq')}
                  className="px-3.5 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                >
                  Consultar FAQ
                </button>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 mt-auto">
                <span className="font-label text-[12px] font-semibold text-primary block">
                  Contacto y soporte técnico
                </span>
                <p className="font-body text-[13px] text-on-surface-muted mt-1">
                  Correo: soporte@punomusiclab.edu.pe · Teléfono: (051) 364-210 · Atención de lunes a viernes.
                </p>
              </div>
            </section>

            
            <section className="lg:col-span-6 bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3.5">
              <h3 className="font-headline text-[16px] font-bold text-on-surface border-b border-outline pb-2.5">
                Licencia, derechos y registro técnico
              </h3>

              <div className="bg-surface border border-outline rounded-lg p-3.5">
                <span className="font-label text-[12px] font-semibold text-on-surface block">
                  Información del desarrollador y derechos de uso
                </span>
                <p className="font-body text-[13px] text-on-surface-muted mt-1 leading-relaxed">
                  © 2026 Puno MusicLab — Conservatorio Digital del Altiplano. Uso autorizado conforme a la modalidad de licencia registrada en este equipo.
                </p>
              </div>

              <div className="bg-surface border border-outline rounded-lg p-3.5 flex-1 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-[12px] font-semibold text-on-surface">
                    Registro de errores (Log local)
                  </span>
                  <span className="font-label text-[12px] font-semibold text-success">
                    0 errores críticos
                  </span>
                </div>
                <div className="bg-surface-subtle border border-outline rounded p-3 font-mono text-[12px] text-on-surface-muted flex-1 leading-relaxed">
                  [2026-11-24 07:10] Sistema iniciado en modo local.
                  <br />
                  [2026-11-24 07:10] Base de datos SQLite verificada.
                  <br />
                  [2026-11-24 07:12] Sin incidencias registradas.
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={jyhhHandleExportTechnicalLog}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar registro técnico</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          
          {jyhhSupportModal !== 'none' && (
            <section className="bg-surface-panel border border-primary/50 rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline pb-3">
                <div className="flex items-center gap-2">
                  {jyhhSupportModal === 'manual' ? (
                    <BookOpen className="w-5 h-5 text-primary" />
                  ) : (
                    <HelpCircle className="w-5 h-5 text-primary" />
                  )}
                  <h4 className="font-headline text-[16px] font-bold text-on-surface">
                    {jyhhSupportModal === 'manual'
                      ? 'Manual de usuario local — Puno MusicLab Desktop v2.4.1'
                      : 'Preguntas frecuentes (FAQ)'}
                  </h4>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar panel de ayuda"
                  onClick={() => jyhhSetSupportModal('none')}
                  className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {jyhhSupportModal === 'manual' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
                  {[
                    {
                      title: '1. Catálogo de Instrumentos y Cursos',
                      body: 'Registra zampoñas, charangos, bombos y saxofones; organiza cursos por nivel y edita lecciones con recursos multimedia.',
                    },
                    {
                      title: '2. Aula de Música e Interpretación',
                      body: 'Usa el metrónomo Web Audio, reproductor multi-timbre, partituras interactivas y grabadora de prácticas estudiantiles.',
                    },
                    {
                      title: '3. Paquetes Portables .pmcourse y .pmlprogress',
                      body: 'Exporta cursos completos hacia memoria USB para sedes rurales sin Internet y consolida notas con archivos .pmlprogress.',
                    },
                    {
                      title: '4. Copias de Seguridad y Roles',
                      body: 'Programa respaldos .pmlbak antes de viajes y ajusta la matriz de permisos entre Administrador, Docente y Estudiante.',
                    },
                  ].map((jyhhCap) => (
                    <div
                      key={jyhhCap.title}
                      className="p-3.5 rounded bg-surface border border-outline-subtle"
                    >
                      <span className="font-headline font-bold text-on-surface block mb-1">
                        {jyhhCap.title}
                      </span>
                      <span className="text-on-surface-muted leading-relaxed">{jyhhCap.body}</span>
                    </div>
                  ))}
                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={jyhhHandleDownloadLocalManual}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar guía completa</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3 text-[13px]">
                  {[
                    {
                      q: '¿Puedo usar Puno MusicLab sin conexión a Internet?',
                      a: 'Sí. Toda la base de cursos, partituras, audio Web Audio y evaluaciones funciona 100% en modo local autónomo.',
                    },
                    {
                      q: '¿Cómo traslado un curso a otra computadora del altiplano?',
                      a: 'Ingresa a Funcionamiento Offline -> Exportar (.pmcourse), guarda el archivo en USB e impórtalo desde Importar (.pmcourse) en el equipo destino.',
                    },
                    {
                      q: '¿Qué diferencia existe entre Administrador, Docente y Estudiante?',
                      a: 'El Administrador controla usuarios, licencias e institución; el Docente crea cursos y califica; el Estudiante practica en el Aula Musical.',
                    },
                  ].map((jyhhItem) => (
                    <div
                      key={jyhhItem.q}
                      className="p-3.5 rounded bg-surface border border-outline-subtle"
                    >
                      <span className="font-headline font-bold text-primary block mb-1">
                        {jyhhItem.q}
                      </span>
                      <span className="text-on-surface-muted">{jyhhItem.a}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
