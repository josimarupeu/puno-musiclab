import type { JyhhExportKind } from '../../shared/JyhhPermissions';

export type JyhhExportOutcome =
  | { handled: false }
  | { handled: true; saved: true; fileName: string }
  | { handled: true; saved: false; error?: string };

export async function jyhhExportViaMain(jyhhKind: JyhhExportKind, jyhhOptions: Record<string, unknown> = {}): Promise<JyhhExportOutcome> {
  const jyhhApi = typeof window !== 'undefined' ? window.punoDesktop?.export : undefined;
  if (!jyhhApi) return { handled: false };
  const jyhhRes = await jyhhApi.save({ kind: jyhhKind, options: jyhhOptions });
  if (!jyhhRes.ok) return { handled: true, saved: false, error: jyhhRes.error.message };
  return jyhhRes.value.saved && jyhhRes.value.fileName ? { handled: true, saved: true, fileName: jyhhRes.value.fileName } : { handled: true, saved: false };
}
