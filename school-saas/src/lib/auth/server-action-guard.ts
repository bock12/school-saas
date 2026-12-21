'use server';

import { createClient } from '@/lib/supabase/server';
import {
  authorizeServerActionWithDependencies,
  requireServerActionAuthorizationWithDependencies,
  type ServerActionAuthorizationOptions,
} from './server-action-authorization-core';
import {
  resolveTrustedResourceTarget,
  resolveTrustedTenantTarget,
} from './resource-resolver';
import { resolveAuthorizationContext } from './authorization-context-resolver';

export type {
  ServerActionAuthorizationOptions,
  ServerActionAuthorizationResult,
  ServerActionAuthorizationSuccess,
  ServerActionAuthorizationFailure,
} from './server-action-authorization-core';

/**
 * Canonical server-action authorization boundary. The Supabase client is
 * created per request and never accepted from caller-controlled action input.
 */
export async function authorizeServerAction(options: ServerActionAuthorizationOptions) {
  const supabase = await createClient();
  return authorizeServerActionWithDependencies(options, supabase, {
    resolveAuthorizationContext,
    resolveTrustedTenantTarget,
    resolveTrustedResourceTarget,
  });
}

/** Throwing convenience wrapper used by actions that require authorization. */
export async function requireServerActionAuthorization(options: ServerActionAuthorizationOptions) {
  const supabase = await createClient();
  return requireServerActionAuthorizationWithDependencies(options, supabase, {
    resolveAuthorizationContext,
    resolveTrustedTenantTarget,
    resolveTrustedResourceTarget,
  });
}
