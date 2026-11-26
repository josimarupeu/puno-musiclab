import fs from 'node:fs';
import path from 'node:path';
import { jyhhOpenDatabase, jyhhQuickCheck, type JyhhDb } from '../repository/JyhhConnection.ts';
import type { JyhhDataPaths } from '../config/JyhhPaths.ts';
import { JyhhBackupService, type JyhhBackupInfo } from './JyhhBackupService.ts';
import { JYHH_MIGRATIONS } from '../repository/migraciones/index.ts';

export type JyhhRecoveryChoice = 'restore' | 'new' | 'quit';

export interface JyhhRecoveryUi {
  confirmRestoreCorrupt(info: { preservedIn: string; backup: JyhhBackupInfo; reason: string }): Promise<boolean>;
  chooseWhenMissing(info: { backup: JyhhBackupInfo }): Promise<JyhhRecoveryChoice>;
  fatal(title: string, message: string): Promise<void>;
}

export interface JyhhOpenOutcome {
  db: JyhhDb | null;
  events: string[];
  preservedCorrupt?: string | null;
  restoredFromBackup?: boolean;
}

function jyhhIsCorruptionError(jyhhErr: unknown): boolean {
  const jyhhCode = String((jyhhErr as { code?: string })?.code ?? '');
  return jyhhCode.startsWith('SQLITE_CORRUPT') || jyhhCode.startsWith('SQLITE_NOTADB') || jyhhCode === 'QUICK_CHECK_FAILED';
}

export function jyhhRecoveryMarkerFile(jyhhPaths: JyhhDataPaths): string {
  return path.join(jyhhPaths.dataDir, 'RECUPERACION_PENDIENTE.json');
}

function jyhhWriteRecoveryMarker(jyhhPaths: JyhhDataPaths, jyhhInfo: { reason: string; preservedIn: string | null }): void {
  fs.mkdirSync(jyhhPaths.dataDir, { recursive: true });
  fs.writeFileSync(
    jyhhRecoveryMarkerFile(jyhhPaths),
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        motivo: jyhhInfo.reason,
        baseConservadaEn: jyhhInfo.preservedIn,
        instrucciones:
          'La base de datos estaba dañada y no se restauró. Revise la copia conservada; cuando el problema esté ' +
          'resuelto (por ejemplo, colocando manualmente una base válida en esta carpeta), elimine este archivo.',
      },
      null,
      2
    ),
    'utf8'
  );
}

export async function jyhhOpenWithRecovery(jyhhPaths: JyhhDataPaths, jyhhAppVersion: string, jyhhUi: JyhhRecoveryUi): Promise<JyhhOpenOutcome> {
  const jyhhBackups = new JyhhBackupService(jyhhPaths, JYHH_MIGRATIONS, jyhhAppVersion);
  const jyhhEvents: string[] = [];

  if (fs.existsSync(jyhhRecoveryMarkerFile(jyhhPaths))) {
    let jyhhDetail = '';
    try {
      const jyhhM = JSON.parse(fs.readFileSync(jyhhRecoveryMarkerFile(jyhhPaths), 'utf8')) as { baseConservadaEn?: string; motivo?: string };
      jyhhDetail = `\n\nMotivo: ${jyhhM.motivo ?? ''}\nBase conservada en: ${jyhhM.baseConservadaEn ?? ''}`;
    } catch {
    }
    await jyhhUi.fatal(
      'Recuperación pendiente',
      `Hay una recuperación de la base de datos sin resolver; la aplicación no continuará para no ocultar el problema.${jyhhDetail}\n\n` +
        `Cuando se haya resuelto, elimine el archivo:\n${jyhhRecoveryMarkerFile(jyhhPaths)}`
    );
    return { db: null, events: ['recuperación pendiente: detenido'] };
  }

  const jyhhExists = fs.existsSync(jyhhPaths.dbFile);

  if (!jyhhExists) {
    const jyhhLatest = jyhhBackups.latestValid();
    if (jyhhLatest) {
      const jyhhChoice = await jyhhUi.chooseWhenMissing({ backup: jyhhLatest.info });
      if (jyhhChoice === 'quit') return { db: null, events: [...jyhhEvents, 'falta la base; la persona eligió salir'] };
      if (jyhhChoice === 'restore') {
        jyhhBackups.restore(jyhhLatest.info, 'replaced');
        jyhhEvents.push(`falta la base; restaurada la copia ${path.basename(jyhhLatest.info.file)}`);
        return { db: jyhhOpenDatabase(jyhhPaths.dbFile), events: jyhhEvents, restoredFromBackup: true, preservedCorrupt: null };
      } else {
        jyhhEvents.push('falta la base; se crea una nueva por decisión de la persona');
      }
    }
    return { db: jyhhOpenDatabase(jyhhPaths.dbFile), events: jyhhEvents };
  }

  try {
    const jyhhDb = jyhhOpenDatabase(jyhhPaths.dbFile, { fileMustExist: true });
    const jyhhQc = jyhhQuickCheck(jyhhDb);
    if (jyhhQc !== 'ok') {
      jyhhDb.close();
      const jyhhE = new Error(`quick_check: ${jyhhQc}`) as Error & { code: string };
      jyhhE.code = 'QUICK_CHECK_FAILED';
      throw jyhhE;
    }
    return { db: jyhhDb, events: jyhhEvents };
  } catch (jyhhErr) {
    if (!jyhhIsCorruptionError(jyhhErr)) throw jyhhErr;
    const jyhhReason = (jyhhErr as Error).message;
    const jyhhPreservedIn = jyhhBackups.preserveCurrent('corrupt');
    jyhhEvents.push(`base dañada (${jyhhReason}); conservada en ${jyhhPreservedIn}`);
    const jyhhLatest = jyhhBackups.latestValid();
    if (!jyhhLatest) {
      jyhhWriteRecoveryMarker(jyhhPaths, { reason: jyhhReason, preservedIn: jyhhPreservedIn });
      await jyhhUi.fatal(
        'Base de datos dañada',
        `La base de datos de Puno MusicLab está dañada y no hay ninguna copia de seguridad válida.\n\n` +
          `El archivo original se conservó sin cambios en:\n${jyhhPreservedIn}\n\n` +
          `No se ha creado una base nueva para no ocultar el problema. Se necesita intervención técnica.`
      );
      return { db: null, events: [...jyhhEvents, 'sin copia válida: detenido'] };
    }
    const jyhhAccepted = await jyhhUi.confirmRestoreCorrupt({ preservedIn: jyhhPreservedIn ?? '', backup: jyhhLatest.info, reason: jyhhReason });
    if (!jyhhAccepted) {
      jyhhWriteRecoveryMarker(jyhhPaths, { reason: `${jyhhReason} (restauración rechazada)`, preservedIn: jyhhPreservedIn });
      return { db: null, events: [...jyhhEvents, 'la persona no aceptó restaurar: detenido'] };
    }
    jyhhBackups.restore(jyhhLatest.info, 'corrupt');
    jyhhEvents.push(`restaurada la copia ${path.basename(jyhhLatest.info.file)} (${jyhhLatest.info.manifest.createdAt})`);
    return { db: jyhhOpenDatabase(jyhhPaths.dbFile, { fileMustExist: true }), events: jyhhEvents, restoredFromBackup: true, preservedCorrupt: jyhhPreservedIn ?? null };
  }
}
