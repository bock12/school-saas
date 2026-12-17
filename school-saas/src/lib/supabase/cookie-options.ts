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
