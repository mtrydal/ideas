export function normalizeJson(text: string, fallback = '{}'): string {
  const t = (text || '').trim();
  return t.length ? t : fallback;
}

export function boolToQuery(v: boolean): string {
  return v ? 'true' : 'false';
}
