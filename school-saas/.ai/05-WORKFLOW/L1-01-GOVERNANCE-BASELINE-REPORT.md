# L1-01 — Governance & Architecture Baseline Report

**Task:** L1-01 Governance & Architecture Baseline  
**Date:** 2026-10-08  
**Repository:** `bock12/school-saas`  
**Branch:** `arch/l1-01-governance-baseline`  
**Status:** BASELINE RECORDED / CONDITIONS RECONCILED  
**Verdict:** READY WITH CONDITIONS

## 1. Executive Summary

The repository has a coherent nested application root and a single active AI-EOS governance tree under `school-saas/.ai/`. The previously suspected competing top-level `.ai` governance tree is not present on current `main`.

The principal baseline conflicts are documentation drift and repository hygiene, not a need for architectural redesign:

1. `school-saas/package.json` declares Next.js `^16.4.0`, while `.ai/01-PROJECT/PROJECT-CONTEXT.md` still states Next.js `16.2.9`.
2. The canonical TypeScript permission registry contains **46** permissions, while RBAC documentation still contains Phase-3A statements claiming **33**.
3. The canonical migration directory contains **51** SQL files with duplicate numeric prefixes `018`, `022`, and `024`.
4. The canonical `school-saas/package-lock.json` exists on current `main`; its current blob SHA and relationship to the reported Issue #27 work are recorded in the supervisory reconciliation addendum (Section 17).
5. Module-status documentation contains stale claims that there is no visible test suite/CI, while current repository evidence includes a test script and three GitHub Actions workflows.
6. Existing security audit material still records critical/high findings. L1-01 does not authorize silently fixing those findings; they remain remediation inputs for L1-02/L1-06 and dedicated security tasks.

No material architecture decision should be inferred from this report. Proposed ADRs remain subject to the authority rules already defined in the repository.

## 2. Repository Structure

**CONFIRMED**

- Application root: `school-saas/`
- Application source: `school-saas/src/`
- Database migrations: `school-saas/supabase/migrations/`
- Tests: `school-saas/tests/`
- Governance: `school-saas/.ai/`
- CI workflows: `.github/workflows/`
- Root-level application source duplication was not observed in the current repository listing.
- Root-level competing `.ai` governance tree was not observed.

The nested `school-saas/.ai/` structure is therefore the current active governance location.

## 3. Governance Baseline

The repository contains:

- `.ai/00-GOVERNANCE/`
- `.ai/01-PROJECT/`
- `.ai/02-ARCHITECTURE/`
- `.ai/03-ENGINEERING/`
- `.ai/04-SECURITY/`
- `.ai/05-WORKFLOW/`
- `.ai/06-MODULES/`
- `.ai/07-RISK/`
- `.ai/08-CHANGE/`

The repository also has `.ai/AGENTS.md`, `.ai/PROJECT-CONTEXT.md`, and `.ai/SECURITY_AUDIT.md`.

`.ai/00-GOVERNANCE/REPOSITORY-TRUTH.md` explicitly defines evidence classifications and states that GitHub source and actual implementation outrank assumptions.

`.ai/00-GOVERNANCE/AUTHORITY-MODEL.md` establishes human final authority, ChatGPT supervisory authority, and Gemini/Antigravity implementation authority.

### Governance decision

**CONFIRMED:** Use `school-saas/.ai/` as the active governance source for current work.

**NOT AUTHORIZED:** Changing proposed ADR statuses or materially changing governance policy without human approval.

## 4. Technology and Dependency Baseline

Current `school-saas/package.json`:

- Next.js: `^16.4.0`
- React: `19.2.4`
- TypeScript: `^5`
- ESLint: `^9`
- eslint-config-next: `^16.4.0`
- Tailwind CSS: `^4`
- Supabase JS: `^2.108.2`
- Supabase SSR: `^0.12.0`
- pg: `^8.22.0`

### Conflict

`.ai/01-PROJECT/PROJECT-CONTEXT.md` still records Next.js `16.2.9`.

**Resolution:** The package manifest is the current implementation evidence; project context should be updated to reflect the current manifest.

### Lockfile finding

`school-saas/package-lock.json` **is present on current `main`** (blob SHA `917c5abd6af5418c7c7c4afa51fb6baa955dfa5a`, verified at `main` and commit `e86e618921a1690a2fc2e92b6c248b75e0f2eff2`). This resolves the file-presence/cache-path concern in the inspected remote history. It does not, by itself, prove clean-install reproducibility or that the current production build passes. See Section 17 for the remaining verification status.

## 5. Architecture Baseline

Current documented architecture describes:

- Next.js App Router
- Supabase Auth/PostgreSQL/RLS
- session refresh and tenant routing in middleware
- server-side authorization guards
- API routes independently responsible for authentication/authorization/tenant/validation
- server-only privileged Supabase client
- `src/lib/db` database helpers
- append-only Supabase migrations

The architecture document also explicitly recognizes that service-role access bypasses RLS and therefore requires trusted authorization at the operation boundary.

**Assessment:** The current architectural model is a modular monolith with server-centric authorization and PostgreSQL RLS. No architectural rewrite is required for L1-01.

## 6. Tenant Baseline

The current security and architecture documentation establish tenant isolation as a security invariant.

The Level 1 implementation plan identifies the initial model as:

**School = tenant**

This remains the appropriate Level 1 baseline.

Broader organization/district/campus hierarchy remains a separate architectural decision and should not be silently introduced during L1-01.

## 7. Authorization Baseline

The current canonical implementation is:

`school-saas/src/lib/auth/permissions-registry.ts`

The registry currently contains **46** entries in `CANONICAL_PERMISSIONS`.

This was directly counted from the current source.

The 46 include:

- admissions
- students
- attendance
- curriculum
- examinations
- finance
- staff
- platform
- notifications
- communications

and the dedicated platform lead permission.

### Documentation conflict

`.ai/02-ARCHITECTURE/DECISIONS.md` ADR-0003 and `.ai/04-SECURITY/RBAC-MODEL.md` still contain Phase-3A language referring to **33** canonical permissions.

**Resolution:** 46 is the current implementation count. The 33 references are stale historical/design text unless explicitly marked as historical.

The registry itself is authoritative for the current implementation.

No permission was added or removed by L1-01.

## 8. Database / Migration Baseline

Current migration inventory:

- **51** SQL migration files
- highest numeric prefix: **048**
- duplicate prefixes:
  - `018`: 2 files
  - `022`: 2 files
  - `024`: 2 files

Examples:

- `018_applicant_documents_and_rejection.sql`
- `018_applicant_source.sql`
- `022_applicant_acceptance_enhancements.sql`
- `022_stage_7_allocation_credentials.sql`
- `024_applicant_payment_details_enhancements.sql`
- `024_force_password_reset.sql`

These files must **not** be renamed or reordered as part of L1-01.

**Risk:** Future migration execution/order must be explicitly verified before additional schema work.

## 9. Testing and CI Baseline

Current repository evidence includes:

- `school-saas/package.json` test script covering authentication, authorization, API, privileged-access, credential-containment, RLS, and Server Action security suites.
- `.github/workflows/codeql.yml`
- `.github/workflows/dependency-review.yml`
- `.github/workflows/node.js.yml`

Therefore, documentation stating that there is no visible test suite/CI is stale.

Remote CI evidence was checked on 2026-10-21 for current `main` commit `5aa116a63a9d267e14afd602550581566d2774d9`. The CI workflow's primary job passed dependency installation, typecheck, security tests, production dependency audit, and production build. The separate `Lint baseline` job failed with 819 errors and 1,445 warnings (2,264 total reported problems); the log identifies `@typescript-eslint/no-explicit-any` as a major error source, with additional `prefer-const` errors and many unused-variable warnings. This is an existing broad lint-debt baseline, not a lockfile failure. Therefore, the primary validation job is green, but the complete CI workflow is not fully green; track and prioritize lint remediation separately before treating the overall CI gate as passed.

## 10. Security Baseline

The current `.ai/SECURITY_AUDIT.md` records unresolved critical/high findings including:

- privileged/public API authorization gaps
- admissions/CASS exposure
- exam administration exposure
- super-admin lead exposure
- unguarded privileged Server Actions
- arbitrary/fallback tenant resolution
- examination RLS policies requiring remediation
- communications authorization gaps
- tracked credential exposure requiring human-led incident response

These findings remain security blockers for production readiness.

L1-01 records them but does not silently remediate them.

## 11. Documentation Conflicts

| Conflict | Current evidence | Required action |
|---|---|---|
| Next.js version | package.json = 16.4.x | Update project context |
| Permission count | registry = 46 | Reconcile stale 33 references |
| Migration count | 51 files / highest prefix 048 | Update stale migration inventory |
| Duplicate migration prefixes | 018, 022, 024 | Record as technical debt; do not rename |
| CI/test status | test script + 3 workflows exist | Correct stale module-status statement |
| Lockfile | `school-saas/package-lock.json` exists; root dependency maps match `package.json` | Keep lockfile committed; validate via CI and avoid duplicate lockfile PR |
| ADR-0002 status | Proposed / human acceptance required | Do not self-approve |

## 12. Architecture Decision Status

| Decision | Status |
|---|---|
| School as initial Level-1 tenant | Approved planning baseline |
| Modular monolith | Current/target architecture baseline |
| PostgreSQL RLS as tenant boundary | Existing security architecture |
| Canonical permission registry | Implemented source of truth |
| Contextual functional assignments | Proposed architecture; verify ADR authority |
| Canonical .ai structure | Implemented current repository structure; ADR-0002 remains historical/proposed governance decision |
| Broader organization/district/campus hierarchy | OPEN / deferred |
| Material schema/RLS architecture changes | HUMAN APPROVAL REQUIRED |

## 13. L1-01 Readiness

| Requirement | Status | Blocking? |
|---|---|---|
| Canonical governance source identified | PASS | No |
| Application root identified | PASS | No |
| Dependency baseline identified | PASS for manifest/lockfile root-map consistency; CI primary job passed | No lockfile defect demonstrated; lint job remains a separate CI failure |
| School tenant model explicit | PASS | No |
| Authorization source identified | PASS | No |
| Permission count reconciled | PASS at implementation level; docs stale | No, documentation cleanup required |
| Migration inventory understood | PASS | No |
| Security findings identified | PASS | Yes for later security closure |
| Test/CI infrastructure identified | PASS | No |
| Documentation fully synchronized | FAIL | Yes before Level 1 Gate |
| Architecture decisions separated from proposals | PASS | No |

## 14. Required L1-01 Follow-up Actions

### L1-01-A — Documentation synchronization

**Completed on this branch:** project stack version and stale test/CI documentation were corrected; permission-count and migration governance documentation were reconciled.

### L1-01-B — Dependency reproducibility

**Reconciled and remotely verified on 2026-10-21:** the canonical lockfile exists on current `main` with blob SHA `917c5abd6af5418c7c7c4afa51fb6baa955dfa5a`. Its root dependency and devDependency maps match `package.json` exactly (18 dependencies, 11 devDependencies, no root-map mismatches); Next.js and `eslint-config-next` are locked to 16.4.0. The current-main CI run associated with commit `5aa116a63a9d267e14afd602550581566d2774d9` passed dependency installation, typecheck, security tests, production dependency audit, and production build. The separate `Lint baseline` job failed with 819 errors and 1,445 warnings (2,264 total problems), primarily `@typescript-eslint/no-explicit-any`, plus `prefer-const` errors and unused-variable warnings. This is broad existing lint debt, not evidence of a lockfile defect. Thus, the lockfile and primary validation job are verified, but the full CI workflow is not entirely green. Do not create a duplicate lockfile-only PR; track lint remediation separately. Issue #27 was closed on 2026-10-21 after the primary CI job and production build passed and governance reconciliation merged; lint follow-up is tracked in Issue #30.

### L1-01-C — Permission documentation reconciliation

**Completed on this branch:** the RBAC document now explicitly marks the 33-permission matrix as a historical Phase-3A snapshot and identifies the live registry's 46 permissions as current truth.

### L1-01-D — Migration governance

**Completed on this branch:** documented a no-rewrite migration governance rule in `.ai/05-WORKFLOW/L1-01-MIGRATION-GOVERNANCE.md`.

### L1-01-E — Security remediation continuation

Carry unresolved security findings into the authorized Level 1 security tasks. Do not close them based on static documentation.

## 15. L1-01 Verdict

**READY WITH CONDITIONS**

The repository structure and architectural baseline are sufficiently understood to proceed with controlled Level 1 work.

However, L1-01 should not be considered fully closed until:

1. remaining documentation drift is reconciled, including stale project-stack and historical RBAC references;
2. the existing npm lockfile and primary CI job remain verified; lint failure is tracked separately in Issue #30 and is not represented as passing;
3. permission documentation consistently reflects the current 46-entry registry;
4. migration-order technical debt remains explicitly recorded without renaming/reordering migrations;
5. unresolved critical/high security findings remain linked to concrete remediation tasks;
6. TASK-0007 Phase 3D-2 post-merge verification in Issue #31 is completed before Cohort 3D-3 is authorized.

No product feature implementation is authorized by this baseline report.

## 16. Evidence Principle

This report distinguishes confirmed repository evidence from assumptions and historical documentation.

The next implementation task should begin only after these baseline conditions are acknowledged and the task-level authorization is recorded according to the repository governance protocol.


## 17. Supervisory Reconciliation Addendum — Issue #27 (updated 2026-10-21)

**Repository:** `bock12/school-saas`  
**Issue:** [#27 — Restore reproducible npm lockfile and verify CI gates](https://github.com/bock12/school-saas/issues/27)  
**PR #26:** [Governance and architecture baseline](https://github.com/bock12/school-saas/pull/26) — merged.

### Confirmed remote state

- `school-saas/package-lock.json` exists on `main`.
- GitHub returned blob SHA `917c5abd6af5418c7c7c4afa51fb6baa955dfa5a` for the lockfile at `main`, at `bc4ab459bfcdfb9c615df97ac237e413265ded22`, and at PR #26 merge commit `e86e618921a1690a2fc2e92b6c248b75e0f2eff2`.
- The workflow `.github/workflows/node.js.yml` points npm caching at `school-saas/package-lock.json` and executes `npm ci`, typecheck, security tests, production dependency audit, and production build.
- The proposed remote branch `chore/issue-27-package-lock` was not found during branch search. No duplicate lockfile PR was created.

### Updated remote CI evidence and remaining gate (2026-10-21)

The current `main` HEAD inspected is `5aa116a63a9d267e14afd602550581566d2774d9`. CI run #51 for that commit completed the primary job successfully: dependency installation, typecheck, security tests, production dependency audit, and production build all passed. The separate `Lint baseline` job failed at the lint step: the job log reports 819 errors and 1,445 warnings (2,264 total), with `@typescript-eslint/no-explicit-any` a dominant error, additional `prefer-const` errors, and numerous unused-variable warnings. This establishes the immediate lint failure class; it does not establish that all findings can safely be fixed in one pass. CodeQL scheduled run #52 also completed successfully on the same main commit. These are remote GitHub Actions results, not locally reproduced test runs.

The earlier agent-reported local build failure and proposed duplicate-React/container explanation remain historical and are not established as the root cause of current status. The remote production build passed in the primary CI job. The remaining CI failure is the lint baseline job and should be tracked separately rather than hidden or conflated with the lockfile concern.

**Issue #27 status: CLOSED — COMPLETED (2026-10-21).** PR #29 merged the governance synchronization. CI run #54 on merge commit `c872846f9989114e34aa774c016b73178f5dc80d` passed dependency installation, typecheck, security tests, production dependency audit, and production build. The separate lint job failed and remains explicitly non-blocking; its controlled remediation is tracked in [Issue #30](https://github.com/bock12/school-saas/issues/30). This issue closure does not close L1-01, approve the remaining critical/high security findings, or authorize TASK-0007 Cohort 3D-3.


## 18. Supervisory Follow-up — Current Gate Status (2026-10-21)

- Governance reconciliation: PR #29 merged; this report and the canonical task queue are being synchronized to reflect the completed Issue #27.
- CI: primary validation passed on merge commit `c872846f9989114e34aa774c016b73178f5dc80d`; the lint baseline job failed and is tracked separately in Issue #30.
- TASK-0007 Phase 3D-2: post-merge verification remains OPEN under Issue #31. Static review flagged permission-semantic confirmation for academic-calendar mutations, tenant-scoped related-record access in offerings, cross-tenant resource integrity, and limitations of source-pattern tests. These findings require verification/remediation; they are not asserted to be runtime-exploitable without further evidence.
- L1-01 remains OPEN. No L1-02 authorization is granted by this addendum.


## 19. Supervisory Reconciliation Addendum — Current Main (2026-12-19)

**Verified main HEAD:** `3cae9bc308bcccfbc935de6d3ef165cd6e7c7088`.

This addendum supersedes any earlier current-state statements in this report that conflict with evidence below. Earlier dated findings are retained as historical snapshots.

### Authorization and permission evidence

- The current TypeScript `CANONICAL_PERMISSIONS` registry contains 47 entries. The additional current permission is `exams.categories.manage`. The 46-entry count in earlier sections was accurate for its earlier inspection date but is stale for current main. The registry, role-grant matrix, SQL permission seeds, tests, task queue, control state and ADR/documentation must be reconciled together. Do not remove a valid permission solely to satisfy stale counts.
- `createCalendarEvent`, `updateCalendarEvent` and `deleteCalendarEvent` on current main still require `curriculum.version.create`. The proposed dedicated `calendar.events.manage` permission and migration exist on the unmerged PR #34 branch only.
- The student admin Server Action wrapper delegates `getStudents` and `getStudentById` to `src/lib/actions/students.ts`. Those functions resolve a caller-supplied tenant slug and perform privileged PostgreSQL/admin-client reads without `requireServerActionAuthorization`. Queries filter by the resolved tenant ID, but the tenant selection is caller-controlled. This is a **POTENTIAL HIGH** exposure requiring behavioral verification; no exploit has been reproduced and no runtime exploit is asserted. Required tests must cover unauthenticated, insufficient-permission, forged-tenant and cross-tenant denial and prove no privileged read occurs on denied paths.
- The Phase 3D-2 source-pattern test currently expects the authorization guard directly in the student wrapper even though the wrapper delegates. This assertion should inspect delegated mutation implementations and separately verify the read actions. It must not be weakened into an assumption that wrapper delegation itself provides authorization.

### CI and PR evidence

- CI run #91 (`50499520138`) on this main commit completed with failure: typecheck passed; security tests failed; production dependency audit and production build were skipped; the separate lint-baseline job failed. CodeQL run #100 passed. The overall CI gate is not green.
- Issues #31 and #33 remain open. PR #34 remains a draft and compares as 12 commits ahead / 32 behind main, with merge base `3005e8932d958ee6b4efe2de39038e200bd28e9a`. It must be rebased/reworked and fully re-reviewed; do not merge it as-is.

### Governance-tree discrepancy

Both `.ai/` and `school-saas/.ai/` exist on current main. Their README files have the same blob SHA, but their `05-WORKFLOW/TASK-QUEUE.md` files differ. The baseline report's earlier statement that the root `.ai/` tree is absent is therefore contradicted by current repository evidence. The nested tree is the working canonical source identified by its governance README and task structure, but no files are to be deleted or moved without owner disposition. Issue [#35](https://github.com/bock12/school-saas/issues/35) tracks a complete inventory and safe reconciliation plan.

### Current gate decision

L1-01 remains OPEN. TASK-0007 Cohort 3D-2 post-merge verification remains BLOCKED pending Issue #31/#33 remediation, behavioral tests, successful required CI checks, and explicit supervisory clearance. Cohort 3D-3 and GRAD-001 implementation remain blocked. No application code, migration, live Supabase operation, merge, or deployment was performed as part of this documentation review.
