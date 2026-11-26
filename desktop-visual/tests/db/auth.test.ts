import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, scryptSync } from 'node:crypto';
import { jyhhCreateContext, type JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhAttachSecurity } from '../../backend/seguridad/JyhhSetupSecurity.ts';
import { JyhhAuthService, JyhhAuthError } from '../../backend/service/JyhhAuthService.ts';
import { JyhhAccountsService } from '../../backend/service/JyhhAccounts.ts';
import { jyhhHashSecret, jyhhNormalizeRecoveryCode, jyhhParseHash, JYHH_SCRYPT_MAXMEM, JYHH_SCRYPT_PARAMS, jyhhTemporaryPassword, jyhhVerifySecret, jyhhNewRecoveryCode } from '../../backend/service/JyhhPasswords.ts';
import { jyhhCheckPassword, JyhhPasswordPolicyError } from '../../backend/service/JyhhPasswordPolicy.ts';
import { COMMON_PASSWORDS, COMMON_PASSWORDS_SHA256 } from '../../backend/service/data/JyhhCommonPasswordsData.ts';
import { JyhhCryptoPool, JyhhBusyError } from '../../backend/service/JyhhCryptoPool.ts';
import { JyhhUnauthenticatedError } from '../../backend/seguridad/JyhhActor.ts';
import { jyhhSeedDemoIfEmpty } from '../../backend/seeder/JyhhSeedService.ts';
import { jyhhToDbError } from '../../backend/controller/JyhhRegisterDatabaseIpc.ts';
import { freshDb } from './helpers.ts';

const ADMIN_PW = 'frase de prueba larga para el administrador';
const NEW_PW = 'otra frase distinta y bastante larga';

function secured(): { ctx: JyhhDbContext; auth: JyhhAuthService; sent: Array<[number, string, unknown]>; resets: number[] } {
  const { db, paths } = freshDb();
  const ctx = jyhhCreateContext(db, paths, 'test');
  jyhhAttachSecurity(ctx, '01900000-0000-7000-8000-0000000000aa');
  jyhhSeedDemoIfEmpty(ctx);
  const sent: Array<[number, string, unknown]> = [];
  const resets: number[] = [];
  let clock = 0;
  const auth = new JyhhAuthService(ctx, {
    testMode: false,
    log: () => undefined,
    windowOps: { send: (w, c, p) => void sent.push([w, c, p]), resetWindow: async (w) => void resets.push(w) },
    monotonic: () => (clock += 2000),
  });
  return { ctx, auth, sent, resets };
}

test('scrypt: formato, parámetros OWASP, maxmem obligatorio, verificación y hash distinto por sal', async () => {
  assert.deepEqual(JYHH_SCRYPT_PARAMS, { N: 131072, r: 8, p: 1 });
  assert.equal(JYHH_SCRYPT_MAXMEM, 192 * 1024 * 1024);
  assert.throws(() => scryptSync('x', 's', 32, JYHH_SCRYPT_PARAMS), /INVALID_SCRYPT_PARAMS|memory/i, 'sin maxmem falla: por eso se fija');
  const h1 = await jyhhHashSecret(ADMIN_PW);
  const h2 = await jyhhHashSecret(ADMIN_PW);
  assert.match(h1, /^scrypt\$v=1\$N=131072,r=8,p=1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
  assert.notEqual(h1, h2, 'sal aleatoria');
  assert.ok(!h1.includes(ADMIN_PW));
  assert.deepEqual(await jyhhVerifySecret(ADMIN_PW, h1), { ok: true, needsRehash: false });
  assert.equal((await jyhhVerifySecret(`${ADMIN_PW} `, h1)).ok, false);
  assert.equal((await jyhhVerifySecret(ADMIN_PW, 'texto-que-no-es-un-hash')).ok, false);
  const old = jyhhParseHash(h1)!;
  const weak = `scrypt$v=1$N=16384,r=8,p=1$${old.salt.toString('base64url')}$${scryptSync(ADMIN_PW, old.salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64url')}`;
  assert.deepEqual(await jyhhVerifySecret(ADMIN_PW, weak), { ok: true, needsRehash: true });
});

test('códigos de recuperación y contraseñas temporales: entropía, formato y normalización', () => {
  const codes = new Set(Array.from({ length: 200 }, () => jyhhNewRecoveryCode().code));
  assert.equal(codes.size, 200);
  for (const c of codes) assert.match(c, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
  const { code } = jyhhNewRecoveryCode();
  assert.equal(jyhhNormalizeRecoveryCode(code.toLowerCase().replace(/-/g, ' ')), code);
  assert.equal(jyhhNormalizeRecoveryCode('corto'), '');
  const t = jyhhTemporaryPassword();
  assert.match(t, /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.ok(t.length >= 15);
});

test('concurrencia criptográfica limitada: 1 a la vez y cola máxima (RATE_LIMITED)', async () => {
  const pool = new JyhhCryptoPool(1, 2);
  let running = 0;
  let maxRunning = 0;
  const task = () => pool.run(async () => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    await new Promise((r) => setTimeout(r, 30));
    running--;
  });
  const ok = [task(), task(), task()];
  await assert.rejects(task(), (e: unknown) => e instanceof JyhhBusyError && jyhhToDbError(e).code === 'RATE_LIMITED');
  await Promise.all(ok);
  assert.equal(maxRunning, 1);
});

test('política: 15–128, lista común verificada, contexto, repeticiones y secuencias', () => {
  assert.equal(COMMON_PASSWORDS.length, 5329);
  assert.equal(createHash('sha256').update(JSON.stringify(COMMON_PASSWORDS), 'utf8').digest('hex'), COMMON_PASSWORDS_SHA256, 'la lista no se alteró');
  const bad: Array<[string, RegExp]> = [
    ['frase corta', /al menos 15/],
    ['catorce letras', /al menos 15/],
    ['x'.repeat(129), /128/],
    [COMMON_PASSWORDS[0], /filtradas/],
    [COMMON_PASSWORDS[10].toUpperCase(), /filtradas/],
    ['abcabcabcabcabcabc', /predecible/],
    ['123456789012345678', /predecible|filtradas/],
    ['musiclab2026!!x', /nombre|predecible/],
    [' espacio al principio largo', /espacios/],
  ];
  for (const [pw, re] of bad) assert.throws(() => jyhhCheckPassword(pw), (e: unknown) => e instanceof JyhhPasswordPolicyError && re.test(e.message), pw);
  assert.throws(() => jyhhCheckPassword('rosamaria.quispe-2026', { username: 'rosamaria.quispe', displayName: 'Rosa María Quispe' }), /nombre|usuario/);
  assert.equal(jyhhCheckPassword('el charango suena en la plaza de armas'), 'el charango suena en la plaza de armas');
  assert.equal(jyhhCheckPassword('ñandú cóndor vicuña sikuri'.normalize('NFD')), 'ñandú cóndor vicuña sikuri'.normalize('NFC'), 'se normaliza NFC');
});

test('configuración inicial: sin cuentas predeterminadas, 10 códigos (solo hash), y una sola vez aunque sea simultánea', async () => {
  const { ctx, auth } = secured();
  assert.equal(auth.state(1).phase, 'needsSetup');
  const [a, b] = await Promise.allSettled([
    auth.setup(1, { username: 'directora', displayName: 'Directora de Prueba', password: ADMIN_PW }),
    auth.setup(2, { username: 'otra.directora', displayName: 'Otra Directora', password: ADMIN_PW }),
  ]);
  const ok = [a, b].filter((r) => r.status === 'fulfilled');
  assert.equal(ok.length, 1, 'exactamente una configuración');
  assert.equal(auth.repo.countUsers(), 1);
  const res = (ok[0] as PromiseFulfilledResult<Awaited<ReturnType<JyhhAuthService['setup']>>>).value;
  assert.equal(res.recoveryCodes.length, 10);
  const stored = ctx.db.prepare('SELECT code_hash FROM recovery_codes').all() as Array<{ code_hash: string }>;
  assert.equal(stored.length, 10);
  for (const c of res.recoveryCodes) assert.ok(!stored.some((s) => s.code_hash.includes(c)), 'solo hashes');
  const user = ctx.db.prepare('SELECT password_hash FROM users').get() as { password_hash: string };
  assert.ok(user.password_hash.startsWith('scrypt$') && !user.password_hash.includes(ADMIN_PW));
  await assert.rejects(auth.setup(3, { username: 'tercera', displayName: 'Tercera', password: ADMIN_PW }), (e: unknown) => jyhhToDbError(e).code === 'CONFLICT');
  ctx.db.close();
});

test('inicio de sesión: mensaje genérico, bloqueo tras 5 fallos que SOBREVIVE a un reinicio, y desbloqueo por el Administrador', async () => {
  const { ctx, auth } = secured();
  await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  auth.logout(1);
  await assert.rejects(auth.login(1, { username: 'no-existe', password: 'x' }), (e: unknown) => e instanceof JyhhAuthError && e.message === 'Usuario o contraseña incorrectos.');
  for (let i = 0; i < 5; i++) await assert.rejects(auth.login(1, { username: 'directora', password: `mal-${i}` }), (e: unknown) => jyhhToDbError(e).code === 'AUTH_FAILED');
  await assert.rejects(auth.login(1, { username: 'directora', password: ADMIN_PW }), (e: unknown) => jyhhToDbError(e).code === 'LOCKED_OUT' && (jyhhToDbError(e).retryAfterMs ?? 0) > 0);
  const auth2 = new JyhhAuthService(ctx, { testMode: false, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: (() => { let c = 0; return () => (c += 2000); })() });
  await assert.rejects(auth2.login(1, { username: 'directora', password: ADMIN_PW }), (e: unknown) => jyhhToDbError(e).code === 'LOCKED_OUT');
  auth2.unlockAccount('directora');
  const st = await auth2.login(1, { username: 'DIRECTORA', password: ADMIN_PW });
  assert.equal(st.phase, 'active');
  assert.equal(st.user?.role, 'admin');
  const audit = ctx.db.prepare("SELECT outcome FROM audit_log WHERE action = 'auth.login'").all() as Array<{ outcome: string }>;
  assert.ok(audit.filter((a) => a.outcome === 'denied').length >= 6 && audit.some((a) => a.outcome === 'ok'));
  ctx.db.close();
});

test('freno global: dos intentos en el mismo segundo → RATE_LIMITED (reloj monótono)', async () => {
  const { ctx } = secured();
  const auth = new JyhhAuthService(ctx, { testMode: false, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined }, monotonic: () => 5000 });
  await assert.rejects(auth.login(1, { username: 'a', password: 'b' }), (e: unknown) => jyhhToDbError(e).code === 'AUTH_FAILED' || jyhhToDbError(e).code === 'RATE_LIMITED');
  await assert.rejects(auth.login(1, { username: 'a', password: 'b' }), (e: unknown) => jyhhToDbError(e).code === 'RATE_LIMITED');
  ctx.db.close();
});

test('cuenta nueva: contraseña temporal → fase restringida sin acceso a datos hasta cambiarla; reset invalida sesiones', async () => {
  const { ctx, auth, resets } = secured();
  await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  const accounts = new JyhhAccountsService(ctx, auth);
  const { temporaryPassword: temp } = await accounts.create(1, { username: 'docente.uno', displayName: 'Docente Uno', role: 'docente' });
  const st = await auth.login(2, { username: 'docente.uno', password: temp });
  assert.equal(st.phase, 'restricted');
  assert.throws(() => auth.requireActor(2), (e: unknown) => e instanceof JyhhUnauthenticatedError && e.code === 'PASSWORD_CHANGE_REQUIRED');
  await assert.rejects(auth.changePassword(2, { currentPassword: temp, newPassword: 'corta' }), (e: unknown) => jyhhToDbError(e).code === 'PASSWORD_POLICY');
  const after = await auth.changePassword(2, { currentPassword: temp, newPassword: NEW_PW });
  assert.equal(after.phase, 'active');
  assert.equal(auth.requireActor(2).role, 'docente');
  await accounts.resetPassword(1, { id: auth.requireActor(2).userId });
  assert.equal(auth.session(2), null);
  assert.ok(resets.includes(2), 'la ventana se limpia y recarga');
  assert.throws(() => auth.requireActor(2), JyhhUnauthenticatedError);
  ctx.db.close();
});

test('desactivar una cuenta termina su sesión; cambios de permisos se aplican en la siguiente petición', async () => {
  const { ctx, auth, sent } = secured();
  await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  const accounts = new JyhhAccountsService(ctx, auth);
  const { user, temporaryPassword: temp } = await accounts.create(1, { username: 'docente.dos', displayName: 'Docente Dos', role: 'docente' });
  await auth.login(2, { username: 'docente.dos', password: temp });
  await auth.changePassword(2, { currentPassword: temp, newPassword: NEW_PW });
  assert.equal(auth.requireActor(2).permissions.has('instruments.manage'), true);
  accounts.setPermission(auth.requireActor(1), { role: 'docente', permission: 'instruments.manage', granted: false });
  assert.equal(auth.requireActor(2).permissions.has('instruments.manage'), false, 'revocación inmediata');
  assert.ok(sent.some(([w, c, p]) => w === 2 && c === 'auth:event' && (p as { type: string }).type === 'changed'), 'se avisa a la ventana');
  accounts.setStatus(auth.requireActor(1), { id: user.id, status: 'desactivado' });
  assert.throws(() => auth.requireActor(2), JyhhUnauthenticatedError);
  await assert.rejects(auth.login(3, { username: 'docente.dos', password: NEW_PW }), (e: unknown) => jyhhToDbError(e).code === 'FORBIDDEN');
  ctx.db.close();
});

test('recuperación: un código sirve UNA vez aunque se use dos veces a la vez; cierra sesiones; límite propio de intentos', async () => {
  const { ctx, auth } = secured();
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  const code = recoveryCodes[0];
  const results = await Promise.allSettled([
    auth.recover({ username: 'directora', code, newPassword: NEW_PW }),
    auth.recover({ username: 'directora', code, newPassword: 'tercera frase larga y distinta' }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'exactamente una recuperación');
  assert.equal(auth.session(1), null, 'la sesión anterior terminó');
  assert.equal((ctx.db.prepare('SELECT count(*) n FROM recovery_codes WHERE used_at IS NULL').get() as { n: number }).n, 9);
  const winner = results.findIndex((r) => r.status === 'fulfilled') === 0 ? NEW_PW : 'tercera frase larga y distinta';
  assert.equal((await auth.login(2, { username: 'directora', password: winner })).phase, 'active');
  auth.logout(2);
  for (let i = 0; i < 4; i++) await assert.rejects(auth.recover({ username: 'directora', code: 'AAAA-BBBB-CCCC-DDDD-EEEE', newPassword: NEW_PW }), (e: unknown) => jyhhToDbError(e).code === 'AUTH_FAILED');
  await assert.rejects(auth.recover({ username: 'directora', code: recoveryCodes[1], newPassword: NEW_PW }), (e: unknown) => jyhhToDbError(e).code === 'LOCKED_OUT');
  ctx.db.close();
});

test('códigos regenerados: los anteriores dejan de servir', async () => {
  const { ctx, auth } = secured();
  const { recoveryCodes } = await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  const fresh = await auth.regenerateCodes(1, ADMIN_PW);
  assert.equal(fresh.length, 10);
  auth.logout(1);
  await assert.rejects(auth.recover({ username: 'directora', code: recoveryCodes[2], newPassword: NEW_PW }), (e: unknown) => jyhhToDbError(e).code === 'AUTH_FAILED');
  await auth.recover({ username: 'directora', code: fresh[0], newPassword: NEW_PW });
  ctx.db.close();
});

test('duración máxima de la sesión (12 h): la sesión termina y hay que volver a iniciar sesión', async () => {
  const { ctx, auth, resets } = secured();
  await auth.setup(1, { username: 'directora', displayName: 'Directora', password: ADMIN_PW });
  assert.equal(auth.requireActor(1).role, 'admin');
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 12 * 60 * 60 * 1000 + 1000;
    assert.throws(() => auth.requireActor(1), (e: unknown) => e instanceof JyhhUnauthenticatedError && /expiró/.test((e as Error).message));
  } finally {
    Date.now = realNow;
  }
  assert.equal(auth.session(1), null);
  assert.ok(resets.includes(1), 'la ventana se limpia y recarga');
  const ended = ctx.db.prepare("SELECT details_json d FROM audit_log WHERE action = 'auth.sessionEnded'").get() as { d: string };
  assert.equal(JSON.parse(ended.d).motivo, 'max-age');
  ctx.db.close();
});
