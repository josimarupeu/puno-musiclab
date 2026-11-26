import { JYHH_PASSWORD_MAX_LENGTH, JYHH_PASSWORD_MIN_LENGTH } from '../../frontend/shared/JyhhAuth.ts';
import { COMMON_PASSWORDS } from './data/JyhhCommonPasswordsData.ts';

let jyhhCommonSet: Set<string> | null = null;
function jyhhCommon(): Set<string> {
  if (!jyhhCommonSet) jyhhCommonSet = new Set(COMMON_PASSWORDS);
  return jyhhCommonSet;
}

const JYHH_CONTEXT_WORDS = ['puno', 'musiclab', 'music lab', 'conservatorio', 'contraseña', 'contrasena', 'password'];

export class JyhhPasswordPolicyError extends Error {
  readonly code = 'PASSWORD_POLICY';
  constructor(jyhhMessage: string) {
    super(jyhhMessage);
    this.name = 'PasswordPolicyError';
  }
}

function jyhhIsRepetitive(jyhhP: string): boolean {
  for (let jyhhSize = 1; jyhhSize <= 4; jyhhSize++) {
    const jyhhBlock = jyhhP.slice(0, jyhhSize);
    if (jyhhBlock.repeat(Math.ceil(jyhhP.length / jyhhSize)).slice(0, jyhhP.length) === jyhhP) return true;
  }
  return false;
}

function jyhhIsSequence(jyhhP: string): boolean {
  const JYHH_SEQS = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p'];
  const jyhhLower = jyhhP.toLowerCase().replace(/\s/g, '');
  for (const jyhhSeq of JYHH_SEQS) {
    const jyhhDoubled = jyhhSeq + jyhhSeq;
    if (jyhhLower.length >= 8 && (jyhhDoubled.includes(jyhhLower) || [...jyhhDoubled].reverse().join('').includes(jyhhLower))) return true;
  }
  return false;
}

export function jyhhCheckPassword(jyhhPassword: unknown, jyhhContext: { username?: string; displayName?: string; institution?: string } = {}): string {
  if (typeof jyhhPassword !== 'string') throw new JyhhPasswordPolicyError('La contraseña no es válida.');
  const jyhhP = jyhhPassword.normalize('NFC');
  const jyhhLength = [...jyhhP].length;
  if (jyhhLength < JYHH_PASSWORD_MIN_LENGTH) throw new JyhhPasswordPolicyError(`La contraseña debe tener al menos ${JYHH_PASSWORD_MIN_LENGTH} caracteres (puedes usar una frase con espacios).`);
  if (jyhhLength > JYHH_PASSWORD_MAX_LENGTH) throw new JyhhPasswordPolicyError(`La contraseña no puede superar ${JYHH_PASSWORD_MAX_LENGTH} caracteres.`);
  if (jyhhP.trim().length !== jyhhP.length) throw new JyhhPasswordPolicyError('La contraseña no puede empezar ni terminar con espacios.');
  const jyhhLower = jyhhP.toLowerCase();
  if (jyhhCommon().has(jyhhLower)) throw new JyhhPasswordPolicyError('Esa contraseña aparece en listas de contraseñas filtradas. Elige otra.');
  if (jyhhIsRepetitive(jyhhP) || jyhhIsSequence(jyhhP)) throw new JyhhPasswordPolicyError('La contraseña es demasiado predecible (repeticiones o secuencias).');
  const jyhhWords = [...JYHH_CONTEXT_WORDS];
  for (const jyhhV of [jyhhContext.username, jyhhContext.institution]) if (jyhhV && jyhhV.trim().length >= 3) jyhhWords.push(jyhhV.trim().toLowerCase());
  for (const jyhhPart of (jyhhContext.displayName ?? '').toLowerCase().split(/\s+/)) if (jyhhPart.length >= 4) jyhhWords.push(jyhhPart);
  const jyhhCompact = jyhhLower.replace(/[\s._-]/g, '');
  for (const jyhhW of jyhhWords) {
    const jyhhWc = jyhhW.replace(/[\s._-]/g, '');
    if (jyhhWc.length >= 3 && jyhhCompact.includes(jyhhWc) && jyhhCompact.length - jyhhWc.length < 10) {
      throw new JyhhPasswordPolicyError('La contraseña no debe basarse en tu nombre, tu usuario ni el nombre de la aplicación.');
    }
  }
  return jyhhP;
}
