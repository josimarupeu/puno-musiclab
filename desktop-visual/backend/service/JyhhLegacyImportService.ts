import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { JYHH_COLLECTIONS, type JyhhCollectionName, type JyhhPersistedSnapshot } from '../../frontend/shared/JyhhIpc.ts';
import { jyhhNormalizeSnapshot } from '../../frontend/core/database/JyhhNormalizeSnapshot.ts';
import { jyhhFileStamp } from '../config/JyhhPaths.ts';
import { JYHH_ENTITY_SCHEMAS, jyhhActiveRoleSchema, jyhhFormatIssues } from '../model/JyhhEntities.ts';
import { JYHH_DEFINITIONS } from '../model/JyhhDefinitions.ts';
import type { JyhhDbContext } from './JyhhContext.ts';
import { JYHH_META_INITIALIZED, JYHH_META_INITIALIZED_AT, jyhhInsertSnapshot } from '../seeder/JyhhSeedService.ts';
import { jyhhOpenText, jyhhSealText } from '../seguridad/JyhhSecureFiles.ts';
import { jyhhCountActive, jyhhForeignKeyProblems } from './JyhhSnapshotService.ts';

export interface JyhhRejectedRecord {
  collection: JyhhCollectionName | 'activeRole' | 'snapshot';
  index: number | null;
  id: string | null;
  reason: string[];
  record: unknown;
}

export interface JyhhLegacyImportResult {
  status: 'imported' | 'already-imported' | 'unreadable';
  sha256: string;
  backupFile: string | null;
  importedCounts?: Record<JyhhCollectionName, number>;
  rejected: JyhhRejectedRecord[];
  unreadableReason?: string;
}

export class JyhhLegacyImportError extends Error {
  constructor(
    jyhhMessage: string,
    public readonly backupFile: string | null
  ) {
    super(jyhhMessage);
    this.name = 'LegacyImportError';
  }
}

export function jyhhSha256Text(jyhhText: string): string {
  return createHash('sha256').update(jyhhText, 'utf8').digest('hex');
}

export function jyhhWriteLegacyBackup(jyhhCtx: JyhhDbContext, jyhhRaw: string, jyhhSha: string): string {
  fs.mkdirSync(jyhhCtx.paths.legacyBackupsDir, { recursive: true });
  const jyhhFile = path.join(jyhhCtx.paths.legacyBackupsDir, `${jyhhFileStamp()}-localstorage-${jyhhSha.slice(0, 12)}.json`);
  const jyhhFd = fs.openSync(jyhhFile, 'wx');
  try {
    fs.writeSync(jyhhFd, jyhhSealText(jyhhRaw));
    fs.fsyncSync(jyhhFd);
  } finally {
    fs.closeSync(jyhhFd);
  }
  if (jyhhSha256Text(jyhhOpenText(fs.readFileSync(jyhhFile))) !== jyhhSha) {
    throw new Error('La copia del almacenamiento anterior no coincide con el original.');
  }
  return jyhhFile;
}

export function jyhhPrepareLegacySnapshot(jyhhParsed: unknown): { snapshot: JyhhPersistedSnapshot; rejected: JyhhRejectedRecord[] } {
  const jyhhRejected: JyhhRejectedRecord[] = [];
  const jyhhNormalized = jyhhNormalizeSnapshot(jyhhParsed as Partial<JyhhPersistedSnapshot>);
  const jyhhOut = { activeRole: 'docente' } as JyhhPersistedSnapshot;

  for (const jyhhC of JYHH_COLLECTIONS) {
    const jyhhValue = (jyhhNormalized as unknown as Record<string, unknown>)[jyhhC];
    const jyhhAccepted: unknown[] = [];
    if (!Array.isArray(jyhhValue)) {
      jyhhRejected.push({ collection: jyhhC, index: null, id: null, reason: ['la colección no es una lista'], record: jyhhValue });
    } else {
      const jyhhIds = new Set<string>();
      const jyhhCodes = new Set<string>();
      const jyhhHasCode = JYHH_DEFINITIONS[jyhhC].fields.some((jyhhF) => jyhhF.key === 'code');
      jyhhValue.forEach((jyhhItem, jyhhIndex) => {
        const jyhhRes = JYHH_ENTITY_SCHEMAS[jyhhC].safeParse(jyhhItem);
        const jyhhId = typeof (jyhhItem as { id?: unknown })?.id === 'string' ? (jyhhItem as { id: string }).id : null;
        if (!jyhhRes.success) {
          jyhhRejected.push({ collection: jyhhC, index: jyhhIndex, id: jyhhId, reason: jyhhFormatIssues(jyhhRes.error), record: jyhhItem });
          return;
        }
        if (jyhhId && jyhhIds.has(jyhhId)) {
          jyhhRejected.push({ collection: jyhhC, index: jyhhIndex, id: jyhhId, reason: ['id duplicado'], record: jyhhItem });
          return;
        }
        const jyhhCode = jyhhHasCode ? (jyhhItem as { code?: unknown }).code : undefined;
        if (typeof jyhhCode === 'string' && jyhhCodes.has(jyhhCode)) {
          jyhhRejected.push({ collection: jyhhC, index: jyhhIndex, id: jyhhId, reason: [`código duplicado "${jyhhCode}"`], record: jyhhItem });
          return;
        }
        if (jyhhId) jyhhIds.add(jyhhId);
        if (typeof jyhhCode === 'string') jyhhCodes.add(jyhhCode);
        jyhhAccepted.push(jyhhItem);
      });
    }
    (jyhhOut as unknown as Record<string, unknown>)[jyhhC] = jyhhAccepted;
  }

  const jyhhRefFilter = <C extends JyhhCollectionName>(jyhhC: C, jyhhCheck: (item: Record<string, unknown>) => string | null) => {
    const jyhhList = (jyhhOut as unknown as Record<C, Array<Record<string, unknown>>>)[jyhhC];
    (jyhhOut as unknown as Record<C, unknown[]>)[jyhhC] = jyhhList.filter((jyhhItem, jyhhIndex) => {
      const jyhhProblem = jyhhCheck(jyhhItem);
      if (jyhhProblem) jyhhRejected.push({ collection: jyhhC, index: jyhhIndex, id: String(jyhhItem.id), reason: [jyhhProblem], record: jyhhItem });
      return !jyhhProblem;
    });
  };
  const jyhhCourseIds = new Set(jyhhOut.courses.map((jyhhX) => jyhhX.id));
  const jyhhAssessmentIds = new Set(jyhhOut.assessments.map((jyhhX) => jyhhX.id));
  const jyhhStudentIds = new Set(jyhhOut.students.map((jyhhX) => jyhhX.id));
  const jyhhCollectionIds = new Set(jyhhOut.collections.map((jyhhX) => jyhhX.id));
  jyhhRefFilter('lessons', (jyhhL) => (jyhhCourseIds.has(String(jyhhL.courseId)) ? null : `curso "${jyhhL.courseId}" inexistente`));
  jyhhRefFilter('submissions', (jyhhS) =>
    !jyhhAssessmentIds.has(String(jyhhS.assessmentId))
      ? `evaluación "${jyhhS.assessmentId}" inexistente`
      : !jyhhStudentIds.has(String(jyhhS.studentId))
      ? `estudiante "${jyhhS.studentId}" inexistente`
      : null
  );
  jyhhRefFilter('media', (jyhhM) =>
    jyhhM.collectionId === undefined || jyhhM.collectionId === null || jyhhCollectionIds.has(String(jyhhM.collectionId))
      ? null
      : `colección "${jyhhM.collectionId}" inexistente`
  );

  const jyhhRole = jyhhActiveRoleSchema.safeParse(jyhhNormalized.activeRole);
  if (jyhhRole.success) jyhhOut.activeRole = jyhhRole.data;
  else jyhhRejected.push({ collection: 'activeRole', index: null, id: null, reason: ['rol no válido; se usa "docente"'], record: jyhhNormalized.activeRole });

  return { snapshot: jyhhOut, rejected: jyhhRejected };
}

export function jyhhImportLegacy(jyhhCtx: JyhhDbContext, jyhhRaw: string, jyhhOrigin: string | null): JyhhLegacyImportResult {
  const jyhhSha = jyhhSha256Text(jyhhRaw);
  if (jyhhCtx.legacy.wasImported(jyhhSha)) {
    return { status: 'already-imported', sha256: jyhhSha, backupFile: null, rejected: [] };
  }
  const jyhhStartedAt = jyhhCtx.now();
  const jyhhBackupFile = jyhhWriteLegacyBackup(jyhhCtx, jyhhRaw, jyhhSha);
  const jyhhBaseRow = {
    source: 'localStorage:puno_musiclab_state_v1',
    origin: jyhhOrigin,
    snapshotSha256: jyhhSha,
    snapshotBytes: Buffer.byteLength(jyhhRaw, 'utf8'),
    backupFile: path.basename(jyhhBackupFile),
    startedAt: jyhhStartedAt,
  };

  let jyhhParsed: unknown;
  let jyhhPrepared: { snapshot: JyhhPersistedSnapshot; rejected: JyhhRejectedRecord[] };
  try {
    jyhhParsed = JSON.parse(jyhhRaw);
    if (jyhhParsed === null || typeof jyhhParsed !== 'object' || Array.isArray(jyhhParsed)) throw new Error('el contenido no es un objeto');
    jyhhPrepared = jyhhPrepareLegacySnapshot(jyhhParsed);
  } catch (jyhhErr) {
    const jyhhReason = (jyhhErr as Error).message;
    jyhhCtx.legacy.insert({
      ...jyhhBaseRow,
      status: 'failed',
      importedCounts: null,
      rejected: [{ collection: 'snapshot', index: null, id: null, reason: [jyhhReason], record: null }],
      error: `ilegible: ${jyhhReason}`,
      finishedAt: jyhhCtx.now(),
    });
    return { status: 'unreadable', sha256: jyhhSha, backupFile: jyhhBackupFile, rejected: [], unreadableReason: jyhhReason };
  }

  const jyhhNow = jyhhCtx.now();
  let jyhhImportedCounts!: Record<JyhhCollectionName, number>;
  try {
    jyhhCtx.db.transaction(() => {
      jyhhCtx.db.pragma('defer_foreign_keys = ON');
      jyhhImportedCounts = jyhhInsertSnapshot(jyhhCtx, jyhhPrepared.snapshot, jyhhNow);
      if (jyhhCtx.hooks?.failImportAfterInsert) throw new Error('Fallo simulado durante la importación (prueba)');
      const jyhhCounts = jyhhCountActive(jyhhCtx);
      for (const jyhhC of JYHH_COLLECTIONS) {
        if (jyhhCounts[jyhhC] !== jyhhImportedCounts[jyhhC]) {
          throw new Error(`Verificación fallida en ${jyhhC}: ${jyhhCounts[jyhhC]} en la base frente a ${jyhhImportedCounts[jyhhC]} esperados.`);
        }
      }
      const jyhhFk = jyhhForeignKeyProblems(jyhhCtx);
      if (jyhhFk.length) throw new Error(`Verificación de relaciones fallida: ${jyhhFk.length} referencia(s) inexistente(s).`);
      jyhhCtx.system.putMeta(JYHH_META_INITIALIZED, 'legacy-import', jyhhNow);
      jyhhCtx.system.putMeta(JYHH_META_INITIALIZED_AT, jyhhNow, jyhhNow);
      jyhhCtx.legacy.insert({
        ...jyhhBaseRow,
        status: 'imported',
        importedCounts: jyhhImportedCounts,
        rejected: jyhhPrepared.rejected,
        error: null,
        finishedAt: jyhhCtx.now(),
      });
    })();
  } catch (jyhhErr) {
    const jyhhMessage = (jyhhErr as Error).message;
    jyhhCtx.legacy.insert({ ...jyhhBaseRow, status: 'failed', importedCounts: null, rejected: null, error: jyhhMessage, finishedAt: jyhhCtx.now() });
    throw new JyhhLegacyImportError(`La importación del almacenamiento anterior falló y se revirtió: ${jyhhMessage}`, jyhhBackupFile);
  }
  jyhhCtx.dirty = true;
  return { status: 'imported', sha256: jyhhSha, backupFile: jyhhBackupFile, importedCounts: jyhhImportedCounts, rejected: jyhhPrepared.rejected };
}
