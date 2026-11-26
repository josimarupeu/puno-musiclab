// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Política de contraseñas (se aplica en el proceso principal; la interfaz solo orienta).
// 15–128 caracteres Unicode (NFC), frases con espacios permitidas, sin reglas de composición (NIST 800-63B).
// Se rechazan: contraseñas comunes (lista local verificada), las que contienen datos del contexto,
// repeticiones de un carácter/bloque y secuencias simples.
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../frontend/shared/auth.ts';
import { COMMON_PASSWORDS } from './data/commonPasswordsData.ts';

let commonSet: Set<string> | null = null;
function common(): Set<string> {
  if (!commonSet) commonSet = new Set(COMMON_PASSWORDS);
  return commonSet;
}

const CONTEXT_WORDS = ['puno', 'musiclab', 'music lab', 'conservatorio', 'contraseña', 'contrasena', 'password'];

export class PasswordPolicyError extends Error {
  readonly code = 'PASSWORD_POLICY';
  constructor(message: string) {
    super(message);
    this.name = 'PasswordPolicyError';
  }
}

function isRepetitive(p: string): boolean {
  // Un mismo bloque de 1 a 4 caracteres repetido (aaaaaaaa…, abcabcabc…)
  for (let size = 1; size <= 4; size++) {
    const block = p.slice(0, size);
    if (block.repeat(Math.ceil(p.length / size)).slice(0, p.length) === p) return true;
  }
  return false;
}

function isSequence(p: string): boolean {
  const SEQS = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p'];
  const lower = p.toLowerCase().replace(/\s/g, '');
  for (const seq of SEQS) {
    const doubled = seq + seq;
    if (lower.length >= 8 && (doubled.includes(lower) || [...doubled].reverse().join('').includes(lower))) return true;
  }
  return false;
}

/** Valida y devuelve la contraseña normalizada (NFC). Lanza PasswordPolicyError con un motivo claro. */
export function checkPassword(password: unknown, context: { username?: string; displayName?: string; institution?: string } = {}): string {
  if (typeof password !== 'string') throw new PasswordPolicyError('La contraseña no es válida.');
  const p = password.normalize('NFC');
  const length = [...p].length;
  if (length < PASSWORD_MIN_LENGTH) throw new PasswordPolicyError(`La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres (puedes usar una frase con espacios).`);
  if (length > PASSWORD_MAX_LENGTH) throw new PasswordPolicyError(`La contraseña no puede superar ${PASSWORD_MAX_LENGTH} caracteres.`);
  if (p.trim().length !== p.length) throw new PasswordPolicyError('La contraseña no puede empezar ni terminar con espacios.');
  const lower = p.toLowerCase();
  if (common().has(lower)) throw new PasswordPolicyError('Esa contraseña aparece en listas de contraseñas filtradas. Elige otra.');
  if (isRepetitive(p) || isSequence(p)) throw new PasswordPolicyError('La contraseña es demasiado predecible (repeticiones o secuencias).');
  const words = [...CONTEXT_WORDS];
  for (const v of [context.username, context.institution]) if (v && v.trim().length >= 3) words.push(v.trim().toLowerCase());
  for (const part of (context.displayName ?? '').toLowerCase().split(/\s+/)) if (part.length >= 4) words.push(part);
  const compact = lower.replace(/[\s._-]/g, '');
  for (const w of words) {
    const wc = w.replace(/[\s._-]/g, '');
    if (wc.length >= 3 && compact.includes(wc) && compact.length - wc.length < 10) {
      throw new PasswordPolicyError('La contraseña no debe basarse en tu nombre, tu usuario ni el nombre de la aplicación.');
    }
  }
  return p;
}
