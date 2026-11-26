// Puno MusicLab · Autor: JYHH · 2026
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, quickCheck, type Db } from '../database/connection.ts';
import type { DataPaths } from '../database/paths.ts';
import { BackupService, type BackupInfo } from './backupService.ts';
import { MIGRATIONS } from '../database/migrations/index.ts';

export type RecoveryChoice = 'restore' | 'new' | 'quit';

/** Interacción con la persona (diálogos nativos en la app; respuestas fijas en las pruebas). */
export interface RecoveryUi {
  /** Base dañada con copia válida disponible: ¿restaurar? */
  confirmRestoreCorrupt(info: { preservedIn: string; backup: BackupInfo; reason: string }): Promise<boolean>;
  /** No hay base pero sí copias: ¿restaurar la última, empezar con una nueva o salir? */
  chooseWhenMissing(info: { backup: BackupInfo }): Promise<RecoveryChoice>;
  /** Error que obliga a detenerse (intervención necesaria). */
  fatal(title: string, message: string): Promise<void>;
}

export interface OpenOutcome {
  db: Db | null;
  /** Qué ocurrió, para el registro. */
  events: string[];
  /** Etapa 3: base dañada conservada cuando se restauró una copia (para rescatar su auditoría). */
  preservedCorrupt?: string | null;
  /** Etapa 3: se restauró una copia completa. */
  restoredFromBackup?: boolean;
}

function isCorruptionError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code ?? '');
  return code.startsWith('SQLITE_CORRUPT') || code.startsWith('SQLITE_NOTADB') || code === 'QUICK_CHECK_FAILED';
}

/**
 * Abre la base con comprobación de integridad. Reglas (condición 6):
 * - La base dañada NUNCA se borra ni se sobrescribe: se mueve a backups/corrupt/<fecha>/.
 * - Antes de restaurar, la copia se verifica (SHA-256, integridad, versión y checksums).
 * - Sin copia válida: se detiene y se pide intervención.
 */
/** Marca de "intervención necesaria": mientras exista, la app no crea ni abre ninguna base. */
export function recoveryMarkerFile(paths: DataPaths): string {
  return path.join(paths.dataDir, 'RECUPERACION_PENDIENTE.json');
}

function writeRecoveryMarker(paths: DataPaths, info: { reason: string; preservedIn: string | null }): void {
  fs.mkdirSync(paths.dataDir, { recursive: true });
  fs.writeFileSync(
    recoveryMarkerFile(paths),
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        motivo: info.reason,
        baseConservadaEn: info.preservedIn,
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

export async function openWithRecovery(paths: DataPaths, appVersion: string, ui: RecoveryUi): Promise<OpenOutcome> {
  const backups = new BackupService(paths, MIGRATIONS, appVersion);
  const events: string[] = [];

  // Una recuperación anterior quedó sin resolver: NO se crea una base nueva en silencio.
  if (fs.existsSync(recoveryMarkerFile(paths))) {
    let detail = '';
    try {
      const m = JSON.parse(fs.readFileSync(recoveryMarkerFile(paths), 'utf8')) as { baseConservadaEn?: string; motivo?: string };
      detail = `\n\nMotivo: ${m.motivo ?? ''}\nBase conservada en: ${m.baseConservadaEn ?? ''}`;
    } catch {
      /* marca ilegible: igualmente se detiene */
    }
    await ui.fatal(
      'Recuperación pendiente',
      `Hay una recuperación de la base de datos sin resolver; la aplicación no continuará para no ocultar el problema.${detail}\n\n` +
        `Cuando se haya resuelto, elimine el archivo:\n${recoveryMarkerFile(paths)}`
    );
    return { db: null, events: ['recuperación pendiente: detenido'] };
  }

  const exists = fs.existsSync(paths.dbFile);

  if (!exists) {
    const latest = backups.latestValid();
    if (latest) {
      const choice = await ui.chooseWhenMissing({ backup: latest.info });
      if (choice === 'quit') return { db: null, events: [...events, 'falta la base; la persona eligió salir'] };
      if (choice === 'restore') {
        backups.restore(latest.info, 'replaced');
        events.push(`falta la base; restaurada la copia ${path.basename(latest.info.file)}`);
        return { db: openDatabase(paths.dbFile), events, restoredFromBackup: true, preservedCorrupt: null };
      } else {
        events.push('falta la base; se crea una nueva por decisión de la persona');
      }
    }
    return { db: openDatabase(paths.dbFile), events };
  }

  try {
    const db = openDatabase(paths.dbFile, { fileMustExist: true });
    const qc = quickCheck(db);
    if (qc !== 'ok') {
      db.close();
      const e = new Error(`quick_check: ${qc}`) as Error & { code: string };
      e.code = 'QUICK_CHECK_FAILED';
      throw e;
    }
    return { db, events };
  } catch (err) {
    if (!isCorruptionError(err)) throw err;
    const reason = (err as Error).message;
    const preservedIn = backups.preserveCurrent('corrupt');
    events.push(`base dañada (${reason}); conservada en ${preservedIn}`);
    const latest = backups.latestValid();
    if (!latest) {
      writeRecoveryMarker(paths, { reason, preservedIn });
      await ui.fatal(
        'Base de datos dañada',
        `La base de datos de Puno MusicLab está dañada y no hay ninguna copia de seguridad válida.\n\n` +
          `El archivo original se conservó sin cambios en:\n${preservedIn}\n\n` +
          `No se ha creado una base nueva para no ocultar el problema. Se necesita intervención técnica.`
      );
      return { db: null, events: [...events, 'sin copia válida: detenido'] };
    }
    const accepted = await ui.confirmRestoreCorrupt({ preservedIn: preservedIn ?? '', backup: latest.info, reason });
    if (!accepted) {
      writeRecoveryMarker(paths, { reason: `${reason} (restauración rechazada)`, preservedIn });
      return { db: null, events: [...events, 'la persona no aceptó restaurar: detenido'] };
    }
    backups.restore(latest.info, 'corrupt');
    events.push(`restaurada la copia ${path.basename(latest.info.file)} (${latest.info.manifest.createdAt})`);
    return { db: openDatabase(paths.dbFile, { fileMustExist: true }), events, restoredFromBackup: true, preservedCorrupt: preservedIn ?? null };
  }
}
