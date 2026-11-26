import { jyhhDeriveKey } from './JyhhKeys.ts';

interface JyhhActive {
  dek: Buffer;
  keyId: string;
  db: Buffer;
  aux: Buffer;
  mediaWrap: Buffer;
}

let jyhhActive: JyhhActive | null = null;

export function jyhhSetActiveKey(jyhhDek: Buffer, jyhhKeyId: string): void {
  jyhhClearActiveKey();
  jyhhActive = { dek: Buffer.from(jyhhDek), keyId: jyhhKeyId, db: jyhhDeriveKey(jyhhDek, 'db'), aux: jyhhDeriveKey(jyhhDek, 'aux'), mediaWrap: jyhhDeriveKey(jyhhDek, 'media-wrap') };
}

export function jyhhClearActiveKey(): void {
  if (jyhhActive) for (const jyhhB of [jyhhActive.dek, jyhhActive.db, jyhhActive.aux, jyhhActive.mediaWrap]) jyhhB.fill(0);
  jyhhActive = null;
}

export function jyhhEncryptionActive(): boolean {
  return jyhhActive !== null;
}

export function jyhhActiveKeyId(): string | null {
  return jyhhActive?.keyId ?? null;
}

export function jyhhDbKey(): Buffer | null {
  return jyhhActive ? jyhhActive.db : null;
}

export function jyhhAuxKey(): { key: Buffer; keyId: string } | null {
  return jyhhActive ? { key: jyhhActive.aux, keyId: jyhhActive.keyId } : null;
}

export function jyhhMediaWrapKey(): { key: Buffer; keyId: string } | null {
  return jyhhActive ? { key: jyhhActive.mediaWrap, keyId: jyhhActive.keyId } : null;
}
