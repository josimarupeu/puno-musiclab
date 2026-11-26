import type { JyhhDb } from '../repository/JyhhConnection.ts';
import type { JyhhDataPaths } from '../config/JyhhPaths.ts';
import { jyhhCreateRepositories, type JyhhRepositories } from '../repository/JyhhEntityRepository.ts';
import { JyhhLegacyImportRepository, JyhhSystemRepository } from '../repository/JyhhSystemRepository.ts';
import { JyhhBackupService } from './JyhhBackupService.ts';
import { JYHH_MIGRATIONS } from '../repository/migraciones/index.ts';
import type { JyhhAuditService } from './JyhhAuditService.ts';
import type { JyhhSecurityRepository } from '../repository/JyhhSecurityRepository.ts';
import type { JyhhActor } from '../seguridad/JyhhActor.ts';

export interface JyhhTestHooks {
  failNextWrites: number;
  failImportAfterInsert: boolean;
  failResetAfterDelete: boolean;
  stats?: { applyChanges: number; commands: number };
}

export interface JyhhDbContext {
  db: JyhhDb;
  paths: JyhhDataPaths;
  repos: JyhhRepositories;
  system: JyhhSystemRepository;
  legacy: JyhhLegacyImportRepository;
  backups: JyhhBackupService;
  appVersion: string;
  now: () => string;
  hooks: JyhhTestHooks | null;
  dirty: boolean;
  deviceId: string;
  audit: JyhhAuditService | null;
  security: JyhhSecurityRepository | null;
  actor: JyhhActor | null;
  onSecurityChange?: () => void;
}

export function jyhhCreateContext(jyhhDb: JyhhDb, jyhhPaths: JyhhDataPaths, jyhhAppVersion: string, jyhhHooks: JyhhTestHooks | null = null): JyhhDbContext {
  return {
    db: jyhhDb,
    paths: jyhhPaths,
    repos: jyhhCreateRepositories(jyhhDb),
    system: new JyhhSystemRepository(jyhhDb),
    legacy: new JyhhLegacyImportRepository(jyhhDb),
    backups: new JyhhBackupService(jyhhPaths, JYHH_MIGRATIONS, jyhhAppVersion),
    appVersion: jyhhAppVersion,
    now: () => new Date().toISOString(),
    hooks: jyhhHooks,
    dirty: false,
    deviceId: 'sin-instalacion',
    audit: null,
    security: null,
    actor: null,
  };
}

export class JyhhSimulatedIoError extends Error {
  code = 'SQLITE_IOERR_SIMULATED';
  constructor() {
    super('Error de escritura simulado (prueba)');
  }
}
