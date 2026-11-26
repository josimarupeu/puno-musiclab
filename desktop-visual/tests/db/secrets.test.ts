import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { jyhhOpenDatabase } from '../../backend/repository/JyhhConnection.ts';
import { jyhhMigrate } from '../../backend/repository/JyhhMigrator.ts';
import { JYHH_MIGRATIONS } from '../../backend/repository/migraciones/index.ts';
import { jyhhBuildPaths, jyhhEnsureDirectories } from '../../backend/config/JyhhPaths.ts';
import { jyhhCreateContext } from '../../backend/service/JyhhContext.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhLoadSnapshot } from '../../backend/service/JyhhSnapshotService.ts';
import { jyhhAttachSecurity } from '../../backend/seguridad/JyhhSetupSecurity.ts';
import { JyhhSecurityLedger, jyhhStateFromDb } from '../../backend/seguridad/JyhhSecurityLedger.ts';
import { jyhhLoadInstallation } from '../../backend/config/JyhhInstallation.ts';
import { JyhhPendingJournal } from '../../backend/service/JyhhPendingJournal.ts';
import { JyhhJournalService } from '../../backend/service/JyhhJournalService.ts';
import { JYHH_HANDLERS } from '../../backend/service/JyhhHandlers.ts';
import { JyhhAuthService } from '../../backend/service/JyhhAuthService.ts';
import { JyhhAccountsService } from '../../backend/service/JyhhAccounts.ts';
import { JyhhExportService } from '../../backend/service/JyhhExportService.ts';
import { JYHH_EXPORT_KINDS } from '../../frontend/shared/JyhhPermissions.ts';
import { clone, tempDir } from './helpers.ts';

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
  const dbFile = path.join(dir, 'control.sqlite');
  const db = jyhhOpenDatabase(dbFile);
  db.exec('CREATE TABLE t (v TEXT)');
  db.prepare('INSERT INTO t VALUES (?)').run(`x ${secret} y`);
  db.close();
  assert.deepEqual(scanForSecrets([clean], [secret]), [], 'sin falsos positivos');
  const found = scanForSecrets([...Object.keys(files).map((n) => path.join(dir, n)), dbFile], [secret]);
  const got = new Set(found.map((f) => `${path.basename(f.file)}:${f.encoding}`));
  for (const e of ['utf8.txt:utf8', 'utf16.txt:utf16le', 'b64.json:base64', 'control.sqlite:utf8']) assert.ok(got.has(e), e);
  assert.deepEqual([...new Set(found.map((f) => path.basename(f.file)))].sort(), ['b64.json', 'control.sqlite', 'utf16.txt', 'utf8.txt']);
});

test('I2 · ningún secreto en base, WAL, diario, rechazadas, respaldo de auditoría, registro de seguridad, instalación, copias, las 9 exportaciones ni mensajes del proceso', async () => {
  const root = tempDir('pml-secretos-');
  const paths = jyhhBuildPaths(root, 'test');
  jyhhEnsureDirectories(paths);
  const logs: string[] = [];
  const original = { log: console.log, warn: console.warn, error: console.error };
  const capture = (...a: unknown[]) => void logs.push(a.map(String).join(' '));
  console.log = capture;
  console.warn = capture;
  console.error = capture;
  try {
    const installation = jyhhLoadInstallation(paths.installationFile, root);
    const db = jyhhOpenDatabase(paths.dbFile);
    jyhhMigrate(db, JYHH_MIGRATIONS);
    const ctx = jyhhCreateContext(db, paths, 'test');
    jyhhAttachSecurity(ctx, installation.installationId);
    jyhhSeedDemoIfEmpty(ctx);
    const ledger = new JyhhSecurityLedger(paths.securityDir);
    ctx.onSecurityChange = () => ledger.write(jyhhStateFromDb(ctx, ctx.security!, null));
    let clock = 0;
    const auth = new JyhhAuthService(ctx, { testMode: true, log: capture, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: () => (clock += 2000) });
    const accounts = new JyhhAccountsService(ctx, auth);

    const { recoveryCodes } = await auth.setup(1, { username: 'directora.ficticia', displayName: 'Directora Ficticia', password: ADMIN_PW });
    const { user: doc, temporaryPassword: T1 } = await accounts.create(1, { username: 'docente.ficticia', displayName: 'Docente Ficticia', role: 'docente' });
    await auth.login(2, { username: 'docente.ficticia', password: T1 });
    await auth.changePassword(2, { currentPassword: T1, newPassword: DOC_PW });
    const { temporaryPassword: T2 } = await accounts.resetPassword(1, { id: doc.id });
    auth.logout(1);
    ctx.audit!.failNextWrites = 1;
    await auth.login(3, { username: 'directora.ficticia', password: WRONG_PW }).catch(() => undefined);
    await auth.recover({ username: 'directora.ficticia', code: WRONG_CODE, newPassword: RECOVERED_PW }).catch(() => undefined);
    await auth.recover({ username: 'directora.ficticia', code: recoveryCodes[0], newPassword: RECOVERED_PW });
    await auth.login(1, { username: 'directora.ficticia', password: RECOVERED_PW });
    const regenerated = await auth.regenerateCodes(1, RECOVERED_PW);

    const journal = new JyhhPendingJournal(paths.journalDir);
    journal.load();
    const svc = new JyhhJournalService(ctx, journal, JYHH_HANDLERS, () => 'transient');
    const admin = auth.requireActor(1);
    const inst = clone(jyhhLoadSnapshot(ctx).instruments[0]);
    svc.journalOnly({ kind: 'command', sessionId: 'sesion-secretos-1', commandId: 'cmd-pendiente-secretos', command: { type: 'instruments.update', payload: { instrument: { ...inst, name: 'Pendiente' } } } }, admin);
    journal.rejectDirect({ id: 'cmd-rechazada-secretos', kind: 'command', sessionId: 'sesion-secretos-1', createdAt: new Date().toISOString(), attempts: 0, command: { type: 'instruments.update', payload: { instrument: inst } }, actorUserId: admin.userId }, 'prueba');

    const exportsDir = path.join(root, 'exportaciones');
    fs.mkdirSync(exportsDir);
    const exporter = new JyhhExportService(ctx, auth, async (_wc, { defaultName }) => path.join(exportsDir, defaultName));
    const snap = jyhhLoadSnapshot(ctx);
    for (const kind of JYHH_EXPORT_KINDS) {
      const r = await exporter.save(1, { kind, options: { courseIds: [snap.courses[0].id], studentIds: [snap.students[0].id], courseIdsProgress: [] } });
      assert.equal(r.saved, true, kind);
    }
    ctx.backups.create(db, 'manual');
    ledger.write(jyhhStateFromDb(ctx, ctx.security!, null));
    const logFile = path.join(root, 'mensajes-del-proceso.log');
    fs.writeFileSync(logFile, logs.join('\n'), 'utf8');
    db.pragma('wal_checkpoint(PASSIVE)');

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
    assert.equal(rel.filter((r) => r.startsWith('exportaciones/')).length, JYHH_EXPORT_KINDS.length, 'las 9 exportaciones');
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
