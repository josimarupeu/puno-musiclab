// Puno MusicLab · Autor: JYHH · 2026
// Etapa 4 (SEC-1) — Clave de datos activa en memoria (solo proceso principal).
// null = la instalación aún no activó el cifrado (modo heredado de las etapas 1–3, solo datos ficticios).
import { deriveKey } from './keys.ts';

interface Active {
  dek: Buffer;
  keyId: string;
  db: Buffer;
  aux: Buffer;
  mediaWrap: Buffer;
}

let active: Active | null = null;

export function setActiveKey(dek: Buffer, keyId: string): void {
  clearActiveKey();
  active = { dek: Buffer.from(dek), keyId, db: deriveKey(dek, 'db'), aux: deriveKey(dek, 'aux'), mediaWrap: deriveKey(dek, 'media-wrap') };
}

/** Borra las claves de la memoria (al cerrar). Las cadenas de JavaScript no se pueden borrar; los Buffer sí. */
export function clearActiveKey(): void {
  if (active) for (const b of [active.dek, active.db, active.aux, active.mediaWrap]) b.fill(0);
  active = null;
}

export function encryptionActive(): boolean {
  return active !== null;
}

export function activeKeyId(): string | null {
  return active?.keyId ?? null;
}

/** Clave SQLCipher de la base (null sin cifrado). */
export function dbKey(): Buffer | null {
  return active ? active.db : null;
}

/** Clave de archivos auxiliares (diario, rechazadas, auditoría, registro de seguridad, copias JSON). */
export function auxKey(): { key: Buffer; keyId: string } | null {
  return active ? { key: active.aux, keyId: active.keyId } : null;
}

/** Clave que envuelve las claves propias de cada archivo multimedia. */
export function mediaWrapKey(): { key: Buffer; keyId: string } | null {
  return active ? { key: active.mediaWrap, keyId: active.keyId } : null;
}
