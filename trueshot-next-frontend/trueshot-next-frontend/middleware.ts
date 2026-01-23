import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const COOKIE = 'trueshot_auth';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // allow auth endpoints and login page
  if (
    pathname === '/login' ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  const authed = req.cookies.get(COOKIE)?.value === '1';
  if (!authed) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
