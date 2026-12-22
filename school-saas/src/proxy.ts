import { NextResponse, type NextRequest } from 'next/server';
import { copyResponseCookies, updateSession } from '@/lib/supabase/middleware';

// Define your primary root domain (update for production)
const ROOT_DOMAIN = process.env.NEXT_PUBLIC_APP_DOMAIN
  || (process.env.NODE_ENV === 'production' ? 'yoursaas.com' : 'localhost:3000');

export default async function proxy(request: NextRequest) {
  // 1. Refresh the Supabase auth session (cookie-based)
  const { supabaseResponse: response, user } = await updateSession(request);

  const url = request.nextUrl.clone();
  const { pathname } = url;
  const hostname = request.headers.get('host') || '';

  // 2. Extract subdomain from the hostname
  let subdomain = '';
  if (hostname.includes(ROOT_DOMAIN)) {
    subdomain = hostname.replace(`.${ROOT_DOMAIN}`, '').replace(ROOT_DOMAIN, '');
  }

  // Normalize subdomains with underscores to dashes
  if (subdomain && subdomain.includes('_')) {
    const normalizedSubdomain = subdomain.replace(/_/g, '-');
    const protocol = url.protocol || 'http:';
    const redirectUrl = new URL(`${protocol}//${normalizedSubdomain}.${ROOT_DOMAIN}${pathname}${url.search}`);
    return copyResponseCookies(response, NextResponse.redirect(redirectUrl));
  }

  // Root domain / www — let Next.js handle the platform routes
  if (!subdomain || subdomain === 'www') {
    return response;
  }

  // Super Admin panel (admin.yoursaas.com)
  if (subdomain === 'admin') {
    if (!user && pathname !== '/login') {
      return copyResponseCookies(response, NextResponse.redirect(new URL('/login', request.url)));
    }
    if (user && pathname === '/login') {
      return copyResponseCookies(response, NextResponse.redirect(new URL('/', request.url)));
    }

    if (user && user.user_metadata?.requires_password_change && pathname !== '/set-password') {
      return copyResponseCookies(response, NextResponse.redirect(new URL('/set-password', request.url)));
    }

    if (!pathname.startsWith('/super-admin')) {
      url.pathname = `/super-admin${pathname}`;
    }
    return copyResponseCookies(response, NextResponse.rewrite(url));
  }

  // Tenant school subdomains
  if (subdomain && pathname.startsWith(`/${subdomain}`)) {
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.pathname = pathname.substring(subdomain.length + 1) || '/';
    return copyResponseCookies(response, NextResponse.redirect(cleanUrl));
  }

  const cleanPathname = pathname === '/' ? '' : pathname;
  const checkPath = cleanPathname || '/';

  // Enforce edge protection for unauthenticated users
  if (!user && checkPath !== '/login' && !checkPath.startsWith('/apply') && checkPath !== '/') {
    return copyResponseCookies(response, NextResponse.redirect(new URL('/login', request.url)));
  }
  if (user && checkPath === '/login' && !user.user_metadata?.requires_password_change) {
    return copyResponseCookies(response, NextResponse.redirect(new URL('/dashboard', request.url)));
  }

  if (user && user.user_metadata?.requires_password_change && checkPath !== '/set-password' && checkPath !== '/login') {
    return copyResponseCookies(response, NextResponse.redirect(new URL('/set-password', request.url)));
  }

  // Rewrite internally to the dynamic [tenant] route folder
  url.pathname = `/${subdomain}${cleanPathname}`;
  const rewriteResponse = NextResponse.rewrite(url);
  rewriteResponse.headers.set('x-tenant-slug', subdomain);
  return copyResponseCookies(response, rewriteResponse);
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
