'use client';

import { createBrowserClient } from '@supabase/ssr';
import {
  clearBrowserSupabaseAuthCookies,
  createRefreshAwareFetch,
  getSupabaseCookieOptions,
  isInvalidRefreshTokenError,
  suppressInvalidRefreshTokenConsoleNoise,
} from './cookie-options';

const WRAPPED_CLIENT = Symbol('wrappedSupabaseBrowserClient');

export function createClient() {
  suppressInvalidRefreshTokenConsoleNoise();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';

  const client = createBrowserClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isSecure),
    global: {
      fetch: createRefreshAwareFetch(globalThis.fetch, () => {
        clearBrowserSupabaseAuthCookies(isSecure);
      }),
    },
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
          return { data: { user: null }, error: null };
        }
        return result;
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { user: null }, error: null };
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
          return { data: { session: null }, error: null };
        }
        return result;
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          clearBrowserSupabaseAuthCookies(isSecure);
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
        if (result.error && isInvalidRefreshTokenError(result.error)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { user: null, session: null }, error: null };
        }
        return result;
      } catch (err) {
        if (isInvalidRefreshTokenError(err)) {
          clearBrowserSupabaseAuthCookies(isSecure);
          return { data: { user: null, session: null }, error: null };
        }
        throw err;
      }
    }) as typeof client.auth.refreshSession;
  }

  return client;
}
