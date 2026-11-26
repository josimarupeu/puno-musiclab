// Puno MusicLab · Autor: JYHH · 2026
// Diario local de operaciones pendientes (etapa 2).
// Archivo independiente de SQLite: <datos>/journal/pending-operations.json
//
// - Escritura ATÓMICA: archivo temporal + fsync + renombrado; se conserva la versión anterior (.prev).
// - Cada versión lleva una suma SHA-256 de su contenido: un archivo incompleto o alterado se detecta.
// - Un archivo dañado NUNCA se borra: se copia a journal/corrupt/ y se usa la última versión válida.
// - Las operaciones que no pueden aplicarse se conservan en rejected-operations.json (nunca se descartan).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ChangeBatch } from '../../frontend/shared/ipc.ts';
import type { DomainCommand } from '../../frontend/shared/commands.ts';
import { fileStamp } from '../database/paths.ts';
import { MissingKeyError, openText, sealText } from '../crypto/secureFiles.ts';

/** Lee un archivo del diario (cifrado o en claro). Sin clave NO es daño: se propaga el error. */
function readJournalText(file: string): string | null {
  try {
    return openText(fs.readFileSync(file));
  } catch (err) {
    if (err instanceof MissingKeyError) throw err;
    return null; // cifrado alterado: se trata como archivo dañado (se conserva una copia)
  }
}

export interface JournalEntry {
  /** commandId para comandos; para lotes, `${sessionId}#${n}`. */
  id: string;
  kind: 'command' | 'batch';
  sessionId: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  command?: DomainCommand;
  batch?: ChangeBatch;
  /**
   * Etapa 3: autor (lo pone el proceso principal desde la sesión). Solo se reproduce bajo esa identidad.
   * Las entradas anteriores a la etapa 3 no lo tienen: se vacían una sola vez durante la actualización.
   */
  actorUserId?: string | null;
}

export interface RejectedEntry extends JournalEntry {
  rejectedAt: string;
  reason: string;
}

interface JournalFile<T> {
  format: 1;
  updatedAt: string;
  checksum: string;
  entries: T[];
}

export interface JournalLoadReport {
  /** De dónde se leyó el diario. */
  source: 'actual' | 'temporal' | 'anterior' | 'vacío';
  /** Copias conservadas de archivos dañados. */
  corruptCopies: string[];
  /** Se detectó daño y no había ninguna versión válida. */
  unrecoverable: boolean;
}

const CREDENTIAL_KEY = /pass|hash|secret|token|recovery/i;

/** Quita cualquier clave con aspecto de credencial (defensa en profundidad). */
export function sanitizeEntry(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeEntry(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (CREDENTIAL_KEY.test(k)) continue;
    out[k] = sanitizeEntry(v, depth + 1);
  }
  return out;
}

export function rejectedList(j: PendingJournal): RejectedEntry[] {
  return j.rejectedEntries();
}

const checksumOf = (entries: unknown[]) => createHash('sha256').update(JSON.stringify(entries), 'utf8').digest('hex');

function parseJournal<T>(text: string): T[] | null {
  try {
    const parsed = JSON.parse(text) as JournalFile<T>;
    if (parsed?.format !== 1 || !Array.isArray(parsed.entries) || typeof parsed.checksum !== 'string') return null;
    if (checksumOf(parsed.entries) !== parsed.checksum) return null;
    return parsed.entries;
  } catch {
    return null;
  }
}

/** Escribe un archivo de forma atómica: temporal + fsync + (actual → anterior) + renombrado. */
function atomicWrite<T>(file: string, entries: T[], keepPrevious: boolean): void {
  const tmp = `${file}.tmp`;
  const body: JournalFile<T> = { format: 1, updatedAt: new Date().toISOString(), checksum: checksumOf(entries), entries };
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, sealText(JSON.stringify(body))); // etapa 4: cifrado con la clave aux si está activa
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (keepPrevious && fs.existsSync(file)) fs.renameSync(file, `${file}.prev`);
  fs.renameSync(tmp, file);
  if (process.platform !== 'win32') {
    // En POSIX se sincroniza también la carpeta para que el renombrado sea duradero
    const dirFd = fs.openSync(path.dirname(file), 'r');
    try {
      fs.fsyncSync(dirFd);
    } finally {
      fs.closeSync(dirFd);
    }
  }
}

export class PendingJournal {
  readonly file: string;
  readonly rejectedFile: string;
  private readonly corruptDir: string;
  private entries: JournalEntry[] = [];
  private rejected: RejectedEntry[] = [];
  private loaded = false;
  /** Fallo simulado de escritura del diario (solo pruebas). */
  failNextWrites = 0;

  constructor(readonly dir: string) {
    this.file = path.join(dir, 'pending-operations.json');
    this.rejectedFile = path.join(dir, 'rejected-operations.json');
    this.corruptDir = path.join(dir, 'corrupt');
  }

  /**
   * Lee el diario. Orden de preferencia: actual → temporal completo (caída durante el renombrado)
   * → anterior. Todo archivo dañado se COPIA a journal/corrupt/ antes de seguir; nunca se borra.
   */
  load(): JournalLoadReport {
    fs.mkdirSync(this.dir, { recursive: true });
    const report: JournalLoadReport = { source: 'vacío', corruptCopies: [], unrecoverable: false };
    const candidates: Array<[JournalLoadReport['source'], string]> = [
      ['actual', this.file],
      ['temporal', `${this.file}.tmp`],
      ['anterior', `${this.file}.prev`],
    ];
    let sawDamage = false;
    for (const [source, file] of candidates) {
      if (!fs.existsSync(file)) continue;
      const text = readJournalText(file);
      const entries = text === null ? null : parseJournal<JournalEntry>(text);
      if (entries) {
        this.entries = entries;
        report.source = source;
        break;
      }
      // El temporal incompleto es esperable tras una caída a mitad de escritura: no es daño del diario
      if (source !== 'temporal') sawDamage = true;
      report.corruptCopies.push(this.preserveCorrupt(file));
    }
    report.unrecoverable = sawDamage && report.source === 'vacío';
    // El archivo de rechazados también se valida; si está dañado se conserva la copia y se empieza otro
    if (fs.existsSync(this.rejectedFile)) {
      const rejText = readJournalText(this.rejectedFile);
      const rej = rejText === null ? null : parseJournal<RejectedEntry>(rejText);
      if (rej) this.rejected = rej;
      else report.corruptCopies.push(this.preserveCorrupt(this.rejectedFile));
    }
    this.loaded = true;
    // Si se recuperó de otra versión, se reescribe una actual válida SIN mover la dañada a .prev
    // (así la versión anterior válida se conserva intacta; la dañada ya está copiada en corrupt/).
    if (report.source !== 'actual' && report.source !== 'vacío') this.persist(false);
    return report;
  }

  list(): JournalEntry[] {
    this.ensureLoaded();
    return [...this.entries];
  }

  size(): number {
    return this.entries.length;
  }

  rejectedCount(): number {
    return this.rejected.length;
  }

  rejectedEntries(): RejectedEntry[] {
    return [...this.rejected];
  }

  has(id: string): boolean {
    return this.entries.some((e) => e.id === id);
  }

  /** Registra una operación (duradera ANTES de volver). Si ya existe con ese id, no la duplica. */
  add(entry: JournalEntry): void {
    this.ensureLoaded();
    if (this.has(entry.id)) return;
    this.entries = [...this.entries, entry];
    this.persist();
  }

  /** Elimina operaciones SOLO tras confirmarse en SQLite. */
  remove(ids: string[]): void {
    if (!ids.length) return;
    const set = new Set(ids);
    const next = this.entries.filter((e) => !set.has(e.id));
    if (next.length === this.entries.length) return;
    this.entries = next;
    this.persist();
  }

  markFailed(id: string, error: string): void {
    const e = this.entries.find((x) => x.id === id);
    if (!e) return;
    e.attempts += 1;
    e.lastError = error.slice(0, 500);
    this.persist();
  }

  /**
   * Aparta una operación que no puede aplicarse: se conserva en rejected-operations.json (nunca se descarta).
   * Etapa 3: el contenido se SANEA (sin claves de credenciales; las operaciones de cuentas nunca pasan por
   * el diario) y el motivo se limita. El archivo vive en la carpeta de datos (permisos del perfil) y entra
   * en el requisito de cifrado SEC-1 (etapa 4).
   */
  reject(id: string, reason: string): void {
    const e = this.entries.find((x) => x.id === id);
    if (!e) return;
    this.rejected = [...this.rejected, { ...(sanitizeEntry(e) as JournalEntry), rejectedAt: new Date().toISOString(), reason: reason.slice(0, 500) }];
    atomicWrite(this.rejectedFile, this.rejected, true);
    this.entries = this.entries.filter((x) => x.id !== id);
    this.persist();
  }

  /** Etapa 3: conserva en rechazadas una operación que nunca llegó a entrar en el diario (no autorizada). */
  rejectDirect(entry: JournalEntry, reason: string): void {
    this.ensureLoaded();
    this.rejected = [...this.rejected, { ...(sanitizeEntry(entry) as JournalEntry), rejectedAt: new Date().toISOString(), reason: reason.slice(0, 500) }];
    atomicWrite(this.rejectedFile, this.rejected, true);
  }

  private persist(keepPrevious = true): void {
    if (this.failNextWrites > 0) {
      this.failNextWrites -= 1;
      const err = new Error('Error de escritura del diario simulado (prueba)') as Error & { code: string };
      err.code = 'JOURNAL_WRITE_FAILED';
      throw err;
    }
    atomicWrite(this.file, this.entries, keepPrevious);
  }

  private preserveCorrupt(file: string): string {
    fs.mkdirSync(this.corruptDir, { recursive: true });
    const target = path.join(this.corruptDir, `${fileStamp()}-${path.basename(file)}`);
    fs.copyFileSync(file, target);
    return target;
  }

  private ensureLoaded(): void {
    if (!this.loaded) this.load();
  }
}
