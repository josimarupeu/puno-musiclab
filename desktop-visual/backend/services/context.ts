import type { Db } from '../database/connection.ts';
import type { DataPaths } from '../database/paths.ts';
import { createRepositories, type Repositories } from '../repositories/entityRepository.ts';
import { LegacyImportRepository, SystemRepository } from '../repositories/systemRepository.ts';
import { BackupService } from './backupService.ts';
import { MIGRATIONS } from '../database/migrations/index.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { SecurityRepository } from '../repositories/securityRepository.ts';
import type { Actor } from '../security/actor.ts';

export interface TestHooks {
  failNextWrites: number;
  failImportAfterInsert: boolean;
  failResetAfterDelete: boolean;
  stats?: { applyChanges: number; commands: number };
}

export interface DbContext {
  db: Db;
  paths: DataPaths;
  repos: Repositories;
  system: SystemRepository;
  legacy: LegacyImportRepository;
  backups: BackupService;
  appVersion: string;
  now: () => string;
  hooks: TestHooks | null;
  dirty: boolean;
  deviceId: string;
  audit: AuditService | null;
  security: SecurityRepository | null;
  actor: Actor | null;
  onSecurityChange?: () => void;
}

export function createContext(db: Db, paths: DataPaths, appVersion: string, hooks: TestHooks | null = null): DbContext {
  return {
    db,
    paths,
    repos: createRepositories(db),
    system: new SystemRepository(db),
    legacy: new LegacyImportRepository(db),
    backups: new BackupService(paths, MIGRATIONS, appVersion),
    appVersion,
    now: () => new Date().toISOString(),
    hooks,
    dirty: false,
    deviceId: 'sin-instalacion',
    audit: null,
    security: null,
    actor: null,
  };
}

export class SimulatedIoError extends Error {
  code = 'SQLITE_IOERR_SIMULATED';
  constructor() {
    super('Error de escritura simulado (prueba)');
  }
}
