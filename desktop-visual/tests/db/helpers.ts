import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { decryptBuffer, encryptBuffer } from '../../electron/backend/crypto/cipherFile.ts';
import { openDatabase, type Db } from '../../electron/backend/database/connection.ts';
import { migrate } from '../../electron/backend/database/migrator.ts';
import { MIGRATIONS } from '../../electron/backend/database/migrations/index.ts';
import { buildPaths, ensureDirectories, type DataPaths } from '../../electron/backend/database/paths.ts';

/** Carpeta temporal aislada (nunca userData real). */
export function tempDir(prefix = 'pml-dbtest-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function tempPaths(): DataPaths {
  const paths = buildPaths(tempDir(), 'test');
  ensureDirectories(paths);
  return paths;
}

export function freshDb(): { db: Db; paths: DataPaths } {
  const paths = tempPaths();
  const db = openDatabase(paths.dbFile);
  migrate(db, MIGRATIONS);
  return { db, paths };
}

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function tableNames(db: Db): string[] {
  return (db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all() as Array<{
    name: string;
  }>).map((r) => r.name);
}

export function count(db: Db, table: string, where = 'deleted_at is null'): number {
  return (db.prepare(`select count(*) as n from ${table}${where ? ` where ${where}` : ''}`).get() as { n: number }).n;
}

// ------------------------------------------------------------------ etapa 3
import type { UserActor } from '../../electron/backend/security/actor.ts';
import { DEFAULT_ROLE_PERMISSIONS, type RoleKey } from '../../src/shared/permissions.ts';
import type { DbContext } from '../../electron/backend/services/context.ts';
import { attachSecurity } from '../../electron/backend/security/setupSecurity.ts';
import { AuthService } from '../../electron/backend/auth/authService.ts';

/** Autor de prueba (las operaciones de las etapas 1–2 ahora siempre tienen autor). */
export function testActor(role: RoleKey = 'admin', over: Partial<UserActor> = {}): UserActor {
  return {
    kind: 'user',
    userId: `test-${role}`,
    username: `${role}.prueba`,
    displayName: `Cuenta de prueba (${role})`,
    role,
    permissions: new Set(DEFAULT_ROLE_PERMISSIONS[role]),
    studentId: null,
    sessionId: 'sesion-auth-prueba',
    ...over,
  };
}
export const TEST_ACTOR = testActor('admin');

/** Hash con formato válido que NO corresponde a ninguna contraseña (para cuentas que no inician sesión). */
export const UNUSABLE_HASH = 'scrypt$v=1$N=131072,r=8,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/**
 * Seguridad real sobre un contexto de prueba: roles, auditoría y un AuthService con una sesión
 * abierta para la ventana 0 (cuenta Administrador de prueba, sin contraseña utilizable).
 */
export function withAuth(ctx: DbContext, role: RoleKey = 'admin', studentId: string | null = null): { auth: AuthService; userId: string } {
  if (!ctx.security) attachSecurity(ctx, '01900000-0000-7000-8000-000000000001');
  const now = ctx.now();
  const userId = `usuario-${role}-${Math.random().toString(36).slice(2, 8)}`;
  ctx.security!.insertUser({ id: userId, username: `${role}.${userId.slice(-6)}`, displayName: `Prueba ${role}`, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now });
  const auth = new AuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  auth.testLogin(0, `${role}.${userId.slice(-6)}`);
  return { auth, userId };
}

/** Crea en la base la cuenta del autor de prueba (las grabaciones guardan su dueño con clave foránea). */
export function ensureActorUser(ctx: DbContext, actor: UserActor = TEST_ACTOR): void {
  if (!ctx.security) attachSecurity(ctx, '01900000-0000-7000-8000-000000000001');
  if (ctx.security!.userById(actor.userId)) return;
  ctx.security!.insertUser({ id: actor.userId, username: actor.username, displayName: actor.displayName, role: actor.role, groupOrDept: null, email: null, studentId: actor.studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
}

/**
 * Etapa 4: sustituto de safeStorage (DPAPI) para arrancar el backend completo en pruebas.
 * Envuelve con AES-256-GCM y una clave fija por sustituto (equivale a «este equipo»).
 */
/** Mismo «equipo» durante todo el proceso de pruebas (los reinicios del backend lo reutilizan). */
const TEST_MACHINE = randomBytes(32);

export function fakeSafeStorage(machine: Buffer = TEST_MACHINE) {
  return {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s: string) => encryptBuffer(Buffer.from(s, 'utf8'), machine, 'dpapi-prueba'),
    decryptStringAsync: async (b: Buffer) => ({ result: decryptBuffer(b, machine).toString('utf8'), shouldReEncrypt: false }),
  };
}
