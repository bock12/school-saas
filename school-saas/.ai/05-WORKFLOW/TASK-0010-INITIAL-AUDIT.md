# TASK-0010 — Phase 0 Student Directory Initial Audit

**Date:** 2026-12-31  
**Status:** Initial static source audit complete; architecture decision pending  
**Repository:** `bock12/school-saas`  
**Branch:** `main`  
**Reviewed HEAD:** `2ab5632f8bb8109e58ba70de027eb2016c025242`  
**GitHub Issue:** [#55](https://github.com/bock12/school-saas/issues/55)  
**Task authorization:** `.ai/05-WORKFLOW/messages/MSG-0027.md`

## 1. Executive summary

The Admin Dashboard Student Directory has a substantial implementation, but source inspection found several high-risk correctness, data-integrity and authorization gaps. The most urgent are:
1. The student-table RLS policies are broader than the canonical application authorization model.
2. The delete action can permanently remove historical academic, attendance and finance data.
3. The seven-stage admissions flow falls back to direct student insertion after a lifecycle validation error from the hardened enrollment RPC.
4. The legacy `is_active` flag and the newer `lifecycle_status` can diverge.
5. Manual registration is not atomic with requested class enrollment and does not create the canonical parent/student relationship.

These are source-confirmed implementation defects or risks, not runtime-exploit findings. No local runtime, browser, live Supabase, production database or production deployment verification was performed.

## 2. Evidence map

### Directory UI and read path
- `src/app/[tenant]/admin/layout.tsx`: `requireSchoolAdmin(tenant)` protects the admin surface.
- `src/app/[tenant]/admin/students/page.tsx`: resolves tenant/current year, reads all tenant students and nested class enrollments directly through the session Supabase client, then maps the records to the directory client.
- `src/app/[tenant]/admin/students/_components/merged-students-client.tsx`: active/enrolled/inactive tabs; client-side search/class filtering; 15-row in-memory pagination; registration/edit/delete/status/credential handlers.
- `src/app/[tenant]/admin/students/[id]/page.tsx`: loads student profile, enrollment history, attendance, grades, fee invoices/payments, house and discipline summary.
- `src/app/[tenant]/admin/students/actions.ts`: FormData adapters to shared student service actions.
- `src/lib/actions/students.ts`: shared student mutations, reads, status changes and portal credentials.

### Admissions and family relationships
- `src/app/[tenant]/admin/students/admissions/actions.ts`: seven-stage admissions pipeline and allocation/matriculation orchestration.
- `src/lib/db/admissions-db.ts`: database helpers including the direct student insert helper and canonical enrollment RPC wrapper.
- `supabase/migrations/017_enroll_applicant_rpc.sql`: original enrollment RPC.
- `supabase/migrations/048_admissions_enrollment_security.sql`: hardened RPC with actor/tenant checks, applicant row lock, Offer/active/document-verification lifecycle gate, idempotent applicant link, parent creation/linking and admission history in one database transaction.
- `supabase/migrations/016_parents_sponsors.sql`: canonical `parents` and `student_parents` relationship tables.
- `src/lib/auth/authorization-context-resolver.ts`: resolves teacher functional assignments and verified parent-child student IDs for the canonical authorization engine.

### Lifecycle and related data
- `supabase/migrations/002_school_modules.sql`: base `students`, `class_enrollments`, attendance, grades and finance foreign keys.
- `supabase/migrations/055_academic_lifecycle_foundation.sql`: `student_lifecycle_status`, synchronization trigger, enrollment outcome/current fields and lifecycle history.
- `supabase/migrations/057_medical_health_module.sql`: student health records and role/tenant policies.
- `supabase/migrations/058_documents_module.sql`: school documents and access logs.
- `supabase/migrations/059_allocation_and_transfers_module.sql`: student resource allocations and transfer records.
- `supabase/migrations/072_student_id_cards.sql` and related UI/action files: student ID cards.

### Authorization and tests
- `src/lib/auth/permissions-registry.ts`: canonical permissions and role/functional-assignment matrix. `students.records.view` supports school, department, class, offering and self scopes; `students.records.manage` is school-scoped.
- `src/lib/auth/authorization-context-resolver.ts`: trusted identity, tenant, staff assignment and verified parent-child context.
- `src/lib/auth/authorization-engine.ts`: pure default-deny authorization evaluator.
- `tests/security/cohort-3d-2-server-actions.test.ts`: source contracts and authorization matrix tests for student actions.
- `tests/security/rls-database-boundary.test.ts`: broad RLS suite; current file contains no student or class-enrollment table cases.
- `tests/security/enrollment-rpc-security.test.ts`: PostgreSQL tests for the hardened enrollment RPC.
- `tests/auth/admissions-canonical-api.test.ts`: admissions API behavior/contract coverage.
- `tests/student/student-portal.test.ts` and `tests/student/student-id-card-and-settings.test.ts`: portal and ID-card/settings coverage. No dedicated directory CRUD/lifecycle/guardian integration suite was found in the student test directory.

## 3. Findings

### HIGH-01 — Student RLS is broader than canonical application authorization
**Evidence**
- Migration 002 defines `Tenant users view students` using only tenant equality, without role, assignment or owner/relationship predicates.
- Migration 002 defines `School admins manage students` as `FOR ALL` for same-tenant `school_admin` **and `teacher`** profiles.
- The canonical server-side authorization test explicitly denies teacher/student/parent roles school-wide `students.records.view`, while the Student Directory page reads `students` directly through the session Supabase client instead of calling the guarded `getStudents` action.
- The page selects DOB, email, phone, guardian contacts, blood group and `medical_notes`.
- Later inspected migrations 046 and 048 do not replace the base student policies; migration 055 adds lifecycle tables/policies but does not narrow the base `students` table policy.
- The mandatory RLS database test currently does not exercise `students` or `class_enrollments`.

**Impact**  
Authenticated users with a tenant profile may be able to query tenant-wide student records directly through PostgREST regardless of the application permission decision. Same-tenant teachers also have a broad table-level write policy. This is an authorization/privacy mismatch; live exploitability and current deployed grants are NOT VERIFIED.

**Required direction**  
Design student row access using the existing canonical model: school administrators, org reach, staff assignments and section/offering scope, student self ownership, and verified parent-child relationships. Do not blindly block all portal access. Sensitive welfare/health fields need separate access treatment because RLS is row-level, not column-level.

### HIGH-02 — Student hard deletion can destroy historical records
**Evidence**
- `deleteStudent` deletes `class_enrollments` first and then deletes the student.
- Migration 002 defines student foreign keys from class enrollments, attendance, grades and fee invoices with `ON DELETE CASCADE`; fee payments cascade through fee invoices.
- The UI exposes a Delete Student confirmation and invokes this action.
- Other later tables use some `RESTRICT` relationships, but they do not protect all historical student data.

**Impact**  
A successful hard delete can erase enrollment, attendance, grade and financial history. This conflicts with the permanent student identity/history model.

**Required direction**  
Replace routine deletion with non-destructive lifecycle/archive handling. Preserve all historical rows and provide an explicitly governed correction path for genuinely erroneous duplicate/test records. Do not run the current delete action against real records.

### HIGH-03 — Admissions lifecycle error falls back to direct insertion
**Evidence**
- `allocateAndMatriculateApplicant` permits `Offer` or `Allocation`, calls `enroll_applicant`, then treats an error containing `Lifecycle Violation` as a seven-stage mismatch and inserts directly through `insertStudentRecord`.
- Migration 048 requires active status, `Offer` stage and `docs_verified = true`; it also verifies actor and tenant reach, locks the applicant, and creates/links a parent and student-parent relation in the same transaction.
- The fallback does not repeat the RPC lifecycle checks, does not create/link the canonical parent relationship, and the later applicant update sets `docs_verified: true`.
- `insertStudentRecord` performs a standalone insert via `pg.Pool` or Supabase; it is not transactional with the later applicant update, portal account provisioning or history insert.

**Impact**  
A lifecycle validation failure can be converted into an enrollment success path, including cases where documents are not verified. The canonical relationship and atomicity guarantees are bypassed.

**Required direction**  
Remove the fallback. Reconcile the Offer-based RPC and seven-stage pipeline behind one authoritative transactional/idempotent enrollment command with explicit accepted-stage, verification, placement and fee-clearance invariants. Portal Auth provisioning must have explicit retry/compensation state outside the database transaction.

### HIGH-04 — Lifecycle state and legacy active flag can diverge
**Evidence**
- Migration 055 adds `lifecycle_status` and a trigger that synchronizes `is_active` only on INSERT or UPDATE OF `lifecycle_status`.
- `toggleStudentActive` updates only `is_active`.
- Directory data/UI does not select or render `lifecycle_status`; it offers only Active, Enrolled (Current Year), and Inactive tabs.

**Impact**  
A manual active toggle leaves the authoritative lifecycle value unchanged. Later lifecycle updates can overwrite the legacy flag. Suspended/repeating/deferred/withdrawn/graduated/transferred states are not represented correctly by the directory.

**Required direction**  
Choose one authoritative lifecycle transition API and make the legacy flag a derived compatibility value. Render lifecycle status and enrollment status separately.

### MEDIUM-01 — Manual student creation and requested class enrollment are not atomic
**Evidence**
- `addStudent` creates the student and then separately inserts `class_enrollments`.
- PostgreSQL pool operations are separate autocommit queries.
- The Supabase fallback path does not inspect the class-enrollment insert error before returning success.
- A requested section can therefore fail after the student insert, while the UI receives a success response.

**Required direction**  
Use one database transaction/RPC for student identity and requested enrollment; report unassigned state explicitly if no current academic year exists.

### MEDIUM-02 — Manual registration omits canonical parent relationship creation
**Evidence**
- Migration 016 provides `parents` and `student_parents` to support multiple parents/guardians/sponsors.
- Manual `addStudent` writes only the legacy single guardian columns on `students`; it does not create/link a parent record or junction row. The form captures one guardian.
- The hardened admissions RPC does create/link a parent and junction row.

**Required direction**  
Unify manual and admissions registration with the canonical family relationship model while preserving legacy guardian columns for compatibility during transition.

### MEDIUM-03 — Directory pagination is client-side after an unbounded tenant read
**Evidence**
- Student page fetches the tenant's student collection and nested class enrollment rows without an explicit range/limit.
- Client filters and slices the in-memory array at 15 rows per page.

**Impact**  
Large tenants incur an unbounded initial query/payload and client work; configured PostgREST row limits may truncate the dataset.

**Required direction**  
Use server-side pagination, search and filters with stable ordering and a total count.

### MEDIUM-04 — Current enrollment selection/history ignores lifecycle enrollment fields
**Evidence**
- Directory picks the first enrollment where `academic_years.is_current`; otherwise it uses the first nested enrollment without deterministic ordering.
- It does not select/use `class_enrollments.is_current` or `enrollment_outcome` introduced by migration 055.
- Student detail page labels an enrollment Current/Completed solely from the academic-year flag.

**Required direction**  
Use explicit current enrollment and outcome fields; deterministic ordering; display transfer/withdrawal/repeat/completion outcomes accurately.

### MEDIUM-05 — Directory-specific test coverage is insufficient
**Evidence**
- Existing student tests cover portal and ID card/settings, not directory CRUD, lifecycle, guardian linkage, enrollment-history correctness, deletion preservation, server-side pagination or concurrent admission.
- Existing action authorization source/engine tests do not prove student-table RLS.

**Required direction**  
Add focused unit/action contracts, PostgreSQL 17 non-service-role RLS tests, integrity/concurrency tests and browser workflows for each supported directory lifecycle.

## 4. Architecture / governance observations

1. **Canonical authorization is application-side, not a database role-permission catalog.** Migration 047 creates a permission catalog and `school_staff_assignments`; the RBAC model explicitly documents the absence of database role/permission assignment tables. The TypeScript permission registry is the canonical role/assignment matrix. Any RLS design must avoid silently inventing a second divergent permission matrix.
2. **The existing context resolver already resolves staff assignments and verified child student IDs.** This is useful evidence for a database predicate/RPC design, but those application-side resolved values are not automatically available inside RLS.
3. **Health/welfare data needs separate treatment.** `students.medical_notes` remains on the general student row, while the health module has dedicated health tables. Row-level RLS alone cannot hide individual columns.
4. **Duplicate governance trees are present.** Both root `.ai/` and nested `school-saas/.ai/` contain active-looking task queue/control files. The nested tree contains TASK-0008/0009/0010; the root tree is stale. The nested project context says top-level duplicates were consolidated, which conflicts with the actual tree. No consolidation was performed.
5. **Root `AGENTS.md` and `CLAUDE.md` were not found at repository root.** The located nested `.ai/AGENTS.md` and numbered governance records were used. Do not invent missing root instructions.
6. **TASK-0009 merge state:** PR #54 is merged at `d82e5655d1e2fb260324f32f4d1f91dce5b77941`; pre-merge primary CI, CodeQL and Dependency Review passed. Post-merge CodeQL was still pending at the last recorded check. TASK-0009 must not be marked fully closed until that post-merge verification is checked.

## 5. Recommended remediation sequence

### Slice A — Student data authorization/RLS (first, HIGH)
- Prepare and accept ADR-0007 before changing RLS or access boundaries.
- Inventory all direct `students`, `class_enrollments`, `parents`, and `student_parents` access paths, including server actions and portals.
- Define row scopes for school/org administrators, assigned teachers, students and verified parents.
- Define how health/welfare fields are protected; do not assume row RLS provides column-level protection.
- Replace broad policies with explicit fail-closed predicates and safe security-definer helpers where required.
- Change the admin directory to a permission-guarded server read.
- Add non-service-role PostgreSQL 17 tests for each role/scope and both tenant boundaries.

### Slice B — Non-destructive student lifecycle and deletion
- Remove hard deletion from ordinary directory workflow.
- Use lifecycle status transitions and append-only lifecycle events.
- Keep enrollment status/outcome separate from permanent student status.
- Add tests proving history and finance records remain intact.

### Slice C — Transactional manual registration and family links
- Validate fields and related section/academic year before writes.
- Transactionally create student identity, optional current-year enrollment, and parent relationship(s).
- Keep portal account provisioning as an explicit recoverable post-commit workflow with clear status.

### Slice D — Admissions canonical enrollment
- Reconcile stage model and remove lifecycle-error direct-insert fallback.
- Enforce verified documents and other acceptance criteria in one DB transaction.
- Link parent(s) and student exactly once.
- Make Auth provisioning and history recording retry-safe and auditable.

### Slice E — Directory UX/data correctness and tests
- Server-side search/filter/pagination/counts.
- Explicit current enrollment/outcome display and lifecycle status filters.
- Detail view access controls for health, discipline and finance data.
- Complete automated and browser regression coverage.

## 6. Verification status

| Area | Status |
|---|---|
| Source inspection | CONFIRMED (static) |
| Application runtime | NOT VERIFIED |
| Browser workflows | NOT VERIFIED |
| PostgreSQL local tests for this audit | NOT RUN |
| Student-specific RLS tests | NOT PRESENT in inspected RLS suite |
| Live Supabase schema/data | NOT ACCESSED |
| Production deployment | NOT PERFORMED |
| Application code/migrations changed | NO |

## 7. Next gate

**ADR-0007 — Student Directory data access and RLS boundary** is drafted separately in `.ai/02-ARCHITECTURE/DECISIONS.md` and requires human acceptance before the first RLS/application boundary implementation slice. No application implementation should begin on Slice A until the owner accepts the selected approach.



## Phase 1 evidence addendum — 2026-12-31 (read-only)

Reviewed current-main source for the Student Directory page, student detail page, shared student Server Actions, admissions actions, authorization context resolver, and migrations 002, 016, 047, 048 and 055. This is repository-source evidence only; no live database state, effective deployed grants, browser behavior, or runtime exploitability was tested.

### Confirmed repository findings

1. **Base student and enrollment RLS remain tenant-wide.** Migration 002 enables RLS on `students` and `class_enrollments`, but its SELECT policies use only `tenant_id = get_user_tenant_id()`. Its `FOR ALL` student and class-enrollment policies also include the `teacher` base role alongside `school_admin`. This conflicts with the canonical permission engine's denial of teacher/student/parent requests for school-wide `students.records.view` absent qualifying scope.
2. **Directory direct read exposes a broad profile projection.** `src/app/[tenant]/admin/students/page.tsx` reads students directly with the session Supabase client and selects DOB, personal contact, guardian contact, blood group and `medical_notes`. It fetches the whole tenant set before client-side pagination.
3. **Student detail page has another direct access surface.** `src/app/[tenant]/admin/students/[id]/page.tsx` directly reads student profile including `medical_notes`, class enrollments, attendance, grades and fee invoices/payments through the session client. It also uses a PostgreSQL pool path for house allocation. This page needs a full permission and sensitive-field inventory, not just a student-row guard.
4. **Privileged shared student actions.** `src/lib/actions/students.ts` calls the canonical application authorization guard, then uses `getPgPool()` or `createAdminClient()` for reads/writes. Explicit tenant predicates exist on the inspected student read queries, but the privileged paths bypass RLS; authorization context, scope, and field minimization must therefore be verified for every exported action.
5. **Authorization context shape.** `resolveAuthorizationContext` loads active school staff assignments for the single current academic year and verified parent-linked student IDs via `parents.profile_id` and `student_parents`. It currently returns those IDs/assignments to the TypeScript authorization engine; they are not automatically available inside PostgreSQL RLS. Multiple current academic years fail closed for assignment resolution.
6. **Parent relation policies are also broad.** Migration 016 enables RLS on `parents` and `student_parents`, but SELECT is tenant-wide (or org-admin child-tenant-wide); INSERT/UPDATE/DELETE are similarly tenant/org scoped, not constrained to verified parent-child relationships or narrow administrative roles. Junction rows have cascading FKs to students and parents. This is a separate boundary to reconcile, not a safe source of parent authorization by itself.
7. **Lifecycle schema is additive but current UI/actions are not aligned.** Migration 055 adds `students.lifecycle_status`, `class_enrollments.enrollment_outcome` and `is_current`. The lifecycle trigger synchronizes `is_active` when lifecycle status changes, but an update to `is_active` alone does not change lifecycle status. The current directory and detail page projections inspected do not include lifecycle status or enrollment outcome/current flag.
8. **History preservation risk is structural.** Migration 002 defines cascading student FKs for class enrollments and other academic/attendance/finance records; migration 055 later adds RESTRICT references for some graduation/lifecycle records. Routine hard deletion can therefore still remove historical records in the earlier cascade-linked domains and may be blocked by later restrictive references.
9. **Canonical permission model is scope-aware.** Migration 047 describes `students.records.view` as offering-scoped and `students.records.manage` as school-scoped, and persists staff assignments in `school_staff_assignments`. The resolver's active assignment rows include assignment type, department, section and subject offering IDs. SQL policy design must explicitly translate this trusted data model without allowing caller-supplied IDs to establish authority.

### Important evidence limits / unresolved inventory

- The complete set of direct `students`, `class_enrollments`, `parents`, `student_parents`, attendance, grades, fee and health reads/writes across all portals, APIs, background jobs, RPCs, views and migrations has not yet been exhaustively enumerated. Phase 1 remains open.
- Exact migration filenames and current source show the relevant parent migration as `016_parents_sponsors.sql` and lifecycle migration as `055_academic_lifecycle_foundation.sql`; use these canonical paths in subsequent work.
- Need inspect complete admission allocation flow and the full migration 048 function body, including parent junction writes and execution grants; inspect health/welfare schema and all consumers; inspect later migrations that may alter student/parent/enrollment policies or grants.
- No current deployed Supabase policy/grant state has been queried. Migration source alone does not prove the live database has these exact policies.

### Phase 1 disposition

**IN PROGRESS — read-only access-path inventory.** No application source, schema, migration, RLS policy, dependency or infrastructure changes have been made under this phase. Next work is to finish the access matrix, inspect later policy/grant changes and health/welfare consumers, and define compatibility/test coverage before proposing an implementation branch.
