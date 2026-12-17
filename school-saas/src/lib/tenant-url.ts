import { TENANT_MODE } from '@/lib/constants';

const SAFE_PATH_SLUG_RE = /^[a-z0-9-]{1,100}$/i;
const SAFE_SUBDOMAIN_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const SAFE_HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i;
const SAFE_HOST_WITH_PORT_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/**
 * Hosted platforms whose default service domains do not route arbitrary
 * wildcard subdomains under a single preview/app hostname.
 */
const SINGLE_HOST_SUFFIXES = [
  '.run.app',
  '.web.app',
  '.firebaseapp.com',
  '.vercel.app',
  '.netlify.app',
  '.pages.dev',
  '.googleusercontent.com',
];

export interface RuntimeLocation {
  protocol?: string;
  hostname?: string;
  port?: string;
}

export function isValidTenantSlug(slug: string | null | undefined): slug is string {
  return typeof slug === 'string' && SAFE_PATH_SLUG_RE.test(slug);
}

/**
 * Ensures a redirect/link target is strictly a single-origin relative path
 * (blocks protocol-relative URLs, backslashes, schemes, and control chars).
 */
export function sanitizeRelativePath(
  rawPath: string | null | undefined,
  fallback = '/'
): string {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return fallback;
  }
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    CONTROL_CHAR_RE.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'http://local.invalid');
    if (parsed.origin !== 'http://local.invalid') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

function normalizeHostname(rawHost: string | null | undefined): string {
  if (!rawHost) return '';
  return rawHost
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/:\d+$/, '');
}

function parseConfiguredDomain(rawDomain: string | undefined): { hostname: string; port: string } {
  if (!rawDomain) return { hostname: '', port: '' };
  const cleaned = rawDomain.trim().replace(/^https?:\/\//, '').split('/')[0];
  const [hostPart, portPart = ''] = cleaned.split(':');
  return {
    hostname: hostPart.toLowerCase(),
    port: /^\d{1,5}$/.test(portPart) ? portPart : '',
  };
}

function getEffectiveRuntime(runtime?: RuntimeLocation): {
  protocol: string;
  hostname: string;
  port: string;
} {
  if (runtime?.hostname) {
    const { hostname, port: parsedPort } = parseConfiguredDomain(runtime.hostname);
    const port = runtime.port && /^\d{1,5}$/.test(runtime.port) ? runtime.port : parsedPort;
    const protocol =
      runtime.protocol === 'http:' || runtime.protocol === 'https:'
        ? runtime.protocol
        : hostname === 'localhost'
          ? 'http:'
          : 'https:';
    return { protocol, hostname, port };
  }

  if (typeof window !== 'undefined') {
    const protocol =
      window.location.protocol === 'http:' || window.location.protocol === 'https:'
        ? window.location.protocol
        : 'https:';
    return {
      protocol,
      hostname: window.location.hostname.toLowerCase(),
      port: window.location.port || '',
    };
  }

  const configured = parseConfiguredDomain(process.env.NEXT_PUBLIC_APP_DOMAIN);
  if (configured.hostname) {
    const appOrigin = getConfiguredAppOrigin();
    const protocol =
      appOrigin.startsWith('https://')
        ? 'https:'
        : configured.hostname === 'localhost'
          ? 'http:'
          : 'https:';
    return { protocol, hostname: configured.hostname, port: configured.port };
  }

  try {
    const parsed = new URL(getConfiguredAppOrigin());
    return {
      protocol: parsed.protocol,
      hostname: parsed.hostname.toLowerCase(),
      port: parsed.port,
    };
  } catch {
    return { protocol: 'http:', hostname: 'localhost', port: '3000' };
  }
}

/**
 * Returns true only when subdomain routing is explicitly enabled via
 * `NEXT_PUBLIC_TENANT_MODE=subdomain` AND the active hostname is eligible
 * for wildcard subdomains (not an IP literal or shared single-host domain).
 */
export function supportsSubdomainRouting(hostname?: string): boolean {
  if (TENANT_MODE !== 'subdomain') {
    return false;
  }

  const normalized = normalizeHostname(
    hostname ?? getEffectiveRuntime().hostname
  );
  if (!normalized || normalized.includes(':') || IPV4_RE.test(normalized)) {
    return false;
  }
  if (!SAFE_HOSTNAME_RE.test(normalized)) {
    return false;
  }
  return !SINGLE_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

function normalizeSubPath(subPath?: string): string {
  if (!subPath || subPath === '/') {
    return '';
  }
  const safe = sanitizeRelativePath(subPath, '');
  return safe === '/' ? '' : safe;
}

/**
 * Builds a tenant-scoped relative path (e.g. `/livelyhood-academy/login`).
 * Returns `/` when the slug is invalid.
 */
export function tenantPath(slug: string, subPath?: string): string {
  if (!isValidTenantSlug(slug)) {
    return '/';
  }
  const safeSubPath = normalizeSubPath(subPath);
  return `/${encodeURIComponent(slug)}${safeSubPath}`;
}

/**
 * Builds the public URL for a tenant portal, defaulting to path-based routing
 * unless wildcard subdomain routing is enabled on a supported host.
 */
export function buildTenantUrl(
  slug: string,
  subPath?: string,
  runtime?: RuntimeLocation
): string {
  if (!isValidTenantSlug(slug)) {
    return '/';
  }
  const safeSubPath = normalizeSubPath(subPath);
  const effective = getEffectiveRuntime(runtime);

  if (SAFE_SUBDOMAIN_SLUG_RE.test(slug) && supportsSubdomainRouting(effective.hostname)) {
    const cleanHost = effective.hostname.replace(/^(www\.|admin\.)/, '');
    if (cleanHost && SAFE_HOSTNAME_RE.test(cleanHost)) {
      const portSegment = effective.port ? `:${effective.port}` : '';
      return `${effective.protocol}//${slug.toLowerCase()}.${cleanHost}${portSegment}${safeSubPath}`;
    }
  }

  return `/${encodeURIComponent(slug)}${safeSubPath}`;
}

/**
 * Builds the URL for the Super Admin console, staying on `/super-admin` unless
 * wildcard subdomain routing is enabled on a supported host.
 */
export function buildAdminPortalUrl(subPath?: string, runtime?: RuntimeLocation): string {
  const safeSubPath = normalizeSubPath(subPath);
  const effective = getEffectiveRuntime(runtime);

  if (supportsSubdomainRouting(effective.hostname)) {
    const cleanHost = effective.hostname.replace(/^(www\.|admin\.)/, '');
    if (cleanHost && SAFE_HOSTNAME_RE.test(cleanHost)) {
      const portSegment = effective.port ? `:${effective.port}` : '';
      return `${effective.protocol}//admin.${cleanHost}${portSegment}${safeSubPath}`;
    }
  }

  return `/super-admin${safeSubPath}`;
}

/**
 * Returns the configured application origin (`APP_URL` or `NEXT_PUBLIC_APP_URL`),
 * falling back to `http://localhost:3000`.
 */
export function getConfiguredAppOrigin(): string {
  for (const raw of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env values
    }
  }
  return 'http://localhost:3000';
}

/**
 * Builds the absolute auth callback URL passed to Supabase invites and
 * password reset emails.
 */
export function buildTenantAuthCallbackUrl(
  slug: string,
  nextSubPath = '/set-password'
): string {
  const safeSubPath = sanitizeRelativePath(nextSubPath, '/set-password');
  const configuredDomain = process.env.NEXT_PUBLIC_APP_DOMAIN;

  if (
    isValidTenantSlug(slug) &&
    SAFE_SUBDOMAIN_SLUG_RE.test(slug) &&
    configuredDomain &&
    supportsSubdomainRouting(configuredDomain)
  ) {
    const subdomainBase = buildTenantUrl(slug, undefined, { hostname: configuredDomain });
    return `${subdomainBase}/api/auth/callback?next=${encodeURIComponent(safeSubPath)}`;
  }

  const origin = getConfiguredAppOrigin();
  const nextPath = isValidTenantSlug(slug) ? tenantPath(slug, safeSubPath) : safeSubPath;
  return `${origin}/api/auth/callback?next=${encodeURIComponent(nextPath)}`;
}

/**
 * Resolves the safe redirect origin for auth callbacks running behind a local
 * reverse proxy without blindly trusting arbitrary `X-Forwarded-Host` headers.
 */
export function resolveSafeRedirectOrigin(request: Request): string {
  const { origin, hostname } = new URL(request.url);
  const isInternalBind =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname === '::' ||
    hostname === '[::]';
  if (!isInternalBind) {
    return origin;
  }

  const safeFallbackOrigin =
    hostname === '0.0.0.0' || hostname === '::' || hostname === '[::]'
      ? getConfiguredAppOrigin()
      : origin;

  const forwardedHostRaw =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase() ?? '';
  if (!forwardedHostRaw || !SAFE_HOST_WITH_PORT_RE.test(forwardedHostRaw)) {
    return safeFallbackOrigin;
  }
  const forwardedHostname = forwardedHostRaw.replace(/:\d+$/, '');

  for (const raw of [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw.trim());
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname.toLowerCase() === forwardedHostname
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env values
    }
  }

  const allowedHosts = (process.env.NG_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase().replace(/:\d+$/, ''))
    .filter((entry) => Boolean(entry) && SAFE_HOSTNAME_RE.test(entry));

  if (allowedHosts.includes(forwardedHostname)) {
    const forwardedProto = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    const protocol =
      forwardedProto === 'https' || forwardedHostname !== 'localhost' ? 'https:' : 'http:';
    return `${protocol}//${forwardedHostRaw}`;
  }

  return safeFallbackOrigin;
}
