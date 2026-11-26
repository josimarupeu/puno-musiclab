export function jyhhStableStringify(jyhhValue: unknown): string {
  if (jyhhValue === null || typeof jyhhValue !== 'object') return JSON.stringify(jyhhValue) ?? 'null';
  if (Array.isArray(jyhhValue)) return `[${jyhhValue.map((jyhhV) => (jyhhV === undefined ? 'null' : jyhhStableStringify(jyhhV))).join(',')}]`;
  const jyhhObj = jyhhValue as Record<string, unknown>;
  const jyhhKeys = Object.keys(jyhhObj).filter((jyhhK) => jyhhObj[jyhhK] !== undefined).sort();
  return `{${jyhhKeys.map((jyhhK) => `${JSON.stringify(jyhhK)}:${jyhhStableStringify(jyhhObj[jyhhK])}`).join(',')}}`;
}
