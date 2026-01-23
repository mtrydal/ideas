import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function baseUrl(): string {
  const base = process.env.FUNCTION_BASE_URL || '';
  if (!base) throw new Error('FUNCTION_BASE_URL is not set. Set it in .env.local (see README).');
  return base.replace(/\/+$/, '');
}

async function forward(req: NextRequest, action: string): Promise<NextResponse> {
  const url = new URL(req.url);
  const target = new URL(`${baseUrl()}/${encodeURIComponent(action)}`);

  // forward query params (e.g., ops=..., include_bytes=true, text=...)
  url.searchParams.forEach((v, k) => target.searchParams.set(k, v));

  const ct = (req.headers.get('content-type') || '').toLowerCase();

  // JSON path (needed for store_image)
  if (ct.includes('application/json')) {
    const bodyText = await req.text();
    const r = await fetch(target.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: bodyText,
    });

    const contentType = r.headers.get('content-type') || 'application/json';
    const body = await r.arrayBuffer();

    return new NextResponse(body, {
      status: r.status,
      headers: { 'content-type': contentType },
    });
  }

  // default: multipart/form-data
  const form = await req.formData();
  const r = await fetch(target.toString(), { method: 'POST', body: form as any });

  const contentType = r.headers.get('content-type') || 'text/plain';
  const body = await r.arrayBuffer();

  return new NextResponse(body, {
    status: r.status,
    headers: { 'content-type': contentType },
  });
}

export async function POST(req: NextRequest, { params }: { params: { action: string } }) {
  try {
    return await forward(req, params.action);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}
