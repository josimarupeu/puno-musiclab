// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Permiso de lectura de cada ruta (navegación y panel «Sin acceso»). Solo interfaz:
// los datos de cada módulo ya llegan filtrados por el proceso principal.
import type { PermissionKey } from '../../shared/permissions';

export const ROUTE_PERMISSIONS: Record<string, PermissionKey | null> = {
  dashboard: null,
  instruments: 'instruments.view',
  'instrument-detail': 'instruments.view',
  courses: 'courses.view',
  'course-detail': 'courses.view',
  'course-editor': 'courses.manage',
  lessons: 'courses.view',
  classroom: 'classroom.use',
  culture: 'culture.view',
  students: 'students.view',
  'student-detail': 'students.view',
  assessments: 'assessments.view',
  ai: 'ai.use',
  media: 'media.view',
  offline: 'offline.view',
  admin: 'users.manage',
  settings: null,
};

export function routeAllowed(route: string, can: (p: PermissionKey) => boolean): boolean {
  const p = ROUTE_PERMISSIONS[route];
  return p === undefined || p === null || can(p);
}
