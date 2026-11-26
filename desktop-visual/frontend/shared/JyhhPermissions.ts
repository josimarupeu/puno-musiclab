import type { JyhhCommandType } from './JyhhCommands';

export const JYHH_ROLE_KEYS = ['admin', 'docente', 'estudiante'] as const;
export type JyhhRoleKey = (typeof JYHH_ROLE_KEYS)[number];

export const JYHH_ROLE_LABELS: Record<JyhhRoleKey, string> = {
  admin: 'Administrador',
  docente: 'Docente',
  estudiante: 'Estudiante',
};

export interface JyhhPermissionDef {
  key: string;
  module: string;
  label: string;
  adminOnly?: boolean;
}

export const JYHH_PERMISSIONS = [
  { key: 'instruments.view', module: 'Instrumentos', label: 'Ver el catálogo de instrumentos' },
  { key: 'instruments.manage', module: 'Instrumentos', label: 'Gestionar el inventario de instrumentos' },
  { key: 'courses.view', module: 'Cursos', label: 'Ver cursos y lecciones' },
  { key: 'courses.manage', module: 'Cursos', label: 'Crear y editar cursos y lecciones' },
  { key: 'students.view', module: 'Estudiantes', label: 'Ver el directorio de estudiantes' },
  { key: 'students.manage', module: 'Estudiantes', label: 'Matricular y editar fichas de estudiantes' },
  { key: 'students.viewSensitive', module: 'Estudiantes', label: 'Ver DNI, dirección, teléfono, correo y edad', adminOnly: true },
  { key: 'students.editSensitive', module: 'Estudiantes', label: 'Modificar DNI, dirección, teléfono, correo y edad', adminOnly: true },
  { key: 'assessments.view', module: 'Evaluaciones', label: 'Ver evaluaciones' },
  { key: 'assessments.manage', module: 'Evaluaciones', label: 'Crear evaluaciones' },
  { key: 'submissions.viewAll', module: 'Evaluaciones', label: 'Ver todas las entregas' },
  { key: 'submissions.viewOwn', module: 'Evaluaciones', label: 'Ver sus propias entregas' },
  { key: 'submissions.grade', module: 'Evaluaciones', label: 'Calificar grabaciones y rúbricas' },
  { key: 'recordings.viewAll', module: 'Aula', label: 'Revisar las grabaciones de todos' },
  { key: 'recordings.own', module: 'Aula', label: 'Grabar y enviar sus propias grabaciones' },
  { key: 'classroom.use', module: 'Aula', label: 'Usar Aula Musical, metrónomo y partituras' },
  { key: 'classroom.record', module: 'Aula', label: 'Usar el micrófono' },
  { key: 'exercises.view', module: 'Aula', label: 'Ver el banco de ejercicios' },
  { key: 'exercises.manage', module: 'Aula', label: 'Crear ejercicios y cambiar su estado (global)' },
  { key: 'culture.view', module: 'Cultura', label: 'Ver contenido cultural' },
  { key: 'culture.manage', module: 'Cultura', label: 'Crear y editar contenido cultural' },
  { key: 'media.view', module: 'Multimedia', label: 'Ver la biblioteca multimedia' },
  { key: 'media.manage', module: 'Multimedia', label: 'Importar, editar, marcar y eliminar recursos' },
  { key: 'media.import', module: 'Multimedia', label: 'Importar archivos de audio, vídeo, imagen, PDF y partituras' },
  { key: 'ai.use', module: 'Asistente IA', label: 'Usar el Asistente IA' },
  { key: 'ai.materials', module: 'Asistente IA', label: 'Ver y gestionar borradores del Asistente IA' },
  { key: 'offline.view', module: 'Offline', label: 'Ver paquetes offline' },
  { key: 'offline.manage', module: 'Offline', label: 'Descargar y quitar paquetes (estado global)' },
  { key: 'notifications.view', module: 'Sistema', label: 'Ver notificaciones' },
  { key: 'notifications.manage', module: 'Sistema', label: 'Marcar notificaciones como leídas (estado global)' },
  { key: 'activity.feed', module: 'Sistema', label: 'Ver la actividad reciente de la institución' },
  { key: 'export.courses', module: 'Exportaciones', label: 'Exportar cursos (.pmcourse)' },
  { key: 'export.students', module: 'Exportaciones', label: 'Exportar progreso de estudiantes' },
  { key: 'export.manual', module: 'Exportaciones', label: 'Descargar la guía de usuario' },
  { key: 'export.institutional', module: 'Exportaciones', label: 'Exportar el respaldo institucional', adminOnly: true },
  { key: 'export.technicalLog', module: 'Exportaciones', label: 'Exportar el registro técnico', adminOnly: true },
  { key: 'backup.full', module: 'Copias', label: 'Crear copias completas de la base', adminOnly: true },
  { key: 'backup.restore', module: 'Copias', label: 'Restaurar datos desde una copia', adminOnly: true },
  { key: 'data.resetDemo', module: 'Copias', label: 'Restablecer los datos de demostración', adminOnly: true },
  { key: 'users.manage', module: 'Administración', label: 'Administrar usuarios', adminOnly: true },
  { key: 'roles.manage', module: 'Administración', label: 'Administrar roles y permisos', adminOnly: true },
  { key: 'audit.view', module: 'Administración', label: 'Consultar la auditoría', adminOnly: true },
  { key: 'audit.export', module: 'Administración', label: 'Exportar la auditoría', adminOnly: true },
  { key: 'settings.manage', module: 'Administración', label: 'Configurar seguridad, institución y sistema', adminOnly: true },
  { key: 'license.manage', module: 'Administración', label: 'Gestionar la licencia', adminOnly: true },
  { key: 'consents.manage', module: 'Protección de datos', label: 'Registrar y revocar consentimientos', adminOnly: true },
  { key: 'dataRights.manage', module: 'Protección de datos', label: 'Atender derechos de acceso, rectificación y supresión', adminOnly: true },
  { key: 'keys.manage', module: 'Protección de datos', label: 'Gestionar el cifrado y la clave de recuperación', adminOnly: true },
  { key: 'privacy.enableRealData', module: 'Protección de datos', label: 'Habilitar el uso de datos reales', adminOnly: true },
] as const satisfies readonly JyhhPermissionDef[];

export type JyhhPermissionKey = (typeof JYHH_PERMISSIONS)[number]['key'];

export const JYHH_PERMISSION_KEYS: readonly JyhhPermissionKey[] = JYHH_PERMISSIONS.map((jyhhP) => jyhhP.key);

export const JYHH_ADMIN_ONLY_PERMISSIONS: ReadonlySet<JyhhPermissionKey> = new Set(
  JYHH_PERMISSIONS.filter((jyhhP) => (jyhhP as JyhhPermissionDef).adminOnly).map((jyhhP) => jyhhP.key)
);

const JYHH_DOCENTE_DEFAULTS: JyhhPermissionKey[] = [
  'instruments.view', 'instruments.manage', 'courses.view', 'courses.manage', 'students.view', 'students.manage',
  'assessments.view', 'assessments.manage', 'submissions.viewAll', 'submissions.grade', 'recordings.viewAll',
  'recordings.own', 'classroom.use', 'classroom.record', 'exercises.view', 'exercises.manage', 'culture.view',
  'culture.manage', 'media.view', 'media.manage', 'media.import', 'ai.use', 'ai.materials', 'offline.view', 'offline.manage',
  'notifications.view', 'notifications.manage', 'activity.feed', 'export.courses', 'export.students', 'export.manual',
];

const JYHH_ESTUDIANTE_DEFAULTS: JyhhPermissionKey[] = [
  'instruments.view', 'courses.view', 'assessments.view', 'submissions.viewOwn', 'recordings.own', 'classroom.use',
  'classroom.record', 'exercises.view', 'culture.view', 'media.view', 'ai.use', 'offline.view', 'notifications.view',
  'export.manual',
];

export const JYHH_DEFAULT_ROLE_PERMISSIONS: Record<JyhhRoleKey, readonly JyhhPermissionKey[]> = {
  admin: JYHH_PERMISSION_KEYS,
  docente: JYHH_DOCENTE_DEFAULTS,
  estudiante: JYHH_ESTUDIANTE_DEFAULTS,
};

export const JYHH_COMMAND_PERMISSIONS: { [K in JyhhCommandType]: JyhhPermissionKey | null } = {
  'instruments.add': 'instruments.manage',
  'instruments.update': 'instruments.manage',
  'instruments.setArchived': 'instruments.manage',
  'students.add': 'students.manage',
  'students.update': 'students.manage',
  'courses.save': 'courses.manage',
  'lessons.save': 'courses.manage',
  'assessments.add': 'assessments.manage',
  'submissions.grade': 'submissions.grade',
  'culture.save': 'culture.manage',
  'media.addMany': 'media.manage',
  'media.update': 'media.manage',
  'media.delete': 'media.manage',
  'media.setFavorite': 'media.manage',
  'collections.add': 'media.manage',
  'recordings.add': 'recordings.own',
  'recordings.send': 'recordings.own',
  'exercises.add': 'exercises.manage',
  'exercises.setStatus': 'exercises.manage',
  'aiMaterials.save': 'ai.materials',
  'aiMaterials.delete': 'ai.materials',
  'aiMaterials.deleteMany': 'ai.materials',
  'offlinePacks.setDownloaded': 'offline.manage',
  'notifications.markAllRead': 'notifications.manage',
  'settings.setRole': null,
  'data.restore': 'backup.restore',
};

export const JYHH_EXPORT_KINDS = ['courses', 'students', 'manual', 'institutional', 'technicalLog', 'audit', 'backup', 'aiHistory'] as const;
export type JyhhExportKind = (typeof JYHH_EXPORT_KINDS)[number];

export const JYHH_EXPORT_PERMISSIONS: Record<JyhhExportKind, JyhhPermissionKey> = {
  courses: 'export.courses',
  students: 'export.students',
  manual: 'export.manual',
  institutional: 'export.institutional',
  technicalLog: 'export.technicalLog',
  audit: 'audit.export',
  backup: 'backup.full',
  aiHistory: 'ai.materials',
};

export const JYHH_SENSITIVE_STUDENT_FIELDS = ['dni', 'address', 'phone', 'email', 'age'] as const;
export const JYHH_REDACTED_TEXT = 'Restringido';

export function jyhhViewRoleOf(jyhhRole: JyhhRoleKey): 'docente' | 'estudiante' {
  return jyhhRole === 'estudiante' ? 'estudiante' : 'docente';
}
