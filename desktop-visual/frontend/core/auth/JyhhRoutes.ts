import type { JyhhPermissionKey } from '../../shared/JyhhPermissions';

export const JYHH_ROUTE_PERMISSIONS: Record<string, JyhhPermissionKey | null> = {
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

export function jyhhRouteAllowed(jyhhRoute: string, jyhhCan: (p: JyhhPermissionKey) => boolean): boolean {
  const jyhhP = JYHH_ROUTE_PERMISSIONS[jyhhRoute];
  return jyhhP === undefined || jyhhP === null || jyhhCan(jyhhP);
}
