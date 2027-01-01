import type { CookieOptions } from '@supabase/ssr';

type HeaderReader = Pick<Headers, 'get'>;

function extractHostname(raw: string | null | undefined): string {
  if (!raw) return '';
  const first = raw.split(',')[0]?.trim().toLowerCase() ?? '';
  if (!first) return '';
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(first) ? first : `http://${first}`;
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    return first.replace(/:\d+$/, '');
  }
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname === '::' ||
    hostname === '[::]'
  );
}

function matchesConfiguredHttpsOrigin(hostname: string): boolean {
  if (!hostname || typeof process === 'undefined' || !process.env) {
    return false;
  }
  for (const raw of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === hostname) {
        return true;
      }
    } catch {
      // Ignore malformed env URL
    }
  }
  return false;
}

/**
 * Determines whether the incoming request is served over HTTPS, accounting for
 * TLS-terminating reverse proxies (such as Cloud Run / nginx) that forward
 * plain HTTP to localhost alongside `X-Forwarded-Proto: https`.
 */
export function isSecureHeaderContext(
  headerStore: HeaderReader,
  requestProtocol?: string
): boolean {
  if (requestProtocol === 'https:') {
    return true;
  }

  const forwardedProto = headerStore
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  if (forwardedProto === 'https') {
    return true;
  }

  const forwardedHost = extractHostname(headerStore.get('x-forwarded-host'));
  if (forwardedHost && matchesConfiguredHttpsOrigin(forwardedHost)) {
    return true;
  }

  if (forwardedProto === 'http') {
    return false;
  }

  const host = extractHostname(headerStore.get('host'));
  if (host && matchesConfiguredHttpsOrigin(host)) {
    return true;
  }

  return (
    typeof process !== 'undefined' &&
    process.env?.NODE_ENV === 'production' &&
    Boolean(host) &&
    !isLoopbackHost(host)
  );
}

export function isSecureRequest(request: Request): boolean {
  let protocol: string | undefined;
  try {
    protocol = new URL(request.url).protocol;
  } catch {
    protocol = undefined;
  }
  return isSecureHeaderContext(request.headers, protocol);
}

/**
 * Returns Supabase SSR cookie attributes compatible with both top-level HTTPS
 * navigation and embedded cross-site HTTPS iframes (CHIPS partitioned cookies).
 * Keeps `httpOnly: false` so `@supabase/ssr` browser clients can interoperate
 * with the same session and PKCE verifier cookies; API mutations enforce
 * same-origin `Origin` checks to guard against cross-site requests.
 */
export function getSupabaseCookieOptions(isSecure: boolean): CookieOptions {
  if (isSecure) {
    return {
      path: '/',
      sameSite: 'none',
      secure: true,
      partitioned: true,
      httpOnly: false,
    };
  }

  return {
    path: '/',
    sameSite: 'lax',
    secure: false,
    httpOnly: false,
  };
}

const SUPABASE_AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(?:\.\d+)?$/;

/**
 * Matches Supabase session cookies (both unchunked `sb-<ref>-auth-token` and
 * chunked `sb-<ref>-auth-token.0`, `.1`, etc.), while leaving PKCE verifier
 * cookies untouched.
 */
export function isSupabaseAuthCookieName(name: string): boolean {
  return SUPABASE_AUTH_COOKIE_PATTERN.test(name);
}

/**
 * Detects Supabase Auth errors caused by missing, expired, or already-rotated
 * refresh tokens so callers can fail closed and purge stale session cookies
 * without surfacing expected session-expiry errors as crashes.
 */
export function isInvalidRefreshTokenError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as {
    code?: unknown;
    error_code?: unknown;
    message?: unknown;
    msg?: unknown;
    cause?: unknown;
  };
  const rawCode =
    typeof candidate.code === 'string'
      ? candidate.code
      : typeof candidate.error_code === 'string'
        ? candidate.error_code
        : '';
  const code = rawCode.toLowerCase();
  if (code === 'refresh_token_not_found' || code === 'refresh_token_already_used') {
    return true;
  }

  const message =
    typeof candidate.message === 'string'
      ? candidate.message
      : typeof candidate.msg === 'string'
        ? candidate.msg
        : '';
  if (/invalid refresh token|refresh token not found/i.test(message)) {
    return true;
  }

  if (candidate.cause && candidate.cause !== error) {
    return isInvalidRefreshTokenError(candidate.cause);
  }

  return false;
}

function isInvalidRefreshTokenAuthError(arg: unknown): boolean {
  if (!arg || typeof arg !== 'object') {
    return false;
  }
  return (
    (arg as { __isAuthError?: unknown }).__isAuthError === true &&
    isInvalidRefreshTokenError(arg)
  );
}

const SUPPRESSED_CONSOLE_SYMBOL = Symbol.for(
  'schoolSaas.suppressedInvalidRefreshTokenLogs'
);

/**
 * Prevents `@supabase/auth-js` background listeners (`_emitInitialSession`,
 * `_recoverAndRefresh`, `_autoRefreshTokenTick`) from emitting raw
 * `AuthApiError` warnings/errors to stderr or browser console when recovering
 * from a stale refresh token cookie.
 */
export function suppressInvalidRefreshTokenConsoleNoise(): void {
  const target = console as unknown as Record<symbol, unknown>;
  if (target[SUPPRESSED_CONSOLE_SYMBOL]) {
    return;
  }
  target[SUPPRESSED_CONSOLE_SYMBOL] = true;

  const originalWarn = console.warn.bind(console);
  const originalError = console.error.bind(console);

  console.warn = (...args: unknown[]) => {
    if (args.some((arg) => isInvalidRefreshTokenAuthError(arg))) {
      return;
    }
    originalWarn(...args);
  };

  console.error = (...args: unknown[]) => {
    if (args.some((arg) => isInvalidRefreshTokenAuthError(arg))) {
      return;
    }
    originalError(...args);
  };
}

/**
 * Builds an unpartitioned expired `Set-Cookie` header for HTTPS contexts so
 * browsers delete legacy non-partitioned cookies alongside CHIPS `Partitioned`
 * deletions.
 */
export function buildUnpartitionedExpiredSetCookieHeader(name: string): string {
  return `${encodeURIComponent(name)}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Secure; SameSite=None`;
}

function getRequestUrlString(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

export function isTokenRefreshRequest(input: RequestInfo | URL): boolean {
  try {
    const parsed = new URL(getRequestUrlString(input), 'http://localhost');
    return (
      parsed.pathname.endsWith('/token') &&
      parsed.searchParams.get('grant_type') === 'refresh_token'
    );
  } catch {
    return false;
  }
}

async function isInvalidRefreshTokenResponse(response: Response): Promise<boolean> {
  if (response.ok) {
    return false;
  }
  try {
    const text = await response.clone().text();
    if (!text) return false;
    try {
      const parsed = JSON.parse(text) as unknown;
      if (isInvalidRefreshTokenError(parsed)) {
        return true;
      }
    } catch {
      // Fallback to text pattern matching below
    }
    return /invalid refresh token|refresh token not found|refresh_token_not_found|refresh_token_already_used/i.test(
      text
    );
  } catch {
    return false;
  }
}

/**
 * Wraps `fetch` so invalid/missing refresh token responses from GoTrue
 * `/token?grant_type=refresh_token` immediately purge stale session cookies,
 * including during proactive refresh windows where GoTrue would otherwise
 * keep an expiring token in storage.
 */
export function createRefreshAwareFetch(
  baseFetch: typeof fetch | undefined,
  onInvalidRefreshToken: () => void
): typeof fetch {
  const effectiveFetch = baseFetch ?? globalThis.fetch;
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await effectiveFetch(input, init);
    if (isTokenRefreshRequest(input) && !response.ok) {
      if (await isInvalidRefreshTokenResponse(response)) {
        onInvalidRefreshToken();
      }
    }
    return response;
  };
}

/**
 * Clears all Supabase auth session cookies in the browser across both
 * partitioned (HTTPS iframe) and non-partitioned cookie scopes so stale
 * refresh tokens cannot persist across reloads.
 */
export function clearBrowserSupabaseAuthCookies(isSecure?: boolean): string[] {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') {
    return [];
  }

  const secure =
    typeof isSecure === 'boolean'
      ? isSecure
      : typeof window !== 'undefined' && window.location?.protocol === 'https:';

  const names = new Set<string>();
  for (const part of document.cookie.split(';')) {
    const eqIndex = part.indexOf('=');
    const rawName = (eqIndex === -1 ? part : part.slice(0, eqIndex)).trim();
    if (!rawName) continue;
    let decodedName = rawName;
    try {
      decodedName = decodeURIComponent(rawName);
    } catch {
      decodedName = rawName;
    }
    if (isSupabaseAuthCookieName(decodedName)) {
      names.add(decodedName);
    }
  }

  const cleared: string[] = [];
  for (const name of names) {
    const encoded = encodeURIComponent(name);
    const base = `${encoded}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    if (secure) {
      document.cookie = `${base}; Secure; SameSite=None; Partitioned`;
      document.cookie = `${base}; Secure; SameSite=None`;
    } else {
      document.cookie = `${base}; SameSite=Lax`;
    }
    document.cookie = base;
    cleared.push(name);
  }

  return cleared;
}
