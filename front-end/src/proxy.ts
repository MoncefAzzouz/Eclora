import { NextResponse, type NextRequest } from 'next/server';
import { launchState } from './lib/storefront-launch';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Admins retain access to their tools and uploaded media. No query-string
  // or browser-storage flag can bypass the public launch screen.
  if (path === '/admin' || path.startsWith('/admin/')) {
    return NextResponse.next();
  }
  if ((await launchState()).open) {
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
