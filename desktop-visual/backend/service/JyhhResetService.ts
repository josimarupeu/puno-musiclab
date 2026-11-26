import { jyhhInitialSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import type { JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { JYHH_DATA_TABLES } from '../repository/migraciones/index.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { jyhhInsertSnapshot } from '../seeder/JyhhSeedService.ts';
import { jyhhLoadSnapshot } from './JyhhSnapshotService.ts';
import { jyhhAssertLinksPreserved, jyhhLinkedStudentIds } from '../seguridad/JyhhAuthorization.ts';

export function jyhhResetToDemo(jyhhCtx: JyhhDbContext, jyhhOnCommit?: () => void): { snapshot: JyhhPersistedSnapshot; backupFile: string } {
  const jyhhDemoIds = new Set(jyhhInitialSnapshot().students.map((jyhhS) => jyhhS.id));
  jyhhAssertLinksPreserved(jyhhCtx, [...jyhhLinkedStudentIds(jyhhCtx)].filter((jyhhId) => !jyhhDemoIds.has(jyhhId)));
  const jyhhBackup = jyhhCtx.backups.create(jyhhCtx.db, 'pre-reset');
  const jyhhNow = jyhhCtx.now();
  jyhhCtx.db.transaction(() => {
    jyhhCtx.db.pragma('defer_foreign_keys = ON');
    for (const jyhhTable of ['submissions', 'lessons', 'media', ...JYHH_DATA_TABLES.filter((jyhhT) => !['submissions', 'lessons', 'media'].includes(jyhhT))]) {
      jyhhCtx.db.prepare(`DELETE FROM ${jyhhTable}`).run();
    }
    if (jyhhCtx.hooks?.failResetAfterDelete) throw new Error('Fallo simulado durante resetDemoData (prueba)');
    jyhhInsertSnapshot(jyhhCtx, jyhhInitialSnapshot(), jyhhNow);
    jyhhCtx.system.putMeta('last_reset_at', jyhhNow, jyhhNow);
    jyhhOnCommit?.();
  })();
  jyhhCtx.dirty = true;
  return { snapshot: jyhhLoadSnapshot(jyhhCtx), backupFile: jyhhBackup.file };
}
