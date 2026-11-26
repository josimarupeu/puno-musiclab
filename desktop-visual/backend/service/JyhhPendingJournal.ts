import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JyhhChangeBatch } from '../../frontend/shared/JyhhIpc.ts';
import type { JyhhDomainCommand } from '../../frontend/shared/JyhhCommands.ts';
import { jyhhFileStamp } from '../config/JyhhPaths.ts';
import { JyhhMissingKeyError, jyhhOpenText, jyhhSealText } from '../seguridad/JyhhSecureFiles.ts';

function jyhhReadJournalText(jyhhFile: string): string | null {
  try {
    return jyhhOpenText(fs.readFileSync(jyhhFile));
  } catch (jyhhErr) {
    if (jyhhErr instanceof JyhhMissingKeyError) throw jyhhErr;
    return null;
  }
}

export interface JyhhJournalEntry {
  id: string;
  kind: 'command' | 'batch';
  sessionId: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  command?: JyhhDomainCommand;
  batch?: JyhhChangeBatch;
  actorUserId?: string | null;
}

export interface JyhhRejectedEntry extends JyhhJournalEntry {
  rejectedAt: string;
  reason: string;
}

interface JyhhJournalFile<T> {
  format: 1;
  updatedAt: string;
  checksum: string;
  entries: T[];
}

export interface JyhhJournalLoadReport {
  source: 'actual' | 'temporal' | 'anterior' | 'vacío';
  corruptCopies: string[];
  unrecoverable: boolean;
}

const JYHH_CREDENTIAL_KEY = /pass|hash|secret|token|recovery/i;

export function jyhhSanitizeEntry(jyhhValue: unknown, jyhhDepth = 0): unknown {
  if (jyhhDepth > 8 || jyhhValue === null || typeof jyhhValue !== 'object') return jyhhValue;
  if (Array.isArray(jyhhValue)) return jyhhValue.map((jyhhV) => jyhhSanitizeEntry(jyhhV, jyhhDepth + 1));
  const jyhhOut: Record<string, unknown> = {};
  for (const [jyhhK, jyhhV] of Object.entries(jyhhValue as Record<string, unknown>)) {
    if (JYHH_CREDENTIAL_KEY.test(jyhhK)) continue;
    jyhhOut[jyhhK] = jyhhSanitizeEntry(jyhhV, jyhhDepth + 1);
  }
  return jyhhOut;
}

export function jyhhRejectedList(jyhhJ: JyhhPendingJournal): JyhhRejectedEntry[] {
  return jyhhJ.rejectedEntries();
}

const jyhhChecksumOf = (jyhhEntries: unknown[]) => createHash('sha256').update(JSON.stringify(jyhhEntries), 'utf8').digest('hex');

function jyhhParseJournal<T>(jyhhText: string): T[] | null {
  try {
    const jyhhParsed = JSON.parse(jyhhText) as JyhhJournalFile<T>;
    if (jyhhParsed?.format !== 1 || !Array.isArray(jyhhParsed.entries) || typeof jyhhParsed.checksum !== 'string') return null;
    if (jyhhChecksumOf(jyhhParsed.entries) !== jyhhParsed.checksum) return null;
    return jyhhParsed.entries;
  } catch {
    return null;
  }
}

function jyhhAtomicWrite<T>(jyhhFile: string, jyhhEntries: T[], jyhhKeepPrevious: boolean): void {
  const jyhhTmp = `${jyhhFile}.tmp`;
  const jyhhBody: JyhhJournalFile<T> = { format: 1, updatedAt: new Date().toISOString(), checksum: jyhhChecksumOf(jyhhEntries), entries: jyhhEntries };
  const jyhhFd = fs.openSync(jyhhTmp, 'w');
  try {
    fs.writeSync(jyhhFd, jyhhSealText(JSON.stringify(jyhhBody)));
    fs.fsyncSync(jyhhFd);
  } finally {
    fs.closeSync(jyhhFd);
  }
  if (jyhhKeepPrevious && fs.existsSync(jyhhFile)) fs.renameSync(jyhhFile, `${jyhhFile}.prev`);
  fs.renameSync(jyhhTmp, jyhhFile);
  if (process.platform !== 'win32') {
    const jyhhDirFd = fs.openSync(path.dirname(jyhhFile), 'r');
    try {
      fs.fsyncSync(jyhhDirFd);
    } finally {
      fs.closeSync(jyhhDirFd);
    }
  }
}

export class JyhhPendingJournal {
  readonly file: string;
  readonly rejectedFile: string;
  private readonly corruptDir: string;
  private entries: JyhhJournalEntry[] = [];
  private rejected: JyhhRejectedEntry[] = [];
  private loaded = false;
  failNextWrites = 0;

  constructor(readonly dir: string) {
    this.file = path.join(dir, 'pending-operations.json');
    this.rejectedFile = path.join(dir, 'rejected-operations.json');
    this.corruptDir = path.join(dir, 'corrupt');
  }

  load(): JyhhJournalLoadReport {
    fs.mkdirSync(this.dir, { recursive: true });
    const jyhhReport: JyhhJournalLoadReport = { source: 'vacío', corruptCopies: [], unrecoverable: false };
    const jyhhCandidates: Array<[JyhhJournalLoadReport['source'], string]> = [
      ['actual', this.file],
      ['temporal', `${this.file}.tmp`],
      ['anterior', `${this.file}.prev`],
    ];
    let jyhhSawDamage = false;
    for (const [jyhhSource, jyhhFile] of jyhhCandidates) {
      if (!fs.existsSync(jyhhFile)) continue;
      const jyhhText = jyhhReadJournalText(jyhhFile);
      const jyhhEntries = jyhhText === null ? null : jyhhParseJournal<JyhhJournalEntry>(jyhhText);
      if (jyhhEntries) {
        this.entries = jyhhEntries;
        jyhhReport.source = jyhhSource;
        break;
      }
      if (jyhhSource !== 'temporal') jyhhSawDamage = true;
      jyhhReport.corruptCopies.push(this.preserveCorrupt(jyhhFile));
    }
    jyhhReport.unrecoverable = jyhhSawDamage && jyhhReport.source === 'vacío';
    if (fs.existsSync(this.rejectedFile)) {
      const jyhhRejText = jyhhReadJournalText(this.rejectedFile);
      const jyhhRej = jyhhRejText === null ? null : jyhhParseJournal<JyhhRejectedEntry>(jyhhRejText);
      if (jyhhRej) this.rejected = jyhhRej;
      else jyhhReport.corruptCopies.push(this.preserveCorrupt(this.rejectedFile));
    }
    this.loaded = true;
    if (jyhhReport.source !== 'actual' && jyhhReport.source !== 'vacío') this.persist(false);
    return jyhhReport;
  }

  list(): JyhhJournalEntry[] {
    this.ensureLoaded();
    return [...this.entries];
  }

  size(): number {
    return this.entries.length;
  }

  rejectedCount(): number {
    return this.rejected.length;
  }

  rejectedEntries(): JyhhRejectedEntry[] {
    return [...this.rejected];
  }

  has(jyhhId: string): boolean {
    return this.entries.some((jyhhE) => jyhhE.id === jyhhId);
  }

  add(jyhhEntry: JyhhJournalEntry): void {
    this.ensureLoaded();
    if (this.has(jyhhEntry.id)) return;
    this.entries = [...this.entries, jyhhEntry];
    this.persist();
  }

  remove(jyhhIds: string[]): void {
    if (!jyhhIds.length) return;
    const jyhhSet = new Set(jyhhIds);
    const jyhhNext = this.entries.filter((jyhhE) => !jyhhSet.has(jyhhE.id));
    if (jyhhNext.length === this.entries.length) return;
    this.entries = jyhhNext;
    this.persist();
  }

  markFailed(jyhhId: string, jyhhError: string): void {
    const jyhhE = this.entries.find((jyhhX) => jyhhX.id === jyhhId);
    if (!jyhhE) return;
    jyhhE.attempts += 1;
    jyhhE.lastError = jyhhError.slice(0, 500);
    this.persist();
  }

  reject(jyhhId: string, jyhhReason: string): void {
    const jyhhE = this.entries.find((jyhhX) => jyhhX.id === jyhhId);
    if (!jyhhE) return;
    this.rejected = [...this.rejected, { ...(jyhhSanitizeEntry(jyhhE) as JyhhJournalEntry), rejectedAt: new Date().toISOString(), reason: jyhhReason.slice(0, 500) }];
    jyhhAtomicWrite(this.rejectedFile, this.rejected, true);
    this.entries = this.entries.filter((jyhhX) => jyhhX.id !== jyhhId);
    this.persist();
  }

  rejectDirect(jyhhEntry: JyhhJournalEntry, jyhhReason: string): void {
    this.ensureLoaded();
    this.rejected = [...this.rejected, { ...(jyhhSanitizeEntry(jyhhEntry) as JyhhJournalEntry), rejectedAt: new Date().toISOString(), reason: jyhhReason.slice(0, 500) }];
    jyhhAtomicWrite(this.rejectedFile, this.rejected, true);
  }

  private persist(jyhhKeepPrevious = true): void {
    if (this.failNextWrites > 0) {
      this.failNextWrites -= 1;
      const jyhhErr = new Error('Error de escritura del diario simulado (prueba)') as Error & { code: string };
      jyhhErr.code = 'JOURNAL_WRITE_FAILED';
      throw jyhhErr;
    }
    jyhhAtomicWrite(this.file, this.entries, jyhhKeepPrevious);
  }

  private preserveCorrupt(jyhhFile: string): string {
    fs.mkdirSync(this.corruptDir, { recursive: true });
    const jyhhTarget = path.join(this.corruptDir, `${jyhhFileStamp()}-${path.basename(jyhhFile)}`);
    fs.copyFileSync(jyhhFile, jyhhTarget);
    return jyhhTarget;
  }

  private ensureLoaded(): void {
    if (!this.loaded) this.load();
  }
}
