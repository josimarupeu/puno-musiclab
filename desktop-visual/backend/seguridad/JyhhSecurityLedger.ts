import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JyhhDbContext } from '../service/JyhhContext.ts';
import type { JyhhPermissionKey, JyhhRoleKey } from '../../frontend/shared/JyhhPermissions.ts';
import { JyhhSecurityRepository } from '../repository/JyhhSecurityRepository.ts';
import { jyhhFileStamp } from '../config/JyhhPaths.ts';
import { JyhhMissingKeyError, jyhhOpenText, jyhhSealText } from './JyhhSecureFiles.ts';

export const JYHH_META_SECURITY_EPOCH = 'security_epoch';

export interface JyhhLedgerState {
  epoch: number;
  users: Record<string, { credentialVersion: number; authzVersion: number; status: 'activo' | 'desactivado'; role: JyhhRoleKey; hold: boolean }>;
  roles: Record<'docente' | 'estudiante', JyhhPermissionKey[]>;
  recoveryGenerations: Record<string, number>;
  usedCodes: string[];
  auditHead: { deviceId: string; deviceSeq: number; hash: string } | null;
}

interface JyhhLedgerFile {
  format: 1;
  updatedAt: string;
  checksum: string;
  state: JyhhLedgerState;
}

const jyhhSum = (jyhhS: JyhhLedgerState) => createHash('sha256').update(JSON.stringify(jyhhS), 'utf8').digest('hex');

export class JyhhSecurityLedger {
  readonly file: string;

  constructor(jyhhDir: string) {
    this.file = path.join(jyhhDir, 'security-ledger.json');
  }

  read(): { state: JyhhLedgerState | null; damaged: boolean } {
    let jyhhDamaged = false;
    for (const jyhhF of [this.file, `${this.file}.prev`]) {
      if (!fs.existsSync(jyhhF)) continue;
      try {
        let jyhhText: string;
        try {
          jyhhText = jyhhOpenText(fs.readFileSync(jyhhF));
        } catch (jyhhErr) {
          if (jyhhErr instanceof JyhhMissingKeyError) throw jyhhErr;
          throw new Error('registro alterado');
        }
        const jyhhParsed = JSON.parse(jyhhText) as JyhhLedgerFile;
        if (jyhhParsed?.format === 1 && jyhhParsed.state && jyhhSum(jyhhParsed.state) === jyhhParsed.checksum) return { state: jyhhParsed.state, damaged: jyhhDamaged };
      } catch {
      }
      jyhhDamaged = true;
      try {
        fs.copyFileSync(jyhhF, path.join(path.dirname(jyhhF), `${jyhhFileStamp()}-dañado-${path.basename(jyhhF)}`));
      } catch {
      }
    }
    return { state: null, damaged: jyhhDamaged };
  }

  write(jyhhState: JyhhLedgerState): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const jyhhTmp = `${this.file}.tmp`;
    const jyhhBody: JyhhLedgerFile = { format: 1, updatedAt: new Date().toISOString(), checksum: jyhhSum(jyhhState), state: jyhhState };
    const jyhhFd = fs.openSync(jyhhTmp, 'w');
    try {
      fs.writeSync(jyhhFd, jyhhSealText(JSON.stringify(jyhhBody)));
      fs.fsyncSync(jyhhFd);
    } finally {
      fs.closeSync(jyhhFd);
    }
    if (fs.existsSync(this.file)) fs.renameSync(this.file, `${this.file}.prev`);
    fs.renameSync(jyhhTmp, this.file);
  }
}

export function jyhhDbEpoch(jyhhCtx: JyhhDbContext): number {
  return Number(jyhhCtx.system.meta(JYHH_META_SECURITY_EPOCH) ?? 0) || 0;
}

export function jyhhBumpEpoch(jyhhCtx: JyhhDbContext, jyhhNow: string): number {
  const jyhhNext = jyhhDbEpoch(jyhhCtx) + 1;
  jyhhCtx.system.putMeta(JYHH_META_SECURITY_EPOCH, String(jyhhNext), jyhhNow);
  return jyhhNext;
}

export function jyhhStateFromDb(jyhhCtx: JyhhDbContext, jyhhRepo: JyhhSecurityRepository, jyhhAuditHead: JyhhLedgerState['auditHead']): JyhhLedgerState {
  const jyhhUsers: JyhhLedgerState['users'] = {};
  const jyhhRecoveryGenerations: Record<string, number> = {};
  for (const jyhhU of jyhhRepo.listUsers()) {
    jyhhUsers[jyhhU.id] = { credentialVersion: jyhhU.credential_version, authzVersion: jyhhU.authz_version, status: jyhhU.status, role: jyhhU.role_key, hold: Boolean(jyhhU.security_hold) };
    jyhhRecoveryGenerations[jyhhU.id] = jyhhRepo.currentGeneration(jyhhU.id);
  }
  const jyhhM = jyhhRepo.matrix();
  return {
    epoch: jyhhDbEpoch(jyhhCtx),
    users: jyhhUsers,
    roles: { docente: [...jyhhM.docente].sort(), estudiante: [...jyhhM.estudiante].sort() },
    recoveryGenerations: jyhhRecoveryGenerations,
    usedCodes: jyhhRepo.usedCodeIds(),
    auditHead: jyhhAuditHead,
  };
}

export interface JyhhReconcileReport {
  restoredOlder: boolean;
  ledgerDamaged: boolean;
  held: string[];
  deactivated: string[];
  roleChanges: string[];
  matrixRestored: boolean;
  codesInvalidated: number;
  auditGap: { fromSeq: number; toSeq: number; lastKnownHash: string } | null;
}

export function jyhhReconcileWithLedger(
  jyhhCtx: JyhhDbContext,
  jyhhRepo: JyhhSecurityRepository,
  jyhhLedger: JyhhSecurityLedger,
  jyhhAuditHead: () => JyhhLedgerState['auditHead'],
): JyhhReconcileReport {
  const jyhhReport: JyhhReconcileReport = { restoredOlder: false, ledgerDamaged: false, held: [], deactivated: [], roleChanges: [], matrixRestored: false, codesInvalidated: 0, auditGap: null };
  const { state: jyhhState, damaged: jyhhDamaged } = jyhhLedger.read();
  jyhhReport.ledgerDamaged = jyhhDamaged;
  const jyhhEpoch = jyhhDbEpoch(jyhhCtx);
  if (!jyhhState || jyhhState.epoch <= jyhhEpoch) {
    jyhhLedger.write(jyhhStateFromDb(jyhhCtx, jyhhRepo, jyhhAuditHead()));
    return jyhhReport;
  }
  jyhhReport.restoredOlder = true;
  const jyhhNow = jyhhCtx.now();
  jyhhCtx.db.transaction(() => {
    for (const [jyhhUserId, jyhhLast] of Object.entries(jyhhState.users)) {
      const jyhhCur = jyhhRepo.userById(jyhhUserId);
      if (!jyhhCur) continue;
      if (jyhhLast.status === 'desactivado' && jyhhCur.status === 'activo') {
        jyhhRepo.setStatus(jyhhUserId, 'desactivado', jyhhNow);
        jyhhReport.deactivated.push(jyhhUserId);
      }
      if (jyhhLast.role !== jyhhCur.role_key) {
        jyhhCtx.db.prepare('UPDATE users SET role_id = ?, authz_version = authz_version + 1, updated_at = ? WHERE id = ?').run(jyhhRepo.roleId(jyhhLast.role), jyhhNow, jyhhUserId);
        jyhhReport.roleChanges.push(jyhhUserId);
      }
      if ((jyhhLast.credentialVersion > jyhhCur.credential_version || jyhhLast.hold) && !jyhhCur.security_hold) {
        jyhhRepo.setHold(jyhhUserId, 'restauracion', jyhhNow);
        jyhhReport.held.push(jyhhUserId);
      }
      const jyhhGen = jyhhState.recoveryGenerations[jyhhUserId] ?? 0;
      if (jyhhGen > 0) jyhhRepo.invalidateGenerationsBelow(jyhhUserId, jyhhGen, jyhhNow);
    }
    const jyhhM = jyhhRepo.matrix();
    for (const jyhhRole of ['docente', 'estudiante'] as const) {
      const jyhhWant = new Set(jyhhState.roles[jyhhRole]);
      const jyhhHave = jyhhM[jyhhRole];
      const jyhhDiffers = jyhhWant.size !== jyhhHave.size || [...jyhhWant].some((jyhhP) => !jyhhHave.has(jyhhP));
      if (jyhhDiffers) {
        jyhhReport.matrixRestored = true;
        jyhhCtx.db.prepare('UPDATE role_permissions SET granted = 0 WHERE role_id = ?').run(jyhhRepo.roleId(jyhhRole));
        const jyhhSt = jyhhCtx.db.prepare('UPDATE role_permissions SET granted = 1 WHERE role_id = ? AND permission_key = ?');
        for (const jyhhP of jyhhWant) jyhhSt.run(jyhhRepo.roleId(jyhhRole), jyhhP);
        jyhhCtx.db.prepare('UPDATE users SET authz_version = authz_version + 1 WHERE role_id = ?').run(jyhhRepo.roleId(jyhhRole));
      }
    }
    const jyhhBefore = jyhhRepo.usedCodeIds().length;
    jyhhRepo.markCodesUsed(jyhhState.usedCodes, jyhhNow);
    jyhhReport.codesInvalidated = jyhhRepo.usedCodeIds().length - jyhhBefore;
    jyhhCtx.system.putMeta(JYHH_META_SECURITY_EPOCH, String(jyhhState.epoch + 1), jyhhNow);
  })();
  const jyhhHead = jyhhAuditHead();
  if (jyhhState.auditHead && jyhhHead && jyhhState.auditHead.deviceId === jyhhHead.deviceId && jyhhState.auditHead.deviceSeq > jyhhHead.deviceSeq) {
    jyhhReport.auditGap = { fromSeq: jyhhHead.deviceSeq + 1, toSeq: jyhhState.auditHead.deviceSeq, lastKnownHash: jyhhState.auditHead.hash };
  }
  jyhhLedger.write(jyhhStateFromDb(jyhhCtx, jyhhRepo, jyhhAuditHead()));
  return jyhhReport;
}
