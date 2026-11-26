import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { App, BrowserWindow as BrowserWindowType, Dialog, IpcMain, IpcMainInvokeEvent, MessageBoxOptions, PowerMonitor } from 'electron';
import { jyhhOpenDatabase, type JyhhDb } from './repository/JyhhConnection.ts';
import { JyhhMigrationError, jyhhGetSchemaVersion, jyhhMigrate } from './repository/JyhhMigrator.ts';
import { JYHH_MIGRATIONS } from './repository/migraciones/index.ts';
import { jyhhEnsureDirectories, jyhhResolveDataPaths, type JyhhDataPaths } from './config/JyhhPaths.ts';
import { JYHH_DB_CHANNELS, jyhhRegisterDatabaseIpc } from './controller/JyhhRegisterDatabaseIpc.ts';
import { jyhhRegisterAuthIpc } from './controller/JyhhRegisterAuthIpc.ts';
import { jyhhRegisterKeysIpc } from './controller/JyhhRegisterKeysIpc.ts';
import { JyhhKeyManager, jyhhElectronDpapi, type JyhhKeyBootDeps } from './seguridad/JyhhKeyManager.ts';
import { jyhhCreateContext, type JyhhDbContext, type JyhhTestHooks } from './service/JyhhContext.ts';
import { jyhhOpenWithRecovery, type JyhhRecoveryChoice, type JyhhRecoveryUi } from './service/JyhhRecoveryService.ts';
import { JyhhBackupService } from './service/JyhhBackupService.ts';
import { JyhhPendingJournal } from './service/JyhhPendingJournal.ts';
import { JyhhJournalService } from './service/JyhhJournalService.ts';
import { JYHH_HANDLERS } from './service/JyhhHandlers.ts';
import { jyhhToDbError } from './controller/JyhhRegisterDatabaseIpc.ts';
import { JYHH_META_INITIALIZED, jyhhSeedDemoIfEmpty } from './seeder/JyhhSeedService.ts';
import { jyhhLoadInstallation } from './config/JyhhInstallation.ts';
import { jyhhAttachSecurity } from './seguridad/JyhhSetupSecurity.ts';
import { JyhhSecurityLedger, jyhhBumpEpoch, jyhhReconcileWithLedger, jyhhStateFromDb } from './seguridad/JyhhSecurityLedger.ts';
import { jyhhArchiveAuditTail } from './service/JyhhAuditArchive.ts';
import { JyhhAuthService, JYHH_META_SETUP_COMPLETED, type JyhhWindowOps } from './service/JyhhAuthService.ts';
import { jyhhHashSecret } from './service/JyhhPasswords.ts';
import { jyhhNewId } from './config/JyhhInstallation.ts';
import type { JyhhSaveDialog } from './service/JyhhExportService.ts';
import { AUTOR_JYHH, PROYECTO_JYHH } from '../frontend/shared/JyhhAutor.ts';

export interface JyhhBackendOptions {
  app: App;
  ipcMain: IpcMain;
  dialog: Dialog;
  powerMonitor: PowerMonitor;
  isolated: boolean;
  testMode: boolean;
  isTrustedSender: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => boolean;
  senderOrigin: (event: IpcMainInvokeEvent) => string | null;
  windowOps: JyhhWindowOps;
  saveDialog: JyhhSaveDialog;
  safeStorage: Parameters<typeof jyhhElectronDpapi>[0];
  requestKeyRecovery: JyhhKeyBootDeps['requestRecovery'];
  relaunch: () => void;
}

export interface JyhhBackend {
  paths: JyhhDataPaths;
  ctx: JyhhDbContext;
  keys: JyhhKeyManager;
  attachWindow(win: BrowserWindowType): void;
  requireSession(event: IpcMainInvokeEvent): void;
  canUseMicrophone(webContentsId: number): boolean;
  shutdown(): void;
}

const JYHH_DAY_MS = 24 * 60 * 60 * 1000;

function jyhhLog(jyhhMessage: string): void {
  console.log(jyhhMessage);
}

export async function jyhhCreateBackend(jyhhOpts: JyhhBackendOptions): Promise<JyhhBackend | null> {
  const { app: jyhhApp, dialog: jyhhDialog, isolated: jyhhIsolated, testMode: jyhhTestMode } = jyhhOpts;
  const jyhhPaths = jyhhResolveDataPaths({
    userData: jyhhApp.getPath('userData'),
    appData: jyhhApp.getPath('appData'),
    isPackaged: jyhhApp.isPackaged,
    isolated: jyhhIsolated,
  });
  jyhhEnsureDirectories(jyhhPaths);
  jyhhLog(`[app] ${PROYECTO_JYHH} · autor ${AUTOR_JYHH}`);
  jyhhLog(`[db] modo=${jyhhPaths.mode} base=${jyhhPaths.dbFile}`);

  const jyhhTestEnv = (jyhhName: string) => (jyhhTestMode ? process.env[jyhhName] : undefined);
  const jyhhBox = async (jyhhOptions: MessageBoxOptions) => (await jyhhDialog.showMessageBox(jyhhOptions)).response;

  const jyhhInstallation = jyhhLoadInstallation(jyhhPaths.installationFile, jyhhPaths.root);
  const jyhhKeyManager = new JyhhKeyManager({
    paths: jyhhPaths,
    dpapi: jyhhElectronDpapi(jyhhOpts.safeStorage, { failDecryptForTest: jyhhTestEnv('PML_TEST_DPAPI') === 'fail' }),
    installationId: jyhhInstallation.installationId,
    log: jyhhLog,
    testMode: jyhhTestMode,
  });
  try {
    if (!(await jyhhKeyManager.boot(jyhhOpts.requestKeyRecovery))) {
      jyhhLog('[claves] sin clave de datos: la aplicación se cierra sin abrir la base');
      return null;
    }
  } catch (jyhhErr) {
    jyhhKeyManager.shutdown();
    await jyhhBox({
      type: 'error',
      buttons: ['Salir'],
      noLink: true,
      title: 'Cifrado de datos',
      message: 'No se pudo preparar el cifrado de los datos.',
      detail: `${(jyhhErr as Error).message}\n\nNo se eliminó ningún dato: los archivos originales se conservan.`,
    });
    return null;
  }

  const jyhhUi: JyhhRecoveryUi = {
    async confirmRestoreCorrupt({ preservedIn: jyhhPreservedIn, backup: jyhhBackup, reason: jyhhReason }) {
      const jyhhForced = jyhhTestEnv('PML_TEST_RECOVERY');
      if (jyhhForced) return jyhhForced === 'restore';
      const jyhhR = await jyhhBox({
        type: 'warning',
        buttons: ['Restaurar copia', 'Salir'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: 'Base de datos dañada',
        message: 'La base de datos de Puno MusicLab está dañada.',
        detail:
          `Motivo: ${jyhhReason}\n\nEl archivo original se conservó sin cambios en:\n${jyhhPreservedIn}\n\n` +
          `¿Restaurar la copia de seguridad verificada del ${new Date(jyhhBackup.manifest.createdAt).toLocaleString('es-PE')}?`,
      });
      return jyhhR === 0;
    },
    async chooseWhenMissing({ backup: jyhhBackup }) {
      const jyhhForced = jyhhTestEnv('PML_TEST_RECOVERY');
      if (jyhhForced === 'restore' || jyhhForced === 'new' || jyhhForced === 'quit') return jyhhForced as JyhhRecoveryChoice;
      const jyhhR = await jyhhBox({
        type: 'question',
        buttons: ['Restaurar la última copia', 'Empezar con una base nueva', 'Salir'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: 'No se encontró la base de datos',
        message: 'No se encontró la base de datos, pero hay copias de seguridad.',
        detail: `Última copia verificada: ${new Date(jyhhBackup.manifest.createdAt).toLocaleString('es-PE')}`,
      });
      return (['restore', 'new', 'quit'] as const)[jyhhR] ?? 'quit';
    },
    async fatal(jyhhTitle, jyhhMessage) {
      if (jyhhTestEnv('PML_TEST_RECOVERY')) {
        jyhhLog(`[db] FATAL (prueba): ${jyhhTitle}: ${jyhhMessage}`);
        return;
      }
      await jyhhBox({ type: 'error', buttons: ['Salir'], title: jyhhTitle, message: jyhhTitle, detail: jyhhMessage, noLink: true });
    },
  };

  let jyhhDb: JyhhDb | null;
  let jyhhOpened: Awaited<ReturnType<typeof jyhhOpenWithRecovery>>;
  try {
    jyhhOpened = await jyhhOpenWithRecovery(jyhhPaths, jyhhApp.getVersion(), jyhhUi);
    jyhhOpened.events.forEach((jyhhE) => jyhhLog(`[db] ${jyhhE}`));
    jyhhDb = jyhhOpened.db;
  } catch (jyhhErr) {
    await jyhhUi.fatal('No se pudo abrir la base de datos', (jyhhErr as Error).message);
    return null;
  }
  if (!jyhhDb) return null;

  const jyhhHooks: JyhhTestHooks | null = jyhhTestMode
    ? { failNextWrites: 0, failImportAfterInsert: process.env.PML_TEST_FAIL_IMPORT === '1', failResetAfterDelete: false, stats: { applyChanges: 0, commands: 0 } }
    : null;

  const jyhhJournal = new JyhhPendingJournal(jyhhPaths.journalDir);
  if (jyhhHooks) {
    jyhhJournal.failNextWrites = Number(process.env.PML_TEST_FAIL_JOURNAL ?? 0) || 0;
    (globalThis as { __pmlJournal?: JyhhPendingJournal }).__pmlJournal = jyhhJournal;
  }
  const jyhhJournalReport = jyhhJournal.load();
  if (jyhhJournalReport.corruptCopies.length) jyhhLog(`[db] diario dañado: copias conservadas en ${jyhhJournalReport.corruptCopies.join(', ')}`);
  const jyhhClassify = (jyhhErr: unknown) => {
    const jyhhCode = jyhhToDbError(jyhhErr).code;
    return jyhhCode === 'CONSTRAINT' || jyhhCode === 'VALIDATION' || jyhhCode === 'FORBIDDEN' ? ('permanent' as const) : ('transient' as const);
  };
  let jyhhUpgradeDrain: { applied: number; pending: number; rejected: number } | null = null;
  const jyhhVersionBefore = jyhhGetSchemaVersion(jyhhDb);
  if (jyhhVersionBefore === 1 && jyhhJournal.list().some((jyhhE) => !jyhhE.actorUserId)) {
    try {
      const jyhhPre = jyhhCreateContext(jyhhDb, jyhhPaths, jyhhApp.getVersion(), jyhhHooks);
      const jyhhR = new JyhhJournalService(jyhhPre, jyhhJournal, JYHH_HANDLERS, jyhhClassify).recoverFor({ kind: 'upgrade' }, jyhhJournalReport);
      jyhhUpgradeDrain = { applied: jyhhR.applied, pending: jyhhR.pending, rejected: jyhhR.rejected };
      jyhhLog(`[db] actualización: diario anterior → ${jyhhR.applied} aplicadas, ${jyhhR.pending} pendientes, ${jyhhR.rejected} apartadas`);
    } catch (jyhhErr) {
      jyhhLog(`[db] actualización: el diario anterior no se pudo vaciar (${(jyhhErr as Error).message})`);
    }
  }

  try {
    const jyhhPreMigrationBackups = new JyhhBackupService(jyhhPaths, JYHH_MIGRATIONS, jyhhApp.getVersion());
    if (jyhhHooks && jyhhTestEnv('PML_TEST_FAIL_MIGRATION') === '0002') {
      const jyhhOriginal = JYHH_MIGRATIONS[1].sql;
      (JYHH_MIGRATIONS[1] as { sql: string }).sql = `${jyhhOriginal}\nINSERT INTO tabla_inexistente_fallo_simulado VALUES (1);`;
    }
    const jyhhReport = jyhhMigrate(jyhhDb, JYHH_MIGRATIONS, { beforeMigrate: () => void jyhhPreMigrationBackups.create(jyhhDb!, 'pre-migration') });
    if (jyhhReport.applied.length) jyhhLog(`[db] migraciones aplicadas: v${jyhhReport.from} → v${jyhhReport.to}`);
  } catch (jyhhErr) {
    const jyhhE = jyhhErr as JyhhMigrationError;
    jyhhDb.close();
    await jyhhUi.fatal('No se pudo preparar la base de datos', `${jyhhE.message}\n\nLa base de datos no se modificó. Archivo: ${jyhhPaths.dbFile}`);
    return null;
  }

  const jyhhCtx = jyhhCreateContext(jyhhDb, jyhhPaths, jyhhApp.getVersion(), jyhhHooks);
  if (jyhhHooks) {
    jyhhHooks.failNextWrites = Number(process.env.PML_TEST_FAIL_WRITES ?? 0) || 0;
    (globalThis as { __pmlTestHooks?: JyhhTestHooks }).__pmlTestHooks = jyhhHooks;
  }

  if (jyhhInstallation.previousId) jyhhLog('[seguridad] la carpeta de datos viene de otro equipo o usuario: nuevo identificador de instalación');
  const jyhhSec = jyhhAttachSecurity(jyhhCtx, jyhhInstallation.installationId);
  if (jyhhSec.fallbackImported) jyhhLog(`[auditoría] ${jyhhSec.fallbackImported} registro(s) incorporados desde el archivo de respaldo`);
  if (jyhhUpgradeDrain) jyhhCtx.audit!.record({ action: 'upgrade.journalDrained', outcome: 'ok', details: jyhhUpgradeDrain });
  for (const jyhhE of jyhhJournal.list().filter((jyhhX) => !jyhhX.actorUserId)) {
    jyhhJournal.reject(jyhhE.id, 'operación sin autor (anterior a la etapa 3) que no pudo aplicarse durante la actualización');
    jyhhCtx.audit!.record({ action: 'journal.rejected', outcome: 'denied', targetType: jyhhE.kind, targetId: jyhhE.id, details: { motivo: 'sin autor' } });
  }

  const jyhhLedger = new JyhhSecurityLedger(jyhhPaths.securityDir);
  const jyhhAuditHead = () => {
    const jyhhH = jyhhCtx.audit!.head();
    return { deviceId: jyhhCtx.deviceId, deviceSeq: jyhhH.deviceSeq, hash: jyhhH.hash };
  };
  const jyhhRecon = jyhhReconcileWithLedger(jyhhCtx, jyhhCtx.security!, jyhhLedger, jyhhAuditHead);
  if (jyhhRecon.restoredOlder || jyhhOpened.restoredFromBackup) {
    const jyhhArchive = jyhhRecon.auditGap ? jyhhArchiveAuditTail(jyhhOpened.preservedCorrupt, jyhhPaths.auditDir, jyhhCtx.deviceId, jyhhRecon.auditGap.fromSeq - 1) : null;
    jyhhCtx.audit!.record({
      action: 'backup.restored',
      outcome: 'ok',
      details: {
        cuentasRetenidas: jyhhRecon.held.length,
        cuentasDesactivadas: jyhhRecon.deactivated.length,
        rolesReaplicados: jyhhRecon.roleChanges.length,
        matrizRestablecida: jyhhRecon.matrixRestored,
        codigosInvalidados: jyhhRecon.codesInvalidated,
        archivoAuditoria: jyhhArchive?.file ? path.basename(jyhhArchive.file) : null,
      },
    });
    if (jyhhRecon.auditGap) {
      const jyhhRescued = jyhhArchive?.rows ?? 0;
      jyhhCtx.audit!.record({ action: 'audit.gap', outcome: 'ok', details: { ...jyhhRecon.auditGap, rescatados: jyhhRescued, motivo: 'restauración de una copia anterior' } });
    }
    jyhhLog(`[seguridad] base restaurada: ${jyhhRecon.held.length} cuenta(s) retenida(s), ${jyhhRecon.deactivated.length} desactivada(s)`);
  }
  if (jyhhRecon.ledgerDamaged) jyhhCtx.audit!.record({ action: 'security.ledgerDamaged', outcome: 'error', details: { motivo: 'registro de seguridad dañado: se reconstruyó desde la base' } });
  jyhhCtx.onSecurityChange = () => {
    try {
      jyhhLedger.write(jyhhStateFromDb(jyhhCtx, jyhhCtx.security!, jyhhAuditHead()));
    } catch (jyhhErr) {
      jyhhLog(`[seguridad] no se pudo actualizar el registro de seguridad: ${(jyhhErr as Error).message}`);
    }
  };

  const jyhhAuth = new JyhhAuthService(jyhhCtx, {
    testMode: jyhhTestMode,
    log: jyhhLog,
    windowOps: jyhhOpts.windowOps,
    testIdleMs: Number(jyhhTestEnv('PML_TEST_IDLE_MS') ?? 0) || undefined,
  });
  if (jyhhTestMode) (globalThis as { __pmlAuth?: JyhhAuthService }).__pmlAuth = jyhhAuth;
  if (jyhhTestMode && jyhhTestEnv('PML_TEST_ACCOUNTS') !== '0') await jyhhEnsureTestAccounts(jyhhCtx, jyhhTestEnv('PML_TEST_ACCOUNTS') === 'all', jyhhTestEnv('PML_TEST_PASSWORD'));
  const jyhhJournalService = new JyhhJournalService(jyhhCtx, jyhhJournal, JYHH_HANDLERS, jyhhClassify);

  try {
    const jyhhLast = jyhhCtx.backups.lastBackupAt();
    if (jyhhCtx.system.meta(JYHH_META_INITIALIZED) && (!jyhhLast || Date.now() - Date.parse(jyhhLast) > JYHH_DAY_MS)) {
      const jyhhInfo = jyhhCtx.backups.create(jyhhDb, 'daily');
      jyhhLog(`[db] copia diaria: ${path.basename(jyhhInfo.file)}`);
    }
  } catch (jyhhErr) {
    jyhhLog(`[db] la copia diaria falló: ${(jyhhErr as Error).message}`);
  }

  const { getFlushResolver: jyhhGetFlushResolver } = jyhhRegisterDatabaseIpc({
    ipcMain: jyhhOpts.ipcMain,
    ctx: jyhhCtx,
    auth: jyhhAuth,
    journalService: jyhhJournalService,
    journalLoadReport: jyhhJournalReport,
    testMode: jyhhTestMode,
    isTrustedSender: jyhhOpts.isTrustedSender,
    senderOrigin: jyhhOpts.senderOrigin,
    log: jyhhLog,
    async onImportFailure(jyhhError) {
      const jyhhForced = jyhhTestEnv('PML_TEST_IMPORT_FAILURE');
      if (jyhhForced === 'quit' || jyhhForced === 'retry') {
        if (jyhhForced === 'retry' && jyhhHooks) jyhhHooks.failImportAfterInsert = false;
        if (jyhhForced === 'quit') setTimeout(() => jyhhApp.quit(), 50);
        return jyhhForced;
      }
      const jyhhR = await jyhhBox({
        type: 'error',
        buttons: ['Reintentar', 'Salir'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: 'Importación de datos anteriores',
        message: 'No se pudieron importar los datos anteriores.',
        detail:
          `${jyhhError.message}\n\nNo se borró ni modificó nada: los datos siguen en el almacenamiento anterior` +
          (jyhhError.backupFile ? ` y hay una copia en:\n${jyhhError.backupFile}` : '.'),
      });
      if (jyhhR !== 0) setTimeout(() => jyhhApp.quit(), 50);
      return jyhhR === 0 ? 'retry' : 'quit';
    },
    onNotices(_event, jyhhNotices) {
      if (jyhhNotices.unreadableLegacy && !jyhhTestEnv('PML_TEST_RECOVERY')) {
        void jyhhBox({
          type: 'info',
          buttons: ['Aceptar'],
          noLink: true,
          title: 'Datos anteriores ilegibles',
          message: 'El almacenamiento anterior no se pudo leer.',
          detail:
            `La aplicación ya mostraba los datos de demostración por este motivo, y continúa con ellos.\n` +
            `El contenido original no se modificó` +
            (jyhhNotices.unreadableLegacy.backupFile ? ` y se guardó una copia en:\n${jyhhNotices.unreadableLegacy.backupFile}` : '.'),
        });
      }
    },
  });
  const jyhhAutoLogin = jyhhTestEnv('PML_TEST_SESSION');
  jyhhRegisterAuthIpc({
    ipcMain: jyhhOpts.ipcMain,
    ctx: jyhhCtx,
    auth: jyhhAuth,
    journalService: jyhhJournalService,
    isTrustedSender: jyhhOpts.isTrustedSender,
    saveDialog: jyhhOpts.saveDialog,
    log: jyhhLog,
    testAutoLogin: jyhhTestMode ? (jyhhAutoLogin === 'none' ? null : jyhhAutoLogin ?? 'admin.prueba') : null,
    afterLogout: (jyhhWcId) => void jyhhOpts.windowOps.resetWindow(jyhhWcId),
  });

  jyhhRegisterKeysIpc({ ipcMain: jyhhOpts.ipcMain, ctx: jyhhCtx, auth: jyhhAuth, keys: jyhhKeyManager, isTrustedSender: jyhhOpts.isTrustedSender, log: jyhhLog, relaunch: jyhhOpts.relaunch });

  const jyhhJournalRetry = setInterval(() => {
    if (jyhhJournal.size() === 0) return;
    for (const jyhhWcId of jyhhWindowFocus.keys()) {
      try {
        const jyhhActor = jyhhAuth.requireActor(jyhhWcId);
        jyhhJournalService.drain(null, jyhhActor);
      } catch {
      }
    }
  }, Number(jyhhTestEnv('PML_TEST_JOURNAL_RETRY_MS') ?? 30_000) || 30_000);
  jyhhJournalRetry.unref?.();

  const jyhhWindowFocus = new Map<number, { focused: boolean; blurredAt: number | null }>();
  const jyhhIdleTimer = setInterval(() => {
    let jyhhIdleSeconds = 0;
    try {
      jyhhIdleSeconds = jyhhOpts.powerMonitor.getSystemIdleTime();
    } catch {
      jyhhIdleSeconds = 0;
    }
    jyhhAuth.idleTick(jyhhIdleSeconds, (jyhhWcId) => jyhhWindowFocus.get(jyhhWcId) ?? { focused: true, blurredAt: null });
  }, jyhhTestMode && jyhhTestEnv('PML_TEST_IDLE_MS') ? 250 : 5_000);
  jyhhIdleTimer.unref?.();
  jyhhOpts.powerMonitor.on('lock-screen', () => jyhhAuth.lockAll('os-lock'));
  jyhhOpts.powerMonitor.on('suspend', () => jyhhAuth.lockAll('suspend'));

  let jyhhClosed = false;

  return {
    paths: jyhhPaths,
    ctx: jyhhCtx,
    keys: jyhhKeyManager,
    requireSession(jyhhEvent) {
      jyhhAuth.requireActor((jyhhEvent as { sender?: { id?: number } }).sender?.id ?? 0);
    },
    canUseMicrophone(jyhhWebContentsId) {
      try {
        return jyhhAuth.requireActor(jyhhWebContentsId).permissions.has('classroom.record');
      } catch {
        return false;
      }
    },
    attachWindow(jyhhWin) {
      const jyhhWcId = jyhhWin.webContents.id;
      jyhhWindowFocus.set(jyhhWcId, { focused: jyhhWin.isFocused(), blurredAt: jyhhWin.isFocused() ? null : Date.now() });
      jyhhWin.on('focus', () => jyhhWindowFocus.set(jyhhWcId, { focused: true, blurredAt: null }));
      jyhhWin.on('blur', () => jyhhWindowFocus.set(jyhhWcId, { focused: false, blurredAt: Date.now() }));
      jyhhWin.on('closed', () => {
        jyhhWindowFocus.delete(jyhhWcId);
        jyhhAuth.end(jyhhWcId, 'logout', false);
      });
      let jyhhAllowClose = false;
      let jyhhClosing = false;
      jyhhWin.on('close', (jyhhEvent) => {
        if (jyhhAllowClose || jyhhWin.webContents.isCrashed()) return;
        jyhhEvent.preventDefault();
        if (jyhhClosing) return;
        jyhhClosing = true;
        const jyhhRequestId = randomUUID();
        const jyhhWaiters = jyhhGetFlushResolver();
        const jyhhResult = new Promise<{ ok: boolean; pending?: number; message?: string }>((jyhhResolve) => {
          const jyhhTimer = setTimeout(() => {
            jyhhWaiters.delete(jyhhRequestId);
            jyhhResolve({ ok: false, message: 'La ventana no respondió a tiempo.' });
          }, 4000);
          jyhhWaiters.set(jyhhRequestId, (jyhhR) => {
            clearTimeout(jyhhTimer);
            jyhhResolve(jyhhR as { ok: boolean; pending?: number; message?: string });
          });
        });
        jyhhWin.webContents.send(JYHH_DB_CHANNELS.flushRequest, { requestId: jyhhRequestId });
        void jyhhResult.then(async (jyhhR) => {
          jyhhClosing = false;
          if (jyhhR.ok) {
            jyhhAllowClose = true;
            jyhhWin.close();
            return;
          }
          const jyhhForced = jyhhTestMode ? (process.env.PML_TEST_CLOSE_UNSAVED ?? '1') : undefined;
          if (jyhhForced !== undefined) jyhhLog(`[db] cierre con cambios sin guardar (${jyhhR.pending ?? '?'}): decisión de prueba ${jyhhForced}`);
          const jyhhChoice = jyhhForced !== undefined
            ? Number(jyhhForced)
            : await jyhhBox({
                type: 'warning',
                buttons: ['Reintentar', 'Cerrar sin guardar', 'Cancelar'],
                defaultId: 0,
                cancelId: 2,
                noLink: true,
                title: 'Cambios sin guardar',
                message: 'Hay cambios que todavía no se pudieron guardar en la base de datos.',
                detail:
                  `${jyhhR.message ?? ''}\nCambios pendientes en la ventana: ${jyhhR.pending ?? 'desconocido'}.\n` +
                  (jyhhJournal.size() > 0
                    ? `${jyhhJournal.size()} operación(es) están registradas en el diario local y se intentarán guardar al volver a iniciar sesión.`
                    : 'Ninguna está registrada en el diario local: si cierra ahora, se perderán.'),
              });
          if (jyhhChoice === 0) jyhhWin.close();
          else if (jyhhChoice === 1) {
            jyhhAllowClose = true;
            jyhhWin.close();
          }
        });
      });
    },
    shutdown() {
      if (jyhhClosed) return;
      jyhhClosed = true;
      clearInterval(jyhhJournalRetry);
      clearInterval(jyhhIdleTimer);
      try {
        if (jyhhCtx.dirty) {
          const jyhhInfo = jyhhCtx.backups.create(jyhhCtx.db, 'close');
          jyhhLog(`[db] copia al cerrar: ${path.basename(jyhhInfo.file)}`);
        }
      } catch (jyhhErr) {
        jyhhLog(`[db] la copia al cerrar falló: ${(jyhhErr as Error).message}`);
      }
      jyhhCtx.onSecurityChange?.();
      try {
        jyhhCtx.db.pragma('wal_checkpoint(TRUNCATE)');
        jyhhCtx.db.close();
      } catch (jyhhErr) {
        jyhhLog(`[db] error al cerrar la base: ${(jyhhErr as Error).message}`);
      }
      jyhhKeyManager.shutdown();
    },
  };
}

async function jyhhEnsureTestAccounts(jyhhCtx: JyhhDbContext, jyhhIncludeStudent: boolean, jyhhPassword: string | undefined): Promise<void> {
  const jyhhRepo = jyhhCtx.security!;
  if (jyhhRepo.countUsers() > 0) return;
  const jyhhPw = jyhhPassword ?? 'clave de prueba aislada 2026';
  const jyhhHash = await jyhhHashSecret(jyhhPw);
  if (jyhhIncludeStudent) jyhhSeedDemoIfEmpty(jyhhCtx);
  const jyhhNow = jyhhCtx.now();
  jyhhCtx.db.transaction(() => {
    jyhhCtx.db.prepare('INSERT OR IGNORE INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)').run(JYHH_META_SETUP_COMPLETED, 'cuentas-de-prueba', jyhhNow);
    jyhhRepo.insertUser({ id: jyhhNewId(), username: 'admin.prueba', displayName: 'Prof. Carlos Mamani', role: 'admin', groupOrDept: 'Dirección Académica', email: null, studentId: null, passwordHash: jyhhHash, mustChangePassword: false, createdBy: null, now: jyhhNow });
    jyhhRepo.insertUser({ id: jyhhNewId(), username: 'docente.prueba', displayName: 'Elena Quispe Flores', role: 'docente', groupOrDept: 'Cátedra de Charango y Cuerdas', email: null, studentId: null, passwordHash: jyhhHash, mustChangePassword: false, createdBy: null, now: jyhhNow });
    if (jyhhIncludeStudent) {
      jyhhRepo.insertUser({ id: jyhhNewId(), username: 'estudiante.prueba', displayName: 'Lucía Condori Quispe', role: 'estudiante', groupOrDept: 'Grupo A', email: null, studentId: 'est-1', passwordHash: jyhhHash, mustChangePassword: false, createdBy: null, now: jyhhNow });
    }
    jyhhBumpEpoch(jyhhCtx, jyhhNow);
    jyhhCtx.audit!.append({ action: 'test.accounts', outcome: 'ok', details: { motivo: 'cuentas de prueba (solo pruebas sin empaquetar)' } });
  })();
  jyhhCtx.onSecurityChange?.();
}

export { jyhhOpenDatabase };
