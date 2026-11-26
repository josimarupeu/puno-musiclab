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

export function dbKey(): Buffer | null {
  return active ? active.db : null;
}

export function auxKey(): { key: Buffer; keyId: string } | null {
  return active ? { key: active.aux, keyId: active.keyId } : null;
}

export function mediaWrapKey(): { key: Buffer; keyId: string } | null {
  return active ? { key: active.mediaWrap, keyId: active.keyId } : null;
}
