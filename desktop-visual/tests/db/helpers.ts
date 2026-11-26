import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { jyhhDecryptBuffer, jyhhEncryptBuffer } from '../../backend/seguridad/JyhhCipherFile.ts';
import { jyhhOpenDatabase, type JyhhDb } from '../../backend/repository/JyhhConnection.ts';
import { jyhhMigrate } from '../../backend/repository/JyhhMigrator.ts';
import { JYHH_MIGRATIONS } from '../../backend/repository/migraciones/index.ts';
import { jyhhBuildPaths, jyhhEnsureDirectories, type JyhhDataPaths } from '../../backend/config/JyhhPaths.ts';

export function tempDir(prefix = 'pml-dbtest-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function tempPaths(): JyhhDataPaths {
  const paths = jyhhBuildPaths(tempDir(), 'test');
  jyhhEnsureDirectories(paths);
  return paths;
}

export function freshDb(): { db: JyhhDb; paths: JyhhDataPaths } {
  const paths = tempPaths();
  const db = jyhhOpenDatabase(paths.dbFile);
  jyhhMigrate(db, JYHH_MIGRATIONS);
  return { db, paths };
}

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function tableNames(db: JyhhDb): string[] {
  return (db.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all() as Array<{
    name: string;
  }>).map((r) => r.name);
}

export function count(db: JyhhDb, table: string, where = 'deleted_at is null'): number {
  return (db.prepare(`select count(*) as n from ${table}${where ? ` where ${where}` : ''}`).get() as { n: number }).n;
}

import type { JyhhUserActor } from '../../backend/seguridad/JyhhActor.ts';
import { JYHH_DEFAULT_ROLE_PERMISSIONS, type JyhhRoleKey } from '../../frontend/shared/JyhhPermissions.ts';
import type { JyhhDbContext } from '../../backend/service/JyhhContext.ts';
import { jyhhAttachSecurity } from '../../backend/seguridad/JyhhSetupSecurity.ts';
import { JyhhAuthService } from '../../backend/service/JyhhAuthService.ts';

export function testActor(role: JyhhRoleKey = 'admin', over: Partial<JyhhUserActor> = {}): JyhhUserActor {
  return {
    kind: 'user',
    userId: `test-${role}`,
    username: `${role}.prueba`,
    displayName: `Cuenta de prueba (${role})`,
    role,
    permissions: new Set(JYHH_DEFAULT_ROLE_PERMISSIONS[role]),
    studentId: null,
    sessionId: 'sesion-auth-prueba',
    ...over,
  };
}
export const TEST_ACTOR = testActor('admin');

export const UNUSABLE_HASH = 'scrypt$v=1$N=131072,r=8,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export function withAuth(ctx: JyhhDbContext, role: JyhhRoleKey = 'admin', studentId: string | null = null): { auth: JyhhAuthService; userId: string } {
  if (!ctx.security) jyhhAttachSecurity(ctx, '01900000-0000-7000-8000-000000000001');
  const now = ctx.now();
  const userId = `usuario-${role}-${Math.random().toString(36).slice(2, 8)}`;
  ctx.security!.insertUser({ id: userId, username: `${role}.${userId.slice(-6)}`, displayName: `Prueba ${role}`, role, groupOrDept: null, email: null, studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now });
  const auth = new JyhhAuthService(ctx, { testMode: true, log: () => undefined, windowOps: { send: () => undefined, resetWindow: async () => undefined } });
  auth.testLogin(0, `${role}.${userId.slice(-6)}`);
  return { auth, userId };
}

export function ensureActorUser(ctx: JyhhDbContext, actor: JyhhUserActor = TEST_ACTOR): void {
  if (!ctx.security) jyhhAttachSecurity(ctx, '01900000-0000-7000-8000-000000000001');
  if (ctx.security!.userById(actor.userId)) return;
  ctx.security!.insertUser({ id: actor.userId, username: actor.username, displayName: actor.displayName, role: actor.role, groupOrDept: null, email: null, studentId: actor.studentId, passwordHash: UNUSABLE_HASH, mustChangePassword: false, createdBy: null, now: ctx.now() });
}

const TEST_MACHINE = randomBytes(32);

export function fakeSafeStorage(machine: Buffer = TEST_MACHINE) {
  return {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s: string) => jyhhEncryptBuffer(Buffer.from(s, 'utf8'), machine, 'dpapi-prueba'),
    decryptStringAsync: async (b: Buffer) => ({ result: jyhhDecryptBuffer(b, machine).toString('utf8'), shouldReEncrypt: false }),
  };
}
