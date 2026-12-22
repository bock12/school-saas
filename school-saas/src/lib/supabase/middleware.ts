import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
  isSecureRequest,
  isSupabaseAuthCookieName,
} from './cookie-options';

/**
 * Copies all cookies (including deletion attributes like Max-Age=0, Expires,
 * SameSite, Secure, and Partitioned) from a source response to a rewritten or
 * redirected target response.
 */
export function copyResponseCookies(
  source: NextResponse,
  target: NextResponse
): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  return target;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return { supabaseResponse, user: null };
  }

  const cookieOptions = getSupabaseCookieOptions(isSecureRequest(request));

  const purgeStaleAuthCookies = () => {
    const authCookieNames = new Set<string>();
    request.cookies.getAll().forEach(({ name }) => {
      if (isSupabaseAuthCookieName(name)) authCookieNames.add(name);
    });
    supabaseResponse.cookies.getAll().forEach(({ name }) => {
      if (isSupabaseAuthCookieName(name)) authCookieNames.add(name);
    });

    if (authCookieNames.size === 0) {
      return;
    }

    const previousResponseCookies = supabaseResponse.cookies.getAll();
    authCookieNames.forEach((name) => {
      request.cookies.delete(name);
    });

    supabaseResponse = NextResponse.next({
      request,
    });

    previousResponseCookies.forEach((cookie) => {
      if (!authCookieNames.has(cookie.name)) {
        supabaseResponse.cookies.set(cookie);
      }
    });

    authCookieNames.forEach((name) => {
      supabaseResponse.cookies.set(name, '', {
        ...cookieOptions,
        maxAge: 0,
        expires: new Date(0),
      });
    });
  };

  const supabase = createServerClient(
    url,
    anonKey,
    {
      cookieOptions,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          const previousResponseCookies = supabaseResponse.cookies.getAll();
          const replacedNames = new Set(cookiesToSet.map((c) => c.name));

          cookiesToSet.forEach(({ name, value, options }) => {
            if (value === '' || options?.maxAge === 0) {
              request.cookies.delete(name);
            } else {
              request.cookies.set(name, value);
            }
          });

          supabaseResponse = NextResponse.next({
            request,
          });

          previousResponseCookies.forEach((cookie) => {
            if (!replacedNames.has(cookie.name)) {
              supabaseResponse.cookies.set(cookie);
            }
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            const isClearing = value === '' || options?.maxAge === 0;
            supabaseResponse.cookies.set(name, value, {
              ...options,
              ...cookieOptions,
              ...(isClearing ? { maxAge: 0, expires: new Date(0) } : {}),
            });
          });
        },
      },
    }
  );

  // Refresh the session and get the user; fail closed and purge dead refresh
  // token cookies so downstream SSR renders do not re-attempt them.
  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error) {
      if (isInvalidRefreshTokenError(error)) {
        purgeStaleAuthCookies();
      }
      return { supabaseResponse, user: null };
    }

    return { supabaseResponse, user };
  } catch (error) {
    if (isInvalidRefreshTokenError(error)) {
      purgeStaleAuthCookies();
    } else {
      console.warn(
        '[proxy] Supabase session refresh failed:',
        error instanceof Error ? error.message : 'Unknown error'
      );
    }
    return { supabaseResponse, user: null };
  }
}
