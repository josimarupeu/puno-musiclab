// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Registro de seguridad FUERA de la base: <datos>/security/security-ledger.json
//
// Problema: restaurar una copia completa de SQLite devolvería contraseñas antiguas, cuentas desactivadas,
// permisos revocados y códigos de recuperación ya usados. Este registro guarda el ÚLTIMO estado de seguridad
// conocido (sin secretos: solo versiones, estados, roles, matriz de permisos e ids de códigos usados) y una
// "época" que también vive en la base (app_metadata.security_epoch).
//
// Al iniciar:
// - época de la base ≥ época del registro → la base es la más reciente: el registro se actualiza desde ella;
// - época de la base < época del registro → la base es una copia ANTERIOR: se reaplica lo más restrictivo
//   (cuentas desactivadas, roles y matriz actuales, códigos usados) y las cuentas cuyas credenciales
//   cambiaron después de la copia quedan RETENIDAS hasta que un Administrador restablezca su contraseña.
//   Si ningún Administrador queda utilizable → recuperación administrativa explícita, documentada y auditada.
//
// Escritura atómica (temporal + fsync + renombrado, .prev) con suma SHA-256. Si el archivo está dañado se
// conserva una copia y se usa la versión anterior; sin ninguna válida, se reconstruye desde la base.
// Límite: quien controle la cuenta de Windows puede borrar este archivo y la base a la vez.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DbContext } from '../services/context.ts';
import type { PermissionKey, RoleKey } from '../../frontend/shared/permissions.ts';
import { SecurityRepository } from '../repositories/securityRepository.ts';
import { fileStamp } from '../database/paths.ts';
import { MissingKeyError, openText, sealText } from '../crypto/secureFiles.ts';

export const META_SECURITY_EPOCH = 'security_epoch';

export interface LedgerState {
  epoch: number;
  users: Record<string, { credentialVersion: number; authzVersion: number; status: 'activo' | 'desactivado'; role: RoleKey; hold: boolean }>;
  roles: Record<'docente' | 'estudiante', PermissionKey[]>;
  recoveryGenerations: Record<string, number>;
  usedCodes: string[];
  auditHead: { deviceId: string; deviceSeq: number; hash: string } | null;
}

interface LedgerFile {
  format: 1;
  updatedAt: string;
  checksum: string;
  state: LedgerState;
}

const sum = (s: LedgerState) => createHash('sha256').update(JSON.stringify(s), 'utf8').digest('hex');

export class SecurityLedger {
  readonly file: string;

  constructor(dir: string) {
    this.file = path.join(dir, 'security-ledger.json');
  }

  read(): { state: LedgerState | null; damaged: boolean } {
    let damaged = false;
    for (const f of [this.file, `${this.file}.prev`]) {
      if (!fs.existsSync(f)) continue;
      try {
        let text: string;
        try {
          text = openText(fs.readFileSync(f));
        } catch (err) {
          if (err instanceof MissingKeyError) throw err;
          throw new Error('registro alterado');
        }
        const parsed = JSON.parse(text) as LedgerFile;
        if (parsed?.format === 1 && parsed.state && sum(parsed.state) === parsed.checksum) return { state: parsed.state, damaged };
      } catch {
        /* dañado */
      }
      damaged = true;
      try {
        fs.copyFileSync(f, path.join(path.dirname(f), `${fileStamp()}-dañado-${path.basename(f)}`));
      } catch {
        /* ignorar */
      }
    }
    return { state: null, damaged };
  }

  write(state: LedgerState): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    const body: LedgerFile = { format: 1, updatedAt: new Date().toISOString(), checksum: sum(state), state };
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, sealText(JSON.stringify(body)));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(this.file)) fs.renameSync(this.file, `${this.file}.prev`);
    fs.renameSync(tmp, this.file);
  }
}

export function dbEpoch(ctx: DbContext): number {
  return Number(ctx.system.meta(META_SECURITY_EPOCH) ?? 0) || 0;
}

/** Incrementa la época DENTRO de la transacción del cambio de seguridad. */
export function bumpEpoch(ctx: DbContext, now: string): number {
  const next = dbEpoch(ctx) + 1;
  ctx.system.putMeta(META_SECURITY_EPOCH, String(next), now);
  return next;
}

export function stateFromDb(ctx: DbContext, repo: SecurityRepository, auditHead: LedgerState['auditHead']): LedgerState {
  const users: LedgerState['users'] = {};
  const recoveryGenerations: Record<string, number> = {};
  for (const u of repo.listUsers()) {
    users[u.id] = { credentialVersion: u.credential_version, authzVersion: u.authz_version, status: u.status, role: u.role_key, hold: Boolean(u.security_hold) };
    recoveryGenerations[u.id] = repo.currentGeneration(u.id);
  }
  const m = repo.matrix();
  return {
    epoch: dbEpoch(ctx),
    users,
    roles: { docente: [...m.docente].sort(), estudiante: [...m.estudiante].sort() },
    recoveryGenerations,
    usedCodes: repo.usedCodeIds(),
    auditHead,
  };
}

export interface ReconcileReport {
  restoredOlder: boolean;
  ledgerDamaged: boolean;
  held: string[];
  deactivated: string[];
  roleChanges: string[];
  matrixRestored: boolean;
  codesInvalidated: number;
  auditGap: { fromSeq: number; toSeq: number; lastKnownHash: string } | null;
}

/**
 * Compara la base con el registro y, si la base es una copia anterior, reaplica lo más restrictivo.
 * Se llama al iniciar, DESPUÉS de migrar y ANTES de abrir la interfaz. Todo en una transacción.
 */
export function reconcileWithLedger(
  ctx: DbContext,
  repo: SecurityRepository,
  ledger: SecurityLedger,
  auditHead: () => LedgerState['auditHead'],
): ReconcileReport {
  const report: ReconcileReport = { restoredOlder: false, ledgerDamaged: false, held: [], deactivated: [], roleChanges: [], matrixRestored: false, codesInvalidated: 0, auditGap: null };
  const { state, damaged } = ledger.read();
  report.ledgerDamaged = damaged;
  const epoch = dbEpoch(ctx);
  if (!state || state.epoch <= epoch) {
    ledger.write(stateFromDb(ctx, repo, auditHead()));
    return report;
  }
  report.restoredOlder = true;
  const now = ctx.now();
  ctx.db.transaction(() => {
    for (const [userId, last] of Object.entries(state.users)) {
      const cur = repo.userById(userId);
      if (!cur) continue; // la cuenta se creó después de la copia: no existe en esta base
      if (last.status === 'desactivado' && cur.status === 'activo') {
        repo.setStatus(userId, 'desactivado', now);
        report.deactivated.push(userId);
      }
      if (last.role !== cur.role_key) {
        ctx.db.prepare('UPDATE users SET role_id = ?, authz_version = authz_version + 1, updated_at = ? WHERE id = ?').run(repo.roleId(last.role), now, userId);
        report.roleChanges.push(userId);
      }
      if ((last.credentialVersion > cur.credential_version || last.hold) && !cur.security_hold) {
        repo.setHold(userId, 'restauracion', now);
        report.held.push(userId);
      }
      const gen = state.recoveryGenerations[userId] ?? 0;
      if (gen > 0) repo.invalidateGenerationsBelow(userId, gen, now);
    }
    // Matriz de permisos: la última conocida (nunca se recuperan permisos revocados)
    const m = repo.matrix();
    for (const role of ['docente', 'estudiante'] as const) {
      const want = new Set(state.roles[role]);
      const have = m[role];
      const differs = want.size !== have.size || [...want].some((p) => !have.has(p));
      if (differs) {
        report.matrixRestored = true;
        ctx.db.prepare('UPDATE role_permissions SET granted = 0 WHERE role_id = ?').run(repo.roleId(role));
        const st = ctx.db.prepare('UPDATE role_permissions SET granted = 1 WHERE role_id = ? AND permission_key = ?');
        for (const p of want) st.run(repo.roleId(role), p);
        ctx.db.prepare('UPDATE users SET authz_version = authz_version + 1 WHERE role_id = ?').run(repo.roleId(role));
      }
    }
    const before = repo.usedCodeIds().length;
    repo.markCodesUsed(state.usedCodes, now);
    report.codesInvalidated = repo.usedCodeIds().length - before;
    ctx.system.putMeta(META_SECURITY_EPOCH, String(state.epoch + 1), now);
  })();
  const head = auditHead();
  if (state.auditHead && head && state.auditHead.deviceId === head.deviceId && state.auditHead.deviceSeq > head.deviceSeq) {
    report.auditGap = { fromSeq: head.deviceSeq + 1, toSeq: state.auditHead.deviceSeq, lastKnownHash: state.auditHead.hash };
  }
  ledger.write(stateFromDb(ctx, repo, auditHead()));
  return report;
}
