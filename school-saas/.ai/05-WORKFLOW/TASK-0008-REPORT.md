# TASK-0008 — Implementation & Verification Report

**Status:** IMPLEMENTED / UNDER REVIEW  
**GitHub Issue:** #49  
**Pull Request:** #50 — https://github.com/bock12/school-saas/pull/50  
**Branch:** `fix/public-registration-entitlement-enforcement`  
**Verified head at report time:** `2291defd534f3cb8ca4e6b4697d7bf5e2a14b132`  
**Base main at PR creation:** `1b187cf216f27e0f6d81050d4b4259d9c00c7b0f`

## Implemented

1. Added `src/lib/registration/public-plan-policy.ts`.
   - Missing plan value preserves the existing Starter default.
   - Explicit `starter` grants only `trial`.
   - `pro` and `enterprise` return HTTP 402.
   - Unknown, null, or malformed plan values return HTTP 400.
2. Updated `src/app/api/public/register-tenant/route.ts`.
   - Enforces the policy before database pool initialization, transaction creation, or Auth admin-client creation.
   - Always resolves the Starter plan; the lookup requires `is_active = true`.
   - Fails closed with HTTP 503 if no active Starter plan is configured.
   - Uses only the policy's `trial` status for the organization and its child school rows.
3. Updated `src/app/(platform)/register/page.tsx`.
   - Paid plan cards remain informational/selectable, but cannot launch self-service provisioning.
   - The page explains that paid activation requires verified payment or administrative approval.
   - Removed the unsupported 30-day trial claim. Migration 001 defines a 14-day `trial_ends_at` default; this task does not change that database behavior.
4. Added `tests/security/public-registration-entitlements.test.ts` and included it in the package test command.

## Verification evidence

Latest PR head: `2291defd534f3cb8ca4e6b4697d7bf5e2a14b132`.

| Check | Result |
|---|---|
| TypeScript typecheck | PASS |
| Full security/test suite | PASS — 420 tests, 0 failures |
| PostgreSQL 17 integration suite | PASS within CI |
| Production dependency audit | PASS |
| Production build | PASS |
| CodeQL | PASS |
| Dependency Review | PASS |
| Vercel Preview Comments | PASS |
| Lint baseline | FAIL — 559 errors, 1,104 warnings across the repository |

CI run: `52516591989` (primary job `162475241587`, lint job `162475241168`).  
CodeQL run: `52516591934`.  
Dependency Review run: `52516591914`.

The lint baseline failure is not treated as green. The changed helper and new test file had no lint findings; the registration page and route continue to contain pre-existing lint issues (including existing `any` usage and the page's existing effect-state warning).

## Security review and limitations

- No public request can grant an active paid plan through this route.
- No payment integration was invented.
- Rejected plans are denied before provisioning side effects.
- No live Supabase connection, live database query, migration, or production deployment occurred.
- The Auth creation path still sets `email_confirm: true`; email ownership verification remains a HIGH-priority follow-up.
- Public registration rate limiting/CAPTCHA or equivalent abuse controls remain NOT VERIFIED.
- Auth user creation is external to the PostgreSQL transaction; compensating cleanup for a later database rollback remains a HIGH-priority follow-up.
- Trial duration remains the existing schema default (14 days); no duration migration or runtime DB verification was performed.

## Review decision

Implementation and primary CI/security gates are complete. PR #50 is open and mergeable. Lint baseline remains a known failure. No merge is authorized by this report; human owner approval remains required.
