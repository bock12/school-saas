import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { Pool, PoolConfig } from 'pg';

const globalForPg = globalThis as typeof globalThis & {
  __schoolSaasPgPool?: Pool;
  __schoolSaasPgPoolUrl?: string;
};

function resolvePoolMax(): number {
  const parsed = Number.parseInt(process.env.PG_POOL_MAX ?? '', 10);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 20) {
    return parsed;
  }
  // Stay safely below Supabase session-mode pool_size limits (typically 15).
  return process.env.NODE_ENV === 'production' ? 8 : 5;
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

  const config: PoolConfig = {
    connectionString,
    max: resolvePoolMax(),
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 10_000,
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
    console.error('[pg-pool] Unexpected idle client error:', err.message);
  });

  globalForPg.__schoolSaasPgPool = createdPool;
  globalForPg.__schoolSaasPgPoolUrl = connectionString;
  return createdPool;
}
