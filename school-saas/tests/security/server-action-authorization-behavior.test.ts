import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeAuthorizedServerAction,
  requireServerActionAuthorizationWithDependencies,
  type ServerActionAuthorizationDependencies,
  type ServerActionAuthorizationOptions,
} from '@/lib/auth/server-action-authorization-core';
import type { TrustedSecurityContext } from '@/lib/auth/authorization-engine';
import type { TrustedResourceTarget } from '@/lib/auth/resource-resolver';

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';

function context(overrides: Partial<TrustedSecurityContext> = {}): TrustedSecurityContext {
  return {
    _brand: 'TrustedSecurityContext',
    actorId: 'user-a',
    tenantId: TENANT_A,
    baseRole: 'school_admin',
    isActive: true,
    isSuperAdmin: false,
    organizationSubtenantIds: [],
    activeAssignments: [],
    verifiedChildStudentIds: [],
    evaluationDate: '2026-12-21',
    ...overrides,
  };
}

function target(tenantId: string): TrustedResourceTarget {
  return { tenantId } as TrustedResourceTarget;
}

function harness(args: {
  user?: { id: string } | null;
  authContext?: TrustedSecurityContext;
  tenantTarget?: TrustedResourceTarget;
  resourceTarget?: TrustedResourceTarget;
  resourceError?: Error & { code?: string };
} = {}) {
  let contextCalls = 0;
  let targetCalls = 0;
  let privilegedCalls = 0;
  const supabase = {
    auth: {
      getUser: async () => ({
        data: { user: args.user === undefined ? { id: 'user-a' } : args.user },
        error: null,
      }),
    },
  };

  const dependencies = {
    resolveAuthorizationContext: async () => {
      contextCalls += 1;
      return args.authContext || context();
    },
    resolveTrustedTenantTarget: async () => {
      targetCalls += 1;
      return args.tenantTarget || target(TENANT_A);
    },
    resolveTrustedResourceTarget: async () => {
      targetCalls += 1;
      if (args.resourceError) throw args.resourceError;
      return args.resourceTarget || target(TENANT_A);
    },
  } as unknown as ServerActionAuthorizationDependencies;

  const runProtectedAction = async (options: ServerActionAuthorizationOptions) =>
    executeAuthorizedServerAction(
      options,
      (requestedOptions) =>
        requireServerActionAuthorizationWithDependencies(
          requestedOptions,
          supabase,
          dependencies,
        ),
      async (authorization) => {
        // This callback is the same protected-operation boundary used by
        // production calendar Server Actions.
        privilegedCalls += 1;
        return authorization;
      },
    );

  return {
    runProtectedAction,
    counts: () => ({ contextCalls, targetCalls, privilegedCalls }),
  };
}

const tenantOptions: ServerActionAuthorizationOptions = {
  permission: 'staff.allocations.manage',
  requestedTenantSlug: 'school-a',
};

const calendarOptions: ServerActionAuthorizationOptions = {
  permission: 'calendar.events.manage',
  requestedTenantSlug: 'school-a',
};

test('unauthenticated requests are denied before context resolution or protected work', async () => {
  const h = harness({ user: null });
  await assert.rejects(h.runProtectedAction(tenantOptions), /Authentication required/);
  assert.deepEqual(h.counts(), { contextCalls: 0, targetCalls: 0, privilegedCalls: 0 });
});

test('authenticated users without the required permission are denied before protected work', async () => {
  const h = harness({
    authContext: context({ baseRole: 'teacher', activeAssignments: [] }),
  });
  await assert.rejects(h.runProtectedAction(tenantOptions), /Insufficient permissions/);
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 0 });
});

test('forged tenant slug cannot rebind an actor to another tenant', async () => {
  const h = harness({ tenantTarget: target(TENANT_B) });
  await assert.rejects(h.runProtectedAction(tenantOptions), /Cross-tenant access denied/);
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 0 });
});

test('foreign-tenant resource targets are denied before protected work', async () => {
  const h = harness({ resourceTarget: target(TENANT_B) });
  await assert.rejects(
    h.runProtectedAction({ ...tenantOptions, resolveResource: { type: 'subject_offering', id: 'offering-b' } }),
    /Cross-tenant access denied/,
  );
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 0 });
});

test('foreign or missing related resources fail closed before protected work', async () => {
  const notFound = Object.assign(new Error('Resource not found'), { code: 'NOT_FOUND' });
  const h = harness({ resourceError: notFound });
  await assert.rejects(
    h.runProtectedAction({ ...tenantOptions, resolveResource: { type: 'subject_offering', id: 'unknown' } }),
    /Resource not found/,
  );
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 0 });
});

test('authorized same-tenant school administrators proceed to protected work', async () => {
  const h = harness();
  const result = await h.runProtectedAction(tenantOptions);
  assert.equal(result.ok, true);
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 1 });
});

test('calendar.events.manage is enforced before calendar mutation work', async () => {
  const denied = harness({
    authContext: context({ baseRole: 'teacher', activeAssignments: [] }),
  });
  await assert.rejects(denied.runProtectedAction(calendarOptions), /Insufficient permissions/);
  assert.deepEqual(denied.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 0 });

  const allowed = harness();
  const result = await allowed.runProtectedAction(calendarOptions);
  assert.equal(result.ok, true);
  assert.deepEqual(allowed.counts(), { contextCalls: 1, targetCalls: 1, privilegedCalls: 1 });
});

test('inactive accounts are denied before target resolution or protected work', async () => {
  const h = harness({ authContext: context({ isActive: false }) });
  await assert.rejects(h.runProtectedAction(tenantOptions), /User account is inactive/);
  assert.deepEqual(h.counts(), { contextCalls: 1, targetCalls: 0, privilegedCalls: 0 });
});

test('missing tenant context fails closed before authentication or protected work', async () => {
  const h = harness();
  await assert.rejects(
    h.runProtectedAction({ ...tenantOptions, requestedTenantSlug: '' }),
    /Tenant context is required/,
  );
  assert.deepEqual(h.counts(), { contextCalls: 0, targetCalls: 0, privilegedCalls: 0 });
});
