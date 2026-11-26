import { JyhhAppRoute } from '../../types/JyhhMusiclab';

export interface JyhhRouteDescriptor {
  section: string;
  sub: string;
  offlineCapable: boolean;
}

export interface JyhhFeatureModuleDescriptor {
  id: string;
  route: JyhhAppRoute;
  label: string;
  group: 'primary' | 'system';
  offlineCapable: boolean;
}

export const JYHH_ROUTE_META: Record<JyhhAppRoute, JyhhRouteDescriptor> = {
  dashboard: { section: 'Panel principal', sub: 'Ciclo 2026-II', offlineCapable: true },
  instruments: { section: 'Instrumentos', sub: 'Biblioteca', offlineCapable: true },
  'instrument-detail': { section: 'Instrumentos', sub: 'Ficha técnica', offlineCapable: true },
  courses: { section: 'Cursos', sub: 'Gestión de cursos', offlineCapable: true },
  'course-detail': { section: 'Cursos', sub: 'Detalle del curso', offlineCapable: true },
  'course-editor': { section: 'Cursos', sub: 'Crear y editar', offlineCapable: true },
  lessons: { section: 'Lecciones', sub: 'Editor de clase', offlineCapable: true },
  classroom: { section: 'Aula de Música', sub: 'Espacio de práctica', offlineCapable: true },
  culture: { section: 'Cultura Musical', sub: 'Archivo del Altiplano', offlineCapable: true },
  students: { section: 'Estudiantes', sub: 'Padrón académico', offlineCapable: true },
  'student-detail': { section: 'Estudiantes', sub: 'Ficha del estudiante', offlineCapable: true },
  assessments: { section: 'Evaluaciones', sub: 'Panel general', offlineCapable: true },
  ai: { section: 'Asistente IA', sub: 'Tutor pedagógico', offlineCapable: false },
  media: { section: 'Biblioteca Multimedia', sub: 'Recursos del conservatorio', offlineCapable: true },
  offline: { section: 'Funcionamiento Offline', sub: 'Sincronización local', offlineCapable: true },
  admin: { section: 'Administración', sub: 'Gestión institucional', offlineCapable: true },
  settings: { section: 'Configuración', sub: 'Preferencias del sistema', offlineCapable: true },
};

export const JYHH_FEATURE_MODULES: JyhhFeatureModuleDescriptor[] = [
  { id: 'panel', route: 'dashboard', label: 'Panel principal', group: 'primary', offlineCapable: true },
  { id: 'instrumentos', route: 'instruments', label: 'Instrumentos', group: 'primary', offlineCapable: true },
  { id: 'cursos', route: 'courses', label: 'Cursos', group: 'primary', offlineCapable: true },
  { id: 'lecciones', route: 'lessons', label: 'Lecciones', group: 'primary', offlineCapable: true },
  { id: 'aula', route: 'classroom', label: 'Aula de Música', group: 'primary', offlineCapable: true },
  { id: 'cultura', route: 'culture', label: 'Cultura Musical', group: 'primary', offlineCapable: true },
  { id: 'estudiantes', route: 'students', label: 'Estudiantes', group: 'primary', offlineCapable: true },
  { id: 'evaluaciones', route: 'assessments', label: 'Evaluaciones', group: 'primary', offlineCapable: true },
  { id: 'asistente-ia', route: 'ai', label: 'Asistente IA', group: 'primary', offlineCapable: false },
  { id: 'multimedia', route: 'media', label: 'Biblioteca Multimedia', group: 'primary', offlineCapable: true },
  { id: 'offline', route: 'offline', label: 'Funcionamiento Offline', group: 'system', offlineCapable: true },
  { id: 'administracion', route: 'admin', label: 'Administración', group: 'system', offlineCapable: true },
  { id: 'configuracion', route: 'settings', label: 'Configuración', group: 'system', offlineCapable: true },
];
