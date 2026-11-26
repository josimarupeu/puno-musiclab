// Puno MusicLab · Autor: JYHH · 2026
import type { Db } from '../database/connection.ts';
import type { DataPaths } from '../database/paths.ts';
import { createRepositories, type Repositories } from '../repositories/entityRepository.ts';
import { LegacyImportRepository, SystemRepository } from '../repositories/systemRepository.ts';
import { BackupService } from './backupService.ts';
import { MIGRATIONS } from '../database/migrations/index.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { SecurityRepository } from '../repositories/securityRepository.ts';
import type { Actor } from '../security/actor.ts';

/** Ganchos de prueba: SOLO se activan cuando los datos están aislados (modo 'test'). */
export interface TestHooks {
  /** Número de escrituras siguientes que fallarán con un error de E/S simulado. */
  failNextWrites: number;
  /** Fallo simulado dentro de la transacción de importación, tras insertar. */
  failImportAfterInsert: boolean;
  /** Fallo simulado dentro de la transacción de resetDemoData, tras borrar. */
  failResetAfterDelete: boolean;
  /** Contadores de envíos recibidos (para comprobar que no hay escrituras dobles). */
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
  /** Hay cambios desde la última copia (para la copia al cerrar). */
  dirty: boolean;
  /** Etapa 3: identificador de la instalación (installation.json). */
  deviceId: string;
  /** Etapa 3: auditoría y repositorio de seguridad (null antes de la migración 0002). */
  audit: AuditService | null;
  security: SecurityRepository | null;
  /**
   * Etapa 3: quién ejecuta la operación en curso. Lo fija el bus de comandos durante la llamada SÍNCRONA
   * a un manejador (nunca lo envía React) y se limpia al terminar.
   */
  actor: Actor | null;
  /** Se llama tras confirmar un cambio de seguridad (actualiza el registro externo). */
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
