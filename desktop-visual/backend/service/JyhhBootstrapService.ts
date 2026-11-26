import path from 'node:path';
import type { JyhhBootstrapResponse, JyhhLegacyImportSummary } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { jyhhImportLegacy, jyhhSha256Text } from './JyhhLegacyImportService.ts';
import { JYHH_META_INITIALIZED, JYHH_META_INITIALIZED_AT, jyhhSeedDemoIfEmpty } from '../seeder/JyhhSeedService.ts';
import { jyhhIsDataEmpty, jyhhLoadSnapshot } from './JyhhSnapshotService.ts';

export interface JyhhBootstrapNotices {
  unreadableLegacy?: { reason: string; backupFile: string | null };
}

export function jyhhBootstrap(
  jyhhCtx: JyhhDbContext,
  jyhhLegacyRaw: string | null,
  jyhhOrigin: string | null,
  jyhhSessionId: string
): { response: JyhhBootstrapResponse; notices: JyhhBootstrapNotices } {
  const jyhhNotices: JyhhBootstrapNotices = {};
  const jyhhInitialized = jyhhCtx.system.meta(JYHH_META_INITIALIZED);

  if (jyhhInitialized || !jyhhIsDataEmpty(jyhhCtx)) {
    if (!jyhhInitialized) {
      const jyhhNow = jyhhCtx.now();
      jyhhCtx.system.putMeta(JYHH_META_INITIALIZED, 'existing-data', jyhhNow);
      jyhhCtx.system.putMeta(JYHH_META_INITIALIZED_AT, jyhhNow, jyhhNow);
    }
    let jyhhLegacyImport: JyhhLegacyImportSummary | undefined;
    if (jyhhLegacyRaw) {
      jyhhLegacyImport = { status: jyhhCtx.legacy.wasImported(jyhhSha256Text(jyhhLegacyRaw)) ? 'already-imported' : 'skipped-db-initialized' };
    }
    return { response: { sessionId: jyhhSessionId, source: 'database', snapshot: jyhhLoadSnapshot(jyhhCtx), legacyImport: jyhhLegacyImport }, notices: jyhhNotices };
  }

  if (jyhhLegacyRaw) {
    const jyhhResult = jyhhImportLegacy(jyhhCtx, jyhhLegacyRaw, jyhhOrigin);
    if (jyhhResult.status === 'imported') {
      return {
        response: {
          sessionId: jyhhSessionId,
          source: 'legacy-import',
          snapshot: jyhhLoadSnapshot(jyhhCtx),
          legacyImport: {
            status: 'imported',
            importedCounts: jyhhResult.importedCounts,
            rejectedCount: jyhhResult.rejected.length,
            backupFile: jyhhResult.backupFile ? path.basename(jyhhResult.backupFile) : undefined,
          },
        },
        notices: jyhhNotices,
      };
    }
    if (jyhhResult.status === 'unreadable') {
      jyhhNotices.unreadableLegacy = { reason: jyhhResult.unreadableReason ?? '', backupFile: jyhhResult.backupFile };
      jyhhSeedDemoIfEmpty(jyhhCtx);
      return {
        response: {
          sessionId: jyhhSessionId,
          source: 'demo-seed',
          snapshot: jyhhLoadSnapshot(jyhhCtx),
          legacyImport: { status: 'unreadable', backupFile: jyhhResult.backupFile ? path.basename(jyhhResult.backupFile) : undefined },
        },
        notices: jyhhNotices,
      };
    }
  }

  jyhhSeedDemoIfEmpty(jyhhCtx);
  return { response: { sessionId: jyhhSessionId, source: 'demo-seed', snapshot: jyhhLoadSnapshot(jyhhCtx) }, notices: jyhhNotices };
}
