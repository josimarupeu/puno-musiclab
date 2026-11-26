import type { ExportKind } from '../../shared/permissions';

export type ExportOutcome =
  | { handled: false }
  | { handled: true; saved: true; fileName: string }
  | { handled: true; saved: false; error?: string };

export async function exportViaMain(kind: ExportKind, options: Record<string, unknown> = {}): Promise<ExportOutcome> {
  const api = typeof window !== 'undefined' ? window.punoDesktop?.export : undefined;
  if (!api) return { handled: false };
  const res = await api.save({ kind, options });
  if (!res.ok) return { handled: true, saved: false, error: res.error.message };
  return res.value.saved && res.value.fileName ? { handled: true, saved: true, fileName: res.value.fileName } : { handled: true, saved: false };
}
