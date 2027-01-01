import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  buildUnpartitionedExpiredSetCookieHeader,
  createRefreshAwareFetch,
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
  isSecureRequest,
  isSupabaseAuthCookieName,
  suppressInvalidRefreshTokenConsoleNoise,
} from './cookie-options';

/**
 * Copies all cookies (including deletion attributes like Max-Age=0, Expires,
 * SameSite, Secure, and Partitioned, plus any unpartitioned Set-Cookie
 * cleanup headers) from a source response to a rewritten or redirected target
 * response.
 */
export function copyResponseCookies(
  source: NextResponse,
  target: NextResponse
): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  const sourceSetCookies =
    typeof source.headers.getSetCookie === 'function'
      ? source.headers.getSetCookie()
      : [];
  const targetSetCookies = new Set(
    typeof target.headers.getSetCookie === 'function'
      ? target.headers.getSetCookie()
      : []
  );
  for (const header of sourceSetCookies) {
    if (!targetSetCookies.has(header)) {
      target.headers.append('set-cookie', header);
      targetSetCookies.add(header);
    }
  }
  return target;
}

export async function updateSession(request: NextRequest) {
  suppressInvalidRefreshTokenConsoleNoise();

  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return { supabaseResponse, user: null };
  }

  const cookieOptions = getSupabaseCookieOptions(isSecureRequest(request));
  let purgedAuthCookies = false;

  const purgeStaleAuthCookies = () => {
    if (purgedAuthCookies) {
      return;
    }
    purgedAuthCookies = true;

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
      if (cookieOptions.partitioned) {
        supabaseResponse.headers.append(
          'set-cookie',
          buildUnpartitionedExpiredSetCookieHeader(name)
        );
      }
    });
  };

  const supabase = createServerClient(
    url,
    anonKey,
    {
      cookieOptions,
      global: {
        fetch: createRefreshAwareFetch(globalThis.fetch, purgeStaleAuthCookies),
      },
      cookies: {
        getAll() {
          const all = request.cookies.getAll();
          return purgedAuthCookies
            ? all.filter(({ name }) => !isSupabaseAuthCookieName(name))
            : all;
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
            if (isClearing && cookieOptions.partitioned && isSupabaseAuthCookieName(name)) {
              supabaseResponse.headers.append(
                'set-cookie',
                buildUnpartitionedExpiredSetCookieHeader(name)
              );
            }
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

    if (purgedAuthCookies) {
      purgeStaleAuthCookies();
      return { supabaseResponse, user: null };
    }

    if (error) {
      if (isInvalidRefreshTokenError(error)) {
        purgeStaleAuthCookies();
      }
      return { supabaseResponse, user: null };
    }

    return { supabaseResponse, user };
  } catch (error) {
    if (purgedAuthCookies || isInvalidRefreshTokenError(error)) {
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
