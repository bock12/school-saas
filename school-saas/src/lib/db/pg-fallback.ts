import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { Pool, PoolConfig } from 'pg';

const globalForPg = globalThis as typeof globalThis & {
  __schoolSaasPgPool?: Pool;
  __schoolSaasPgPoolUrl?: string;
  __schoolSaasPgBusyUntil?: number;
};

function isSupabaseSessionPooler(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const port = parsed.port || '5432';
    return parsed.hostname.includes('pooler.supabase.com') && port !== '6543';
  } catch {
    return connectionString.includes('pooler.supabase.com') && !connectionString.includes(':6543');
  }
}

function resolvePoolMax(connectionString: string): number {
  const parsed = Number.parseInt(process.env.PG_POOL_MAX ?? '', 10);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 15) {
    return parsed;
  }
  // Supabase session mode caps total clients across all workers/tabs/Studio at pool_size (15).
  // Keep each Node process's pool minimal so session slots are returned promptly.
  if (isSupabaseSessionPooler(connectionString)) {
    return process.env.NODE_ENV === 'production' ? 3 : 2;
  }
  return process.env.NODE_ENV === 'production' ? 5 : 3;
}

export function isPgPoolExhaustedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const message = typeof record.message === 'string' ? record.message : '';
  return (
    code === 'EMAXCONNSESSION' ||
    code === '53300' ||
    /max clients reached|too many connections/i.test(message)
  );
}

export function markPgPoolBusy(cooldownMs = 15_000): void {
  globalForPg.__schoolSaasPgBusyUntil = Date.now() + cooldownMs;
}

export function isPgPoolBusy(): boolean {
  return (
    typeof globalForPg.__schoolSaasPgBusyUntil === 'number' &&
    Date.now() < globalForPg.__schoolSaasPgBusyUntil
  );
}

function resolveCaCertificate(): string | undefined {
  const envCa = process.env.DATABASE_SSL_CA;
  if (envCa) {
    if (fs.existsSync(envCa)) {
      return fs.readFileSync(envCa, 'utf8');
    }
    if (envCa.includes('BEGIN CERTIFICATE')) {
      return envCa;
    }
  }

  const candidateCaPaths = [
    path.join(process.cwd(), 'supabase', 'certs', 'prod-ca-2021.crt'),
    path.join(process.cwd(), 'school-saas', 'supabase', 'certs', 'prod-ca-2021.crt'),
  ];
  for (const caPath of candidateCaPaths) {
    if (fs.existsSync(caPath)) {
      return fs.readFileSync(caPath, 'utf8');
    }
  }

  return undefined;
}

/**
 * Server-only PostgreSQL direct connection pool.
 * Uses a globalThis singleton so Next.js route reloads share a single bounded pool
 * instead of leaking idle clients against Supabase session-mode limits.
 * Configured with secure TLS (rejectUnauthorized: true) for remote connections.
 * Insecure TLS and direct raw SQL manipulation of auth.users
 * have been decommissioned under TASK-0002.
 */
export function getPgPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return null;
  }

  if (
    globalForPg.__schoolSaasPgPool &&
    globalForPg.__schoolSaasPgPoolUrl === connectionString
  ) {
    return globalForPg.__schoolSaasPgPool;
  }

  if (globalForPg.__schoolSaasPgPool) {
    void globalForPg.__schoolSaasPgPool.end().catch(() => {});
    globalForPg.__schoolSaasPgPool = undefined;
  }

  const isLocalhost =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');
  const sessionPooler = isSupabaseSessionPooler(connectionString);

  const config: PoolConfig = {
    connectionString,
    max: resolvePoolMax(connectionString),
    idleTimeoutMillis: sessionPooler ? 1_500 : 5_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  };

  if (!isLocalhost) {
    const ca = resolveCaCertificate();
    config.ssl = ca
      ? { rejectUnauthorized: true, ca }
      : { rejectUnauthorized: true };
  }

  const createdPool = new Pool(config);
  createdPool.on('error', (err) => {
    if (isPgPoolExhaustedError(err)) {
      markPgPoolBusy();
      return;
    }
    console.error('[pg-pool] Unexpected idle client error:', err.message);
  });

  globalForPg.__schoolSaasPgPool = createdPool;
  globalForPg.__schoolSaasPgPoolUrl = connectionString;
  return createdPool;
}
