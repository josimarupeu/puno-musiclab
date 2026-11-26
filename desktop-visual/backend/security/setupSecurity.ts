// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Conecta la seguridad al contexto tras la migración 0002: identidad del equipo, roles de sistema,
// auditoría (incorporando el archivo de respaldo) y adopción de bases traídas de otra instalación.
import type { DbContext } from '../services/context.ts';
import { AuditService } from '../audit/auditService.ts';
import { SecurityRepository } from '../repositories/securityRepository.ts';
import { getSchemaVersion } from '../database/migrator.ts';

export const META_DEVICE_ID = 'device_id';

export interface SecuritySetupReport {
  adopted: { previous: string | null } | null;
  fallbackImported: number;
}

export function attachSecurity(ctx: DbContext, installationId: string): SecuritySetupReport {
  ctx.deviceId = installationId;
  const report: SecuritySetupReport = { adopted: null, fallbackImported: 0 };
  if (getSchemaVersion(ctx.db) < 2) return report;
  ctx.security = new SecurityRepository(ctx.db, () => ctx.deviceId);
  ctx.audit = new AuditService(ctx, installationId);
  const now = ctx.now();
  ctx.db.transaction(() => {
    ctx.security!.ensureSystemRoles(now);
    const previous = ctx.system.meta(META_DEVICE_ID);
    if (previous !== installationId) {
      ctx.system.putMeta(META_DEVICE_ID, installationId, now);
      if (previous) {
        report.adopted = { previous };
        ctx.audit!.append({ action: 'device.adopted', outcome: 'ok', details: { previousDeviceId: previous, deviceId: installationId } });
      }
    }
  })();
  try {
    report.fallbackImported = ctx.audit.importFallback().imported;
  } catch {
    /* se reintentará en el próximo arranque */
  }
  return report;
}
