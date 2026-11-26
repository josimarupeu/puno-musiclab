// Puno MusicLab · Autor: JYHH · 2026
// Backend SQLite del proceso principal de Puno MusicLab.
// Se compila con esbuild en dist-electron/backend.mjs y lo carga electron/main.mjs.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { App, BrowserWindow as BrowserWindowType, Dialog, IpcMain, IpcMainInvokeEvent, MessageBoxOptions, PowerMonitor } from 'electron';
import { openDatabase, type Db } from './database/connection.ts';
import { MigrationError, getSchemaVersion, migrate } from './database/migrator.ts';
import { MIGRATIONS } from './database/migrations/index.ts';
import { ensureDirectories, resolveDataPaths, type DataPaths } from './database/paths.ts';
import { DB_CHANNELS, registerDatabaseIpc } from './ipc/registerDatabaseIpc.ts';
import { registerAuthIpc } from './ipc/registerAuthIpc.ts';
import { registerKeysIpc } from './ipc/registerKeysIpc.ts';
import { KeyManager, electronDpapi, type KeyBootDeps } from './crypto/keyManager.ts';
import { createContext, type DbContext, type TestHooks } from './services/context.ts';
import { openWithRecovery, type RecoveryChoice, type RecoveryUi } from './services/recoveryService.ts';
import { BackupService } from './services/backupService.ts';
import { PendingJournal } from './journal/pendingJournal.ts';
import { JournalService } from './journal/journalService.ts';
import { HANDLERS } from './domain/handlers.ts';
import { toDbError } from './ipc/registerDatabaseIpc.ts';
import { META_INITIALIZED, seedDemoIfEmpty } from './services/seedService.ts';
import { loadInstallation } from './system/installation.ts';
import { attachSecurity } from './security/setupSecurity.ts';
import { SecurityLedger, bumpEpoch, reconcileWithLedger, stateFromDb } from './security/securityLedger.ts';
import { archiveAuditTail } from './audit/auditArchive.ts';
import { AuthService, META_SETUP_COMPLETED, type WindowOps } from './auth/authService.ts';
import { hashSecret } from './auth/passwords.ts';
import { newId } from './system/installation.ts';
import type { SaveDialog } from './exports/exportService.ts';
import { AUTOR_JYHH, PROYECTO_JYHH } from '../frontend/shared/autor.ts';

export interface BackendOptions {
  app: App;
  ipcMain: IpcMain;
  dialog: Dialog;
  powerMonitor: PowerMonitor;
  /** true si las pruebas aislaron userData (PML_USER_DATA_DIR). */
  isolated: boolean;
  /**
   * Etapa 3: ganchos y cuentas de prueba. SOLO sin empaquetar y con datos aislados; en el ejecutable
   * empaquetado es SIEMPRE false (aunque se definan variables PML_TEST_* o --offline-check).
   */
  testMode: boolean;
  isTrustedSender: (event: IpcMainInvokeEvent | Electron.IpcMainEvent) => boolean;
  senderOrigin: (event: IpcMainInvokeEvent) => string | null;
  windowOps: WindowOps;
  saveDialog: SaveDialog;
  /** Etapa 4: safeStorage de Electron (API asíncrona; DPAPI en Windows). */
  safeStorage: Parameters<typeof electronDpapi>[0];
  /** Etapa 4: pantalla «Recuperar acceso a los datos» antes de abrir la base (ver main.mjs). */
  requestKeyRecovery: KeyBootDeps['requestRecovery'];
  /** Etapa 4: reinicio ordenado tras activar el cifrado. */
  relaunch: () => void;
}

export interface Backend {
  paths: DataPaths;
  ctx: DbContext;
  /** Etapa 4: claves y estado del cifrado. */
  keys: KeyManager;
  /** Protege el cierre de la ventana: primero se guardan los cambios pendientes del renderer. */
  attachWindow(win: BrowserWindowType): void;
  /** Etapa 3: el canal sqlite:status (y cualquier otro de main) exige una sesión activa. */
  requireSession(event: IpcMainInvokeEvent): void;
  /** Etapa 3: el micrófono exige una sesión ACTIVA con classroom.record (además del origen de confianza). */
  canUseMicrophone(webContentsId: number): boolean;
  /** Copia al salir (si hubo cambios) y cierre ordenado de la base. */
  shutdown(): void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function log(message: string): void {
  console.log(message);
}

export async function createBackend(opts: BackendOptions): Promise<Backend | null> {
  const { app, dialog, isolated, testMode } = opts;
  const paths = resolveDataPaths({
    userData: app.getPath('userData'),
    appData: app.getPath('appData'),
    isPackaged: app.isPackaged,
    isolated,
  });
  ensureDirectories(paths);
  log(`[app] ${PROYECTO_JYHH} · autor ${AUTOR_JYHH}`);
  log(`[db] modo=${paths.mode} base=${paths.dbFile}`);

  // Variables de prueba: ignoradas por completo fuera del modo de prueba (nunca en el ejecutable empaquetado)
  const testEnv = (name: string) => (testMode ? process.env[name] : undefined);
  const box = async (options: MessageBoxOptions) => (await dialog.showMessageBox(options)).response;

  // 0) Etapa 4 (SEC-1) — Claves ANTES de abrir la base: DPAPI, o clave de recuperación (otro equipo/perfil).
  //    Con clave activa, la base, sus copias y los archivos auxiliares se leen y escriben cifrados.
  const installation = loadInstallation(paths.installationFile, paths.root);
  const keyManager = new KeyManager({
    paths,
    dpapi: electronDpapi(opts.safeStorage, { failDecryptForTest: testEnv('PML_TEST_DPAPI') === 'fail' }),
    installationId: installation.installationId,
    log,
    testMode,
  });
  try {
    if (!(await keyManager.boot(opts.requestKeyRecovery))) {
      log('[claves] sin clave de datos: la aplicación se cierra sin abrir la base');
      return null;
    }
  } catch (err) {
    keyManager.shutdown();
    await box({
      type: 'error',
      buttons: ['Salir'],
      noLink: true,
      title: 'Cifrado de datos',
      message: 'No se pudo preparar el cifrado de los datos.',
      detail: `${(err as Error).message}\n\nNo se eliminó ningún dato: los archivos originales se conservan.`,
    });
    return null;
  }

  const ui: RecoveryUi = {
    async confirmRestoreCorrupt({ preservedIn, backup, reason }) {
      const forced = testEnv('PML_TEST_RECOVERY');
      if (forced) return forced === 'restore';
      const r = await box({
        type: 'warning',
        buttons: ['Restaurar copia', 'Salir'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: 'Base de datos dañada',
        message: 'La base de datos de Puno MusicLab está dañada.',
        detail:
          `Motivo: ${reason}\n\nEl archivo original se conservó sin cambios en:\n${preservedIn}\n\n` +
          `¿Restaurar la copia de seguridad verificada del ${new Date(backup.manifest.createdAt).toLocaleString('es-PE')}?`,
      });
      return r === 0;
    },
    async chooseWhenMissing({ backup }) {
      const forced = testEnv('PML_TEST_RECOVERY');
      if (forced === 'restore' || forced === 'new' || forced === 'quit') return forced as RecoveryChoice;
      const r = await box({
        type: 'question',
        buttons: ['Restaurar la última copia', 'Empezar con una base nueva', 'Salir'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: 'No se encontró la base de datos',
        message: 'No se encontró la base de datos, pero hay copias de seguridad.',
        detail: `Última copia verificada: ${new Date(backup.manifest.createdAt).toLocaleString('es-PE')}`,
      });
      return (['restore', 'new', 'quit'] as const)[r] ?? 'quit';
    },
    async fatal(title, message) {
      if (testEnv('PML_TEST_RECOVERY')) {
        log(`[db] FATAL (prueba): ${title}: ${message}`);
        return;
      }
      await box({ type: 'error', buttons: ['Salir'], title, message: title, detail: message, noLink: true });
    },
  };

  // 1) Apertura con comprobación de integridad y recuperación
  let db: Db | null;
  let opened: Awaited<ReturnType<typeof openWithRecovery>>;
  try {
    opened = await openWithRecovery(paths, app.getVersion(), ui);
    opened.events.forEach((e) => log(`[db] ${e}`));
    db = opened.db;
  } catch (err) {
    await ui.fatal('No se pudo abrir la base de datos', (err as Error).message);
    return null;
  }
  if (!db) return null;

  const hooks: TestHooks | null = testMode
    ? { failNextWrites: 0, failImportAfterInsert: process.env.PML_TEST_FAIL_IMPORT === '1', failResetAfterDelete: false, stats: { applyChanges: 0, commands: 0 } }
    : null;

  // 2) Etapa 3 — Vaciado ÚNICO del diario antiguo (sin autor) ANTES de la migración 0002, con la semántica
  //    de la etapa 2. No es una excepción permanente: el bus solo acepta este actor con esquema < 2.
  const journal = new PendingJournal(paths.journalDir);
  if (hooks) {
    journal.failNextWrites = Number(process.env.PML_TEST_FAIL_JOURNAL ?? 0) || 0;
    (globalThis as { __pmlJournal?: PendingJournal }).__pmlJournal = journal;
  }
  const journalReport = journal.load();
  if (journalReport.corruptCopies.length) log(`[db] diario dañado: copias conservadas en ${journalReport.corruptCopies.join(', ')}`);
  const classify = (err: unknown) => {
    const code = toDbError(err).code;
    return code === 'CONSTRAINT' || code === 'VALIDATION' || code === 'FORBIDDEN' ? ('permanent' as const) : ('transient' as const);
  };
  let upgradeDrain: { applied: number; pending: number; rejected: number } | null = null;
  const versionBefore = getSchemaVersion(db);
  if (versionBefore === 1 && journal.list().some((e) => !e.actorUserId)) {
    try {
      const pre = createContext(db, paths, app.getVersion(), hooks);
      const r = new JournalService(pre, journal, HANDLERS, classify).recoverFor({ kind: 'upgrade' }, journalReport);
      upgradeDrain = { applied: r.applied, pending: r.pending, rejected: r.rejected };
      log(`[db] actualización: diario anterior → ${r.applied} aplicadas, ${r.pending} pendientes, ${r.rejected} apartadas`);
    } catch (err) {
      log(`[db] actualización: el diario anterior no se pudo vaciar (${(err as Error).message})`);
    }
  }

  // 3) Migraciones ANTES de crear los repositorios definitivos. Copia verificada previa si había esquema.
  try {
    const preMigrationBackups = new BackupService(paths, MIGRATIONS, app.getVersion());
    if (hooks && testEnv('PML_TEST_FAIL_MIGRATION') === '0002') {
      // Solo pruebas: la migración 0002 falla a mitad (debe revertirse entera)
      const original = MIGRATIONS[1].sql;
      (MIGRATIONS[1] as { sql: string }).sql = `${original}\nINSERT INTO tabla_inexistente_fallo_simulado VALUES (1);`;
    }
    const report = migrate(db, MIGRATIONS, { beforeMigrate: () => void preMigrationBackups.create(db!, 'pre-migration') });
    if (report.applied.length) log(`[db] migraciones aplicadas: v${report.from} → v${report.to}`);
  } catch (err) {
    const e = err as MigrationError;
    db.close();
    await ui.fatal('No se pudo preparar la base de datos', `${e.message}\n\nLa base de datos no se modificó. Archivo: ${paths.dbFile}`);
    return null;
  }

  const ctx = createContext(db, paths, app.getVersion(), hooks);
  if (hooks) {
    hooks.failNextWrites = Number(process.env.PML_TEST_FAIL_WRITES ?? 0) || 0;
    (globalThis as { __pmlTestHooks?: TestHooks }).__pmlTestHooks = hooks;
  }

  // 4) Seguridad: identidad de la instalación, roles, auditoría y registro externo
  if (installation.previousId) log('[seguridad] la carpeta de datos viene de otro equipo o usuario: nuevo identificador de instalación');
  const sec = attachSecurity(ctx, installation.installationId);
  if (sec.fallbackImported) log(`[auditoría] ${sec.fallbackImported} registro(s) incorporados desde el archivo de respaldo`);
  if (upgradeDrain) ctx.audit!.record({ action: 'upgrade.journalDrained', outcome: 'ok', details: upgradeDrain });
  // Tras la migración, ninguna entrada sin autor se reproduce: se aparta (conservada) y se audita
  for (const e of journal.list().filter((x) => !x.actorUserId)) {
    journal.reject(e.id, 'operación sin autor (anterior a la etapa 3) que no pudo aplicarse durante la actualización');
    ctx.audit!.record({ action: 'journal.rejected', outcome: 'denied', targetType: e.kind, targetId: e.id, details: { motivo: 'sin autor' } });
  }

  const ledger = new SecurityLedger(paths.securityDir);
  const auditHead = () => {
    const h = ctx.audit!.head();
    return { deviceId: ctx.deviceId, deviceSeq: h.deviceSeq, hash: h.hash };
  };
  const recon = reconcileWithLedger(ctx, ctx.security!, ledger, auditHead);
  if (recon.restoredOlder || opened.restoredFromBackup) {
    const archive = recon.auditGap ? archiveAuditTail(opened.preservedCorrupt, paths.auditDir, ctx.deviceId, recon.auditGap.fromSeq - 1) : null;
    ctx.audit!.record({
      action: 'backup.restored',
      outcome: 'ok',
      details: {
        cuentasRetenidas: recon.held.length,
        cuentasDesactivadas: recon.deactivated.length,
        rolesReaplicados: recon.roleChanges.length,
        matrizRestablecida: recon.matrixRestored,
        codigosInvalidados: recon.codesInvalidated,
        archivoAuditoria: archive?.file ? path.basename(archive.file) : null,
      },
    });
    if (recon.auditGap) {
      const rescued = archive?.rows ?? 0;
      ctx.audit!.record({ action: 'audit.gap', outcome: 'ok', details: { ...recon.auditGap, rescatados: rescued, motivo: 'restauración de una copia anterior' } });
    }
    log(`[seguridad] base restaurada: ${recon.held.length} cuenta(s) retenida(s), ${recon.deactivated.length} desactivada(s)`);
  }
  if (recon.ledgerDamaged) ctx.audit!.record({ action: 'security.ledgerDamaged', outcome: 'error', details: { motivo: 'registro de seguridad dañado: se reconstruyó desde la base' } });
  ctx.onSecurityChange = () => {
    try {
      ledger.write(stateFromDb(ctx, ctx.security!, auditHead()));
    } catch (err) {
      log(`[seguridad] no se pudo actualizar el registro de seguridad: ${(err as Error).message}`);
    }
  };

  // 5) Autenticación y sesiones
  const auth = new AuthService(ctx, {
    testMode,
    log,
    windowOps: opts.windowOps,
    testIdleMs: Number(testEnv('PML_TEST_IDLE_MS') ?? 0) || undefined,
  });
  if (testMode) (globalThis as { __pmlAuth?: AuthService }).__pmlAuth = auth;
  if (testMode && testEnv('PML_TEST_ACCOUNTS') !== '0') await ensureTestAccounts(ctx, testEnv('PML_TEST_ACCOUNTS') === 'all', testEnv('PML_TEST_PASSWORD'));
  const journalService = new JournalService(ctx, journal, HANDLERS, classify);

  // 6) Copia diaria (solo si ya hay datos)
  try {
    const last = ctx.backups.lastBackupAt();
    if (ctx.system.meta(META_INITIALIZED) && (!last || Date.now() - Date.parse(last) > DAY_MS)) {
      const info = ctx.backups.create(db, 'daily');
      log(`[db] copia diaria: ${path.basename(info.file)}`);
    }
  } catch (err) {
    log(`[db] la copia diaria falló: ${(err as Error).message}`);
  }

  // 7) IPC
  const { getFlushResolver } = registerDatabaseIpc({
    ipcMain: opts.ipcMain,
    ctx,
    auth,
    journalService,
    journalLoadReport: journalReport,
    testMode,
    isTrustedSender: opts.isTrustedSender,
    senderOrigin: opts.senderOrigin,
    log,
    async onImportFailure(error) {
      const forced = testEnv('PML_TEST_IMPORT_FAILURE');
      if (forced === 'quit' || forced === 'retry') {
        if (forced === 'retry' && hooks) hooks.failImportAfterInsert = false;
        if (forced === 'quit') setTimeout(() => app.quit(), 50);
        return forced;
      }
      const r = await box({
        type: 'error',
        buttons: ['Reintentar', 'Salir'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: 'Importación de datos anteriores',
        message: 'No se pudieron importar los datos anteriores.',
        detail:
          `${error.message}\n\nNo se borró ni modificó nada: los datos siguen en el almacenamiento anterior` +
          (error.backupFile ? ` y hay una copia en:\n${error.backupFile}` : '.'),
      });
      if (r !== 0) setTimeout(() => app.quit(), 50);
      return r === 0 ? 'retry' : 'quit';
    },
    onNotices(_event, notices) {
      if (notices.unreadableLegacy && !testEnv('PML_TEST_RECOVERY')) {
        void box({
          type: 'info',
          buttons: ['Aceptar'],
          noLink: true,
          title: 'Datos anteriores ilegibles',
          message: 'El almacenamiento anterior no se pudo leer.',
          detail:
            `La aplicación ya mostraba los datos de demostración por este motivo, y continúa con ellos.\n` +
            `El contenido original no se modificó` +
            (notices.unreadableLegacy.backupFile ? ` y se guardó una copia en:\n${notices.unreadableLegacy.backupFile}` : '.'),
        });
      }
    },
  });
  const autoLogin = testEnv('PML_TEST_SESSION');
  registerAuthIpc({
    ipcMain: opts.ipcMain,
    ctx,
    auth,
    journalService,
    isTrustedSender: opts.isTrustedSender,
    saveDialog: opts.saveDialog,
    log,
    testAutoLogin: testMode ? (autoLogin === 'none' ? null : autoLogin ?? 'admin.prueba') : null,
    afterLogout: (wcId) => void opts.windowOps.resetWindow(wcId),
  });

  registerKeysIpc({ ipcMain: opts.ipcMain, ctx, auth, keys: keyManager, isTrustedSender: opts.isTrustedSender, log, relaunch: opts.relaunch });

  // Reintento periódico del diario: SOLO las operaciones de los usuarios con sesión activa, bajo su identidad
  const journalRetry = setInterval(() => {
    if (journal.size() === 0) return;
    for (const wcId of windowFocus.keys()) {
      try {
        const actor = auth.requireActor(wcId);
        journalService.drain(null, actor);
      } catch {
        /* sin sesión activa o sigue fallando: se reintentará */
      }
    }
  }, Number(testEnv('PML_TEST_JOURNAL_RETRY_MS') ?? 30_000) || 30_000);
  journalRetry.unref?.();

  // Inactividad medida por el proceso principal: entrada del sistema operativo + foco de la ventana
  const windowFocus = new Map<number, { focused: boolean; blurredAt: number | null }>();
  const idleTimer = setInterval(() => {
    let idleSeconds = 0;
    try {
      idleSeconds = opts.powerMonitor.getSystemIdleTime();
    } catch {
      idleSeconds = 0;
    }
    auth.idleTick(idleSeconds, (wcId) => windowFocus.get(wcId) ?? { focused: true, blurredAt: null });
  }, testMode && testEnv('PML_TEST_IDLE_MS') ? 250 : 5_000);
  idleTimer.unref?.();
  // Bloqueo de Windows y suspensión: bloqueo inmediato
  opts.powerMonitor.on('lock-screen', () => auth.lockAll('os-lock'));
  opts.powerMonitor.on('suspend', () => auth.lockAll('suspend'));

  let closed = false;

  return {
    paths,
    ctx,
    keys: keyManager,
    requireSession(event) {
      auth.requireActor((event as { sender?: { id?: number } }).sender?.id ?? 0);
    },
    canUseMicrophone(webContentsId) {
      try {
        return auth.requireActor(webContentsId).permissions.has('classroom.record');
      } catch {
        return false;
      }
    },
    attachWindow(win) {
      const wcId = win.webContents.id;
      windowFocus.set(wcId, { focused: win.isFocused(), blurredAt: win.isFocused() ? null : Date.now() });
      win.on('focus', () => windowFocus.set(wcId, { focused: true, blurredAt: null }));
      win.on('blur', () => windowFocus.set(wcId, { focused: false, blurredAt: Date.now() }));
      win.on('closed', () => {
        windowFocus.delete(wcId);
        auth.end(wcId, 'logout', false);
      });
      let allowClose = false;
      let closing = false;
      win.on('close', (event) => {
        if (allowClose || win.webContents.isCrashed()) return;
        event.preventDefault();
        if (closing) return;
        closing = true;
        const requestId = randomUUID();
        const waiters = getFlushResolver();
        const result = new Promise<{ ok: boolean; pending?: number; message?: string }>((resolve) => {
          const timer = setTimeout(() => {
            waiters.delete(requestId);
            resolve({ ok: false, message: 'La ventana no respondió a tiempo.' });
          }, 4000);
          waiters.set(requestId, (r) => {
            clearTimeout(timer);
            resolve(r as { ok: boolean; pending?: number; message?: string });
          });
        });
        win.webContents.send(DB_CHANNELS.flushRequest, { requestId });
        void result.then(async (r) => {
          closing = false;
          if (r.ok) {
            allowClose = true;
            win.close();
            return;
          }
          // En pruebas automatizadas no hay nadie para responder un diálogo: decisión fija
          // (PML_TEST_CLOSE_UNSAVED: 0 reintentar, 1 cerrar sin guardar, 2 cancelar; por defecto 1 para que
          // una prueba fallida nunca deje Electron colgado). La aplicación real siempre pregunta.
          const forced = testMode ? (process.env.PML_TEST_CLOSE_UNSAVED ?? '1') : undefined;
          if (forced !== undefined) log(`[db] cierre con cambios sin guardar (${r.pending ?? '?'}): decisión de prueba ${forced}`);
          const choice = forced !== undefined
            ? Number(forced)
            : await box({
                type: 'warning',
                buttons: ['Reintentar', 'Cerrar sin guardar', 'Cancelar'],
                defaultId: 0,
                cancelId: 2,
                noLink: true,
                title: 'Cambios sin guardar',
                message: 'Hay cambios que todavía no se pudieron guardar en la base de datos.',
                detail:
                  `${r.message ?? ''}\nCambios pendientes en la ventana: ${r.pending ?? 'desconocido'}.\n` +
                  (journal.size() > 0
                    ? `${journal.size()} operación(es) están registradas en el diario local y se intentarán guardar al volver a iniciar sesión.`
                    : 'Ninguna está registrada en el diario local: si cierra ahora, se perderán.'),
              });
          if (choice === 0) win.close();
          else if (choice === 1) {
            allowClose = true;
            win.close();
          }
        });
      });
    },
    shutdown() {
      if (closed) return;
      closed = true;
      clearInterval(journalRetry);
      clearInterval(idleTimer);
      try {
        if (ctx.dirty) {
          const info = ctx.backups.create(ctx.db, 'close');
          log(`[db] copia al cerrar: ${path.basename(info.file)}`);
        }
      } catch (err) {
        log(`[db] la copia al cerrar falló: ${(err as Error).message}`);
      }
      ctx.onSecurityChange?.(); // la cabeza de la auditoría queda en el registro externo
      try {
        ctx.db.pragma('wal_checkpoint(TRUNCATE)');
        ctx.db.close();
      } catch (err) {
        log(`[db] error al cerrar la base: ${(err as Error).message}`);
      }
      keyManager.shutdown(); // borra las claves de la memoria
    },
  };
}

/**
 * SOLO pruebas sin empaquetar: cuentas de prueba con datos ficticios.
 * - admin.prueba («Prof. Carlos Mamani», Administrador) y docente.prueba;
 * - con PML_TEST_ACCOUNTS=all también estudiante.prueba vinculada a la ficha est-1 (siembra la demostración).
 * Nunca existe en producción: createBackend solo la llama con testMode (sin empaquetar).
 */
async function ensureTestAccounts(ctx: DbContext, includeStudent: boolean, password: string | undefined): Promise<void> {
  const repo = ctx.security!;
  if (repo.countUsers() > 0) return;
  const pw = password ?? 'clave de prueba aislada 2026';
  const hash = await hashSecret(pw);
  if (includeStudent) seedDemoIfEmpty(ctx);
  const now = ctx.now();
  ctx.db.transaction(() => {
    ctx.db.prepare('INSERT OR IGNORE INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)').run(META_SETUP_COMPLETED, 'cuentas-de-prueba', now);
    repo.insertUser({ id: newId(), username: 'admin.prueba', displayName: 'Prof. Carlos Mamani', role: 'admin', groupOrDept: 'Dirección Académica', email: null, studentId: null, passwordHash: hash, mustChangePassword: false, createdBy: null, now });
    repo.insertUser({ id: newId(), username: 'docente.prueba', displayName: 'Elena Quispe Flores', role: 'docente', groupOrDept: 'Cátedra de Charango y Cuerdas', email: null, studentId: null, passwordHash: hash, mustChangePassword: false, createdBy: null, now });
    if (includeStudent) {
      repo.insertUser({ id: newId(), username: 'estudiante.prueba', displayName: 'Lucía Condori Quispe', role: 'estudiante', groupOrDept: 'Grupo A', email: null, studentId: 'est-1', passwordHash: hash, mustChangePassword: false, createdBy: null, now });
    }
    bumpEpoch(ctx, now);
    ctx.audit!.append({ action: 'test.accounts', outcome: 'ok', details: { motivo: 'cuentas de prueba (solo pruebas sin empaquetar)' } });
  })();
  ctx.onSecurityChange?.();
}

export { openDatabase };
