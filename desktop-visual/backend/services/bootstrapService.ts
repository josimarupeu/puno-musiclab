// Puno MusicLab · Autor: JYHH · 2026
import path from 'node:path';
import type { BootstrapResponse, LegacyImportSummary } from '../../frontend/shared/ipc.ts';
import type { DbContext } from './context.ts';
import { importLegacy, sha256Text } from './legacyImportService.ts';
import { META_INITIALIZED, META_INITIALIZED_AT, seedDemoIfEmpty } from './seedService.ts';
import { isDataEmpty, loadSnapshot } from './snapshotService.ts';

export interface BootstrapNotices {
  /** Avisos que el proceso principal muestra en un diálogo nativo (sin cambiar la interfaz). */
  unreadableLegacy?: { reason: string; backupFile: string | null };
}

/**
 * Decide el origen de los datos al abrir la ventana:
 * - Base ya inicializada → se usa tal cual (el almacenamiento anterior NO se vuelve a importar).
 * - Base vacía + almacenamiento anterior → importación controlada.
 * - Base vacía sin almacenamiento anterior → datos de demostración.
 */
export function bootstrap(
  ctx: DbContext,
  legacyRaw: string | null,
  origin: string | null,
  sessionId: string
): { response: BootstrapResponse; notices: BootstrapNotices } {
  const notices: BootstrapNotices = {};
  const initialized = ctx.system.meta(META_INITIALIZED);

  if (initialized || !isDataEmpty(ctx)) {
    if (!initialized) {
      // Datos sin marca (no debería ocurrir): se respetan y se marcan, nunca se reemplazan.
      const now = ctx.now();
      ctx.system.putMeta(META_INITIALIZED, 'existing-data', now);
      ctx.system.putMeta(META_INITIALIZED_AT, now, now);
    }
    let legacyImport: LegacyImportSummary | undefined;
    if (legacyRaw) {
      legacyImport = { status: ctx.legacy.wasImported(sha256Text(legacyRaw)) ? 'already-imported' : 'skipped-db-initialized' };
    }
    return { response: { sessionId, source: 'database', snapshot: loadSnapshot(ctx), legacyImport }, notices };
  }

  if (legacyRaw) {
    const result = importLegacy(ctx, legacyRaw, origin);
    if (result.status === 'imported') {
      return {
        response: {
          sessionId,
          source: 'legacy-import',
          snapshot: loadSnapshot(ctx),
          legacyImport: {
            status: 'imported',
            importedCounts: result.importedCounts,
            rejectedCount: result.rejected.length,
            backupFile: result.backupFile ? path.basename(result.backupFile) : undefined,
          },
        },
        notices,
      };
    }
    if (result.status === 'unreadable') {
      notices.unreadableLegacy = { reason: result.unreadableReason ?? '', backupFile: result.backupFile };
      seedDemoIfEmpty(ctx);
      return {
        response: {
          sessionId,
          source: 'demo-seed',
          snapshot: loadSnapshot(ctx),
          legacyImport: { status: 'unreadable', backupFile: result.backupFile ? path.basename(result.backupFile) : undefined },
        },
        notices,
      };
    }
  }

  seedDemoIfEmpty(ctx);
  return { response: { sessionId, source: 'demo-seed', snapshot: loadSnapshot(ctx) }, notices };
}
