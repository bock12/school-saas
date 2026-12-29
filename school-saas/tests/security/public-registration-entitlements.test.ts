import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { resolvePublicRegistrationPlan } from '@/lib/registration/public-plan-policy';

test('public registration grants only the Starter trial entitlement', () => {
  assert.deepEqual(resolvePublicRegistrationPlan('starter'), {
    allowed: true,
    plan: 'starter',
    tenantStatus: 'trial',
  });
  assert.deepEqual(resolvePublicRegistrationPlan(undefined), {
    allowed: true,
    plan: 'starter',
    tenantStatus: 'trial',
  });
});

test('public registration rejects paid plans until payment or admin approval is verified', () => {
  for (const plan of ['pro', 'enterprise']) {
    const decision = resolvePublicRegistrationPlan(plan);
    assert.equal(decision.allowed, false);
    if (!decision.allowed) {
      assert.equal(decision.httpStatus, 402);
    }
  }
});

test('public registration rejects unknown, null, and malformed plan values', () => {
  for (const plan of [null, '', 'Starter', 'premium', 123, {}, []]) {
    const decision = resolvePublicRegistrationPlan(plan);
    assert.equal(decision.allowed, false);
    if (!decision.allowed) {
      assert.equal(decision.httpStatus, 400);
    }
  }
});

test('registration route enforces the plan decision before database and Auth provisioning', () => {
  const routePath = path.join(process.cwd(), 'src/app/api/public/register-tenant/route.ts');
  const source = fs.readFileSync(routePath, 'utf8');
  const policyIndex = source.indexOf('resolvePublicRegistrationPlan(body.plan)');
  const rejectionIndex = source.indexOf('if (!planDecision.allowed)');
  const poolIndex = source.indexOf('getPgPool()');
  const adminIndex = source.indexOf('createAdminClient()');
  const transactionIndex = source.indexOf("client.query('BEGIN')");

  assert.ok(policyIndex >= 0, 'route must resolve the request plan through the authoritative policy');
  assert.ok(rejectionIndex > policyIndex, 'route must reject disallowed plans after policy evaluation');
  assert.ok(poolIndex > rejectionIndex, 'route must not initialize database access before plan rejection');
  assert.ok(adminIndex > rejectionIndex, 'route must not create an Auth admin client before plan rejection');
  assert.ok(transactionIndex > rejectionIndex, 'route must not start provisioning transaction before plan rejection');
  assert.match(source, /const dbPlanName = 'Starter';/);
  assert.match(source, /WHERE name ILIKE \\$1 AND is_active = true LIMIT 1/);
  assert.match(source, /const finalStatus = planDecision\.tenantStatus;/);
  assert.match(source, /if \(!planRes\.rows\[0\]\?\.id\)/, 'missing Starter plan configuration must fail closed');
});

test('public registration UI prevents launching paid plans as self-service tenants', () => {
  const pagePath = path.join(process.cwd(), 'src/app/(platform)/register/page.tsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  assert.match(source, /selectedPlan !== 'starter'/, 'paid selections must be blocked in the UI');
  assert.match(source, /Paid plans require verified payment or administrative approval/i);
  assert.match(source, /disabled=\{submitting \|\| selectedPlan !== 'starter'\}/);
  assert.doesNotMatch(source, /30-Day Free Trial/i, 'UI must not claim a trial duration that conflicts with the database default');
});
