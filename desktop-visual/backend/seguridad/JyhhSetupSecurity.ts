import type { JyhhDbContext } from '../service/JyhhContext.ts';
import { JyhhAuditService } from '../service/JyhhAuditService.ts';
import { JyhhSecurityRepository } from '../repository/JyhhSecurityRepository.ts';
import { jyhhGetSchemaVersion } from '../repository/JyhhMigrator.ts';

export const JYHH_META_DEVICE_ID = 'device_id';

export interface JyhhSecuritySetupReport {
  adopted: { previous: string | null } | null;
  fallbackImported: number;
}

export function jyhhAttachSecurity(jyhhCtx: JyhhDbContext, jyhhInstallationId: string): JyhhSecuritySetupReport {
  jyhhCtx.deviceId = jyhhInstallationId;
  const jyhhReport: JyhhSecuritySetupReport = { adopted: null, fallbackImported: 0 };
  if (jyhhGetSchemaVersion(jyhhCtx.db) < 2) return jyhhReport;
  jyhhCtx.security = new JyhhSecurityRepository(jyhhCtx.db, () => jyhhCtx.deviceId);
  jyhhCtx.audit = new JyhhAuditService(jyhhCtx, jyhhInstallationId);
  const jyhhNow = jyhhCtx.now();
  jyhhCtx.db.transaction(() => {
    jyhhCtx.security!.ensureSystemRoles(jyhhNow);
    const jyhhPrevious = jyhhCtx.system.meta(JYHH_META_DEVICE_ID);
    if (jyhhPrevious !== jyhhInstallationId) {
      jyhhCtx.system.putMeta(JYHH_META_DEVICE_ID, jyhhInstallationId, jyhhNow);
      if (jyhhPrevious) {
        jyhhReport.adopted = { previous: jyhhPrevious };
        jyhhCtx.audit!.append({ action: 'device.adopted', outcome: 'ok', details: { previousDeviceId: jyhhPrevious, deviceId: jyhhInstallationId } });
      }
    }
  })();
  try {
    jyhhReport.fallbackImported = jyhhCtx.audit.importFallback().imported;
  } catch {
  }
  return jyhhReport;
}
