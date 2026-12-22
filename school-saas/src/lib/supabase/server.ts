import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import {
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
  isSecureHeaderContext,
  isSupabaseAuthCookieName,
} from './cookie-options';

export async function createClient() {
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

  const clearStaleAuthCookies = () => {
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
      cookies: {
        getAll() {
          return cookieStore.getAll();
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
      if (result.error && isInvalidRefreshTokenError(result.error)) {
        clearStaleAuthCookies();
        return { data: { user: null }, error: result.error };
      }
      return result;
    } catch (err) {
      if (isInvalidRefreshTokenError(err)) {
        clearStaleAuthCookies();
        return { data: { user: null }, error: err as any };
      }
      throw err;
    }
  }) as typeof client.auth.getUser;

  return client;
}
