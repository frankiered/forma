import { NextResponse, type NextRequest } from 'next/server';
import { signInFor } from '@/lib/links';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/server/auth/cookies';

/** Pages that open without a session. */
const OPEN = ['/sign-in', '/offline'];

/**
 * Sends visitors without a session to the sign-in page, and puts the security headers on every page.
 * This is for comfort only: pages hold no data, and the API checks the session itself on every call.
 */
export function middleware(request: NextRequest): NextResponse {
  const { pathname, search, origin } = request.nextUrl;
  const policy = contentPolicy(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))));
  const signedIn = request.cookies.has(REFRESH_COOKIE) || request.cookies.has(ACCESS_COOKIE);
  let response: NextResponse;
  if (signedIn || OPEN.includes(pathname)) {
    // Next reads the nonce from here and puts it on the scripts it writes.
    const headers = new Headers(request.headers);
    headers.set('content-security-policy', policy);
    response = NextResponse.next({ request: { headers } });
  } else response = NextResponse.redirect(new URL(signInFor(pathname + search), origin));

  const set = (name: string, value: string) => response.headers.set(name, value);
  set('content-security-policy', policy);
  set('strict-transport-security', 'max-age=31536000');
  set('x-content-type-options', 'nosniff');
  set('x-frame-options', 'DENY');
  set('referrer-policy', 'no-referrer');
  set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  set('x-robots-tag', 'noindex, nofollow');
  // The bookmark on a shop page opens /import and hands it that page. Every other page is cut off from whoever opened it.
  set('cross-origin-opener-policy', pathname === '/import' ? 'unsafe-none' : 'same-origin');
  return response;
}

function contentPolicy(nonce: string): string {
  // The development server compiles in the page and talks over a socket of its own. Neither is ever allowed on a real deployment.
  const dev = process.env.NODE_ENV === 'development';
  const api = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).host : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // Pictures come straight from the shops, and your own ones from a signed address.
    "img-src 'self' https: data: blob:",
    `connect-src 'self'${api ? ` https://${api} wss://${api}` : ''}${dev ? ' ws:' : ''}`,
    "font-src 'self'", "worker-src 'self'", "manifest-src 'self'", "frame-src 'none'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
}

/** Everything except the API, built files, icons and the files a browser asks for by itself. */
export const config = { matcher: ['/((?!api/|_next/|icons/|cover\\.webp$|sw\\.js$|manifest\\.webmanifest$|favicon\\.ico$|robots\\.txt$).*)'] };
