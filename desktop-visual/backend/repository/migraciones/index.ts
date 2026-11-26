import type { JyhhMigration } from '../JyhhMigrator.ts';
import { jyhhMigration0001 } from './Jyhh0001InitialSchema.ts';
import { jyhhMigration0002 } from './Jyhh0002UsersRolesAudit.ts';

export const JYHH_MIGRATIONS: JyhhMigration[] = [jyhhMigration0001, jyhhMigration0002];

export const JYHH_DATA_TABLES = [
  'instruments',
  'courses',
  'lessons',
  'students',
  'assessments',
  'submissions',
  'recordings',
  'exercises',
  'collections',
  'media',
  'culture',
  'repertoire',
  'ai_materials',
  'offline_packs',
  'activities',
  'notifications',
] as const;

export const JYHH_SYSTEM_TABLES = ['settings', 'app_metadata', 'schema_migrations', 'legacy_imports'] as const;

export const JYHH_SECURITY_TABLES = ['roles', 'role_permissions', 'users', 'recovery_codes', 'auth_throttle', 'audit_log'] as const;

export const JYHH_ALL_TABLES = [...JYHH_DATA_TABLES, ...JYHH_SYSTEM_TABLES, ...JYHH_SECURITY_TABLES];
