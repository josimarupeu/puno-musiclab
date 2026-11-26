import type { Db } from '../database/connection.ts';

export function nextUniqueCode(
  db: Db,
  table: 'instruments' | 'courses' | 'students' | 'culture',
  format: (n: number) => string,
  startN: number,
  step = 1
): string {
  const taken = db.prepare(`SELECT 1 FROM ${table} WHERE code = ? AND deleted_at IS NULL`);
  let n = startN;
  for (let i = 0; i < 100_000; i++) {
    const code = format(n);
    if (!taken.get(code)) return code;
    n += step;
  }
  throw new Error(`No se encontró un código libre en ${table}`);
}

export const pad3 = (n: number) => String(n).padStart(3, '0');
