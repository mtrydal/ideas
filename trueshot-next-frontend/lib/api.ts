export type ApiMode = 'proxy' | 'direct';

function getMode(): ApiMode {
  const v = (process.env.NEXT_PUBLIC_API_MODE || 'proxy').toLowerCase();
  return (v === 'direct') ? 'direct' : 'proxy';
}

function directBase(): string {
  const base = process.env.NEXT_PUBLIC_FUNCTION_BASE_URL || '';
  if (!base) throw new Error('NEXT_PUBLIC_FUNCTION_BASE_URL is not set (needed for direct mode)');
  return base.replace(/\/+$/, '');
}

export function buildActionUrl(action: string): string {
  const mode = getMode();
  if (mode === 'proxy') return `/api/proxy/${encodeURIComponent(action)}`;
  return `${directBase()}/${encodeURIComponent(action)}`;
}

export async function postMultipart(action: string, file: Blob, filename: string, query?: Record<string, string>): Promise<any> {
  const url = new URL(buildActionUrl(action), typeof window === 'undefined' ? 'http://localhost' : window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  }

  const form = new FormData();
  form.append('file', file, filename);

  const r = await fetch(url.toString(), { method: 'POST', body: form });
  const text = await r.text();

  let parsed: any = null;
  try { parsed = JSON.parse(text); } catch { /* ignore */ }

  if (!r.ok) {
    const msg = parsed?.error || parsed?.message || text || `HTTP ${r.status}`;
    throw new Error(msg);
  }

  return parsed ?? text;
}
