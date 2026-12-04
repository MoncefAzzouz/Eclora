import { NextResponse, type NextRequest } from 'next/server';
import { launchState } from './lib/storefront-launch';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // /test only bootstraps an owner-authenticated preview cookie. The backend
  // checks that cookie for every preview page and public API request.
  if (path === '/test' || path === '/admin' || path.startsWith('/admin/')) {
    return NextResponse.next();
  }
  if ((await launchState(request.headers.get('cookie') ?? '')).open) {
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  }
  const destination = request.nextUrl.clone();
  destination.pathname = '/';
  destination.search = '';
  const response = path === '/' ? NextResponse.next() : NextResponse.rewrite(destination);
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  return response;
}

export const config = {
  matcher: ['/((?!api(?:/|$)|_next/|images/|svg/|uploads/|favicon.ico|icon.svg|apple-icon.png|.well-known/).*)'],
};
