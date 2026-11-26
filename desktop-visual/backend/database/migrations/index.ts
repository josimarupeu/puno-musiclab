import type { Migration } from '../migrator.ts';
import { migration0001 } from './0001_initial_schema.ts';
import { migration0002 } from './0002_users_roles_audit.ts';

export const MIGRATIONS: Migration[] = [migration0001, migration0002];

export const DATA_TABLES = [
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

export const SYSTEM_TABLES = ['settings', 'app_metadata', 'schema_migrations', 'legacy_imports'] as const;

export const SECURITY_TABLES = ['roles', 'role_permissions', 'users', 'recovery_codes', 'auth_throttle', 'audit_log'] as const;

export const ALL_TABLES = [...DATA_TABLES, ...SYSTEM_TABLES, ...SECURITY_TABLES];
