import 'server-only';
import type { User } from '@supabase/supabase-js';
import {
  type AuthorizationDecision,
  AuthorizationError,
  evaluateAuthorization,
  type ResourceTarget,
  type TrustedSecurityContext,
} from './authorization-engine';
import { isCanonicalPermission, type CanonicalPermission } from './permissions-registry';
import {
  resolveTrustedResourceTarget,
  resolveTrustedTenantTarget,
  type SupportedResourceType,
  type TrustedResourceTarget,
} from './resource-resolver';
import { resolveAuthorizationContext } from './authorization-context-resolver';

export interface ServerActionAuthorizationOptions {
  permission: CanonicalPermission;
  requestedTenantSlug: string;
  resolveResource?: { type: SupportedResourceType; id: string };
}

export interface ServerActionAuthorizationSuccess {
  ok: true;
  user: User;
  supabase: any;
  authContext: TrustedSecurityContext;
  decision: AuthorizationDecision;
  target: TrustedResourceTarget | ResourceTarget;
}

export interface ServerActionAuthorizationFailure {
  ok: false;
  error: string;
  code: string;
}

export type ServerActionAuthorizationResult =
  | ServerActionAuthorizationSuccess
  | ServerActionAuthorizationFailure;

/**
 * Shared execution boundary used by exported Server Actions: authorization
 * must resolve successfully before the protected operation callback can run.
 */
export async function executeAuthorizedServerAction<T>(
  options: ServerActionAuthorizationOptions,
  authorize: (options: ServerActionAuthorizationOptions) => Promise<ServerActionAuthorizationSuccess>,
  protectedOperation: (authorization: ServerActionAuthorizationSuccess) => Promise<T>,
): Promise<T> {
  const authorization = await authorize(options);
  return protectedOperation(authorization);
}

export interface ServerActionAuthorizationDependencies {
  resolveAuthorizationContext: typeof resolveAuthorizationContext;
  resolveTrustedTenantTarget: typeof resolveTrustedTenantTarget;
  resolveTrustedResourceTarget: typeof resolveTrustedResourceTarget;
}

/**
 * Request-boundary implementation with injectable trusted resolvers.
 * Production supplies the authenticated server Supabase client and canonical
 * resolvers; tests supply deterministic fakes to exercise denial behavior.
 */
export async function authorizeServerActionWithDependencies(
  options: ServerActionAuthorizationOptions,
  supabase: any,
  dependencies: ServerActionAuthorizationDependencies,
): Promise<ServerActionAuthorizationResult> {
  if (!options || !isCanonicalPermission(options.permission)) {
    return { ok: false, error: 'Invalid authorization request.', code: 'UNKNOWN_PERMISSION' };
  }

  if (
    typeof options.requestedTenantSlug !== 'string' ||
    options.requestedTenantSlug.trim() === '' ||
    options.requestedTenantSlug === 'undefined' ||
    options.requestedTenantSlug === 'null'
  ) {
    return { ok: false, error: 'Tenant context is required.', code: 'TENANT_CONTEXT_MISSING' };
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, error: 'Authentication required.', code: 'UNAUTHENTICATED' };
  }

  let authContext: TrustedSecurityContext;
  try {
    authContext = await dependencies.resolveAuthorizationContext({
      supabaseClient: supabase,
      userId: user.id,
    });
  } catch (error: any) {
    return {
      ok: false,
      error: error?.message || 'Authorization context resolution failed.',
      code: 'AUTHORIZATION_CONTEXT_ERROR',
    };
  }

  if (!authContext.actorId || !authContext.isActive) {
    return {
      ok: false,
      error: authContext.isActive ? 'Authentication required.' : 'User account is inactive.',
      code: authContext.isActive ? 'UNAUTHENTICATED' : 'ACCOUNT_INACTIVE',
    };
  }

  let target: TrustedResourceTarget | ResourceTarget;
  try {
    target = options.resolveResource
      ? await dependencies.resolveTrustedResourceTarget(supabase, options.resolveResource)
      : await dependencies.resolveTrustedTenantTarget(supabase, options.requestedTenantSlug.trim());
  } catch (error: any) {
    return {
      ok: false,
      error: error?.message || 'Authorization target resolution failed.',
      code: error?.code || 'INVALID_REQUEST',
    };
  }

  const decision = evaluateAuthorization(authContext, options.permission, target);
  if (!decision.allowed) {
    return { ok: false, error: decision.safeMessage, code: decision.code };
  }

  return { ok: true, user, supabase, authContext, decision, target };
}

export async function requireServerActionAuthorizationWithDependencies(
  options: ServerActionAuthorizationOptions,
  supabase: any,
  dependencies: ServerActionAuthorizationDependencies,
): Promise<Extract<ServerActionAuthorizationResult, { ok: true }>> {
  const result = await authorizeServerActionWithDependencies(options, supabase, dependencies);
  if (!result.ok) {
    throw new AuthorizationError({
      allowed: false,
      decision: 'DENY',
      code: result.code as any,
      safeMessage: result.error,
      diagnostics: {
        requestedPermission: options.permission,
        reasonDetails: 'Server Action authorization boundary denied the request',
      },
    });
  }
  return result;
}
