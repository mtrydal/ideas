import { NextResponse } from 'next/server';

const COOKIE = 'trueshot_auth';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '').trim();

  // ✅ Configure via env vars (recommended)
  // In local dev you can set these in .env.local:
  // AUTH_USERNAME=admin
  // AUTH_PASSWORD=trueshot
  const expectedUser = (process.env.AUTH_USERNAME || 'admin').trim();
  const expectedPass = (process.env.AUTH_PASSWORD || 'trueshot').trim();

  if (!username || !password) {
    return NextResponse.json({ ok: false, error: 'Missing username or password.' }, { status: 400 });
  }

  if (username !== expectedUser || password !== expectedPass) {
    return NextResponse.json({ ok: false, error: 'Invalid username or password.' }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });

  res.cookies.set({
    name: COOKIE,
    value: '1',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  return res;
}
