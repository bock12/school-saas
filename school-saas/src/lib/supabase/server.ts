import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import {
  createRefreshAwareFetch,
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
  isSecureHeaderContext,
  isSupabaseAuthCookieName,
  suppressInvalidRefreshTokenConsoleNoise,
} from './cookie-options';

export async function createClient() {
  suppressInvalidRefreshTokenConsoleNoise();

  const cookieStore = await cookies();
  let isSecure = false;
  try {
    const headerStore = await headers();
    isSecure = isSecureHeaderContext(headerStore);
  } catch {
    isSecure = false;
  }
  const cookieOptions = getSupabaseCookieOptions(isSecure);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  let purgedAuthCookies = false;

  const clearStaleAuthCookies = () => {
    purgedAuthCookies = true;
    try {
      cookieStore.getAll().forEach(({ name }) => {
        if (isSupabaseAuthCookieName(name)) {
          cookieStore.set(name, '', {
            ...cookieOptions,
            maxAge: 0,
            expires: new Date(0),
          });
        }
      });
    } catch {
      // Ignored inside read-only Server Components; middleware/proxy clears cookies at request edge.
    }
  };

  const client = createServerClient(
    url,
    anonKey,
    {
      cookieOptions,
      global: {
        fetch: createRefreshAwareFetch(globalThis.fetch, clearStaleAuthCookies),
      },
      cookies: {
        getAll() {
          const all = cookieStore.getAll();
          return purgedAuthCookies
            ? all.filter(({ name }) => !isSupabaseAuthCookieName(name))
            : all;
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              const isClearing = value === '' || options?.maxAge === 0;
              cookieStore.set(name, value, {
                ...options,
                ...cookieOptions,
                ...(isClearing ? { maxAge: 0, expires: new Date(0) } : {}),
              });
            });
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  );

  const originalGetUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = (async (jwt?: string) => {
    try {
      const result = await originalGetUser(jwt);
      if (
        (!jwt && purgedAuthCookies) ||
        (result.error && isInvalidRefreshTokenError(result.error))
      ) {
        clearStaleAuthCookies();
        return { data: { user: null }, error: null };
      }
      return result;
    } catch (err) {
      if (purgedAuthCookies || isInvalidRefreshTokenError(err)) {
        clearStaleAuthCookies();
        return { data: { user: null }, error: null };
      }
      throw err;
    }
  }) as typeof client.auth.getUser;

  const originalGetSession = client.auth.getSession.bind(client.auth);
  client.auth.getSession = (async () => {
    try {
      const result = await originalGetSession();
      if (
        purgedAuthCookies ||
        (result.error && isInvalidRefreshTokenError(result.error))
      ) {
        clearStaleAuthCookies();
        return { data: { session: null }, error: null };
      }
      return result;
    } catch (err) {
      if (purgedAuthCookies || isInvalidRefreshTokenError(err)) {
        clearStaleAuthCookies();
        return { data: { session: null }, error: null };
      }
      throw err;
    }
  }) as typeof client.auth.getSession;

  const originalRefreshSession = client.auth.refreshSession.bind(client.auth);
  client.auth.refreshSession = (async (
    currentSession?: Parameters<typeof originalRefreshSession>[0]
  ) => {
    try {
      const result = await originalRefreshSession(currentSession);
      if (
        purgedAuthCookies ||
        (result.error && isInvalidRefreshTokenError(result.error))
      ) {
        clearStaleAuthCookies();
        return { data: { user: null, session: null }, error: null };
      }
      return result;
    } catch (err) {
      if (purgedAuthCookies || isInvalidRefreshTokenError(err)) {
        clearStaleAuthCookies();
        return { data: { user: null, session: null }, error: null };
      }
      throw err;
    }
  }) as typeof client.auth.refreshSession;

  return client;
}
