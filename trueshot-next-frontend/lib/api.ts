export type ApiMode = 'proxy' | 'direct';

const TIMEOUT_MS = 180_000;
const RETRY_ATTEMPTS = 4;
const RETRY_BACKOFF_SECONDS = 1.2;

function getMode(): ApiMode {
  const v = (process.env.NEXT_PUBLIC_API_MODE || 'proxy').toLowerCase();
  return v === 'direct' ? 'direct' : 'proxy';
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

function toAbsoluteUrl(path: string): URL {
  return new URL(path, typeof window === 'undefined' ? 'http://localhost' : window.location.origin);
}

function looksLikeOdbcTimeout(text: string): boolean {
  const t = (text || '').toLowerCase();
  const patterns = [
    /odbc.*timeout/,
    /timeout.*odbc/,
    /execution timeout expired/,
    /query timeout/,
    /sql.*timeout/,
    /deadlock.*timeout/,
    /timed out/,
  ];
  return patterns.some(p => p.test(t));
}

function shouldRetry(status: number, bodyText: string): boolean {
  if ([408, 429, 500, 502, 503, 504].includes(status)) {
    if (looksLikeOdbcTimeout(bodyText || '')) return true;
    if ([502, 503, 504].includes(status)) return true;
  }
  return false;
}

function sleep(ms: number) {
  return new Promise(res => setTimeout(res, ms));
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(t);
  }
}

async function parseJsonOrTextFromResponse(r: Response): Promise<{ body: any; text: string }> {
  const text = await r.text();
  if (!text) return { body: null, text: '' };
  try {
    return { body: JSON.parse(text), text };
  } catch {
    return { body: text, text };
  }
}

function errorMessageFrom(body: any, status: number): string {
  if (body && typeof body === 'object') {
    const msg = body.error || body.message || body.detail;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (typeof body === 'string' && body.trim()) return body;
  return `HTTP ${status}`;
}

async function requestWithRetry(makeReq: () => Promise<Response>): Promise<{ r: Response; body: any; text: string }> {
  let lastErr: any = null;

  for (let i = 1; i <= RETRY_ATTEMPTS; i++) {
    try {
      const r = await makeReq();
      const { body, text } = await parseJsonOrTextFromResponse(r);

      if (!r.ok && shouldRetry(r.status, text) && i < RETRY_ATTEMPTS) {
        const sleepMs = RETRY_BACKOFF_SECONDS * 1000 * Math.pow(2, i - 1);
        await sleep(sleepMs);
        continue;
      }

      return { r, body, text };
    } catch (e: any) {
      lastErr = e;
      const retryable =
        e?.name === 'AbortError' ||
        String(e?.message || '').toLowerCase().includes('timeout') ||
        String(e?.message || '').toLowerCase().includes('network');

      if (retryable && i < RETRY_ATTEMPTS) {
        const sleepMs = RETRY_BACKOFF_SECONDS * 1000 * Math.pow(2, i - 1);
        await sleep(sleepMs);
        continue;
      }
      throw e;
    }
  }

  throw lastErr || new Error('Unknown request failure');
}

export async function postMultipart(
  action: string,
  file: Blob,
  filename: string,
  query?: Record<string, string>,
): Promise<any> {
  const url = toAbsoluteUrl(buildActionUrl(action));
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);

  const form = new FormData();
  form.append('file', file, filename);

  const { r, body } = await requestWithRetry(() =>
    fetchWithTimeout(url.toString(), { method: 'POST', body: form }),
  );

  if (!r.ok) throw new Error(errorMessageFrom(body, r.status));
  return body;
}

export async function postJson(
  action: string,
  payload: any,
  query?: Record<string, string>,
): Promise<any> {
  const url = toAbsoluteUrl(buildActionUrl(action));
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);

  const { r, body } = await requestWithRetry(() =>
    fetchWithTimeout(url.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
    }),
  );

  if (!r.ok) throw new Error(errorMessageFrom(body, r.status));
  return body;
}
