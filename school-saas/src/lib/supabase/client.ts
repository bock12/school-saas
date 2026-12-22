'use client';

import { createBrowserClient } from '@supabase/ssr';
import {
  clearBrowserSupabaseAuthCookies,
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
} from './cookie-options';

const WRAPPED_CLIENT = Symbol('wrappedSupabaseBrowserClient');

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';

  const client = createBrowserClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isSecure),
  });

  const tagged = client as typeof client & { [WRAPPED_CLIENT]?: boolean };
  if (!tagged[WRAPPED_CLIENT]) {
    tagged[WRAPPED_CLIENT] = true;

    const originalGetUser = client.auth.getUser.bind(client.auth);
    client.auth.getUser = (async (jwt?: string) => {
      try {
        const result = await originalGetUser(jwt);
        if (result.error && isInvalidRefreshTokenError(result.error)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { user: null }, error: result.error };
        }
        return result;
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { user: null }, error: err as any };
        }
        throw err;
      }
    }) as typeof client.auth.getUser;

    const originalGetSession = client.auth.getSession.bind(client.auth);
    client.auth.getSession = (async () => {
      try {
        const result = await originalGetSession();
        if (result.error && isInvalidRefreshTokenError(result.error)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { session: null }, error: result.error };
        }
        return result;
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { session: null }, error: err as any };
        }
        throw err;
      }
    }) as typeof client.auth.getSession;
  }

  return client;
}
