// Etapa 3 (I2) — Ningún secreto en texto plano en los archivos que produce la aplicación.
//
// Secretos FICTICIOS e identificables (prefijo «ficticio-…-pml-…») más los códigos de recuperación y contraseñas
// temporales generados durante la prueba. Se generan TODOS los tipos de archivo de la carpeta de datos y TODAS las
// exportaciones, y se registran los mensajes del proceso (log y consola).
//
// Archivos examinados (lista exacta, se comprueba que existen): base, WAL, diario pendiente, operaciones rechazadas,
// archivo de respaldo de la auditoría, registro de seguridad (y su .prev), identidad de la instalación, copias de la
// base con su manifiesto, las 9 exportaciones (cursos, progreso, guía, institucional, registro técnico, auditoría,
// copia .pmlbak, historial IA) y los mensajes del proceso capturados.
// FUERA de esta prueba (no se declara revisado): el perfil de Chromium de Electron (caché, almacenamiento del
// navegador, volcados de fallos), la memoria del proceso y el archivo de paginación del sistema operativo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase } from '../../electron/backend/database/connection.ts';
import { migrate } from '../../electron/backend/database/migrator.ts';
import { MIGRATIONS } from '../../electron/backend/database/migrations/index.ts';
import { buildPaths, ensureDirectories } from '../../electron/backend/database/paths.ts';
import { createContext } from '../../electron/backend/services/context.ts';
import { seedDemoIfEmpty } from '../../electron/backend/services/seedService.ts';
import { loadSnapshot } from '../../electron/backend/services/snapshotService.ts';
import { attachSecurity } from '../../electron/backend/security/setupSecurity.ts';
import { SecurityLedger, stateFromDb } from '../../electron/backend/security/securityLedger.ts';
import { loadInstallation } from '../../electron/backend/system/installation.ts';
import { PendingJournal } from '../../electron/backend/journal/pendingJournal.ts';
import { JournalService } from '../../electron/backend/journal/journalService.ts';
import { HANDLERS } from '../../electron/backend/domain/handlers.ts';
import { AuthService } from '../../electron/backend/auth/authService.ts';
import { AccountsService } from '../../electron/backend/auth/accounts.ts';
import { ExportService } from '../../electron/backend/exports/exportService.ts';
import { EXPORT_KINDS } from '../../src/shared/permissions.ts';
import { clone, tempDir } from './helpers.ts';

/** Busca cada secreto en cada archivo en UTF-8, UTF-16LE, base64 y base64url. Devuelve los hallazgos. */
function scanForSecrets(files: string[], secrets: string[]): Array<{ file: string; secret: string; encoding: string }> {
  const findings: Array<{ file: string; secret: string; encoding: string }> = [];
  for (const file of files) {
    const bytes = fs.readFileSync(file);
    for (const secret of secrets) {
      const forms: Array<[string, Buffer]> = [
        ['utf8', Buffer.from(secret, 'utf8')],
        ['utf16le', Buffer.from(secret, 'utf16le')],
        ['base64', Buffer.from(Buffer.from(secret, 'utf8').toString('base64'), 'utf8')],
        ['base64url', Buffer.from(Buffer.from(secret, 'utf8').toString('base64url'), 'utf8')],
      ];
      for (const [encoding, needle] of forms) if (bytes.indexOf(needle) !== -1) findings.push({ file, secret, encoding });
    }
  }
  return findings;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const ADMIN_PW = 'ficticio-admin-pml-prueba-secreta-A1';
const RECOVERED_PW = 'ficticio-recuperada-pml-prueba-secreta-B2';
const DOC_PW = 'ficticio-docente-pml-prueba-secreta-C3';
const WRONG_PW = 'ficticio-intento-erroneo-pml-secreto-D4';
const WRONG_CODE = 'QQQQ-RRRR-SSSS-TTTT-VVVV';

test('I2 · control negativo: el detector encuentra un secreto inyectado en texto, UTF-16, base64 y dentro de SQLite', () => {
  const dir = tempDir('pml-secretos-control-');
  const secret = 'ficticio-secreto-inyectado-pml-control-E5';
  const clean = path.join(dir, 'limpio.txt');
  fs.writeFileSync(clean, 'nada que ocultar aquí');
  const files: Record<string, Buffer> = {
    'utf8.txt': Buffer.from(`antes ${secret} después`, 'utf8'),
    'utf16.txt': Buffer.from(`antes ${secret} después`, 'utf16le'),
    'b64.json': Buffer.from(JSON.stringify({ v: Buffer.from(secret).toString('base64') })),
  };
  for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), b);
  // Dentro de una base SQLite (formato binario de páginas)
  const dbFile = path.join(dir, 'control.sqlite');
  const db = openDatabase(dbFile);
  db.exec('CREATE TABLE t (v TEXT)');
  db.prepare('INSERT INTO t VALUES (?)').run(`x ${secret} y`);
  db.close();
  assert.deepEqual(scanForSecrets([clean], [secret]), [], 'sin falsos positivos');
  const found = scanForSecrets([...Object.keys(files).map((n) => path.join(dir, n)), dbFile], [secret]);
  const got = new Set(found.map((f) => `${path.basename(f.file)}:${f.encoding}`));
  // Cada inyección se detecta con su codificación (base64 y base64url coinciden para este secreto)
  for (const e of ['utf8.txt:utf8', 'utf16.txt:utf16le', 'b64.json:base64', 'control.sqlite:utf8']) assert.ok(got.has(e), e);
  assert.deepEqual([...new Set(found.map((f) => path.basename(f.file)))].sort(), ['b64.json', 'control.sqlite', 'utf16.txt', 'utf8.txt']);
});

test('I2 · ningún secreto en base, WAL, diario, rechazadas, respaldo de auditoría, registro de seguridad, instalación, copias, las 9 exportaciones ni mensajes del proceso', async () => {
  const root = tempDir('pml-secretos-');
  const paths = buildPaths(root, 'test');
  ensureDirectories(paths);
  const logs: string[] = [];
  const original = { log: console.log, warn: console.warn, error: console.error };
  const capture = (...a: unknown[]) => void logs.push(a.map(String).join(' '));
  console.log = capture;
  console.warn = capture;
  console.error = capture;
  try {
    const installation = loadInstallation(paths.installationFile, root);
    const db = openDatabase(paths.dbFile);
    migrate(db, MIGRATIONS);
    const ctx = createContext(db, paths, 'test');
    attachSecurity(ctx, installation.installationId);
    seedDemoIfEmpty(ctx);
    const ledger = new SecurityLedger(paths.securityDir);
    ctx.onSecurityChange = () => ledger.write(stateFromDb(ctx, ctx.security!, null));
    let clock = 0;
    const auth = new AuthService(ctx, { testMode: true, log: capture, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: () => (clock += 2000) });
    const accounts = new AccountsService(ctx, auth);

    // Cuentas, contraseñas temporales, recuperación y códigos regenerados
    const { recoveryCodes } = await auth.setup(1, { username: 'directora.ficticia', displayName: 'Directora Ficticia', password: ADMIN_PW });
    const { user: doc, temporaryPassword: T1 } = await accounts.create(1, { username: 'docente.ficticia', displayName: 'Docente Ficticia', role: 'docente' });
    await auth.login(2, { username: 'docente.ficticia', password: T1 });
    await auth.changePassword(2, { currentPassword: T1, newPassword: DOC_PW });
    const { temporaryPassword: T2 } = await accounts.resetPassword(1, { id: doc.id });
    auth.logout(1);
    // Intento fallido mientras la auditoría no puede escribir en SQLite → va al archivo de respaldo
    ctx.audit!.failNextWrites = 1;
    await auth.login(3, { username: 'directora.ficticia', password: WRONG_PW }).catch(() => undefined);
    await auth.recover({ username: 'directora.ficticia', code: WRONG_CODE, newPassword: RECOVERED_PW }).catch(() => undefined);
    await auth.recover({ username: 'directora.ficticia', code: recoveryCodes[0], newPassword: RECOVERED_PW });
    await auth.login(1, { username: 'directora.ficticia', password: RECOVERED_PW });
    const regenerated = await auth.regenerateCodes(1, RECOVERED_PW);

    // Diario: una operación pendiente y una rechazada
    const journal = new PendingJournal(paths.journalDir);
    journal.load();
    const svc = new JournalService(ctx, journal, HANDLERS, () => 'transient');
    const admin = auth.requireActor(1);
    const inst = clone(loadSnapshot(ctx).instruments[0]);
    svc.journalOnly({ kind: 'command', sessionId: 'sesion-secretos-1', commandId: 'cmd-pendiente-secretos', command: { type: 'instruments.update', payload: { instrument: { ...inst, name: 'Pendiente' } } } }, admin);
    journal.rejectDirect({ id: 'cmd-rechazada-secretos', kind: 'command', sessionId: 'sesion-secretos-1', createdAt: new Date().toISOString(), attempts: 0, command: { type: 'instruments.update', payload: { instrument: inst } }, actorUserId: admin.userId }, 'prueba');

    // Las 9 exportaciones del proceso principal
    const exportsDir = path.join(root, 'exportaciones');
    fs.mkdirSync(exportsDir);
    const exporter = new ExportService(ctx, auth, async (_wc, { defaultName }) => path.join(exportsDir, defaultName));
    const snap = loadSnapshot(ctx);
    for (const kind of EXPORT_KINDS) {
      const r = await exporter.save(1, { kind, options: { courseIds: [snap.courses[0].id], studentIds: [snap.students[0].id], courseIdsProgress: [] } });
      assert.equal(r.saved, true, kind);
    }
    // Copia de la base y mensajes del proceso
    ctx.backups.create(db, 'manual');
    ledger.write(stateFromDb(ctx, ctx.security!, null)); // también deja .prev
    const logFile = path.join(root, 'mensajes-del-proceso.log');
    fs.writeFileSync(logFile, logs.join('\n'), 'utf8');
    db.pragma('wal_checkpoint(PASSIVE)'); // el WAL sigue existiendo y también se examina

    const files = walk(root);
    const rel = files.map((f) => path.relative(root, f).replace(/\\/g, '/'));
    const expect = (re: RegExp, what: string) => assert.ok(rel.some((r) => re.test(r)), `falta ${what} entre los archivos examinados`);
    expect(/^data\/puno-musiclab\.sqlite$/, 'la base');
    expect(/^data\/puno-musiclab\.sqlite-wal$/, 'el WAL');
    expect(/^journal\/pending-operations\.json$/, 'el diario');
    expect(/^journal\/rejected-operations\.json$/, 'las operaciones rechazadas');
    expect(/^audit\/audit-fallback\.jsonl$/, 'el respaldo de auditoría');
    expect(/^security\/security-ledger\.json$/, 'el registro de seguridad');
    expect(/^security\/security-ledger\.json\.prev$/, 'la versión anterior del registro de seguridad');
    expect(/^installation\.json$/, 'la identidad de la instalación');
    expect(/^backups\/db\/.*\.sqlite$/, 'una copia de la base');
    expect(/^backups\/db\/.*\.sqlite\.json$/, 'el manifiesto de la copia');
    assert.equal(rel.filter((r) => r.startsWith('exportaciones/')).length, EXPORT_KINDS.length, 'las 9 exportaciones');
    expect(/^mensajes-del-proceso\.log$/, 'los mensajes del proceso');
    assert.ok(fs.readFileSync(path.join(root, 'audit', 'audit-fallback.jsonl'), 'utf8').includes('auth.login'), 'el respaldo de auditoría tiene el intento fallido');

    const secrets = [ADMIN_PW, RECOVERED_PW, DOC_PW, WRONG_PW, WRONG_CODE, T1, T2, ...recoveryCodes, ...regenerated];
    assert.equal(secrets.length, 27);
    const findings = scanForSecrets(files, secrets);
    assert.deepEqual(findings.map((f) => `${path.relative(root, f.file)} (${f.encoding})`), [], 'ningún secreto en ningún archivo examinado');
    assert.ok(rel.length >= 20, `archivos examinados: ${rel.length}`);
    db.close();
  } finally {
    Object.assign(console, original);
  }
});
