// Puno MusicLab · Autor: JYHH · 2026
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
import { useMusicLab } from '../store/useMusicLabStore';
import { soundEngine } from '../audio/soundEngine';
import { MediaImage } from '../components/MediaImage';
import { ASSETS } from '../data/seedData';
import { exportViaMain } from '../core/platform/exportFile';
import { useSession } from '../core/auth/session';
import type { AuditRow } from '../shared/auth';
import type { PermissionKey } from '../shared/permissions';
import { AuditPanel, RolesPanel, SecurityPanel, UsersPanel } from '../components/admin/AdminSecurityPanels';

interface AdminSettingsViewProps {
  mode: 'admin' | 'settings';
}

type AdminTab =
  | 'panel'
  | 'usuarios'
  | 'roles'
  | 'configuracion'
  | 'instituciones'
  | 'licencias'
  | 'informacion'
  | 'auditoria';

interface SystemUser {
  id: string;
  name: string;
  email: string;
  role: 'Administrador' | 'Docente' | 'Estudiante';
  groupOrDept: string;
  status: 'Activo' | 'Inactivo';
  lastAccess: string;
  avatar?: string;
}

interface InstitutionProfile {
  name: string;
  modality: string;
  responsible: string;
  address: string;
  phone: string;
  email: string;
  cycle: string;
}

interface PermissionRow {
  id: string;
  capability: string;
  admin: boolean;
  docente: boolean;
  estudiante: boolean;
}

const INITIAL_USERS: SystemUser[] = [
  {
    id: 'usr-1',
    name: 'Carlos Mamani Quispe',
    email: 'cmamani@conservatoriopuno.edu.pe',
    role: 'Administrador',
    groupOrDept: 'Dirección Académica · Vientos Andinos',
    status: 'Activo',
    lastAccess: 'Hoy · 10:15',
    avatar: ASSETS.teacherAvatar,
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
    avatar: ASSETS.studentLuciaAvatar,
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

const INITIAL_PERMISSIONS: PermissionRow[] = [
  { id: 'perm-1', capability: 'Crear y editar cursos y lecciones', admin: true, docente: true, estudiante: false },
  { id: 'perm-2', capability: 'Calificar grabaciones y rúbricas', admin: true, docente: true, estudiante: false },
  { id: 'perm-3', capability: 'Usar Aula Musical, metrónomo y partituras', admin: true, docente: true, estudiante: true },
  { id: 'perm-4', capability: 'Gestionar inventario de instrumentos', admin: true, docente: true, estudiante: false },
  { id: 'perm-5', capability: 'Exportar/Importar paquetes .pmcourse', admin: true, docente: true, estudiante: false },
  { id: 'perm-6', capability: 'Administrar usuarios, roles y licencias', admin: true, docente: false, estudiante: false },
];

const INITIAL_INSTITUTION: InstitutionProfile = {
  name: 'Conservatorio Regional de Música de Puno',
  modality: 'Presencial y Semipresencial (Altiplano)',
  responsible: 'Prof. Carlos Mamani Quispe',
  address: 'Jr. Deustua 418, Cercado de Puno, Perú',
  phone: '+51 (051) 364-820',
  email: 'academico@conservatoriopuno.edu.pe',
  cycle: 'Ciclo 2026 - II',
};

/** Etapa 3: cuenta real → forma usada por las cifras del panel (sin datos de credenciales). */
function toSystemUser(u: import('../shared/auth').AccountSummary): SystemUser {
  return {
    id: u.id,
    name: u.displayName,
    email: u.email ?? u.username,
    role: u.role === 'admin' ? 'Administrador' : u.role === 'docente' ? 'Docente' : 'Estudiante',
    groupOrDept: u.groupOrDept ?? '—',
    status: u.status === 'activo' ? 'Activo' : 'Inactivo',
    lastAccess: u.lastLoginAt ?? 'Sin acceso',
  };
}

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({ mode }) => {
  const {
    instruments,
    courses,
    students,
    assessments,
    activeRole,
    setActiveRole,
    setRoute,
    resetDemoData,
    showToast,
  } = useMusicLab();

  const [tab, setTab] = useState<AdminTab>(mode === 'settings' ? 'configuracion' : 'panel');
  // Etapa 3: en Electron, cuentas, permisos y auditoría reales (el modo navegador conserva la demostración)
  const session = useSession();
  const secure = session.mode === 'electron';
  const [recentAudit, setRecentAudit] = useState<AuditRow[] | null>(null);

  useEffect(() => {
    setTab(mode === 'settings' ? 'configuracion' : 'panel');
  }, [mode]);

  useEffect(() => {
    if (!secure) return;
    const admin = window.punoDesktop?.admin;
    if (!admin) return;
    if (session.can('users.manage')) {
      void admin.listUsers().then((r) => {
        if (r.ok) setUsers(r.value.map(toSystemUser));
      });
    }
    if (session.can('audit.view')) {
      void admin.listAudit({ limit: 4 }).then((r) => {
        if (r.ok) setRecentAudit(r.value.rows);
      });
    }
  }, [secure, tab]);

  // Shared Institution State
  const [institution, setInstitution] = useState<InstitutionProfile>(INITIAL_INSTITUTION);
  const [instDraft, setInstDraft] = useState<InstitutionProfile>(INITIAL_INSTITUTION);

  // Tab: Usuarios
  const [users, setUsers] = useState<SystemUser[]>(INITIAL_USERS);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('Todos');
  const [userStatusFilter, setUserStatusFilter] = useState<string>('Todos');
  const [showNewUserForm, setShowNewUserForm] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<SystemUser['role']>('Docente');
  const [newUserGroup, setNewUserGroup] = useState('Cátedra de Música Andina');

  // Tab: Roles y permisos
  const [roleProfilePreset, setRoleProfilePreset] = useState('Conservatorio Regional');
  const [permissions, setPermissions] = useState<PermissionRow[]>(INITIAL_PERMISSIONS);

  // Tab: Configuración
  const [themeMode, setThemeMode] = useState<'oscuro' | 'alto-contraste'>('oscuro');
  const [fontScale, setFontScale] = useState<'compacta' | 'normal' | 'amplia'>('normal');
  const [accentChoice, setAccentChoice] = useState<'oro' | 'ambar'>('oro');
  const [uiLanguage, setUiLanguage] = useState('Español (Perú)');
  const [regionFormat, setRegionFormat] = useState('Puno / América-Lima (UTC-5)');
  const [volume, setVolume] = useState(() => Math.round(soundEngine.getVolume() * 100));
  const [audioInput, setAudioInput] = useState('Micrófono integrado Realtek');
  const [audioOutput, setAudioOutput] = useState('Altavoces / Salida de estudio');
  const [defaultBpm, setDefaultBpm] = useState(72);
  const [tuningRef, setTuningRef] = useState('440');
  const [autoOfflineBackup, setAutoOfflineBackup] = useState(true);
  const [compactSidebar, setCompactSidebar] = useState(false);
  const [localStorageRoot, setLocalStorageRoot] = useState('D:\\PunoMusicLab\\');

  // Tab: Licencias
  const [licenseEdition, setLicenseEdition] = useState<'Individual' | 'Profesional' | 'Institucional'>('Institucional');
  const [licenseType, setLicenseType] = useState('Ejemplo demostrativo');
  const [licenseId, setLicenseId] = useState('PML-DEMO-****-4821');
  const [licenseKeyInput, setLicenseKeyInput] = useState('');

  // Tab: Información y soporte
  const [supportModal, setSupportModal] = useState<'none' | 'manual' | 'faq'>('none');

  const handleActivateLicense = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = licenseKeyInput.trim().toUpperCase();
    if (cleaned.length < 8 || !cleaned.startsWith('PML-')) {
      showToast('Ingresa una clave válida con formato PML-XXXX-XXXX-XXXX.');
      return;
    }
    const nextEdition: 'Individual' | 'Profesional' | 'Institucional' = cleaned.includes('IND')
      ? 'Individual'
      : cleaned.includes('PRO')
      ? 'Profesional'
      : 'Institucional';
    const tail = cleaned.slice(-4).replace(/[^A-Z0-9]/g, 'X') || '2026';
    setLicenseEdition(nextEdition);
    setLicenseType('Activada localmente');
    setLicenseId(`PML-ACTV-****-${tail}`);
    setLicenseKeyInput('');
    showToast(`Licencia ${nextEdition} activada correctamente en este equipo.`);
  };

  const handleExportTechnicalLog = () => {
    // Etapa 3 (Electron): lo genera el proceso principal (datos técnicos reales, sin secretos)
    void exportViaMain('technicalLog').then((r) => {
      if (r.handled) showToast(r.saved ? 'Registro técnico exportado correctamente.' : r.error ?? 'Exportación cancelada.');
      else exportTechnicalLogInBrowser();
    });
  };

  const exportTechnicalLogInBrowser = () => {
    const logContent = [
      'PUNO MUSICLAB DESKTOP — REGISTRO TÉCNICO LOCAL (v2.4.1)',
      `Institución: ${institution.name}`,
      `Edición de licencia: ${licenseEdition} (${licenseId})`,
      '------------------------------------------------------------',
      '[2026-11-24 07:10] Sistema iniciado en modo local.',
      '[2026-11-24 07:10] Base de datos SQLite verificada (0 errores críticos).',
      '[2026-11-24 07:11] Motor Web Audio API calibrado (440 Hz).',
      '[2026-11-24 07:12] Sin incidencias registradas.',
    ].join('\n');
    const blob = new Blob([logContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'puno-musiclab-registro-tecnico.log';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Registro técnico exportado correctamente.');
  };

  const handleDownloadLocalManual = () => {
    void exportViaMain('manual').then((r) => {
      if (r.handled) showToast(r.saved ? 'Guía de usuario descargada localmente.' : r.error ?? 'Descarga cancelada.');
      else downloadManualInBrowser();
    });
  };

  const downloadManualInBrowser = () => {
    const manualText = [
      'MANUAL DE USUARIO — PUNO MUSICLAB DESKTOP v2.4.1',
      '==================================================',
      '1. Gestión de Cursos y Lecciones: Crea planes de estudio por instrumento andino.',
      '2. Aula de Música: Usa el reproductor multi-timbre, metrónomo, partituras y grabadora.',
      '3. Funcionamiento Offline: Exporta cursos (.pmcourse), progreso (.pmlprogress) y copias (.pmlbak).',
      '4. Administración: Configura roles (Administrador, Docente, Estudiante) y preferencias de audio.',
    ].join('\n');
    const blob = new Blob([manualText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Manual_Usuario_PunoMusicLab_v2.4.1.txt';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Guía de usuario descargada localmente.');
  };

  const teachersCount = users.filter((u) => u.role === 'Docente' || u.role === 'Administrador').length;
  const studentsCountTotal = students.length;

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchQuery =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.groupOrDept.toLowerCase().includes(q);
    const matchRole = userRoleFilter === 'Todos' || u.role === userRoleFilter;
    const matchStatus = userStatusFilter === 'Todos' || u.status === userStatusFilter;
    return matchQuery && matchRole && matchStatus;
  });

  const handleSaveUserForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) {
      showToast('Completa el nombre completo y correo del usuario.');
      return;
    }
    if (editingUserId) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUserId
            ? {
                ...u,
                name: newUserName.trim(),
                email: newUserEmail.trim(),
                role: newUserRole,
                groupOrDept: newUserGroup.trim() || u.groupOrDept,
              }
            : u
        )
      );
      showToast(`Usuario "${newUserName.trim()}" actualizado.`);
    } else {
      const created: SystemUser = {
        id: `usr-${Date.now()}`,
        name: newUserName.trim(),
        email: newUserEmail.trim(),
        role: newUserRole,
        groupOrDept: newUserGroup.trim() || 'Conservatorio Puno',
        status: 'Activo',
        lastAccess: 'Recién creado',
      };
      setUsers((prev) => [created, ...prev]);
      showToast(`Usuario "${created.name}" registrado con rol ${created.role}.`);
    }
    setEditingUserId(null);
    setNewUserName('');
    setNewUserEmail('');
    setNewUserGroup('Cátedra de Música Andina');
    setShowNewUserForm(false);
  };

  const handleEditUser = (user: SystemUser) => {
    setEditingUserId(user.id);
    setNewUserName(user.name);
    setNewUserEmail(user.email);
    setNewUserRole(user.role);
    setNewUserGroup(user.groupOrDept);
    setShowNewUserForm(true);
  };

  const handleToggleUserStatus = (id: string) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === id ? { ...u, status: u.status === 'Activo' ? 'Inactivo' : 'Activo' } : u
      )
    );
    showToast('Estado de acceso actualizado.');
  };

  const togglePermissionCell = (
    id: string,
    column: 'admin' | 'docente' | 'estudiante'
  ) => {
    setPermissions((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [column]: !row[column] } : row))
    );
  };

  const handleExportJson = () => {
    void exportViaMain('institutional').then((r) => {
      if (r.handled) showToast(r.saved ? 'Respaldo institucional exportado en formato JSON.' : r.error ?? 'Exportación cancelada.');
      else exportInstitutionalInBrowser();
    });
  };

  const exportInstitutionalInBrowser = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      institution,
      usersCount: users.length,
      counts: {
        instruments: instruments.length,
        courses: courses.length,
        students: students.length,
        assessments: assessments.length,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'puno-musiclab-respaldo-institucional-2026.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo institucional exportado en formato JSON.');
  };

  const TAB_PERMISSION: Partial<Record<AdminTab, PermissionKey>> = {
    panel: 'users.manage',
    usuarios: 'users.manage',
    roles: 'roles.manage',
    instituciones: 'settings.manage',
    licencias: 'license.manage',
    auditoria: 'audit.view',
  };
  const ALL_TABS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'panel', label: 'Panel', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'usuarios', label: 'Usuarios', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'roles', label: 'Roles y Permisos', icon: <Lock className="w-3.5 h-3.5" /> },
    { id: 'configuracion', label: 'Configuración', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'instituciones', label: 'Instituciones', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'licencias', label: 'Licencias', icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'informacion', label: 'Información', icon: <Info className="w-3.5 h-3.5" /> },
  ];
  if (secure) ALL_TABS.splice(3, 0, { id: 'auditoria', label: 'Auditoría', icon: <ShieldCheck className="w-3.5 h-3.5" /> });
  const TABS = ALL_TABS.filter((t) => !secure || !TAB_PERMISSION[t.id] || session.can(TAB_PERMISSION[t.id]!));

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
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
            Vista activa: <strong className="text-primary">{secure && session.user ? session.user.roleName : activeRole === 'docente' ? 'Docente' : 'Estudiante'}</strong>
          </span>
        </div>
      </section>

      {/* 7-Tab Subnav Strip */}
      <nav
        aria-label="Secciones de administración y configuración"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-outline"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t font-label text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                active
                  ? 'bg-surface-panel text-primary border-primary'
                  : 'text-on-surface-muted border-transparent hover:text-on-surface hover:bg-surface-panel/50'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB 1: PANEL */}
      {tab === 'panel' && (
        <div className="flex flex-col gap-5">
          {/* 4 Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de usuarios</span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {users.length} cuentas
              </span>
              <span className="font-mono text-[11px] text-success tabular-nums">
                {users.filter((u) => u.status === 'Activo').length} activas
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de docentes</span>
              <span className="font-headline text-[24px] font-bold text-primary tabular-nums">
                {teachersCount} docentes
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                Vientos, Cuerdas y Percusión
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Total de estudiantes</span>
              <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                {studentsCountTotal} matriculados
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                {courses.length} cursos activos
              </span>
            </article>

            <article className="bg-surface-panel border border-outline rounded-lg p-4 flex flex-col gap-1">
              <span className="font-body text-[12px] text-on-surface-muted">Institución registrada</span>
              <span className="font-headline text-[16px] font-bold text-on-surface truncate">
                {institution.name}
              </span>
              <span className="font-mono text-[11px] text-primary">{institution.cycle}</span>
            </article>
          </section>

          {/* 3 System Health Cards */}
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

          {/* 6 Shortcuts + Recent Admin Activity */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <section className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {[
                {
                  label: 'Gestión de Usuarios',
                  desc: 'Crear cuentas, editar docentes y activar o suspender accesos.',
                  action: () => setTab('usuarios'),
                  icon: <Users className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Roles y Permisos',
                  desc: 'Definir capacidades de Administrador, Docente y Estudiante.',
                  action: () => setTab('roles'),
                  icon: <Lock className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Instituciones y Sede',
                  desc: 'Actualizar datos del conservatorio, ciclo y docentes adscritos.',
                  action: () => setTab('instituciones'),
                  icon: <Building2 className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Configuración de Sistema',
                  desc: 'Ajustar volumen maestro Web Audio, diapasón y apariencia.',
                  action: () => setTab('configuracion'),
                  icon: <Sliders className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Licencias y Respaldo',
                  desc: 'Consultar puestos autorizados, exportar JSON o reiniciar demo.',
                  action: () => setTab('licencias'),
                  icon: <KeyRound className="w-5 h-5 text-primary" />,
                },
                {
                  label: 'Centro de Funcionamiento Offline',
                  desc: 'Abrir exportación .pmcourse, copias .pmlbak y disco local.',
                  action: () => setRoute('offline'),
                  icon: <HardDrive className="w-5 h-5 text-primary" />,
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.action}
                  className="text-left bg-surface-panel border border-outline rounded-lg p-4 hover:border-primary transition-colors flex items-start gap-3"
                >
                  <div className="p-2 rounded bg-surface border border-outline shrink-0">
                    {item.icon}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-headline text-[14px] font-bold text-on-surface">
                      {item.label}
                    </span>
                    <span className="font-body text-[12px] text-on-surface-muted leading-snug">
                      {item.desc}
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
                {(secure && recentAudit
                  ? recentAudit.map((r) => ({
                      title: r.action,
                      meta: `${r.actorUsername ?? 'sistema'} · ${r.outcome === 'ok' ? 'correcto' : r.outcome === 'denied' ? 'rechazado' : r.outcome === 'error' ? 'fallido' : 'cancelado'}`,
                      time: new Date(r.occurredAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
                    }))
                  : [
                  {
                    title: 'Perfil de vista de prueba actualizado',
                    meta: `Rol activo actual: ${activeRole === 'docente' ? 'Docente' : 'Estudiante'}`,
                    time: 'Hoy',
                  },
                  {
                    title: 'Copia automática .pmlbak verificada',
                    meta: 'PML_Respaldo_2026_11_24.pmlbak',
                    time: '09:40',
                  },
                  {
                    title: 'Ciclo académico validado',
                    meta: `${institution.cycle} · ${institution.name}`,
                    time: 'Ayer',
                  },
                  {
                    title: 'Matriz de permisos institucional confirmada',
                    meta: '6 capacidades activas en 3 roles',
                    time: '21 Nov',
                  },
                ]).map((act) => (
                  <li key={act.title} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <span className="font-label font-semibold text-on-surface block">
                        {act.title}
                      </span>
                      <span className="text-on-surface-muted">{act.meta}</span>
                    </div>
                    <span className="font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                      {act.time}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: USUARIOS (Electron: cuentas reales) */}
      {secure && tab === 'usuarios' && session.can('users.manage') && <UsersPanel onChanged={(list) => setUsers(list.map(toSystemUser))} />}
      {!secure && tab === 'usuarios' && (
        <div className="flex flex-col gap-5">
          {/* Role Switcher Banner */}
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
                onClick={() => setActiveRole('docente')}
                className={`px-3.5 py-1.5 rounded font-label text-[12px] font-semibold border whitespace-nowrap shrink-0 ${
                  activeRole === 'docente'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface border-outline text-on-surface hover:border-primary'
                }`}
              >
                Vista Docente
              </button>
              <button
                type="button"
                onClick={() => setActiveRole('estudiante')}
                className={`px-3.5 py-1.5 rounded font-label text-[12px] font-semibold border whitespace-nowrap shrink-0 ${
                  activeRole === 'estudiante'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface border-outline text-on-surface hover:border-primary'
                }`}
              >
                Vista Estudiante
              </button>
            </div>
          </section>

          {/* Filters + Create Button */}
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Buscar usuario, correo o grupo..."
                  className="w-full pl-9 pr-3 py-2 rounded bg-surface-panel border border-outline text-on-surface font-body text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="px-3 py-2 rounded bg-surface-panel border border-outline text-on-surface font-label text-[12px]"
              >
                <option value="Todos">Todos los roles</option>
                <option value="Administrador">Administrador</option>
                <option value="Docente">Docente</option>
                <option value="Estudiante">Estudiante</option>
              </select>

              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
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
                setEditingUserId(null);
                setNewUserName('');
                setNewUserEmail('');
                setShowNewUserForm((prev) => !prev);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Crear usuario</span>
            </button>
          </section>

          {/* Inline Create / Edit User Form */}
          {showNewUserForm && (
            <form
              onSubmit={handleSaveUserForm}
              className="bg-surface-panel border border-primary/50 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
            >
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Nombre completo
                </label>
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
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
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="usuario@conservatoriopuno.edu.pe"
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Rol
                </label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as SystemUser['role'])}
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
                  {editingUserId ? 'Actualizar' : 'Guardar usuario'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewUserForm(false)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface-muted text-[12px]"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* Users Table */}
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
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <MediaImage
                            src={u.avatar}
                            alt={u.name}
                            fallbackTitle={u.name}
                            variant="avatar"
                            className="w-9 h-9 rounded-full object-cover shrink-0 border border-outline"
                          />
                          <div className="min-w-0">
                            <span className="font-headline font-bold text-on-surface block truncate">
                              {u.name}
                            </span>
                            <span className="font-mono text-[11px] text-on-surface-muted block truncate">
                              {u.email}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded font-label text-[11px] font-semibold ${
                            u.role === 'Administrador'
                              ? 'bg-primary-muted/60 text-primary'
                              : u.role === 'Docente'
                              ? 'bg-info/15 text-info'
                              : 'bg-surface border border-outline text-on-surface-muted'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-on-surface-muted">{u.groupOrDept}</td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded font-label text-[11px] font-semibold ${
                            u.status === 'Activo'
                              ? 'bg-success/15 text-success'
                              : 'bg-error/15 text-error'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-on-surface-muted whitespace-nowrap">
                        {u.lastAccess}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label font-semibold text-on-surface hover:border-primary"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface border border-outline text-[11px] font-label font-semibold text-on-surface-muted hover:text-primary hover:border-primary"
                          >
                            <Power className="w-3 h-3" />
                            <span>{u.status === 'Activo' ? 'Desactivar' : 'Activar'}</span>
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

      {/* TAB 3: ROLES Y PERMISOS (Electron: matriz real) */}
      {secure && tab === 'roles' && session.can('roles.manage') && <RolesPanel />}
      {secure && tab === 'auditoria' && session.can('audit.view') && <AuditPanel />}
      {!secure && tab === 'roles' && (
        <div className="flex flex-col gap-5">
          <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="font-label text-[13px] font-semibold text-on-surface">
                Perfil institucional:
              </label>
              <select
                value={roleProfilePreset}
                onChange={(e) => setRoleProfilePreset(e.target.value)}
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
                  setPermissions(INITIAL_PERMISSIONS);
                  showToast('Permisos restaurados a valores base.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar permisos base</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  showToast(`Matriz de permisos para "${roleProfilePreset}" guardada.`)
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
                  {permissions.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-elevated/40">
                      <td className="px-5 py-3.5 font-medium text-on-surface">
                        {row.capability}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.admin}
                          onChange={() => togglePermissionCell(row.id, 'admin')}
                          className="w-4 h-4 accent-[#F5C518] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.docente}
                          onChange={() => togglePermissionCell(row.id, 'docente')}
                          className="w-4 h-4 accent-[#F5C518] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.estudiante}
                          onChange={() => togglePermissionCell(row.id, 'estudiante')}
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

      {/* TAB 4: CONFIGURACIÓN */}
      {secure && tab === 'configuracion' && session.can('settings.manage') && <SecurityPanel />}
      {tab === 'configuracion' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Apariencia */}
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
                    value={themeMode}
                    onChange={(e) => setThemeMode(e.target.value as 'oscuro' | 'alto-contraste')}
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
                    value={fontScale}
                    onChange={(e) =>
                      setFontScale(e.target.value as 'compacta' | 'normal' | 'amplia')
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
                    value={accentChoice}
                    onChange={(e) => setAccentChoice(e.target.value as 'oro' | 'ambar')}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  >
                    <option value="oro">Oro Altiplano (#F5C518)</option>
                    <option value="ambar">Ámbar Solar</option>
                  </select>
                </div>
              </div>
            </article>

            {/* Idioma y región */}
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
                    value={uiLanguage}
                    onChange={(e) => setUiLanguage(e.target.value)}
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
                    value={regionFormat}
                    onChange={(e) => setRegionFormat(e.target.value)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                  />
                </div>
              </div>
            </article>

            {/* Audio y grabación */}
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Audio, afinación y grabación
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playDemoForTimbre('zampona');
                    showToast('Prueba sonora Web Audio ejecutada.');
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
                  <span className="font-mono font-bold text-primary tabular-nums">{volume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    soundEngine.setVolume(v / 100);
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
                    value={audioInput}
                    onChange={(e) => setAudioInput(e.target.value)}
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
                    value={audioOutput}
                    onChange={(e) => setAudioOutput(e.target.value)}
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
                    value={defaultBpm}
                    onChange={(e) => setDefaultBpm(Number(e.target.value) || 72)}
                    className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-[12px] font-semibold text-on-surface">
                    Diapasón de referencia (La4)
                  </label>
                  <select
                    value={tuningRef}
                    onChange={(e) => setTuningRef(e.target.value)}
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
            {/* Resumen Institucional sincronizado */}
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Institución vinculada
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('instituciones')}
                  className="text-[12px] font-label font-semibold text-primary hover:underline"
                >
                  Editar sede
                </button>
              </div>
              <div className="p-3.5 rounded bg-surface border border-outline-subtle flex flex-col gap-1 text-[12px]">
                <span className="font-headline text-[14px] font-bold text-on-surface">
                  {institution.name}
                </span>
                <span className="text-on-surface-muted">{institution.modality}</span>
                <span className="font-mono text-[11px] text-primary">{institution.cycle}</span>
              </div>
            </article>

            {/* Preferencias de aplicación */}
            <article className="bg-surface-panel border border-outline rounded-lg p-6 flex flex-col gap-4">
              <h3 className="font-headline text-[16px] font-bold text-on-surface">
                Aplicación y rutas locales
              </h3>
              <label className="flex items-center justify-between gap-3 text-[13px] cursor-pointer">
                <span className="text-on-surface">Copia automática al cerrar sesión</span>
                <input
                  type="checkbox"
                  checked={autoOfflineBackup}
                  onChange={(e) => setAutoOfflineBackup(e.target.checked)}
                  className="w-4 h-4 accent-[#F5C518]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-[13px] cursor-pointer">
                <span className="text-on-surface">Barra lateral compacta por defecto</span>
                <input
                  type="checkbox"
                  checked={compactSidebar}
                  onChange={(e) => setCompactSidebar(e.target.checked)}
                  className="w-4 h-4 accent-[#F5C518]"
                />
              </label>
              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Directorio raíz de almacenamiento local
                </label>
                <input
                  type="text"
                  value={localStorageRoot}
                  onChange={(e) => setLocalStorageRoot(e.target.value)}
                  className="px-3 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[12px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-outline-subtle">
                <button
                  type="button"
                  onClick={() => {
                    setVolume(80);
                    soundEngine.setVolume(0.8);
                    setDefaultBpm(72);
                    setTuningRef('440');
                    setThemeMode('oscuro');
                    showToast('Configuración restaurada a valores predeterminados.');
                  }}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary"
                >
                  Restaurar predeterminados
                </button>
                <button
                  type="button"
                  onClick={() =>
                    showToast('Configuración visual, regional y de audio guardada.')
                  }
                  className="px-4 py-2 rounded bg-primary text-on-primary font-label text-[12px] font-semibold hover:bg-primary-hover"
                >
                  Guardar configuración
                </button>
              </div>
            </article>

            {/* Atajos de teclado */}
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

      {/* TAB 5: INSTITUCIONES */}
      {tab === 'instituciones' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setInstitution(instDraft);
              showToast(`Información de "${instDraft.name}" guardada.`);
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
                  value={instDraft.name}
                  onChange={(e) => setInstDraft((p) => ({ ...p, name: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px] focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Modalidad de uso
                </label>
                <input
                  type="text"
                  value={instDraft.modality}
                  onChange={(e) => setInstDraft((p) => ({ ...p, modality: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Ciclo lectivo vigente
                </label>
                <input
                  type="text"
                  value={instDraft.cycle}
                  onChange={(e) => setInstDraft((p) => ({ ...p, cycle: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Responsable académico
                </label>
                <input
                  type="text"
                  value={instDraft.responsible}
                  onChange={(e) => setInstDraft((p) => ({ ...p, responsible: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Teléfono institucional
                </label>
                <input
                  type="text"
                  value={instDraft.phone}
                  onChange={(e) => setInstDraft((p) => ({ ...p, phone: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface font-mono text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Correo institucional
                </label>
                <input
                  type="email"
                  value={instDraft.email}
                  onChange={(e) => setInstDraft((p) => ({ ...p, email: e.target.value }))}
                  className="px-3.5 py-2 rounded bg-surface border border-outline text-on-surface text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-label text-[12px] font-semibold text-on-surface">
                  Dirección física
                </label>
                <input
                  type="text"
                  value={instDraft.address}
                  onChange={(e) => setInstDraft((p) => ({ ...p, address: e.target.value }))}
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
                    avatar: ASSETS.teacherAvatar,
                  },
                  {
                    name: 'Prof. Elena Quispe',
                    area: 'Charango Andino y Repertorio Tradicional',
                  },
                  {
                    name: 'Prof. Marco Flores',
                    area: 'Bombo Andino, Percusión y Ensamble',
                  },
                ].map((doc) => (
                  <li key={doc.name} className="py-3 flex items-center gap-3">
                    <MediaImage
                      src={doc.avatar}
                      alt={doc.name}
                      fallbackTitle={doc.name}
                      variant="avatar"
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-outline"
                    />
                    <div className="min-w-0">
                      <span className="font-headline text-[13px] font-bold text-on-surface block truncate">
                        {doc.name}
                      </span>
                      <span className="font-body text-[12px] text-on-surface-muted block truncate">
                        {doc.area}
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
                {(['Grupo A', 'Grupo B', 'Grupo C'] as const).map((g) => (
                  <div key={g} className="p-3 rounded bg-surface border border-outline-subtle">
                    <span className="font-headline text-[13px] font-bold text-on-surface block">
                      {g}
                    </span>
                    <span className="font-mono text-[11px] text-primary tabular-nums">
                      {students.filter((s) => s.group === g).length} est.
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </div>
      )}

      {/* TAB 6: LICENCIAS */}
      {tab === 'licencias' && (
        <div className="flex flex-col gap-5">
          {/* Sub-header strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[13px] text-on-surface-muted">
              Licenciamiento local por estación Desktop sin verificación obligatoria en línea.
            </span>
            <div className="inline-flex items-center gap-2 text-[12px] text-on-surface-muted whitespace-nowrap shrink-0">
              <Info className="w-4 h-4 text-primary" />
              <span>Datos de demostración</span>
            </div>
          </div>

          {/* Active License Summary + Key Entry */}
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
                  <span className="font-label font-semibold text-primary">{licenseEdition}</span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    Tipo de licencia
                  </span>
                  <span className="font-label text-on-surface">{licenseType}</span>
                </div>
                <div className="bg-surface border border-outline rounded p-3">
                  <span className="font-label text-[11px] text-on-surface-muted block">
                    ID de licencia
                  </span>
                  <span className="font-mono text-[12px] text-on-surface tabular-nums">
                    {licenseId}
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
                    {licenseEdition === 'Individual'
                      ? '1 de 1 equipo'
                      : licenseEdition === 'Profesional'
                      ? '3 de 5 equipos'
                      : '4 de 15 equipos'}
                  </span>
                </div>
              </div>
            </section>

            <form
              onSubmit={handleActivateLicense}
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
                  value={licenseKeyInput}
                  onChange={(e) => setLicenseKeyInput(e.target.value)}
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

          {/* 3 Modalities: Individual, Profesional, Institucional */}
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
            ].map((plan) => {
              const isCurrent = licenseEdition === plan.edition;
              return (
                <section
                  key={plan.edition}
                  className={`bg-surface-panel rounded-lg p-5 flex flex-col gap-3 border ${
                    isCurrent ? 'border-primary/70' : 'border-outline'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-outline pb-2.5">
                    <h4
                      className={`font-headline text-[16px] font-bold ${
                        isCurrent ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {plan.edition}
                    </h4>
                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded bg-primary-muted text-primary font-label text-[11px] font-semibold whitespace-nowrap shrink-0">
                        Actual (Demo)
                      </span>
                    ) : (
                      <span className="font-label text-[12px] text-on-surface-muted whitespace-nowrap shrink-0">
                        {plan.limit}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                    {plan.desc}
                  </p>
                  <ul
                    className={`flex flex-col gap-1.5 text-[13px] pt-1 ${
                      isCurrent ? 'text-on-surface' : 'text-on-surface-muted'
                    }`}
                  >
                    {plan.bullets.map((b) => (
                      <li key={b}>• {b}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>

          {/* Maintenance & Export Bar */}
          <section className="bg-surface-panel border border-outline rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="font-headline text-[14px] font-bold text-on-surface">
                Respaldo institucional y mantenimiento de demostración
              </span>
              <span className="font-mono text-[12px] text-on-surface-muted tabular-nums">
                {courses.length} cursos · {students.length} estudiantes · {instruments.length} instrumentos registrados
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface border border-outline text-on-surface font-label text-[12px] font-semibold hover:border-primary hover:text-primary whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Exportar respaldo JSON</span>
              </button>
              <button
                type="button"
                onClick={resetDemoData}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-error/15 border border-error/40 text-error font-label text-[12px] font-semibold hover:bg-error/25 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restaurar datos iniciales</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 7: INFORMACIÓN Y SOPORTE */}
      {tab === 'informacion' && (
        <div className="flex flex-col gap-5">
          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-[13px] text-on-surface-muted">
              Identidad del software, manual local, preguntas frecuentes y diagnóstico técnico del equipo.
            </span>
            <button
              type="button"
              onClick={() => {
                setRoute('offline');
                showToast('Abriendo Centro Offline para consultar actualizaciones locales.');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary font-label text-[13px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Consultar actualizaciones</span>
            </button>
          </div>

          {/* Software Identity Card */}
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

          {/* Help, Support, Legal & Diagnostics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left: Support, Manual & FAQ (6 cols) */}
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
                  onClick={() => setSupportModal('manual')}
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
                  onClick={() => setSupportModal('faq')}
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

            {/* Right: Legal, Developer & Error Log (6 cols) */}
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
                    onClick={handleExportTechnicalLog}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-surface-elevated border border-outline text-[12px] font-label font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar registro técnico</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Interactive Manual / FAQ Panel */}
          {supportModal !== 'none' && (
            <section className="bg-surface-panel border border-primary/50 rounded-lg p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline pb-3">
                <div className="flex items-center gap-2">
                  {supportModal === 'manual' ? (
                    <BookOpen className="w-5 h-5 text-primary" />
                  ) : (
                    <HelpCircle className="w-5 h-5 text-primary" />
                  )}
                  <h4 className="font-headline text-[16px] font-bold text-on-surface">
                    {supportModal === 'manual'
                      ? 'Manual de usuario local — Puno MusicLab Desktop v2.4.1'
                      : 'Preguntas frecuentes (FAQ)'}
                  </h4>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar panel de ayuda"
                  onClick={() => setSupportModal('none')}
                  className="p-1.5 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {supportModal === 'manual' ? (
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
                  ].map((cap) => (
                    <div
                      key={cap.title}
                      className="p-3.5 rounded bg-surface border border-outline-subtle"
                    >
                      <span className="font-headline font-bold text-on-surface block mb-1">
                        {cap.title}
                      </span>
                      <span className="text-on-surface-muted leading-relaxed">{cap.body}</span>
                    </div>
                  ))}
                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={handleDownloadLocalManual}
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
                  ].map((item) => (
                    <div
                      key={item.q}
                      className="p-3.5 rounded bg-surface border border-outline-subtle"
                    >
                      <span className="font-headline font-bold text-primary block mb-1">
                        {item.q}
                      </span>
                      <span className="text-on-surface-muted">{item.a}</span>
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
