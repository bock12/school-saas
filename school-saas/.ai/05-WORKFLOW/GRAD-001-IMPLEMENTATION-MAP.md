# GRAD-001 — Academic Lifecycle and Graduation Foundation Technical Implementation Map

**Status:** PROPOSED / READ-ONLY AUDIT — **IMPLEMENTATION NOT AUTHORIZED**  
**Date:** 2026-12-19  
**Verified main HEAD (per Supervisory Addendum):** `3cae9bc308bcccfbc935de6d3ef165cd6e7c7088`  
**Canonical Governance Location:** `school-saas/.ai/05-WORKFLOW/`  
**Scope:** Formal technical architecture map derived from repository source inspection. Does **not** authorize creating database tables, running migrations, or modifying authorization/RLS code.

---

## 0. Governing Product Decisions

| Decision | Approved Direction |
| --- | --- |
| Scope | Formal graduation and end-of-cycle completion (two distinct processes: intermediate stage completion such as Primary 6 / JSS 3 vs. terminal formal graduation such as SSS 3) |
| Eligibility | Hybrid: automated assessment plus human verification; missing/unapproved marks yield `Incomplete`, never an assumed pass; overrides never silently rewrite source marks |
| Alumni | Dedicated alumni functionality deferred (no alumni table or donations/employment/networking expansion; preserve existing prototype as reference) |
| Academic records | Existing SchoolSaaS academic records remain authoritative |
| Student identity | Preserve the original student record (never delete student, enrollment history, grades, or attendance) |
| Promotion | Separate from graduation (consolidate overlapping promotion prototypes instead of creating a third engine) |
| Approval | Authorized human approval (separation of duties where policy requires) |
| Graduation history | Permanently retained with policy and results snapshots captured at decision time |

---

## 1. Active Governance & Security Gates (Blocking Implementation)

Per `school-saas/.ai/05-WORKFLOW/TASK-QUEUE.md`, `CONTROL-STATE.yaml`, and `L1-01-GOVERNANCE-BASELINE-REPORT.md` (Supervisory Addendum, 2026-12-19):

- **Cohort 3D-2 / Issues #31 & #33**: Post-merge verification of `TASK-0007` Phase 3D Cohort 3D-2 remains **OPEN / BLOCKED**. Draft PR [#34](https://github.com/bock12/school-saas/pull/34) is diverged (12 ahead / 32 behind `main`) and must not be merged as-is.
- **CI Gate Not Green**: CI run #91 (`50499520138`) on current `main` passed typecheck, **failed security tests**, skipped dependency audit and production build, and failed lint baseline separately. CodeQL run #100 passed.
- **L1-01 Baseline Open**: Duplicate migration prefixes `018`, `022`, `024` are frozen under `L1-01-MIGRATION-GOVERNANCE.md` (never rename or reuse). Next available numeric prefix in `school-saas/supabase/migrations/` is **`054`**. Note: `school-saas/supabase/Migrations_051_exam_marks.sql` sits **outside** `migrations/`.
- **Governance-Tree Discrepancy (Issue #35)**: Both root `.ai/` and nested `school-saas/.ai/` exist; `school-saas/.ai/` remains the active working canonical location. No deletion or migration is authorized without owner disposition.
- **Permission Registry Reconciliation**:
  - `school-saas/src/lib/auth/permissions-registry.ts` contains **47** entries (including `exams.categories.manage`) and uses scope `'organization'`.
  - `CONTROL-STATE.yaml` and the 2026-12-19 Supervisory Addendum reflect **47** entries (earlier `46` references are historical).
  - `school-saas/supabase/migrations/047_rbac_database_foundation.sql` seeds only **33** entries into `public.permissions_catalog` and uses enum value `'org'` (drift vs. `'organization'`).
- **Academic Calendar Permission**: On current `main`, calendar create/update/delete actions still authorize with `curriculum.version.create` (`calendar.events.manage` exists only on unmerged PR #34).
- **Student Read Actions (`POTENTIAL HIGH`)**: `getStudents` and `getStudentById` in `src/lib/actions/students.ts` (exported through the tenant admin wrapper) resolve a caller-supplied tenant slug and run privileged reads without `requireServerActionAuthorization`. Behavioral tests must prove denial on unauthenticated, insufficient-permission, forged-tenant, and cross-tenant paths without executing privileged reads. The Phase 3D-2 source-pattern test also needs adjustment to inspect delegated mutations and separately verify read actions.
- **Explicit Gate Rule**: **No Cohort 3D-3 or GRAD-001 implementation is authorized until Issue #31 acceptance criteria pass, CI/security gates are satisfied, and the supervisory gate is explicitly cleared.**

---

## 2. Existing Student & Enrollment Schema

Authoritative tables verified in `002_school_modules.sql`, `041_subjects_curriculum_engine.sql`, and `043_academic_engine_phase1.sql`:

| Table | Key Columns & Constraints | Limitations / Gaps |
| --- | --- | --- |
| `public.students` | `id`, `tenant_id`, `profile_id`, `admission_number` (`UNIQUE(tenant_id, admission_number)`), demographics, `is_active BOOLEAN DEFAULT true`, `admitted_at` | Binary `is_active` only; no lifecycle status enum, graduation date, or exit reason |
| `public.class_enrollments` | `tenant_id`, `student_id`, `section_id`, `academic_year_id`, `roll_number`, `enrolled_at`, `UNIQUE(student_id, section_id, academic_year_id)` | No `status`, `outcome`, or `is_current`; allows multiple sections for one student in the same academic year |
| `public.student_stream_assignments` | `UNIQUE(student_id, academic_year_id)`, `status stream_assignment_status ('active' \| 'changed' \| 'withdrawn')` | Scoped to stream placement, not cycle completion |
| `public.student_subject_enrollments` | `UNIQUE(student_id, offering_id)`, `status enrollment_status ('active' \| 'dropped' \| 'transferred' \| 'completed')`, `enrollment_type`, `approval_status` | Subject-level only; no linkage to completion/graduation snapshots |
| `public.sl_school_levels` (`037`) | `code` (`KG`, `PRIMARY`, `JSS`, `SSS`, `TVET`, `TERTIARY`), `classes[]`, `streams[]`, `terminal_exam`, `governing_body` | Reference table only; not FK-linked from `public.classes` |
| `public.sl_waec_grade_scale` (`037`) | `grade` (`A1–F9`), `min_score`, `max_score`, `grade_points`, `credit_value` | Reference table only |
| `public.sl_national_exams` (`037`) | `NPSE`, `BECE`, `WASSCE`, `NCTVA`, `min_credits_required` | Reference table only |

### Verified Student-Action Defects
- `updateStudent` (`src/lib/actions/students.ts`, lines 445–455) runs `.upsert(..., { onConflict: 'student_id,academic_year_id' })` on `class_enrollments`, which mismatches the actual `UNIQUE(student_id, section_id, academic_year_id)` constraint.
- `deleteStudent` (`src/lib/actions/students.ts`, lines 482–492) hard-deletes from `class_enrollments` and `students`, triggering `ON DELETE CASCADE` on `attendance`, `grades`, `fee_invoices`, and enrollment history—violating the **preserve original student record** decision.
- `getStudents` and `getStudentById` lack `requireServerActionAuthorization` (tracked under **POTENTIAL HIGH** above).

---

## 3. Examination Result Approval & Publication Sources

Two disconnected result models currently exist:

1. **Normalized model (`002_school_modules.sql`)**:
   - `public.grades` (`student_id`, `subject_id`, `term_id`, `section_id`, `score`, `max_score`, `grade_letter`, `UNIQUE(student_id, subject_id, term_id)`).
   - Actively read by `src/app/[tenant]/admin/students/[id]/page.tsx`.
   - Has **no** moderation, approval, or publication status columns.
2. **Session/text-keyed model (`030_exam_core_system.sql`, `Migrations_051_exam_marks.sql`, `052_add_exam_fields.sql`, `053_exam_categories.sql`)**:
   - `public.exam_sessions` — uses free-text `academic_year TEXT` and `term TEXT` (no `academic_year_id` / `term_id` UUID FKs).
   - `public.exam_marks` — defined **outside** `migrations/` at `school-saas/supabase/Migrations_051_exam_marks.sql`; uses `student_id TEXT NOT NULL` (not UUID FK), nullable `tenant_id`, no unique constraint on `(session_id, schedule_id, student_id)`, and `total_score` as `GENERATED ALWAYS AS (COALESCE(ca_score, 0) + COALESCE(exam_score, 0)) STORED`.
   - `public.exam_results_approval` — uses `class_name TEXT`, `subject_name TEXT`, `hod_approved BOOLEAN`, `principal_approved BOOLEAN`, `status TEXT DEFAULT 'Pending Moderation'`.
   - `public.exam_categories` (`053`) — `weight`, `max_score`, `pass_score`, `type`, `is_active`.

### Verified Examination Defects Blocking Eligibility Automation
- **Missing Tables**: `exam_results_publication` and `exam_invigilation` are queried in `src/lib/actions/examinations.ts` but **do not exist** in any migration under `school-saas/supabase/`.
- **Broken Mark Mutations**: `updateExamMark` (lines 925–944) omits `$` placeholders (`ca_score = ${pIdx++}`), and both `createExamMark` and `updateExamMark` attempt to write directly to the `GENERATED ALWAYS` column `total_score`.
- **Broken Approval Transition**: `approveExamResult` (line 520) evaluates `CASE WHEN hod_approved AND principal_approved` against pre-update row values, so setting the second flag does not transition `status` to `'Approved'` in that update.
- **RLS Regressions**:
  - `052_add_exam_fields.sql` re-added `Tenant users view exam_results_approval` and `Tenant users view exam_malpractices` (`USING (tenant_id = public.get_user_tenant_id())`), reopening read access to all authenticated tenant users and undoing `046_fix_rls_boundaries_and_exam_security.sql`.
  - Write policies in `Migrations_051_exam_marks.sql`, `052_add_exam_fields.sql`, and `053_exam_categories.sql` omit role checks on `WITH CHECK` (only validating `tenant_id = public.get_user_tenant_id()`).
  - `idx_exam_malpractices_subject_id` in `052_add_exam_fields.sql` references a non-existent `subject_id` column on `exam_malpractices`.
- **Unguarded Reads**: All `getExam*` read Server Actions in `src/lib/actions/examinations.ts` bypass `requireServerActionAuthorization` and query via `getPgPool()` / `createAdminClient()`.

**Eligibility Fail-Safe Rule**: Until `grades` ↔ `exam_marks` and `exam_sessions` ↔ `academic_years`/`terms` are reconciled and publication/approval sources are authoritative, automated eligibility evaluation **must** treat missing, draft, unlinked, or unapproved results as **`Incomplete`**, never an assumed pass.

---

## 4. Academic Progression & Promotion Consolidation

All three promotion routes are currently client-side prototypes with no database persistence:

- `src/app/[tenant]/admin/students/promotions/page.tsx` — richest responsive engine UI (GPA / Percentage / Letter / Combined thresholds, attendance, compulsory & max failed subjects, academic dismissal flags, overrides, logs), backed by in-memory `SAMPLE_CANDIDATES` / `INITIAL_PROMOTION_RUNS`.
- `src/app/[tenant]/admin/academics/promotion-rules/page.tsx` — 55-line static `mockPromotionRules` view.
- `src/app/[tenant]/admin/academics/examinations/promotion/page.tsx` — 74-line static `mockStudentsPromotion` table with local override state.

**Target Consolidation**: Retain `/admin/students/promotions` as the sole operational promotion workflow, consolidate `/admin/academics/promotion-rules` into the shared policy configuration model, and convert `/admin/academics/examinations/promotion` into a read-only exam-readiness view linking to `/admin/students/promotions` (no third engine).

---

## 5. Shared Completion & Graduation Policy Architecture

Model intermediate stage completion (`stage_completion`, e.g., Primary 6 / JSS 3) and terminal formal graduation (`formal_graduation`, e.g., SSS 3) on one tenant-scoped, versioned policy engine:

- **`public.lifecycle_stage_configs`** — maps `classes.id` → `stage_code`, `sl_school_levels.code`, `is_completion_point`, `is_terminal`, optional `next_class_id`.
- **`public.lifecycle_policies`** — `policy_type` (`'promotion' | 'stage_completion' | 'formal_graduation'`), `version`, `effective_from` / `effective_to`, `is_active`, and `rule_payload JSONB` (threshold mode, minimum GPA/percentage, minimum attendance, compulsory `subject_id[]`, max failed subjects, required credits, fee clearance flag, malpractice hold flag, separation-of-duties toggle).
- **Snapshot Immutability**: Policies referenced by finalized runs are immutable by version. Every candidate decision stores `policy_snapshot JSONB` and `results_snapshot JSONB` (scores, approval states, attendance rate, fee balance at decision time). Manual overrides store `override_reason`, `overridden_by`, and `overridden_at`, and never alter source marks.

---

## 6. Student Lifecycle Status Design

Retain `students.is_active` for backwards compatibility with existing queries (`students/page.tsx`, `admissions/page.tsx`, `classes/page.tsx`, `admin/page.tsx`, `student-detail-client.tsx`) while adding a canonical lifecycle model:

- Enum `public.student_lifecycle_status`: `'active' | 'repeating' | 'deferred' | 'transferred_out' | 'withdrawn' | 'suspended' | 'expelled' | 'graduated' | 'deceased'`.
- Columns on `public.students`: `lifecycle_status student_lifecycle_status NOT NULL DEFAULT 'active'`, `lifecycle_updated_at TIMESTAMPTZ`.
- Append-only table `public.student_lifecycle_events` capturing every transition (`student_id`, `tenant_id`, `from_status`, `to_status`, `event_type`, `source_entity`, `source_id`, `reason`, `actor_id`, `occurred_at`).
- **Critical Distinction**:
  - Completing Primary 6 or JSS 3 creates an `academic_cycle_completions` record (`Completed`) and leaves `students.lifecycle_status = 'active'` for next-stage progression.
  - Only finalized **formal graduation** sets `lifecycle_status = 'graduated'` (and syncs `is_active = false` for active-roster views) without deleting the student record.

---

## 7. Permission & RLS Requirements

First reconcile `047_rbac_database_foundation.sql` (33 seeded permissions, `'org'` scope) with `permissions-registry.ts` (47 entries, `'organization'` scope), then add canonical graduation/completion permissions:

| Permission Key | Proposed Grants | Notes |
| --- | --- | --- |
| `graduation.policies.manage` | `super_admin`, `org_admin`, `school_admin` | Configure stage completion points and graduation rules |
| `graduation.sessions.manage` | `super_admin`, `org_admin`, `school_admin`, `exam_officer` | Create/manage graduation sessions and candidate rosters |
| `graduation.eligibility.verify` | `super_admin`, `org_admin`, `school_admin`, `vice_principal`, `exam_officer`, `hod` (dept) | Verify academic eligibility and record review notes |
| `graduation.clearance.manage` | `super_admin`, `org_admin`, `school_admin` | Record administrative/financial clearances |
| `graduation.decisions.approve` | `super_admin`, `org_admin`, `school_admin` | Final approval/deferral (**excluded** from `exam_officer` & `vice_principal`, matching `exams.results.approve`) |
| `graduation.records.view` | Admins, `vice_principal`, `exam_officer`, `hod` (dept), `form_master` (class), `student`/`parent` (`self`) | Read completion/graduation records and history |
| `graduation.certificates.issue` | `super_admin`, `org_admin`, `school_admin` | Issue official graduation/completion certificates |

**Security Controls**:
- Separation of duties: enforce `verified_by != approved_by` when tenant policy enables dual control.
- Reuse `get_user_tenant_id()`, `is_super_admin()`, `is_org_admin()`, `is_school_admin()`, and `get_org_subtenant_ids()`.
- Include explicit role and tenant checks on **both** `USING` and `WITH CHECK` for every write policy (do not replicate the `052`/`053` pattern).

---

## 8. Non-Destructive Database Migration Strategy

Author as two separate, append-only migrations starting at `054_` **only after** governance gates clear:

1. **`054_exam_rls_and_schema_alignment.sql`** (prerequisite remediation):
   - Reconcile `school-saas/supabase/Migrations_051_exam_marks.sql` into the canonical migration pipeline (do not rewrite history per `L1-01-MIGRATION-GOVERNANCE.md`).
   - Restore `046` RLS boundaries on `exam_results_approval` and `exam_malpractices`; add role checks to `WITH CHECK` across `exam_marks`, `exam_results_approval`, `exam_malpractices`, and `exam_categories`; remove invalid `idx_exam_malpractices_subject_id`.
   - Create missing `exam_results_publication` and `exam_invigilation` tables (or retire unused actions).
   - Add nullable FK bridges (`academic_year_id`, `term_id`) to `exam_sessions`, and add a deduplication-safe unique constraint on `exam_marks`.
   - Reconcile `public.permissions_catalog` with the 47 canonical TS permissions and resolve `'org'` vs `'organization'` enum naming.
2. **`055_academic_lifecycle_foundation.sql`**:
   - Add `students.lifecycle_status`, `students.lifecycle_updated_at`, and trigger keeping `is_active` synchronized for terminal exits.
   - Add `enrollment_outcome` / `is_current` to `class_enrollments` (audit existing duplicates before adding a partial unique index for one active enrollment per student per academic year).
   - Create: `lifecycle_stage_configs`, `lifecycle_policies`, `academic_cycle_completions`, `graduation_sessions`, `graduation_candidates`, `graduation_clearances`, `graduation_ceremonies`, `graduation_certificates`, and `student_lifecycle_events`.
   - **Constraints & Guards**:
     - Cross-tenant validation `BEFORE INSERT OR UPDATE` trigger on every new table (following `validate_staff_assignment_tenant_integrity()` in `047`).
     - `UNIQUE(tenant_id, student_id, academic_year_id, class_id)` for finalized `academic_cycle_completions`.
     - `UNIQUE(tenant_id, student_id, graduation_session_id)` and partial unique index preventing duplicate finalized terminal graduations per `(tenant_id, student_id, stage_code)`.
     - `ON DELETE RESTRICT` on `student_id`, `academic_year_id`, `class_id`, and `policy_id` in historical completion/graduation tables.
     - Immutability trigger blocking `UPDATE`/`DELETE` on finalized rows (amendments/revocations recorded via linked audit events).

---

## 9. Existing UI Consolidation Plan

Navigation entries verified in `school-saas/src/components/tenant/sidebar.tsx`:

| Existing Route | Current State | Target Role |
| --- | --- | --- |
| `/admin/students/graduation` | 84-line mock (`mockGraduates`) | **Formal Graduation Workspace** (plus **Stage Completion** tab/sub-route for intermediate cycles like P6/JSS3; decoupled ceremony tracking and certificate issuance) |
| `/admin/academics/graduation-rules` | 59-line mock (`mockGradRules`) | **Completion & Graduation Policies** (stage completion points + versioned formal graduation rules) |
| `/admin/students/promotions` | Responsive prototype (`SAMPLE_CANDIDATES`) | **Canonical Promotion Engine** (wired to real student/exam/policy records) |
| `/admin/academics/promotion-rules` | 55-line mock (`mockPromotionRules`) | Consolidate into Promotion tab of the shared policy configuration page |
| `/admin/academics/examinations/promotion` | 74-line mock (`mockStudentsPromotion`) | Read-only exam-readiness review linking to `/admin/students/promotions` |
| `/admin/students/alumni` | 66-line mock (`mockAlumni`, donations) | **Deferred** — preserve intact as read-only prototype; no alumni table or feature expansion |

---

## 10. Acceptance Criteria & Phased Test Strategy

1. **Schema & Integrity Tests**:
   - `054` and `055` apply cleanly on top of `053` with no duplicate prefix reuse.
   - Duplicate finalized completion or terminal graduation records are rejected by unique constraints/partial unique indexes.
   - Cross-tenant foreign references are rejected by integrity triggers.
   - `ON DELETE RESTRICT` blocks deleting a student who has completion or graduation history.
   - Immutability trigger rejects direct mutation/deletion of finalized records.
2. **Hybrid Eligibility Tests**:
   - Missing, draft, unlinked, or unapproved exam results produce `Incomplete` (never `Pass`).
   - Manual overrides require reason + actor metadata and leave source `grades` / `exam_marks` untouched.
   - Updating a policy or source mark after finalization does not alter stored `policy_snapshot` / `results_snapshot`.
3. **Lifecycle Separation Tests**:
   - Completing Primary 6 or JSS 3 creates a `Completed` stage record and keeps `students.lifecycle_status = 'active'`.
   - Finalizing terminal graduation (e.g., SSS 3) transitions `lifecycle_status` to `'graduated'` and sets `is_active = false` without deleting records.
   - Ceremony attendance is optional and does not gate formal graduation status.
4. **Authorization & Cross-Tenant RLS Tests**:
   - Unauthenticated, insufficient-permission, forged-tenant, and cross-tenant requests fail closed on all graduation/completion Server Actions without reaching privileged DB clients.
   - `exam_officer` and `vice_principal` are denied `graduation.decisions.approve`.
   - `verified_by != approved_by` enforced when dual-control policy is active.
   - `052`/`053` exam RLS regressions confirmed closed and cross-tenant `SELECT/INSERT/UPDATE/DELETE` blocked on every new table.
5. **UI Consolidation & Regression**:
   - All 6 existing routes remain navigable with no broken sidebar links.
   - Zero mock fallback arrays remain on wired operational completion, graduation, and promotion views.
