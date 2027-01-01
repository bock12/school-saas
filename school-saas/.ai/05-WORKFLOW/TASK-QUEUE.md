# Canonical Task Queue

All implementation follows `.ai/AGENTS.md`. Every task requires owner, supervisor, objective, scope, acceptance criteria, security classification, dependencies and linked report/review/ADR/risk records.

## TASK-0001 — Security boundary inventory and verification
**Status:** IMPLEMENTED · **Priority:** Critical · **Owner:** ChatGPT / architecture supervision · **Implementation:** Gemini/Antigravity after human approval

Read-only inventory completed for privileged Supabase/PostgreSQL/auth-user access, protected APIs, server actions, tenant resolution, RLS, RBAC and test gaps. No implementation change was made. See `.ai/04-SECURITY/SECURITY-ARCHITECTURE.md` and the preserved historical audit record.

## TASK-0002 — Credential exposure incident containment
**Status:** IN_REVIEW · **Priority:** Critical · **Owner:** ChatGPT Supervision · **Target:** Gemini/Antigravity

Eliminate credential and secret exposure across the repository: purge ad-hoc migration scripts and committed scratch directories, enforce strict remote database TLS verification, sanitize utility scripts to source from environment without logging plaintext credentials, enforce server-only isolation for administrative clients, eliminate dangerous raw SQL auth.users password overwrites, and establish a comprehensive automated security regression suite (SEC-01 through SEC-14). Specification: `.ai/05-WORKFLOW/TASK-0002.md`. Report: `.ai/05-WORKFLOW/IMPLEMENTATION-REPORT.md`. Review: `REVIEW-TASK-0002`. Response: `.ai/05-WORKFLOW/messages/MSG-0010.md`.

## TASK-0003 — Privileged API & Tenant Isolation Security Investigation
**Status:** IMPLEMENTED · **Priority:** Critical · **Owner:** ChatGPT supervision · **Target:** Gemini/Antigravity

Read-only security architecture investigation and remediation-planning task covering unauthenticated privileged APIs, service-role client usage, tenant resolution, and tenant isolation boundaries. Investigation accepted as complete; implementation remediation is tracked separately. Specification: `.ai/05-WORKFLOW/TASK-0003.md`. Authorization: `.ai/05-WORKFLOW/messages/MSG-0005.md`. Implementation Response: `.ai/05-WORKFLOW/messages/MSG-0006.md`. Report: `.ai/05-WORKFLOW/IMPLEMENTATION-REPORT.md`. Review: `REVIEW-TASK-0003`.

## TASK-0004 — Unified API Route Authorization Guard
**Status:** COMPLETED (Merged to main) · **Priority:** Critical · **Owner:** ChatGPT / Architecture & Security Supervision · **Target:** Gemini/Antigravity

Create the centralized request-safe `authorizeApiRequest` boundary for Next.js Route Handlers. Authentication, trusted tenant resolution, explicit role/permission checks, standardized JSON 401/403 responses, and strict separation from privileged-client creation must be established before TASK-0005 secures vulnerable route families. Specification: `.ai/05-WORKFLOW/TASK-0004.md`. Authorization: `.ai/05-WORKFLOW/messages/MSG-0007.md`. Implementation Response: `.ai/05-WORKFLOW/messages/MSG-0008.md`. Report: `.ai/05-WORKFLOW/IMPLEMENTATION-REPORT.md`. Review: `REVIEW-TASK-0004`.

## TASK-0005 — Privileged API Containment
**Status:** IN_REVIEW · **Priority:** Critical · **Owner:** ChatGPT / Architecture & Security Supervision · **Target:** Gemini/Antigravity

Harden high-risk privileged API routes identified during TASK-0003 (/api/admissions, /api/cass-export, /api/exam-office/dashboard) by applying the unified authorizeApiRequest() security boundary. Eliminate module-level admin clients, enforce method-specific role authorization, prevent IDOR/BOLA, and ensure strict tenant containment. Regression-check TASK-0004 routes. Specification: `.ai/05-WORKFLOW/TASK-0005.md`. Report: `.ai/05-WORKFLOW/IMPLEMENTATION-REPORT.md`. Review: `REVIEW-TASK-0005`. Response: `.ai/05-WORKFLOW/messages/MSG-0009.md`.

## TASK-0006 — Authorization regression test foundation & RLS Verification
**Status:** COMPLETED (Merged to main via PR #16) · **Priority:** High · **Owner:** ChatGPT Supervision · **Target:** Gemini/Antigravity

Implement and verify database-level Row Level Security (RLS) policies, cross-tenant isolation, RBAC boundaries, and recipient ownership. See prior governance record and implementation report.

## TASK-0007 — Canonical RBAC & Permission Architecture
**Status:** ACTIVE — Phase 3D post-merge verification · **Priority:** High · **Owner:** ChatGPT / Architecture Supervision · **Implementation:** Gemini/Antigravity

The canonical permission catalog contained 46 permissions at the earlier Phase 3D baseline; current-main verification on 2026-12-19 finds 47 entries. See the current-main supervisory addendum at the end of this queue. Phase 3D follows the approved sequential charter in `.ai/05-WORKFLOW/TASK-0007-PHASE-3D-DISCOVERY.md`.

### Phase 3D Cohort 3D-2 — Server Actions Security & Authorization Boundary
**Status:** IMPLEMENTATION MERGED — POST-MERGE VERIFICATION PENDING · **Priority:** Critical  
**Specification:** `.ai/05-WORKFLOW/TASK-0007-PHASE-3D-COHORT-2.md`  
**Authorization:** `.ai/05-WORKFLOW/messages/MSG-0023.md`  
**Implementation branch:** `ai-eos/task-0007-phase-3d-cohort-2-server-actions`  
**Merged PR:** #22  
**Merge commit:** `41a6071d024a4018e34c745177e4269ea3919999`

Objective: establish a unified request-safe Server Action authorization boundary; secure core student, teacher, parent, class and bursary mutations; eliminate arbitrary tenant fallback in academic calendar; and secure subjects/curriculum/offerings against unauthenticated direct privileged database access.

**Frontend authorization is deferred to Phase 3D Cohort 3D-4.**

### TASK-0007 next execution gate
Post-merge verification of Cohort 3D-2 is tracked in [Issue #31](https://github.com/bock12/school-saas/issues/31). Initial static review requires confirmation of the academic-calendar permission mapping, tenant-scoped related-record reads, resource ownership, and stronger behavioral regression tests. These are review concerns, not yet runtime-confirmed exploits. Do not begin Cohort 3D-3 until Issue #31 acceptance criteria are satisfied and the supervisory gate is explicitly cleared.

## TASK-TEST-001 — AI-EOS Collaboration Protocol Validation
**Status:** IMPLEMENTED (Review Corrections Applied · Awaiting Second Review) · **Priority:** P1 · **Owner:** ChatGPT / Project Supervisor · **Target:** Gemini/Antigravity

Controlled process test. No merge is authorized until its separate supervisory review is completed.


## ROADMAP-0001 — Four-Level Implementation Roadmap
**Status:** PLANNING · **Priority:** High · **Owner:** Human Project Owner · **Supervisor:** ChatGPT Engineering Authority

Formal implementation roadmap: Level 1 Platform Foundation → Level 2 Core School ERP → Level 3 Advanced ERP → Level 4 SaaS Expansion.

**Dependency:** Level 1 establishes authentication, tenant isolation, centralized authorization, RLS, audit and platform primitives before Level 2 becomes the primary delivery focus. Level 3 depends on Level 2. Level 4 is demand-driven and depends on Levels 1–3 stability.

**Execution rule:** Do not generate hundreds of implementation tickets upfront. Decompose progressively as Level → Epic → Feature → Vertical Slice → Implementation Task → Tests → Review.

**Acceptance criteria:** `school-saas/.ai/05-WORKFLOW/ROADMAP.md` defines all four levels, scope and exit gates; security, QA, database governance and documentation are cross-level requirements; material architecture decisions remain subject to ADR and human approval.

**Governance note:** This record authorizes planning structure only. It does not authorize implementation of all roadmap items.


## L1-01 — Governance & Architecture Baseline
**Status:** IN PROGRESS — LOCKFILE / PRIMARY CI VERIFIED; LINT DEBT, DOCUMENTATION DRIFT, AND SECURITY GATES OPEN · **Priority:** High · **Owner:** ChatGPT / Engineering Authority · **Implementation:** Governance/documentation only

Objective: establish a verified repository, governance, architecture, dependency, authorization, migration and security baseline before Level 1 feature/security implementation proceeds.

**Baseline report:** `.ai/05-WORKFLOW/L1-01-GOVERNANCE-BASELINE-REPORT.md`

**Current conditions (verified 2026-10-21):** the canonical `school-saas/package-lock.json` exists on current `main` (blob SHA `917c5abd6af5418c7c7c4afa51fb6baa955dfa5a`). The manifest and lockfile root dependency maps match exactly (18 dependencies, 11 devDependencies). CI run #51 on current-main commit `5aa116a63a9d267e14afd602550581566d2774d9` passed dependency installation, typecheck, security tests, production dependency audit, and production build; the separate `Lint baseline` job failed with 819 errors and 1,445 warnings (2,264 total), including widespread `@typescript-eslint/no-explicit-any` errors, some `prefer-const` errors, and unused-variable warnings. CodeQL run #52 passed on the same commit. The canonical permission registry contains 46 permissions while some Phase-3A documentation remains historical; migration prefixes 018, 022 and 024 are duplicated.

**Security note:** existing critical/high security findings remain open and are not closed by L1-01.

**Completed:** 46-permission reconciliation; migration-governance documentation; manifest/lockfile root-map verification; PR #29 governance reconciliation merged; Issue #27 closed after primary CI (including production build) passed; CodeQL passed on the prior verified main commit; lint failure triaged and tracked in Issue #30. The merge commit's primary CI passed typecheck, security tests, production dependency audit, and production build; its separate lint job failed as expected under the current non-blocking baseline. **Open conditions:** reconcile remaining baseline documentation drift; remediate critical/high security findings; complete TASK-0007 Phase 3D-2 post-merge review tracked in Issue #31; retain all security findings as open. Do not close L1-01 or proceed to L1-02 until the baseline's remaining acceptance criteria are reviewed and closure is explicitly authorized.


## Supervisory Addendum — Current-main Review (2026-12-19)

**Verified main HEAD:** `3cae9bc308bcccfbc935de6d3ef165cd6e7c7088`.

### TASK-0007 / Issues #31 and #33 — Authorization gate

- Issue [#31](https://github.com/bock12/school-saas/issues/31) remains OPEN; Issue [#33](https://github.com/bock12/school-saas/issues/33) remains OPEN; PR [#34](https://github.com/bock12/school-saas/pull/34) remains draft.
- The TypeScript canonical registry contains 47 permissions, including `exams.categories.manage`. Earlier 46-permission counts in this queue, control state, baseline report and Issue #33 are historical and must not override current code. Reconcile related tests, SQL seed/catalog, ADRs and documentation; do not remove the valid permission just to restore an obsolete count.
- Current-main calendar create/update/delete actions still authorize with `curriculum.version.create`. The `calendar.events.manage` permission and migration are proposed only in PR #34, not merged to main.
- Student `getStudents` and `getStudentById` Server Actions are exported through the tenant admin action wrapper and currently call privileged reads without the canonical authorization guard. They resolve caller-supplied tenant slug and apply the resolved tenant filter. Classify as **POTENTIAL HIGH** pending behavioral verification, not a confirmed exploit. Add authorization and negative tests for unauthenticated, insufficient-permission, forged-tenant and cross-tenant requests, including proof that denied paths do not reach privileged reads.
- The Phase 3D-2 test expects the guard directly in the student wrapper despite its delegation to `src/lib/actions/students.ts`; correct the test to inspect delegated mutations and separately verify the read actions. Preserve the security intent.
- PR #34 is 12 commits ahead and 32 behind current main, diverged from merge base `3005e8932d958ee6b4efe2de39038e200bd28e9a`. Rebase/rework and re-review; do not merge as-is.
- CI run #91 (`50499520138`) on current main: typecheck passed; security tests failed; dependency audit and production build skipped; lint baseline failed separately. CodeQL run #100 passed. Overall CI is not green.

### L1-01 / governance structure

- L1-01 remains OPEN. The current-main baseline report is stale and requires a new addendum; it must not be treated as a current CI or permission-count snapshot.
- Both `.ai/` and `school-saas/.ai/` exist. Their README files match, but their task queues differ. The nested tree remains the working canonical location per its own README and governance instructions; root-tree deletion or migration is not authorized. Issue [#35](https://github.com/bock12/school-saas/issues/35) tracks inventory and owner disposition.
- No Cohort 3D-3 or GRAD-001 implementation is authorized until Issue #31 acceptance criteria pass, CI/security gates are satisfied, and the supervisory gate is explicitly cleared.


## Supervisory Addendum — TASK-0007 Phase 3D-2 Remediation Status (2026-12-21)

**Verified main HEAD:** `5b62666be0b219d7c0822221da38b394cf5de311` (PR #42 merge commit).

- PR [#42](https://github.com/bock12/school-saas/pull/42) merged to `main` on 2026-12-21. It added the dedicated `calendar.events.manage` permission and migration 060, removed privileged calendar read fallback/implicit seeding, and added authorization/tenant scoping/related-record checks across subject offering actions.
- The merge was an explicit owner-authorized exception while behavioral authorization verification remained incomplete. This does **not** close Issue [#31](https://github.com/bock12/school-saas/issues/31) or clear the cohort gate.
- Issue #31 remains OPEN. Draft PR [#43](https://github.com/bock12/school-saas/pull/43) tracks the next verification slice: injectable server-only authorization core, behavioral authorization cases, direct tests of the shared tenant-owned related-record validator, and strengthened calendar mutation contract checks.
- PR #43 final observed head at this addendum: `ca3331732ecf93a8e374542f42bb5dbe29f029d9`. Dependency Review passed; CI and CodeQL are still running. Do not report typecheck/tests/build/CodeQL as passed for this head until the final workflow results are recorded.
- Static review of migration `040_academic_calendar_events.sql` confirms tenant-scoped SELECT RLS and an admin-role management policy. This is code/schema evidence, not runtime two-tenant RLS verification.
- No live database migration or direct live database test was executed during this remediation.
- **Gate:** Cohort 3D-3 and GRAD-001 remain BLOCKED until Issue #31's complete behavioral and database verification, reports, and supervisory approval are complete.


## Supervisory Addendum — TASK-0007 Phase 3D-2 Verification (2026-12-22)

**Current main HEAD reviewed:** `a918d1c05e395a6140b48544287143896cdfc6f7` (canonical permission registry contains 70 permissions).  
**PR #43 head:** `ab5605f58d649787c676c772f2a76afc32b54f7e`; draft and unmerged; one commit behind main. PR validation uses GitHub's synthetic merge ref against current main.

- Calendar create/update now validate optional academic-year and term references against the authorization-resolved tenant in both PostgreSQL and authenticated Supabase paths. When both IDs are supplied, the term must belong to the selected academic year.
- Added focused calendar-reference validator tests and wired them into `npm test`; added source-contract assertions for both adapters.
- CI run #165 / `50940860924`: primary job passed typecheck, security tests, production dependency audit, and production build. CodeQL and Dependency Review passed. Vercel check passed.
- The separate lint-baseline job failed with the established repository-wide baseline: 911 errors and 1,429 warnings. This matches the previously observed baseline and is not treated as a passing lint result.
- PR #43 and Issue #31 were updated with this evidence and the remaining work.

**Still open:** action-entry-point behavioral proof for every exported calendar/offering action; disposable PostgreSQL 17 tenant-isolation/RLS integration tests; safe review and possible addition of composite tenant foreign keys for calendar academic-year/term references; full merged-diff review against Phase 3D-2 acceptance criteria. The helper tests and static source contracts are not substitutes for those runtime proofs.

**Gate:** Issue #31 remains OPEN. Cohort 3D-3 and GRAD-001 remain BLOCKED. PR #43 is not authorized to merge yet. No live database access, migration, or test was performed.


## Supervisory Addendum — TASK-0007 Issue #31 continuation (2026-12-22)

**Current main HEAD:** `7bd5a239d22e76ca05f641200e108d5dfdbcd58a`.  
**PR #43 branch head at addendum:** `8e9dbdbe1c76642e73cd7f415e8e6ab21a633fcc` (draft; synchronized with main; compare reports 0 commits behind).  
**Merge synchronization:** merge commit `54e4caabf3dd6e20b3e44b7f51b78968db676159` preserves current-main changes and the PR work. PR currently reports mergeable; checks are pending.

### Reconciliation completed
- Current main already contains `061_discipline_module.sql`. The PR's discipline permission-catalog migration was therefore renumbered to `062_discipline_permissions_catalog.sql`; the calendar tenant-integrity migration was renumbered to `063_academic_calendar_tenant_integrity.sql`. The calendar PostgreSQL integration test now applies migration 063. No duplicate migration sequence remains in the PR diff.
- Reconciled the branch package test command with current-main theme and discipline tests while retaining all TASK-0007 security tests.
- Restored the PR branch lockfile to PapaParse 5.7.1, matching `package.json` and the dependency remediation already merged in PR #42. Current main's lockfile had regressed to 5.7.0; the PR now carries the 5.7.1 lockfile correction.

### Additional authorization and database verification
- All 13 exported offering actions now route their protected operation through `executeAuthorizedServerAction`; the calendar create/update/delete actions use the same boundary. Source-contract tests require the wrapper to precede privileged PostgreSQL access for each in-scope action.
- Existing dependency-injected authorization behavior tests verify unauthenticated, inactive, insufficient-permission, missing-tenant, forged-tenant, foreign-resource, and missing-resource denials do not invoke protected work. This is shared-boundary behavior plus action source-contract coverage; it is not represented as a direct invocation test of every exported action.
- Added `calendar-rls-tenant-isolation.test.ts`, which applies the actual calendar RLS migration 040 and tenant-integrity migration 063 to a disposable PostgreSQL 17 database. It verifies tenant-scoped reads, same-tenant admin writes, foreign-tenant insert denial, cross-tenant update/delete isolation, teacher write denial, and tenant B isolation. Both calendar PostgreSQL tests require `TASK_0007_TEST_DATABASE_URL` to point to localhost/loopback; they do not fall back to `DATABASE_URL` or `.env.local`.
- The existing calendar integrity test continues to verify migration rejection of pre-existing cross-tenant/mismatched references and the new composite foreign-key behavior.

### Latest validation status
- Earlier head `63d919c72f0b950243129f8ee9e3f1ff442c70e7`: CI primary job passed typecheck, security tests, production dependency audit and production build; CodeQL and Dependency Review passed. Separate lint baseline failed on the existing repository-wide lint backlog.
- Newer changes (migration renumbering, branch sync, offering execution boundary, and PostgreSQL 17 RLS test) require fresh validation. Latest observed CI run: `50947241294` pending/in progress; CodeQL `50947241324` queued; Dependency Review `50947241299` queued.
- No live database access, migration, or test was performed.

**Decision:** Issue #31 remains OPEN pending fresh CI, final review of the merged diff, and confirmation that action-boundary evidence is sufficient for the acceptance criteria. Cohort 3D-3 and GRAD-001 remain BLOCKED. PR #43 remains draft and must not be merged until the gate is explicitly cleared.


## Final verification update — 2026-12-22

**PR #43 head:** `75b8238d27618ce1be6fa0868772110d3a50f835` (draft, mergeable, 0 commits behind current main).  
**Current main:** `7bd5a239d22e76ca05f641200e108d5dfdbcd58a`.  
**Merge synchronization commit:** `54e4caabf3dd6e20b3e44b7f51b78968db676159`.

### Latest validation evidence
- CI run `50948458409`: primary job PASS — TypeScript typecheck, full security test suite, PostgreSQL 17 integration tests, production dependency audit, and production build.
- CodeQL run `50948458296`: PASS.
- Dependency Review run `50948458330`: PASS.
- Separate lint-baseline job: FAIL — 914 errors and 1,418 warnings across 2,332 problems. This is recorded as existing repository-wide lint debt; no lint rules were disabled or suppressed.
- The PostgreSQL 17 RLS test applies the actual calendar RLS migration 040 and migration 063, with test helper functions matching production `get_user_tenant_id()` and `is_super_admin()` semantics. It proves tenant-scoped reads, same-tenant school-admin writes, foreign-tenant insert denial, cross-tenant update/delete isolation, teacher write denial, and tenant B isolation.
- The migration-integrity test verifies cross-tenant and mismatched year/term references are rejected, and that the composite foreign keys preserve the intended delete behavior.
- Database tests use only `TASK_0007_TEST_DATABASE_URL`, require localhost/loopback, and never fall back to `DATABASE_URL` or `.env.local`.

### Final review findings
- Calendar mutations use dedicated canonical `calendar.events.manage`, seeded by migration 060; calendar reads use the authenticated session client and existing tenant RLS.
- All 13 exported subject-offering actions and all three calendar mutation actions use the shared `executeAuthorizedServerAction` boundary. Per-action source-contract tests require authorization before privileged PostgreSQL access. Dependency-injected behavior tests prove denied authorization does not invoke protected work, including the dedicated calendar permission. These tests exercise the shared production boundary and per-action structural contract; they do not claim direct invocation of every exported action.
- Related offering IDs are checked against the trusted tenant through the closed-table, parameterized `assertTenantOwnedRecords` helper. Academic-year/term pairing and curriculum-version subject/year consistency are separately validated. Reads, joins, update/delete prechecks, and writes retain tenant predicates.
- Migration sequence reconciled with current main: `061_discipline_module.sql`, `062_discipline_permissions_catalog.sql`, `063_academic_calendar_tenant_integrity.sql`.
- Current canonical TypeScript permission registry has 70 permissions. The task charter's 46-permission count and the older control-state count of 47 are historical baselines; this verification branch adds no new TypeScript permission keys. The discipline permission seed migration aligns database catalog entries already present in current main.
- PR branch lockfile resolves PapaParse 5.7.1, matching the manifest and the security remediation merged in PR #42.

### Gate decision and remaining process
- **Cohort 3D-3: NOT APPROVED yet.** Implementation and verification evidence are ready for owner review, but PR #43 has not been merged and Issue #31 remains open. The task gate will be cleared only after owner approval to merge, merge verification, and issue closure.
- GRAD-001 remains blocked pending TASK-0007 and L1-01 gate completion.
- No live database was accessed, migrated, or tested.


## Post-merge closure — TASK-0007 Phase 3D-2 / Issue #31 (2026-12-22)

**PR #43:** merged into `main`.  
**Merge commit:** `91a00013b73457e8f39bcde0c7b747bdbe62649c`.  
**Post-merge CI:** run `51036702324` completed. Primary job PASS: dependency installation, TypeScript typecheck, security tests, production dependency audit, and production build.  
**CodeQL:** run `51036702399`, PASS.  
**Lint baseline:** FAIL, separate job; this is the existing repository-wide lint backlog and remains tracked independently.

### PapaParse npm ci diagnostic
The checked-in nested app manifest `school-saas/package.json` declares `papaparse: ^5.7.1`; `school-saas/package-lock.json` resolves `papaparse` to `5.7.1`. The post-merge CI install step passed. The supplied EUSAGE log describes a different dependency state (manifest requirement 5.7.2, lock resolution 5.7.0) and is not reproducible from the inspected `main` files. No speculative dependency or lockfile change was made. If the error persists locally, verify the working directory and ensure both files are from the same current-main commit before regenerating the lockfile.

### Closure and gate decision
- Issue #31 acceptance criteria are satisfied by the merged authorization boundary, per-action source-contract coverage, shared-boundary behavioral tests, tenant ownership validation, PostgreSQL 17 calendar RLS/integrity tests, and passing post-merge primary CI/security checks.
- Residual limitations are explicit: every exported Server Action is not directly invoked in an end-to-end test; the shared production authorization boundary is behavior-tested and each in-scope export is contract-checked. Calendar/offerings verification does not constitute full RLS integration coverage for every unrelated module. Repository lint debt remains.
- **TASK-0007 Phase 3D-2: COMPLETED / MERGED / POST-MERGE VERIFIED.** Issue #31 may be closed.
- **Cohort 3D-3 gate: APPROVED to proceed**, with the above test-scope and lint limitations retained as known risks; this approval does not waive the security requirements for Cohort 3D-3.
- **GRAD-001 remains BLOCKED pending L1-01 governance/architecture baseline clearance.**
- No live database migration, live database test, or deployment was performed.


## TASK-0008 — Public Tenant Registration Entitlement Enforcement
**Status:** COMPLETED / MERGED / POST-MERGE CI PENDING · **Priority:** HIGH · **Owner:** Engineering implementation team · **Supervisor:** ChatGPT Engineering & Security Authority  
**Specification:** `.ai/05-WORKFLOW/TASK-0008.md`  
**Implementation report:** `.ai/05-WORKFLOW/TASK-0008-REPORT.md`  
**Authorization:** `.ai/05-WORKFLOW/messages/MSG-0025.md`  
**GitHub Issue:** [#49](https://github.com/bock12/school-saas/issues/49)  
**Implementation branch:** `fix/public-registration-entitlement-enforcement`

Prevent public self-service registration from granting paid entitlements from client-supplied plan values. Only the documented Starter trial path is permitted until verified payment-provider or separately authorized administrative entitlement evidence exists. Reject paid/unknown plans before tenant/Auth provisioning; align the registration UI and add regression tests. No live database changes or invented payment integration.

**Explicitly deferred follow-ups:** email ownership verification (the route currently marks email confirmed), public abuse controls/rate limiting, and compensating cleanup for Auth users orphaned by PostgreSQL rollback. These remain HIGH-priority and are not closed by TASK-0008.


### TASK-0008 merge closeout — 2026-12-29

- PR [#50](https://github.com/bock12/school-saas/pull/50) merged by squash into `main` at `8ca03cbb75980fa3a1230f088b7c91d5a3c77ad5`.
- The merged implementation permits only the Starter trial in public self-service registration; paid and malformed plan values are rejected before provisioning side effects, and the UI no longer implies paid activation or a 30-day trial.
- PR-head primary CI passed typecheck, 420 tests, production dependency audit and production build. CodeQL, Dependency Review and Vercel preview passed. Repository-wide lint baseline failed (559 errors / 1,104 warnings) and remains tracked as existing debt.
- Main now points to the merge commit. Post-merge push workflows were observed queued at closeout time; do not claim post-merge CI completion until those runs finish.
- Deferred HIGH risks remain: email ownership verification (`email_confirm: true`), public registration abuse controls/rate limiting, and compensating cleanup for Auth users orphaned by PostgreSQL rollback.
- No live Supabase database access, migration, or production deployment was performed.


## TASK-0009 — Mandatory PostgreSQL RLS Boundary Verification in CI
**Status:** COMPLETED / MERGED / POST-MERGE VERIFIED · **Priority:** HIGH · **Security classification:** HIGH · **Owner:** Gemini/Antigravity · **Supervisor:** ChatGPT Engineering & Security Authority  
**Specification:** `.ai/05-WORKFLOW/TASK-0009.md`  
**Authorization:** `.ai/05-WORKFLOW/messages/MSG-0026.md`  
**GitHub Issue:** [#52](https://github.com/bock12/school-saas/issues/52)  

PR #54 merged to main at `d82e5655d1e2fb260324f32f4d1f91dce5b77941`. PR-head primary CI, CodeQL and Dependency Review passed; PostgreSQL 17 bootstrap, full migrations, typecheck, security tests, production audit and build passed. Separate lint baseline remains failing on existing repository-wide debt. Post-merge CodeQL run #333 was still in progress at last verification; confirm it before closing TASK-0009. No live Supabase operation was performed.\n\nOriginal objective: align the broad TASK-0006 RLS test harness with the disposable CI database variable and make CI fail closed. PR #54 merged at `d82e5655d1e2fb260324f32f4d1f91dce5b77941`. PR-head CI #320 (run `53008045243`), CodeQL #331 (`53008045229`) and Dependency Review #189 (`53008045247`) passed. Post-merge push CI (`53010244736`) and CodeQL #333 (`53010244351`) also passed. PostgreSQL work used disposable CI PostgreSQL 17 only; no live Supabase was modified. The separate non-blocking lint baseline remains failing on existing repo-wide debt.\n\nOriginal issue: The broad TASK-0006 RLS test previously read `DATABASE_URL` and silently selects `test.skip` when it is absent. CI provisions PostgreSQL 17 and sets only `TASK_0007_TEST_DATABASE_URL`. Align the harness and workflow so this suite runs against the disposable local PostgreSQL service and cannot silently skip in CI. Reproduce required schema/migrations safely; enforce loopback-only CI connectivity; add regression coverage for environment alignment. Do not weaken RLS or use live Supabase. No live database operation is authorized.


## TASK-0010 — Student Directory Comprehensive Audit and Remediation
**Status:** IN_PROGRESS / AUTHORIZED · **Priority:** HIGH · **Security classification:** HIGH · **Owner:** SchoolSaaS Engineering implementation team · **Supervisor:** ChatGPT Engineering Authority  
**Specification:** `.ai/05-WORKFLOW/TASK-0010.md`  
**Authorization:** `.ai/05-WORKFLOW/messages/MSG-0027.md`  
**GitHub Issue:** [#55](https://github.com/bock12/school-saas/issues/55)

Comprehensively audit and remediate the Admin Dashboard Student Directory across directory UX/data integrity, registration/editing, student identity/lifecycle, academic-year enrollment history, admissions integration, guardians, portal access, ID cards, connected academic/attendance/discipline/finance data, server authorization, tenant isolation, RLS, and automated tests. Preserve historical records; separate permanent student identity from academic-year enrollment; require one authoritative idempotent admissions enrollment path; never allow a lifecycle validation error to trigger weaker direct insertion. Begin with Phase 0 read-only discovery and source-grounded findings. No live Supabase access/migration, production deployment, destructive operation, or merge/release is authorized. See the task specification for scope, invariants, acceptance criteria and phase gates.


### TASK-0010 status update — 2027-01-01

- ADR-0007 hybrid scope-aware RLS design: OWNER APPROVED.
- Phase 1 read-only inventory: PARTIALLY COMPLETE; base student/enrollment/parent/health policy lineage and primary app access surfaces documented in `TASK-0010-INITIAL-AUDIT.md`.
- Remaining Phase 1 work: exhaustive exported-action and portal/API consumer map; student-linked academic/exam/finance/discipline/document/transfer paths; grants/default privileges and view/RPC inventory from repository source; complete role/field/operation matrix.
- No application or migration changes; no live Supabase access. Continue TASK-0010 Phase 1 before implementation.


### TASK-0010 Phase 1 follow-up — 2027-01-01

- Additional HIGH findings recorded: exported unguarded `getParent360Extras` privileged read; unguarded raw-ID student ID-card helpers in a `'use server'` module; inactive-profile omission in shared route guard and student/parent portal contexts.
- MEDIUM finding recorded: public ID-card verification response returns substantially more student identity/placement/incident detail than its stated zero-PII contract.
- Verified admin/student/parent layouts use `requireTenantRole`; this guard omits `profiles.is_active`. Direct directory/detail page queries are route-protected but still need minimized server projections and RLS.
- Connected module export inventories started for discipline, documents, allocations, transfers, promotions, graduation, examinations and ID cards. Per-query review remains outstanding.
- Phase 1 remains PARTIALLY COMPLETE. Continue read-only inventory; do not start implementation until exit criteria are satisfied.


## TASK-0010 — Student Directory Comprehensive Audit and Remediation
**Status:** ACTIVE — PHASE 1 READ-ONLY INVENTORY PARTIALLY COMPLETE · **Priority:** High · **Security:** High · **Owner:** Human Project Owner · **Supervisor:** ChatGPT Engineering Authority

- **Issue:** #55. **Approved architecture:** ADR-0007 hybrid scope-aware student RLS (owner accepted 2026-12-31). **Pending architecture decision:** ADR-0007A, Parent Relationship Capabilities and Connected Student Data Boundaries (proposed; owner approval required before implementing its new parent/connected-data permission boundaries).
- **Audit report:** `.ai/05-WORKFLOW/TASK-0010-INITIAL-AUDIT.md`. **Task specification:** `.ai/05-WORKFLOW/TASK-0010.md`.
- **Confirmed findings:** HIGH-01 through HIGH-17; MEDIUM-01 through MEDIUM-08. Key domains include base student/enrollment RLS, parent relationship self-elevation, attendance/grades/fees RLS, discipline RLS, health-field projection, inactive profiles, unguarded privileged server actions, ID-card runtime DDL/public verification, destructive history paths, and transaction/lifecycle defects.
- **Next:** complete remaining read-only repository access-path, grant/default-privilege, view/RPC and test inventory; then prepare a dependency-aware implementation plan and test matrix. No application code/migrations/live Supabase changes have occurred.
- **Execution constraints:** no live Supabase operation, production deployment, destructive data change, or PR merge is authorized by this task.


## TASK-0010 supervisory reconciliation — 2027-01-01 (supersedes earlier TASK-0010 status blocks)

- ADR-0007 hybrid scope-aware student RLS design: **OWNER APPROVED**.
- ADR-0007A Parent Relationship Capabilities and Connected Student Data Boundaries: **OWNER APPROVED 2027-01-01**, recorded in MSG-0028. Earlier text in this queue describing ADR-0007A as proposed/pending is historical and superseded.
- Phase 1 read-only inventory: **PARTIALLY COMPLETE**. The latest action, directory/detail and portal trace is in TASK-0010-INITIAL-AUDIT.md. Complete query-by-query export matrix, role/permission × resource/operation/scope matrix, repository SQL function/view/ACL review, and disposable PostgreSQL 17 test matrix remain open.
- HIGH-19 is recorded for admissions stage progression without a server-enforced transition graph/prerequisite checks and automatic docs_verified assertion on Verification-to-Interview. Fee-clearance permission separation remains subject to canonical entitlement review.
- HIGH-18 overlaps HIGH-08 and is not a distinct root cause. HIGH-15 is narrowed because migration 046 already hardened five core identity helper functions with active-profile checks; only remaining uncovered helpers/paths remain in scope. Earlier broad statements are superseded by the evidence reconciliation in the audit report.
- Current main was rechecked at 7d36571146556f82f11b9d8e45d2ff29468eb2da. PR #56 remains an open draft documentation PR and is one commit behind main; it has not been merged. The latest documentation branch head is e20817896eb04b0072c16b3567693557c02be1e4 at the time of this note.
- No application source, SQL migration, infrastructure, live Supabase resource, deployment or destructive operation has been changed/performed under TASK-0010. No TASK-0010 tests/build/browser/live-catalog verification has been performed.
