import { initialSnapshot } from '../../frontend/core/database/normalizeSnapshot.ts';
import type { PersistedSnapshot } from '../../frontend/shared/ipc.ts';
import { DATA_TABLES } from '../database/migrations/index.ts';
import type { DbContext } from './context.ts';
import { insertSnapshot } from './seedService.ts';
import { loadSnapshot } from './snapshotService.ts';
import { assertLinksPreserved, linkedStudentIds } from '../security/authorization.ts';

export function resetToDemo(ctx: DbContext, onCommit?: () => void): { snapshot: PersistedSnapshot; backupFile: string } {
  const demoIds = new Set(initialSnapshot().students.map((s) => s.id));
  assertLinksPreserved(ctx, [...linkedStudentIds(ctx)].filter((id) => !demoIds.has(id)));
  const backup = ctx.backups.create(ctx.db, 'pre-reset');
  const now = ctx.now();
  ctx.db.transaction(() => {
    ctx.db.pragma('defer_foreign_keys = ON');
    for (const table of ['submissions', 'lessons', 'media', ...DATA_TABLES.filter((t) => !['submissions', 'lessons', 'media'].includes(t))]) {
      ctx.db.prepare(`DELETE FROM ${table}`).run();
    }
    if (ctx.hooks?.failResetAfterDelete) throw new Error('Fallo simulado durante resetDemoData (prueba)');
    insertSnapshot(ctx, initialSnapshot(), now);
    ctx.system.putMeta('last_reset_at', now, now);
    onCommit?.();
  })();
  ctx.dirty = true;
  return { snapshot: loadSnapshot(ctx), backupFile: backup.file };
}
