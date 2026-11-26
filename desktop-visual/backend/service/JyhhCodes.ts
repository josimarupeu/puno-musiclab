import type { JyhhDb } from '../repository/JyhhConnection.ts';

export function jyhhNextUniqueCode(
  jyhhDb: JyhhDb,
  jyhhTable: 'instruments' | 'courses' | 'students' | 'culture',
  jyhhFormat: (n: number) => string,
  jyhhStartN: number,
  jyhhStep = 1
): string {
  const jyhhTaken = jyhhDb.prepare(`SELECT 1 FROM ${jyhhTable} WHERE code = ? AND deleted_at IS NULL`);
  let jyhhN = jyhhStartN;
  for (let jyhhI = 0; jyhhI < 100_000; jyhhI++) {
    const jyhhCode = jyhhFormat(jyhhN);
    if (!jyhhTaken.get(jyhhCode)) return jyhhCode;
    jyhhN += jyhhStep;
  }
  throw new Error(`No se encontró un código libre en ${jyhhTable}`);
}

export const jyhhPad3 = (jyhhN: number) => String(jyhhN).padStart(3, '0');
