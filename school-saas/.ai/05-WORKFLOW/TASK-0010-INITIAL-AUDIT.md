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


## Phase 1 inventory update — 2027-01-01 (repository-only)

**Reviewed main HEAD:** `148ed576adf6a832da6d31196e52d941c1a1dc69`. The inventory below is based on the checked-in source and migration sequence. It is not a live database audit, runtime exploit test, or claim that every downstream module has been exhaustively traced.

### A. Current policy definitions and migration lineage

- Migration `002_school_modules.sql` enables RLS on `students` and `class_enrollments`. It creates tenant-wide SELECT policies and `FOR ALL` policies for super admins plus tenant `school_admin`/ `teacher` users.
- Migration `007_academics_rls_refactor.sql` replaces the `FOR ALL` policies but retains both the tenant-wide SELECT policies from 002 and teacher-wide `FOR ALL` access. No later migration in the inspected 008–077 sequence replaces the base `students` or `class_enrollments` policies. Migration 046 hardens other tables/helpers but does not narrow these student policies.
- Migration `016_parents_sponsors.sql` enables RLS on `parents` and `student_parents`; its four operations on each table are tenant-wide (with org-admin child-tenant expansion). These policies do not require a parent profile to be linked to the child for row visibility and do not enforce narrow staff mutation permissions.
- Migration `047_rbac_database_foundation.sql` defines the canonical permission catalog and `school_staff_assignments`. `students.records.view` is offering-scoped; `students.records.manage` is school-scoped. Staff assignment types are vice_principal, exam_officer, hod, form_master, subject_teacher and assistant_teacher. Existing SQL helpers validate some assignment types (HOD, Form Master, Exam Officer, Vice Principal), but no reviewed helper yet resolves all student-to-offering/section access types for student RLS.
- Migration `048_admissions_enrollment_security.sql` makes `enroll_applicant(UUID, UUID)` executable by service_role only. The canonical RPC has security checks and idempotency tests, but the application admissions action still contains the separately identified lifecycle-error fallback/direct-insert path; this must be removed/reconciled in its own slice.
- Migration `057_medical_health_module.sql` creates dedicated health tables and strict tenant + school/org/super-admin RLS. However, its `FOR ALL` health-table policies use the same broad admin role condition for both read and write; they do not distinguish the separate canonical `health.*.manage` permissions. Direct table grants/effective live behavior were not inspected.
- Migrations 058–061 add documents, allocation/transfers and discipline records with several RESTRICT student references. Migrations 072–073 add student ID-card policies. These do not replace the base student/enrollment policies. Migrations 054/055/056/057/058/059/061 introduce RESTRICT references in some new domains, but earlier cascade references remain.

### B. Access-path matrix (confirmed samples; inventory remains open)

| Surface | Data / operation | Authorization observed | Database path | Finding / next check |
|---|---|---|---|---|
| Admin Student Directory page | Students + nested class_enrollments; personal and guardian contacts, DOB, blood group, medical_notes | No explicit page-level guard in page source; inherited layout protection not yet verified | Session Supabase direct read; full tenant collection then client pagination; pool for house allocations | HIGH: direct read and health field overexposure; move to guarded minimal server query and server pagination |
| Student detail page | Student, enrollment, attendance, grades, fee invoices/payments; includes medical_notes | No explicit page-level guard in inspected page source; inherited route/layout guard not yet verified | Session Supabase direct reads; pool for house allocation | HIGH: broad sensitive aggregation; separately authorize student profile, health, discipline and finance panels |
| Shared student Server Actions | list/get/create/update/delete/toggle/credentials | Canonical `students.records.view/manage` guard | Pool or service-role Supabase; explicit tenant predicates on inspected primary queries | HIGH: privileged access bypasses RLS; delete cascades; create/enrollment separate writes; update can edit medical_notes; audit field minimization and all exported methods |
| Admin parent create/link/delete actions | Parent and student-parent records | `students.records.manage` | Session Supabase; broad RLS permits tenant operations | HIGH: multi-write non-atomic parent + child link; validate all IDs before create; delete parent cascades junction rows; review audit/retention |
| Parent management shared actions | Family, relationship and parent analytics; student and fee aggregates | `students.records.view` or `students.records.manage` helper | PostgreSQL pool / privileged queries | HIGH: privileged reads need per-function tenant, parent/child scope and field-level review; exhaustive export inventory outstanding |
| Parent detail page | Parent + linked children; all active students list | `requireSchoolAdmin` | Session Supabase + pool for enrollment lookup | Direct joins and broad RLS; verify the guard binds requested tenant and no non-admin path renders this page |
| Health actions | Health profiles, allergies, visits, medications, administration logs, immunizations; some base student fields | Canonical `health.records.view`, `health.records.manage`, `health.visits.manage`, `health.medications.manage` | Pool / service-role Supabase | HIGH: privileged queries bypass RLS; review each export; policy's role-only FOR ALL write gate is broader than distinct manage permissions if table grants allow |
| Student portal | Own student profile, enrollment, grades, attendance, fees, parent links; student can update phone/address | Session identity resolved then pool queries; student row bound by `profile_id` and tenant; staff preview intentionally chooses a tenant student | PostgreSQL pool | HIGH review: profile resolver needs explicit active-profile and tenant binding; staff-preview semantics need separate constrained path; no fallback to another student for student actor was observed |
| Admissions | Applicant-to-student RPC, student/parent/Auth provisioning, allocation/history | Canonical admission guards; RPC actor validation | Service-role RPC + privileged writes | HIGH: transaction/compensation boundaries and direct-insert lifecycle fallback require dedicated remediation |
| Attendance | Student/enrollment roster, attendance writes | `attendance.records.view` / `attendance.sessions.mark` | PostgreSQL pool | Scope-aware action guard exists; SQL queries use tenant predicates; verify class/section/subject assignment is applied to every roster/read/write |
| Discipline / transfers / documents / ID cards | Student-linked records | Module-specific guards and RLS vary | Session / pool / service-role paths vary | Inventory each module's exported actions and direct table access before declaring phase complete |

### C. Sensitive-field classification

- **General directory-safe candidate fields:** student ID, name, admission number, avatar, lifecycle status, current class/section, enrollment state. These still require tenant and row-scope authorization.
- **Restricted personal data:** DOB, gender, personal email/phone, home address, guardian names/phones/emails/relationships, portal linkage. Return only fields needed by the caller's task and role.
- **Health-sensitive data:** legacy `students.blood_group` and `students.medical_notes`; dedicated health profile/chronic conditions, allergies/severity, clinic visits/vitals/treatment, medication/prescription and administration, immunization. Do not return these from general directory/list/detail projections. Dedicated health permissions and separate health actions must gate access. Row-level RLS alone cannot hide columns.
- **Other sensitive linked data:** fees/payments, discipline case notes, confidential documents, safeguarding/welfare information, ID-card incidents. Each needs independent permission and response projection; student row access must not implicitly grant access to all linked modules.

### D. RLS implementation design constraints

1. Replace—not merely add alongside—the existing permissive student, enrollment, parent and junction policies. PostgreSQL permissive policies OR together; leaving a tenant-wide SELECT policy in place would nullify narrower new policies.
2. Use fixed-search_path, narrowly granted SECURITY DEFINER helpers only where needed. Helpers must derive caller identity from `auth.uid()`, validate active profile/tenant, and derive assignment/child relationships from trusted database rows. Never accept a caller-provided tenant, assignment, student or parent ID as proof of authority.
3. Define row predicates for school/org/super admins, assigned teachers (subject/assistant teacher, form master, HOD, vice principal, exam officer as canonical permissions allow), student self, and verified parent-child links. Offering-scoped read must be implemented from actual current enrollment + subject offering/section mapping; do not approximate it with any same-tenant teacher role.
4. Separate row access from column sensitivity. Remove legacy medical fields from general student API projections and move/bridge their management into the dedicated health domain with an auditable, non-lossy data migration plan if schema relocation is required.
5. Separate SELECT, INSERT, UPDATE and DELETE policy semantics. No broad teacher mutation. Parent self-service must be limited to verified linked child records and the specific portal capabilities; no parent ability to create or rewrite relationship edges.
6. Privileged server reads/writes remain guarded by canonical application authorization and explicit tenant/resource predicates; they must not become a bypass around the new row/field scopes.

### E. Staged implementation and compatibility plan (proposal)

- **Slice 1 — Authorization helpers + student/enrollment RLS:** add deterministic helper functions and replace base student/enrollment policies; add PG17 tests for anonymous, tenant A/B admins, unassigned/assigned teacher types, student self/other, verified parent child/other, inactive actors and org/super-admin boundaries. Keep service-role tests separate from authenticated RLS tests.
- **Slice 2 — Parent/junction RLS:** narrow parent profile visibility and relationship-edge management; prevent parents from enumerating unrelated families or changing their own linkage; preserve admin family workflows. Include same-tenant cross-family and cross-tenant tests.
- **Slice 3 — Health boundary:** separate base student projections from health data; align health table SELECT/INSERT/UPDATE/DELETE policies with distinct canonical permissions; migrate legacy `blood_group`/`medical_notes` without data loss and verify counts/checksums before/after in disposable PostgreSQL tests.
- **Slice 4 — Application read paths:** route directory and detail reads through guarded minimal projections; split student detail sections by permission; audit privileged Server Actions and parent/health/attendance/portal actions; add server pagination and deterministic enrollment selection.
- **Slice 5 — lifecycle/admissions/transactions:** replace hard delete with archive/transition; transactional manual student + enrollment + parent linking; remove admissions direct-insert fallback; idempotent provisioning/recovery and audit history.
- **Compatibility/rollback:** migrations must be additive and repeatable. Before policy replacement, preserve the exact previous policy definitions in the migration/rollback notes. A rollback restores the prior policy set only as a controlled emergency compatibility action (not as an acceptable security steady state). Avoid dropping or rewriting data. For health field relocation, use expand → dual-read/write or backfill+verification → cutover → later deprecation; do not drop legacy columns until owner-approved retention and reconciliation are complete.

### F. Test matrix required before Slice 1 can close

- Authenticated PostgreSQL 17 tests with actual migration policies under distinct `anon`, `authenticated` JWT claims and non-service-role sessions.
- Tenant A/B isolation for every base and linked table; cross-tenant FKs/relationship edge rejection.
- Role/scope matrix: school admin; org admin authorized child and unrelated tenant; super admin; teacher with each active assignment type and no assignment; inactive/revoked/expired assignment; student self and another student; parent verified child and unrelated child; anonymous.
- Operation matrix: SELECT, INSERT, UPDATE (old-row + new-row scope), DELETE. Explicitly prove teacher cannot mutate base student identity and parent cannot mutate relationship links.
- Health: ordinary directory/admin roles cannot read health fields; only authorized health actors can read/manage; view-only actor cannot write; medication logs append-only; cross-tenant denial.
- Privileged-action contracts: every exported action authorizes before pool/admin-client access, validates tenant/resource ownership, returns minimal projection, and does not execute on denial.
- Integrity/regression: cascade/delete preservation, current enrollment, concurrent admission/idempotency, parent linking, portal profile binding, pagination/count correctness, and browser workflows.

### G. Phase 1 status / remaining work

**PARTIALLY COMPLETE — do not mark Phase 1 complete yet.** The key base policies, primary directory/detail paths, student/parent/health shared action entry points, authorization resolver, and principal migration lineage have been inspected. The remaining inventory must enumerate all exported actions in `src/lib/actions/parents.ts`, `health.ts`, `student-portal.ts`, `attendance.ts`, discipline/documents/transfers, all parent/student portal pages, all admissions API routes and student-linked academic/exam/finance consumers; inspect effective table grants/default privileges and all relevant view/RPC definitions from repository migrations; and complete per-path field/scope classification. No app code or migration has been changed in this phase.


## Phase 1 security findings extension — 2027-01-01

Further export-by-export inspection of `parents.ts`, `health.ts`, `student-portal.ts` and `attendance.ts` identified the following high-priority access-path defects. These are static source findings; runtime exploitability has not been tested.

### HIGH-06 — Exported parent 360 Server Action performs privileged reads without authorization

**Evidence**
- `src/lib/actions/parents.ts` begins with module-level `'use server'`.
- Exported `getParent360Extras(tenantId, parentId, profileId, studentIds)` calls `getPgPool()` and directly queries fee invoices/payments, notifications and school documents.
- The function does not authenticate the caller, call `authorizeParentsRead/Manage`, verify the parent belongs to the tenant, or verify that supplied student IDs are actually linked to the supplied parent. Its SQL predicates use caller-supplied tenant/parent/student/profile identifiers.
- The current ParentDetailPage calls it after `requireSchoolAdmin`, but that caller-side guard does not secure the separately exported server-action entry point.

**Impact**  
A caller able to invoke the exported server action may be able to retrieve cross-tenant or unrelated parent financial, communication and document metadata by supplying identifiers. Treat as HIGH pending runtime reproduction; no exploit was attempted.

**Required direction**  
Remove the raw-ID exported action boundary or make the helper private/non-exported and call it only from an already-authorized server-only function. If it must remain exported, authenticate and authorize internally, derive tenant/parent/student/profile IDs from trusted context, verify every relationship, and apply separate finance/communications/documents permissions. Never trust caller-supplied student ID arrays.

### HIGH-07 — Emergency contact workspace returns health alerts under student-record permission

**Evidence**
- `getEmergencyContactsWorkspace` calls `authorizeParentsRead`, which accepts `students.records.view` or `students.records.manage`.
- It then uses privileged PostgreSQL queries to read `student_health_profiles.medical_alert_summary` / `allergies_summary` and returns the value as `medicalAlert` for each student.
- It does not require `health.records.view` or another explicit health/safeguarding permission for this field.

**Impact**  
A staff actor with student directory read permission but without health permission may receive sensitive health/allergy alert summaries. Emergency response needs can justify a narrow minimum-necessary projection, but that exception must be an explicit, audited permission/role rule, not an accidental consequence of directory access.

**Required direction**  
Split emergency contact identity/phone data from clinical alert data. Gate clinical alert projection behind a dedicated health/emergency-response capability, return only the minimum necessary alert, and add negative tests for student-record-only roles.

### HIGH-08 — Student portal context does not check profile active status

**Evidence**
- `resolveStudentSessionContext` loads profile ID, role and tenant ID from `public.profiles` but does not select or validate `profiles.is_active`.
- Student portal bundle and profile-update actions rely on this resolver; student self-row lookup is bound to `students.profile_id = user.id` and tenant, which is good ownership binding, but an inactive profile is not rejected by this helper.

**Impact**  
If a school deactivates a profile without revoking the Supabase Auth session, the student portal context may remain usable. Live session and deprovisioning behavior were not tested.

**Required direction**  
Use the canonical trusted authorization context or explicitly require an active profile, active tenant membership and valid student-to-profile link on every portal request/action. Add tests for inactive/suspended profile and orphaned/foreign profile linkage.

### Additional inventory counts

- `parents.ts`: 22 exported async functions. 21 inspected exports have an internal authorization/ownership check or delegate to an authorization helper; `getParent360Extras` is the unguarded privileged export above. Several exports query sensitive student, fee, health, communication and document data and still need detailed permission/field mapping.
- `health.ts`: 11 exported async functions; each inspected entry point uses one of the four canonical health permissions and privileged pool/admin access. Resource ownership checks and the policy/action permission mismatch need per-operation tests.
- `student-portal.ts`: 15 exported async functions; portal entry points use `resolveStudentSessionContext`. The resolver checks Auth identity, tenant slug and role, and student self lookup by profile_id, but omits profile active status. Staff preview is intentionally separate and must not be confused with student self scope.
- `attendance.ts`: 2 exported async functions; they use canonical attendance permissions and privileged pool queries. Each roster/write must be tested against the teacher's actual section/offering assignment, not just tenant membership.

These findings raise the priority of the parent/health/portal access review. They are not implemented or patched yet; Phase 1 remains open pending the remaining module/API inventory and final design/test plan.


## Phase 1 security findings extension II — 2027-01-01

Inspection of additional student-linked action modules found further privileged entry points and public disclosure concerns.

### HIGH-09 — Student ID-card module exports privileged raw-ID helpers without authorization

**Evidence**
- `src/lib/actions/student-id-card.ts` is a module-level `'use server'` file.
- Exported helpers `readStudentCardSummariesByTenantId(tenantId)`, `readLatestStudentIdCardSummary(tenantId, studentId)` and `readOpenIncidentForStudent(tenantId, studentId)` call the privileged PostgreSQL pool and accept raw tenant/student IDs without an internal auth/ownership check.
- `readOpenIncidentForStudent` returns an incident row including descriptive/resolution fields and student identifiers. The summary helpers expose card serial/status/issuance information.
- `readStudentIdCardConfigByTenantId` is another exported privileged helper; its configuration/signer data also requires an appropriate trusted server-only call boundary.

**Impact**  
Treat these as privileged exported server-action entry points, not private helpers. A caller may be able to request another tenant's student card history or incident information by supplying IDs. Runtime exploitability has not been tested.

**Required direction**  
Move internal raw-ID database helpers into a non-`use server` server-only module and keep them non-exported from the action surface where possible. Any remaining exported action must authenticate and authorize internally, derive tenant/student ownership from trusted session context, and apply the correct ID-card/incident permissions. Add negative cross-tenant and arbitrary-student-ID tests.

### MEDIUM-06 — Public ID-card verification returns more student information than its stated privacy contract

**Evidence**
- Exported `verifyPublicStudentIdCard` is intentionally public and documents that it exposes “zero student PII”.
- Its response includes full name, admission number, avatar URL, class, section, house, academic year, card serial, issue/expiry/revocation information and open missing/stolen incident alert. The query can be keyed by admission number or card serial.
- No rate-limiting/abuse-control enforcement is visible in this function; infrastructure-level protection was not inspected.

**Impact**  
A person who knows or can guess a valid admission number/card serial can retrieve a detailed student identity and school-placement profile. The response contradicts the stated privacy contract and reveals incident status.

**Required direction**  
Define the minimum public verification payload (prefer valid/invalid/revoked status, school identity and minimal card metadata only); remove student name/photo/house/class/admission number and sensitive incident details unless explicitly required and approved. Add anti-enumeration/rate-limit controls at the API boundary and tests for exact-match behavior and response minimization.

### Cross-module inventory extension

- `discipline.ts`: 10 exported functions. Most use `students.records.view` or `students.welfare.manage` and privileged pool access. `getPortalConductRecords` is a custom portal reader and needs parent/student relationship scope and released/confidential-case checks verified end-to-end.
- `documents.ts`: 6 exported functions; use canonical `documents.records.view/manage` guards (one transition function delegates). File download authorization, parent/student ownership and storage object tenant boundaries remain to be verified.
- `allocations.ts`: 9 exported functions; core operations use `students.records.view/manage`; `commitAutoAllocationPlan` delegates to guarded `bulkAllocateStudents`. Verify section/academic-year/student ownership and transaction semantics.
- `transfers.ts`: 4 exported functions; canonical student view/manage guards and privileged SQL. Verify student lifecycle update, current enrollment, finance balance, destination tenant and audit-history atomicity.
- `promotions.ts`: 4 exported functions; canonical student view/manage guards and privileged SQL. Verify assignment/academic-year ownership, promotion transaction and reversal semantics.
- `graduation.ts`: 31 exported functions; canonical graduation permissions and privileged access. Student identity/enrollment reads are present; verify tenant and student ownership in every query, especially certificate verification/public endpoints and candidate bulk operations.
- `student-id-card.ts`: 16 exported functions; guarded admin actions coexist with the raw-ID unguarded helpers described in HIGH-09 and intentionally public verification described in MEDIUM-06.
- `portal-lifecycle.ts`: 1 exported server action authenticates the Supabase user and derives student/parent rows by `profile_id`, but does not check profile active status; include it in HIGH-08 remediation.
- `examinations.ts`: 36 exported functions use canonical exam permissions and privileged access. Transcript/report-card/merit/analytics consumers include student data; complete row-scope and projection mapping is still required.

Phase 1 is still PARTIALLY COMPLETE. This extension records source-level entry points and issues; it does not establish runtime exploitability, current live grants, or full review of every query inside each module.


## Phase 1 route-guard verification — 2027-01-01

The admin/student/parent layout guards were inspected to verify whether route protection compensates for direct page reads. `src/app/[tenant]/admin/layout.tsx` calls `requireSchoolAdmin`; the student and parent layouts call `requireStudent` and `requireParent`. These route guards all delegate to `requireTenantRole` in `src/lib/auth/guards.ts`.

**Additional HIGH-08 evidence:** `requireTenantRole` selects `profiles.id, full_name, role, tenant_id, requires_password_change` but not `profiles.is_active`, and does not reject inactive profiles. Therefore the route layouts themselves do not enforce active-profile status. `resolveStudentSessionContext` similarly omits `is_active`; `getPortalGraduationStatus` and `getPortalConductRecords` authenticate the Supabase user and bind rows by profile/parent relationship but do not check profile active status. This is a shared route and portal authorization gap, not merely a student portal helper issue.

**Correction to earlier wording:** the Admin Student Directory and Student Detail pages are protected by the admin layout's `requireSchoolAdmin` route guard. They are not unguarded routes. However, the guard's inactive-profile omission remains, and the pages still issue direct session-client queries/projections rather than the planned guarded, minimal server read path. RLS remains independently necessary because direct PostgREST access is not limited to those UI routes.


## Phase 1 permission-matrix cross-check — 2027-01-01

The canonical `BASE_ROLE_PERMISSIONS` and `FUNCTIONAL_ASSIGNMENT_PERMISSIONS` in `src/lib/auth/permissions-registry.ts` were cross-checked against the parent module's shared read guard.

### HIGH-10 — Parent/family workspace authorization is too broad for parent, finance and health data

**Evidence**
- `authorizeParentsRead` in `src/lib/actions/parents.ts` authorizes either `students.records.view` or `students.records.manage` at the requested tenant, without a parent-specific resource or relationship scope.
- The canonical role matrix grants `exam_officer` `students.records.view` at school scope, but does not grant parent-specific access or `finance.invoices.view` / health permissions.
- Parent workspace exports using this helper include `getFamilyGroupsWorkspace` (parent contacts, children and outstanding fee balances), `getRelationshipsWorkspace` (parent contact data and relationship edges), `getParentPortalApprovalsWorkspace`, `getEmergencyContactsWorkspace` (including medical alerts), `getParentCommunicationsWorkspace`, and `getGatePassRoster`.
- `getParentPortalWorkspace` treats successful `authorizeParentsRead` as `isAdmin`; if no own active parent record exists, it enters `admin_preview` mode and can select a caller-supplied `adminPreviewParentId` or default to a tenant household. The resulting workspace queries children, attendance, grades, invoices/payments and health-alert summaries. An exam officer with school-scoped `students.records.view` can therefore satisfy the current helper despite lacking the distinct finance/health permissions.

**Impact**  
A school-scoped exam officer may obtain family contact/relationship data, fee balances/payments, parent communications, and health alerts through privileged parent workspace actions beyond their canonical entitlements. This is a scope/permission escalation in the parent module. No runtime call was attempted.

**Required direction**  
Do not use `students.records.view` as a proxy for parent-directory or parent-portal administration. Define separate parent/family read/manage and preview capabilities (or an explicitly constrained equivalent using existing canonical permissions) and apply field-specific finance/health/document permissions to nested data. Admin preview must be limited to designated school/org admins and must validate target parent ownership. Parent self-service must derive the caller's parent row and child links from the authenticated profile and must not accept arbitrary parent IDs as authority. Add a negative exam-officer test and per-role nested-data tests.

### HIGH-07 role-matrix clarification

The emergency contact medical-alert leak is confirmed for `exam_officer`: the role has school-scoped `students.records.view` but does not have `health.records.view`. Thus the existing `authorizeParentsRead` gate can pass for the emergency workspace while omitting the health permission check. This is not merely a future-drift concern.


## Phase 1 student ID-card schema fallback finding — 2027-01-01

### HIGH-11 — Runtime ID-card helpers create public tables without applying RLS or migration safeguards

**Evidence**
- `src/lib/actions/student-id-card.ts` defines `ensureStudentIdCardsTable(pool)` and `ensureIncidentAndAccessTables(pool)`.
- These functions execute `CREATE TABLE IF NOT EXISTS` and index DDL at runtime for `student_id_cards`, `student_id_card_incidents` and `student_id_card_access_logs`.
- The runtime DDL does not enable RLS, create the migration-defined policies, add all migration-defined tenant-integrity protections, or verify table grants. The migration files 072/073 do define RLS/policies, but the runtime fallback is not equivalent.
- `verifyPublicStudentIdCard` calls `ensureIncidentAndAccessTables`, so a public verification request can reach this runtime schema-creation path if the tables are absent. Other exported helper/action paths also call these ensure functions.

**Impact**  
If the relevant migrations have not been applied, runtime requests can create tables without the intended RLS boundary and with schema/integrity behavior different from the authoritative migrations. This also makes application requests mutate production schema at runtime and creates a migration-order race. Actual live migration state and table grants were not queried.

**Required direction**  
Remove runtime CREATE TABLE/INDEX fallbacks from application request paths. Treat migrations 072/073 as the only schema authority; fail closed with a controlled migration-required error when tables are absent. Add source-contract tests that prohibit runtime DDL in application modules and PostgreSQL tests proving the migration-created policies/grants/tenant constraints. Do not execute any live migration as part of this task without separate approval.


## Phase 1 parent relationship-scope finding — 2027-01-01

### HIGH-12 — Canonical parent authorization treats every student-parent link as full verified-child authority

**Evidence**
- `resolveAuthorizationContext` in `src/lib/auth/authorization-context-resolver.ts` loads a parent row by `profile_id` and tenant, but does not require `parents.is_active = true`.
- It then selects every `student_parents.student_id` for that parent/tenant without filtering relationship type, `is_primary`, `is_emergency_contact`, or any explicit portal capability/consent state.
- `authorization-engine.ts` grants parent self-scoped access to a target student whenever `target.ownerId` appears in `verifiedChildStudentIds`.
- The parent portal UI/service already distinguishes `parent_guardian`, `sponsor`, `emergency_contact` and `authorized_guardian`, with different academic/attendance/fee/health redaction rules. Those relationship-specific restrictions are not represented in the canonical trusted authorization context.

**Impact**  
An active parent-role profile linked only as an emergency contact or other limited relationship may be treated by the general authorization engine as a full verified parent of that student. An inactive parent record may also contribute child IDs. Any action using a student resource with parent self-scope can consequently over-authorize access beyond the portal role redactions. This is a source-level authorization inconsistency; no exploit was attempted.

**Required direction**  
Resolve parent relationship capabilities from trusted database state, requiring an active parent record and an explicit authorized relationship type/consent/status. Carry typed relationship grants/capabilities—not a flat student ID list—into the authorization context, and evaluate each permission against the relationship's allowed data domains. Ensure sponsors, emergency contacts and authorized guardians receive only their defined capabilities. Add PostgreSQL and authorization-engine tests for each relationship type, inactive parent, revoked/deleted link, unrelated child and cross-tenant link.


## Architecture governance update — 2027-01-01

- Corrected the ADR-0007 approval section in `.ai/02-ARCHITECTURE/DECISIONS.md` so its Approval paragraph matches the approved status and owner authorization recorded above. ADR-0007 remains APPROVED for the general hybrid student RLS design.
- Added **ADR-0007A — Parent Relationship Capability and Family Data Boundaries**, status **PROPOSED / owner approval pending**. This is required because the newly confirmed parent role/relationship escalation requires typed relationship capabilities and may require new canonical parent/family permission keys. The approved ADR-0007 does not silently authorize changing the canonical role entitlement matrix.
- Continue Phase 1 read-only inventory while ADR-0007A is pending. Do not implement parent relationship/permission changes until the owner accepts or revises ADR-0007A. No live Supabase operation is authorized.


## Phase 1 discipline access finding — 2027-01-01

### HIGH-13 — Discipline module uses student-read permissions and tenant-wide teacher RLS instead of discipline/assignment scope

**Evidence**
- `getDisciplineWorkspace`, `getStudentDisciplineSummary` and `getTeacherBehaviourWorkspace` authorize with `students.records.view`, then use privileged pool queries to return discipline incidents and/or student rosters. The canonical registry has distinct `discipline.records.view` and `discipline.records.manage` permissions; the role matrix grants discipline view/manage to school/org/super admins, not exam officers.
- The canonical `exam_officer` role has school-scoped `students.records.view` but no `discipline.records.view`; it can therefore pass the current broad read guard and retrieve tenant-wide non-confidential discipline incidents through privileged actions.
- Migration `061_discipline_module.sql` creates `Teachers view non-confidential discipline incidents` with only tenant equality + `is_teacher()` + non-confidential/reporter predicate; it does not constrain the teacher to assigned student/section/offering rows.
- The same migration creates `Teachers insert minor discipline incidents` with tenant equality + `is_teacher()` and sanction-type exclusion, but no active assignment or student-scope predicate. Teacher case-note SELECT is likewise tenant-wide for non-confidential notes; INSERT permits any tenant teacher.

**Impact**  
A teacher can directly query non-confidential discipline incidents/notes for unrelated students across the tenant and insert minor incidents against unrelated students if the underlying table grants permit. An exam officer may obtain discipline workspace data through a student-record permission despite lacking the dedicated discipline view permission. This conflicts with canonical scoped welfare/discipline entitlements. Runtime table grants/exploitability were not tested.

**Required direction**  
Use dedicated discipline permissions for school-wide discipline workspace access; use scoped `students.welfare.manage`/appropriate assignment capability for teacher operations on assigned students only. Replace tenant-wide teacher policies with trusted assignment/section/student predicates for SELECT and INSERT; constrain case notes similarly and preserve confidential-note separation. Add non-service-role PostgreSQL 17 tests for unassigned teacher, assigned HOD/Form Master/Subject Teacher/Assistant Teacher, exam officer without discipline permission, reporter-only confidentiality, and cross-tenant denial.


## Phase 1 parent-link integrity finding — 2027-01-01

### HIGH-14 — Parent and student-parent RLS policies permit tenant-wide relationship creation and mutation

**Evidence**
- Migration `016_parents_sponsors.sql` creates parent INSERT/UPDATE/DELETE policies and student_parents INSERT/UPDATE/DELETE policies based only on tenant equality (or org-admin child-tenant expansion). They do not restrict writes to designated school/org administrators or require the acting parent profile to match the `parent_id` row.
- The same policies permit tenant-wide SELECT, allowing tenant users to enumerate parent contacts and relationship edges.
- The authorization resolver trusts `parents.profile_id` and every matching `student_parents` row to build `verifiedChildStudentIds`. A forged parent row or relationship edge can therefore feed the authorization engine's parent self-scope.
- Migration 016 defines simple FKs to `students(id)` and `parents(id)`, but the inspected migration does not add composite tenant-aware FKs or a tenant-integrity trigger for the junction row. Effective table grants were not queried.

**Impact**  
If authenticated table grants permit these writes, a tenant user may create a parent record bound to their own profile, link that record to an unrelated student, or rewrite another parent/link row. Since the resolver trusts those rows, this creates a potential parent-child self-elevation path. Tenant-wide reads also expose family relationship and contact data to unrelated tenant users. Cross-tenant junction-row integrity is not guaranteed by the simple FKs alone.

**Required direction**  
Restrict parent and relationship-edge mutations to authorized administrative server paths/RPCs; deny direct parent-role INSERT/UPDATE/DELETE on these tables. Require relationship creation to validate both parent and student belong to the same tenant, record actor/reason/effective dates, and preserve history on revocation. Add composite tenant-aware FKs or equivalent fail-closed integrity triggers after validating existing data. Parent self-service may update only its own approved contact fields through a guarded action; it cannot change profile binding, student_id, parent_id, relationship type or capability flags. Add PostgreSQL 17 tests for forged links, parent-row hijack, edge rewrites, foreign-tenant IDs and ordinary parent write denial.


## Phase 1 test-coverage cross-check — 2027-01-01

The relevant test files were inspected to distinguish source-contract/unit coverage from actual PostgreSQL boundary coverage.

- `tests/security/rls-database-boundary.test.ts` is the PostgreSQL 17 RLS suite enforced by TASK-0009, but its current fixture/tests do not create or assert `students`, `class_enrollments`, `parents` or `student_parents` rows. The student/parent RLS gap is therefore not closed by TASK-0009.
- `tests/security/enrollment-rpc-security.test.ts` does test the admissions `enroll_applicant` RPC and verifies student/parent creation, tenant checks and idempotency, but it is not a general RLS matrix for student or parent tables.
- `tests/student/student-portal.test.ts` is a source-contract/UI test; it does not run a real database authorization matrix and does not assert inactive profile denial.
- `tests/health/health-module.test.ts`, `tests/discipline/discipline-module.test.ts`, `tests/documents/documents-module.test.ts`, `tests/allocations/allocation-transfers.test.ts` and `tests/graduation/grad-001-lifecycle.test.ts` include unit/static source/migration assertions but do not run the full authenticated multi-tenant RLS role/operation matrix required by ADR-0007.
- No dedicated parent module test file exists in the current test tree. Parent portal relationship semantics, admin preview, parent data redaction, and forged relationship writes lack focused tests.
- `tests/student/student-id-card-and-settings.test.ts` claims public verification exposes zero PII but only asserts that email/phone/guardian/health/DOB/address columns are not selected. It does not assert that returned `full_name`, `admission_number`, `avatar_url`, `class_name`, `section_name`, `house_name`, academic year and incident status are absent. The current test therefore misses the MEDIUM-06 disclosure.

**Testing disposition:** add dedicated PostgreSQL 17 non-service-role tests for students, class_enrollments, parents and student_parents to the existing CI harness. Add action-level negative tests for HIGH-06 through HIGH-14 and update public ID-card verification contract tests to assert the entire response shape. Static regex assertions alone are insufficient for the RLS boundary.


## Phase 1 inactive-profile RLS helper finding — 2027-01-01

### HIGH-15 — Existing RLS identity helpers do not reject inactive profiles

**Evidence**
- Migration 001 defines `public.get_user_tenant_id()` by selecting `profiles.tenant_id` for `auth.uid()` without checking `profiles.is_active`.
- `public.is_super_admin()` likewise checks only ID + role. Migration 003 defines `public.is_school_admin()` checking only ID + role; migration 014 defines `public.is_org_admin()` checking only ID + role. None of these helper predicates checks `profiles.is_active` in the inspected source.
- Existing student/enrollment and parent RLS policies call these helpers and tenant predicates. Thus inactive profile sessions may continue to satisfy RLS predicates when Auth sessions remain valid and table grants permit access.
- Application route guards `requireTenantRole` also omit `is_active` (HIGH-08), so route and database layers share the same lifecycle enforcement gap.

**Impact**  
Deactivating a profile does not reliably revoke its tenant identity or admin-role RLS predicates. This can preserve direct PostgREST access after the product considers the account inactive. Live session revocation and effective table grants were not tested.

**Required direction**  
Create a single trusted active-principal predicate (or harden the existing helpers with backward-compatible semantics) that checks authenticated user, active profile, tenant membership and role. Apply it consistently in route guards, RLS helpers, privileged action authorization and parent relationship resolution. Add PG17 tests for inactive admin, inactive teacher, inactive student, inactive parent and still-valid Auth JWTs.


## Phase 1 student-linked academic and finance RLS finding — 2027-01-01

### HIGH-16 — Tenant-wide SELECT exposes attendance, grades and fee records; teachers can mutate all attendance/grades

**Evidence**
- Migration `002_school_modules.sql` creates tenant-wide SELECT policies on `attendance`, `grades`, `fee_invoices` and `fee_payments` using only `tenant_id = get_user_tenant_id()`.
- Migration `007_academics_rls_refactor.sql` replaces teacher management policies but retains the tenant-wide SELECT policies. It grants `FOR ALL` on attendance and grades to any same-tenant `school_admin` or `teacher`, without consulting active `school_staff_assignments`.
- Canonical permissions in `permissions-registry.ts` are narrower: students/parents have self scope for attendance/finance; teachers receive class/offering/department scope for attendance/grades; exam officers and vice principals have school-scoped academic permissions but not finance invoice view.
- No later inspected migration 008–077 replaces these base attendance/grades/fee invoice/payment policies.

**Impact**  
An authenticated student or parent can query attendance, grades, invoices and payments for other students in the same tenant through direct PostgREST if table grants permit. Any teacher can directly read and mutate attendance/grades for all students in the tenant, beyond active teaching assignments. An exam officer can directly read tenant-wide fee invoices/payments despite lacking `finance.invoices.view`. This is a wider linked-data exposure than the base student row alone. Effective grants and runtime exploitability were not inspected.

**Required direction**  
Extend the scope-aware boundary beyond `students`/ `class_enrollments`: self/verified-parent relationship predicates for attendance, grades and fee records; assignment-aware teacher reads/writes for attendance/grades; finance-specific permission checks for invoices/payments; separate INSERT/UPDATE/DELETE semantics and no teacher tenant-wide mutation. Preserve parent/student portal features through explicit self/relationship-scoped views/RPCs or guarded server reads. Add PG17 authenticated role/operation tests for each table and each tenant.


## ADR-0007A scope update — 2027-01-01

ADR-0007A has been expanded and retitled **Parent Relationship Capabilities and Connected Student Data Boundaries**. Its proposal now includes the related attendance, grades, fee invoices/payments, discipline/welfare, health and ID-card/security row scopes discovered in HIGH-07, HIGH-10, HIGH-12 through HIGH-16. It remains PROPOSED and awaits owner approval. This avoids creating separate overlapping ADRs for each linked table family while keeping the approved ADR-0007 hybrid student RLS decision intact.


### MEDIUM-08 — Health RLS omits Vice Principal despite canonical health.records.view grant

Migration 057's health SELECT policies allow only school_admin/org_admin/super_admin. The canonical TypeScript role matrix explicitly grants `vice_principal` school-scoped `health.records.view` (and the health test asserts that grant), but the SQL policies do not include `is_vice_principal()`. Health Server Actions use privileged pool access after the canonical guard, so those paths may work while direct authenticated RLS reads by a Vice Principal fail. Align the SQL read predicate with the canonical view permission while keeping all health writes denied to Vice Principal; add a PostgreSQL 17 allow-read/deny-write test. This is an access inconsistency, not evidence of unauthorized disclosure.


## Phase 1 privileged student projection finding — 2027-01-01

### HIGH-17 — General student-read Server Actions return all student columns, including health data, to exam officers

**Evidence**
- `getStudents` and `getStudentById` in `src/lib/actions/students.ts` authorize only `students.records.view` at the tenant target, then query `SELECT * FROM students` through the privileged PostgreSQL pool or service-role Supabase client.
- The normalized `StudentRecord` includes general identity/contact fields and legacy sensitive fields such as blood group and `medical_notes` (and other guardian/personal details).
- The canonical permission matrix grants exam officers school-scoped `students.records.view` but does not grant `health.records.view`. Therefore these privileged actions can return health fields to an exam officer without health authorization. Similar concern applies to any role with school-scoped student view but no health permission.
- The Student Directory page itself is behind `requireSchoolAdmin`, but these exported actions are a separate server-action boundary and must authorize/project data independently.

**Impact**  
The action guard's broad school-scoped student permission plus `SELECT *` bypasses field-level health separation. This is an application-level privileged-read exposure even if the base student RLS is corrected.

**Required direction**  
Replace `SELECT *` with explicit minimal projections. General student read returns only fields needed for the authorized directory task; health data is fetched separately through health-permission-guarded actions. Add negative action tests proving exam officers and other non-health roles never receive blood group, medical notes, allergies or clinical fields; include server-action tests for both pool and admin-client fallback paths.


## Phase 1 additional migration and database-boundary inventory — 2027-01-01

### Repository migration inventory
- The current repository tree contains 82 SQL migration files under `school-saas/supabase/migrations`. Migration filenames include duplicate sequence prefixes (018, 022, 024, 054 and 062); the migration runner's filename-order behavior and duplicate-prefix handling remain a compatibility risk to include in the implementation plan.
- Confirmed authoritative student and connected-table policy definitions in migrations 002 and 007: tenant-wide SELECT remains on `students`, `class_enrollments`, `attendance`, `grades`, `fee_invoices` and `fee_payments`; migration 007 adds same-tenant teacher `FOR ALL` on attendance and grades and same-tenant school-admin/teacher `FOR ALL` on students/enrollments. No inspected later migration replaces these base policies.
- Migration 016 enables RLS on `parents` and `student_parents` and defines tenant-only SELECT/INSERT/UPDATE/DELETE policies. This corroborates HIGH-14; effective deployed table grants were not queried.
- Migration 047 adds security-definer staff-assignment predicates and explicit function grants/revokes for those helpers. It does not provide a complete student-row scope predicate. Its helpers use `SECURITY DEFINER`; every future helper must have fixed `search_path`, safe ownership, least-privilege execute grants and explicit tenant checks.
- Migration 046 explicitly revokes PUBLIC execute and grants authenticated/service_role execution for selected security-definer identity helpers. Earlier migrations 001, 003 and 014 define security-definer identity helpers; active-profile checks are absent from the reviewed helper bodies (HIGH-15). Function ACLs and ownership across the entire schema still require exhaustive catalog-level review in a disposable schema or source inventory; no live catalog access was performed.
- Migration 048's `enroll_applicant(UUID, UUID)` is SECURITY DEFINER and explicitly revokes execution from PUBLIC, anon and authenticated, granting it only to service_role. This means caller trust and server-side authorization/tenant validation are critical and must remain in the action/RPC review. The fallback path documented under HIGH-03 remains unsafe.
- Migration 057 enables RLS on health tables and separates view/manage policy names, but policy role predicates require alignment with canonical health permission grants (MEDIUM-08). Migration 058 similarly defines admin-only document policies. Migration 061 teacher discipline policies remain tenant-wide for non-confidential reads/minor inserts (HIGH-13). Migrations 072/073 add ID-card, incident and access-log RLS policies; runtime DDL in the action module remains inconsistent with migration-only schema governance (HIGH-11).
- Repository source inventory found no clear evidence in the inspected migration files of broad explicit `GRANT ON TABLE` statements or `ALTER DEFAULT PRIVILEGES` statements. This is **not proof that effective grants are absent**: Supabase/PostgreSQL default ACLs, ownership, role membership, schema privileges and platform-managed grants must be inspected in a disposable PostgreSQL 17 environment. Live grants are intentionally not queried.

### Views, RPCs and privileged boundaries
- Relevant security-definer RPCs include the initial identity helpers (001/003/014), school creation (004), applicant enrollment (017 and hardened replacement 048), staff-assignment predicates and organization subtree helper (047), and later tenant-integrity/lifecycle triggers. Each requires an explicit caller/execute-grant review and tenant/resource validation; do not treat SECURITY DEFINER as an authorization mechanism by itself.
- The current migration source review did not establish any dedicated student-directory view that safely replaces the base-table query. Do not assume a view exists or is RLS-safe without inspecting its definition, owner, `security_invoker` behavior, grants and underlying predicates.
- No live Supabase schema, role membership, grants, default privileges, function ACLs, view definitions or deployed migration state has been inspected. Those are explicitly NOT VERIFIED.

### Remaining Phase 1 exit work
- Complete export-by-export inventory of direct reads/writes across student, parent, portal, health, attendance, grade/exam, finance, discipline, documents, allocation/transfer, graduation and admissions paths.
- Resolve each action's actual permission check, tenant/resource predicates, selected fields, session versus privileged client, and whether authorization precedes privileged access.
- Inspect complete function/view/RPC definitions and grants in repository migrations, including duplicate migration prefixes and migration-runner semantics.
- Build the compatibility matrix and staged PostgreSQL 17 tests before changing policies. Do not implement blanket tenant-policy replacements.

**Status:** Phase 1 remains PARTIALLY COMPLETE. This addendum is repository-source evidence only; no local execution, live database catalog query, runtime exploit test or browser verification was performed.


## Phase 1 exported-action and privileged-query inventory — 2027-01-01

### Student directory and lifecycle actions
- `getStudents` and `getStudentById` each call `authorizeServerAction('students.records.view')` and constrain privileged queries by tenant ID. However, both use `SELECT *` / `.select('*')`, returning the full student row to every caller with student-read permission, including health and sensitive guardian/contact columns. The service-role fallback preserves the same broad projection. This confirms HIGH-17 and means remediation must update both PostgreSQL-pool and Supabase-admin fallback paths.
- `addStudent` and `updateStudent` have server-action authorization, but the manual creation flow still has separate student/enrollment writes and does not use the canonical parent junction model (MEDIUM-01/02). Their transactionality and Supabase error handling require targeted review before changes.
- `deleteStudent` requires `students.records.manage` but explicitly deletes class enrollments and then the student. This remains a destructive history-loss path (HIGH-02); replace the user-facing operation with a non-destructive lifecycle/archive command. Do not invoke the current action on real student records.
- `toggleStudentActive` updates only `students.is_active`, not `lifecycle_status`, confirming HIGH-04. It should be retired or translated to a validated lifecycle transition.
- Student directory filtering/pagination is partly implemented in `getStudents` (bounded limit up to 500, tenant-scoped query and count) but the directory page's previously identified unbounded loading/client-side pagination path must be reconciled against all callers. Do not assume this action is the only page access path.

### Parent/family actions
- Most exported parent workspace actions inspected use shared authorization helpers; however, `authorizeParentsRead` maps family access to generic `students.records.view` or `students.records.manage`, confirming the over-broad domain coupling in HIGH-10. `authorizeParentsManage` also uses student-record manage rather than a family relationship permission.
- `upsertStudentParentRelationship` and `deleteStudentParentRelationship` do perform an action-level manage check and tenant ownership check for parent/student IDs on upsert. Their direct privileged writes still require the ADR-0007A relationship-capability and lifecycle rules; deletion should preserve history/revocation rather than physically remove the link.
- `getParent360Extras` is exported from the module-level `'use server'` file and takes caller-supplied tenant, parent, profile and student IDs. It performs privileged pool queries without its own authentication or authorization check. This independently confirms HIGH-06. It must be moved into a non-action server-only module or receive a complete independently enforced auth/scope contract.
- `getParentPortalWorkspace` authenticates the Supabase user and checks a same-tenant active parent record for parent self-service, but its admin preview path is currently derived from `authorizeParentsRead`, which is generic student-read/manage. This confirms HIGH-10. Admin preview must use dedicated designated admin permissions; the caller-supplied preview parent ID must be validated against that authority.
- Parent relationship context resolution currently queries linked student IDs only and does not load relationship type, active/revoked/expiry state or parent active status. This confirms HIGH-12; the resolver's output must become typed, server-derived capabilities rather than a flat ID allowlist.

### Student portal session and action paths
- `resolveStudentSessionContext` reads the profile role and tenant, then allows student or staff-preview sessions without checking `profiles.is_active`. It also selects a full student row using `SELECT *`. This independently confirms HIGH-08 for student portal access and reinforces the need to minimize sensitive projections.
- Student portal profile update and password-change actions rely on this resolver. Fixing the shared resolver must fail closed for inactive profiles and must not inadvertently break the limited staff-preview workflow.
- Parent and student portal flows use privileged PostgreSQL queries after identity checks. For every such path, verify active profile/parent status, exact tenant and ownership predicates, and relationship capabilities before any child data is loaded. A successful Auth lookup alone is not the application's full authorization decision.

### Connected module action boundary summary
- Attendance: exported workspace read and section attendance save actions use `authorizeServerAction`; queries use privileged pool. Review teacher assignment scope and operation-level permission checks against RLS (HIGH-16).
- Health: exported actions generally use health-specific authorization helpers; overview reads multiple health tables through privileged pool/admin clients. Review all branches for same-tenant student ownership and role/permission parity, including vice-principal read parity (MEDIUM-08). Health data must not flow through generic student actions.
- Discipline: workspace, student summary, teacher workspace and mutation actions are exported server actions with authorization calls, but several reads use student-read rather than discipline-specific permission, and privileged pool access bypasses RLS (HIGH-13).
- Documents: overview, create, upload, metadata, status and download actions have explicit authorization calls and use privileged clients. Review storage object path tenant binding, document subject authorization, and access-log integrity; the presence of an action guard alone does not prove row/object-level authorization.
- Allocations and transfers: exported workspace/mutation actions generally have authorization calls and tenant-scoped privileged SQL. Review assignment/transfer state transitions, dual control and student lifecycle consistency; no conclusion of full safety is made from this source inventory.
- Graduation: inspected exported actions consistently use permission-specific authorization calls and tenant-scoped privileged SQL. Continue to validate candidate/student relationships, state transitions, concurrency and certificate access; no runtime verification performed.

### New finding
- **HIGH-18 — Student portal privileged data access is not bound to active profile state.** The portal resolver loads the authenticated user's profile without selecting or checking `is_active`, then uses a privileged pool to load student data and power subsequent actions. A still-valid Auth session for a deactivated profile may therefore retain access. This overlaps HIGH-08 but is recorded separately as the student-portal privileged-query impact; remediate through one shared active-principal resolver and cover portal bundle plus mutation actions with negative tests. Avoid double-counting it as a distinct root cause in final severity totals.

### Phase 1 exit status
The exported-action inventory is materially advanced but not complete. Remaining work includes exhaustive exported-action coverage for admissions, exam/grade actions, parent communications and documents/storage, portal actions beyond the shared resolver, every relevant permission key/role assignment, and repository-wide SQL function/view/ACL inspection. No live catalog access, browser verification, exploit test or local test execution was performed. **Phase 1 remains PARTIALLY COMPLETE.**


## Phase 1 admissions and examination action inventory — 2027-01-01

### Admissions actions
- The admissions module centralizes tenant/permission checks in an internal authorization helper; exported actions include applicant creation, stage progression, interviews, assessments/evaluations, rejection, document/fee verification, bursary settings, allocation/matriculation and credential regeneration. The helper's exact permission mapping and every action's placement of authorization before privileged queries remain to be cross-checked in the detailed action matrix.
- `allocateAndMatriculateApplicant` is a critical transition path. Existing HIGH-03 remains: a lifecycle-error fallback to direct student insertion bypasses the canonical enrollment RPC invariants and can leave applicant/student/parent/Auth/history state inconsistent. Remove the fallback; use one authoritative, idempotent transactional DB command, with recoverable Auth provisioning after commit.
- Credential regeneration uses an admin Supabase client. Verify tenant-scoped applicant lookup, ownership of the linked student/profile, duplicate identity handling and audit logging before considering this path safe.

### Examination and academic records actions
- The examination module exposes a broad set of server actions for sessions, schedules, approvals, malpractice, appeals, publications, invigilation, marks, gradebooks, analytics, report cards and transcripts. Inspected exports generally call `authorizeServerAction` or `requireServerActionAuthorization` before using a privileged PostgreSQL pool/admin client.
- Several read actions use `SELECT *` on exam-domain tables, so their selected fields and permission scopes require explicit review. Tenant predicates are present in inspected top-level queries, but tenant scope alone does not establish student/parent/teacher assignment scope or protect joined records.
- The examination actions are a separate access path from base `grades`/attendance policies. Include exam marks, results, approvals, appeals, report cards and transcript artifacts in the student-connected-data authorization matrix; don't assume exam module permission checks repair base-table PostgREST exposure.
- Existing TASK-0007/ADR scope and role matrix must be preserved. Changes must not accidentally grant exam officers parent/family, health, discipline or finance access. The prior HIGH-01/HIGH-16 and HIGH-17 boundaries remain relevant to exam screens that consume student records.

### Action-inventory limitations
- This is an exported-symbol and representative guard/query scan, not a complete proof of each action's query-level tenant predicate, object ownership, state transition, transactionality, or all early-return/error branches.
- No app tests, typecheck, build, runtime/browser workflow, live DB catalog query or exploit attempt was performed during this read-only inventory.
- Next discovery output must be a per-action matrix (export, permission, principal scope, resource predicate, client privilege, sensitive projection, mutation/transaction, tests), not another unstructured list of source matches.

**Phase 1 remains PARTIALLY COMPLETE.**


## Phase 1 evidence reconciliation — active-principal controls and canonical permissions

A second-pass cross-check found that part of the original HIGH-15 finding was already remediated by migration 046 and must not be carried forward as an unresolved defect:

- Migration 046 replaces `get_user_tenant_id()`, `is_super_admin()`, `is_school_admin()`, `is_org_admin()` and `is_teacher()` with SECURITY DEFINER helpers that explicitly require `profiles.is_active = true`, set a fixed `search_path = public`, disable row security within the helper, and explicitly revoke PUBLIC execute / grant authenticated and service_role execution.
- The enforced PostgreSQL 17 RLS suite already includes a negative test asserting `get_user_tenant_id()` returns NULL for a deactivated profile.
- `resolveAuthorizationContext` also selects `profiles.is_active` and returns a fail-closed inactive context before loading assignments or parent links.

**Correction:** remove the broad statement that the core identity helper functions still omit active-profile checks. The residual inactive-profile risk is narrower and remains in direct privileged paths such as `resolveStudentSessionContext` in `student-portal.ts`, which does not select/check `is_active`, and any role guards that do not use the shared authorization context. HIGH-08 remains for those paths. HIGH-15 should be re-scoped to any remaining helper not covered by migration 046, rather than describing the five hardened helpers as vulnerable. No exploitability claim is made.

### Canonical permission registry cross-check
- Canonical registry already defines distinct `students.records.view/manage`, `attendance.records.view`, `attendance.sessions.mark/approve`, `finance.invoices.view/manage`, `health.records.view/manage` and `discipline.records.view/manage` permissions.
- Base student and parent roles have self-scoped student, attendance and finance grants; parent relationship capabilities are not represented as typed child grants in the trusted context.
- Teacher grants are assignment-scoped (department/class/offering) for relevant student and attendance access; exam-officer functional assignments include school-scoped `students.records.view` and `attendance.records.view`. Vice-principal functional assignments include school-scoped health view. This confirms the need to align RLS and privileged actions to the canonical registry rather than broad same-tenant role checks.
- There is no dedicated parent/family permission key in the inspected canonical registry. ADR-0007A implementation must propose the exact permission key(s), scope, and role/functional-assignment entitlement changes before modifying the registry. Do not infer parent-directory access from student-read.

### Test coverage reconciliation
- TASK-0009 RLS tests include active-profile identity helper denial, but current fixtures do not yet include comprehensive authenticated non-service-role tests for students, class_enrollments, parents, student_parents, attendance, grades, fee invoices/payments, health and discipline. Existing inactive-profile coverage must be preserved and extended to portal privileged paths.
- Existing action authorization tests verify generic inactive-context denial, but they do not prove every exported action resolves the live active profile correctly or applies the correct resource/relationship scope.

**Status remains:** Phase 1 PARTIALLY COMPLETE. This reconciliation supersedes any earlier broad claim that migration 046's five identity helpers lack active-profile checks.


## Phase 1 connected action inventory — 2027-01-01 (continued)

This pass reviewed exported action signatures and representative authorization/query paths in admissions, parents, student ID cards, student portal, communications, attendance, discipline, health, documents, transfers, promotions and graduation. It remains a static source review; a full query-by-query matrix and execution tests are still outstanding.

### Admissions — exported action permission map

The internal authorizeAdmissionsTenant helper resolves the requested tenant slug through authorizeServerAction and returns the authenticated user, target tenant ID and session Supabase client. The exported actions use these canonical permission families:

| Exported action | Permission used by the helper |
|---|---|
| createApplicant | admissions.applicants.create |
| progressApplicantStage | Dynamic: enroll for Allocation, approve for Acceptance, manage for other stages |
| scheduleApplicantInterview, scheduleApplicantAssessment, saveApplicantEvaluation | admissions.applicants.evaluate |
| rejectApplicant | admissions.applicants.approve |
| toggleApplicantDocsVerified, toggleApplicantFeeCleared, updateTenantBursarySettings | admissions.applicants.manage |
| allocateAndMatriculateApplicant | admissions.applicants.enroll |
| regenerateApplicantPortalCredentials | Requires separate exact-path review of the credential action and linked profile/student ownership |

The tenant-scoped applicant DB helpers constrain lookups and updates by tenant ID and applicant ID. This is a useful boundary, but the exported transition sequence is not uniformly atomic: applicant updates and history inserts occur as separate operations, and email delivery is a separate side effect. The highest-risk enrollment path remains HIGH-03: remove the lifecycle-error direct-insert fallback and make enrollment idempotent/transactional, with Auth provisioning handled as a recoverable post-commit step. Credential regeneration must independently verify active actor, tenant, applicant, student and linked profile before using the admin client.

### Parent and family actions

- The module's shared read helper tries students.records.view and its manage helper uses students.records.manage. Consequently, family directory, relationship, emergency-contact, parent communication and gate-pass workspace access is still coupled to generic student-record permissions. This confirms HIGH-10 and HIGH-07; the parent/family admin permission and domain-specific nested-data gates must be designed before implementation.
- Relationship upsert/delete actions have an internal manage check and tenant-scoped SQL, but must be aligned with ADR-0007A typed relationship capabilities, active/revoked/expiry state, same-tenant parent/student integrity and append-only relationship history.
- getParent360Extras remains an exported privileged action with caller-provided identifiers and no internal authorization. Caller-side page protection does not protect the independently invocable action (HIGH-06).
- getParentPortalWorkspace performs its own authenticated-user lookup and active same-tenant parent lookup for self-service. Its admin-preview branch still needs a dedicated preview permission and explicit nested permission checks; generic student-read must not confer family preview.
- Parent communications and update-request actions require a full per-export resource/relationship review; the initial guard scan is not evidence that every supplied parent/student ID is authorized.

### Student ID-card actions and portal

- Exported low-level helpers readStudentIdCardConfigByTenantId, readStudentCardSummariesByTenantId, readLatestStudentIdCardSummary and readOpenIncidentForStudent accept raw tenant/student identifiers and use privileged queries without an internal authorization boundary. They should be moved to a non-exported server-only module or wrapped by trusted, caller-specific authorization. Preserve legitimate server-component and student-self use cases with explicit typed entry points (HIGH-09).
- ID-card issue/revoke and incident workflows have some transaction boundaries, but runtime ensureStudentIdCardsTable / ensureIncidentAndAccessTables DDL remains in request paths (HIGH-11).
- The staff card-security workspace and facility scan use students.records.view; this is broader than an explicit ID-card/security capability. Determine whether a dedicated permission is required and prevent unrelated student-read roles from receiving incident narratives or access logs.
- resolveStudentSessionContext still omits profiles.is_active and loads a full student row through a privileged pool (HIGH-08/HIGH-18). Staff preview is a separate high-trust path and must not be confused with student self-service.

### Communications, attendance and discipline

- Communications exports generally call internal helpers before privileged queries. However, template and automation-rule authorization helpers fall back from their dedicated manage permission to communications.broadcast.send. Review whether this fallback intentionally grants template/rule administration to all broadcast senders; if not, separate the entitlements. Audience resolution and parent targeting must use only approved active relationship capabilities, not every tenant parent/student record.
- Attendance workspace reads use attendance.records.view; section attendance writes use attendance.sessions.mark. The write path verifies the section belongs to the tenant and verifies submitted student IDs belong to the tenant. This scan did not yet establish that every submitted student is actively enrolled in the selected section/year, nor that the actor has a current teacher assignment for that section. These remain explicit query-level review and negative-test requirements under HIGH-16, not confirmed additional findings.
- Discipline workspace/student/teacher reads use students.records.view, while create/update/follow-up mutations use students.welfare.manage. The read-side permission mismatch remains HIGH-13. The migration 061 RLS issue is independent: tenant-wide teacher policies can bypass action guards where table grants permit.

### Other connected modules

- Health actions use domain-specific health.records.view/manage, health.visits.manage and health.medications.manage permissions; several mutation paths pass a student or child resource resolver. Continue checking every write for exact resource resolution and tenant binding, and align vice-principal SELECT RLS with the canonical role grant (MEDIUM-08).
- Documents actions use documents.records.view/manage and explicit tenant checks. The remaining review must trace storage bucket/object path construction, signed URL lifetime, document subject authorization, and access-log creation/immutability.
- Transfer actions use student view/manage and tenant-scoped transfer queries. Promotion actions use student view/manage and tenant-scoped run queries. Graduation actions use dedicated lifecycle/session/eligibility/clearance/decision/certificate permissions. These are positive structural observations only; exact student ownership, transaction, concurrency and returned-field review remains necessary.
- Examination actions generally authorize before privileged DB calls, but broad SELECT * projections and student/teacher/parent scope must be reviewed independently of tenant predicates.

### Directory query and pagination reconciliation

The Admin Dashboard Student Directory page performs a direct session-client query of the tenant's students and nested class enrollments. The projection includes DOB, personal contact/address, guardian contact, blood group and medical_notes; this remains a direct exposure path independent of getStudents and its bounded limit. The page then maps all returned rows into initialStudents, and the merged client filters/paginates in browser memory. The action-level getStudents helper does support a limit/offset on its PostgreSQL path, but that does not bound the direct page query. Remediation must replace the direct full-table query with a server-authorized, field-minimized, bounded page loader and ensure client filters do not receive sensitive fields. Health details must be a separately authorized view.

### Remaining Phase 1 work

1. Finish the action-by-action query and field matrix for every exported function in admissions, parents, portal lifecycle, ID-card, attendance, documents, transfers, promotions, graduation and examinations; include all API routes, server components and service-layer call sites.
2. Trace storage object ownership, parent portal nested data, gate-pass/communication recipient derivation, and ID-card scan/report paths.
3. Inspect all relevant SQL policies, function definitions, view definitions, grants, default privileges and role memberships in repository migration/test fixtures. Do not infer effective live Supabase ACLs.
4. Build the role/permission × resource × operation × scope matrix and confirm every RLS policy matches the canonical permission registry and ADR-0007/0007A.
5. Define a disposable PostgreSQL 17 test matrix for student, enrollment, parent relationship, attendance, grade, finance, health, discipline, document and ID-card tables, including tenant crossing, inactive principal, inactive/revoked relationship, wrong assignment, wrong section, and write-denial cases.
6. Confirm compatibility/data preconditions for composite tenant-aware FKs and relationship status/capability columns before drafting migrations.

**Phase 1 remains PARTIALLY COMPLETE.** No application source, SQL migration, infrastructure or live Supabase resource was changed in this pass. No tests, typecheck, build, browser workflow or live catalog query was run.


### HIGH-19 — Admissions stage progression lacks an enforced transition graph and can auto-assert document verification

Evidence: admissions/actions.ts exports progressApplicantStage with a caller-supplied _fromStage that is not used to validate the transition. The action validates only that toStage belongs to a set of stage names, selects permission based on the destination stage, then updates the applicant to that destination. It does not enforce allowed predecessor states or required completion evidence for each transition. In addition, when the stored stage is Verification and the requested destination is Interview, it sets docs_verified=true automatically unless the caller supplies another value. This turns a workflow movement into a document-verification assertion without checking verified document records. Other action paths can also set docs_verified and payment_cleared booleans under admissions.applicants.manage.

Impact: an authorized but lower-privilege admissions actor may skip required stages or screening evidence, and a Verification-to-Interview transition can mark documents verified without a review record. Destination-based permission alone does not prove that the current state and prerequisites permit the transition. Fee clearance is also currently mutable under the generic admissions manage permission; finance/admissions entitlement separation needs explicit product-owner/role-matrix review.

Required remediation:
1. Define a server-owned transition graph and prerequisite predicates; ignore caller-supplied fromStage and compare against a locked/current DB state.
2. Separate document verification from stage progression. Only an explicit authorized verification action backed by document review evidence may set docs_verified.
3. Separate fee clearance from generic admissions management and require the approved finance/bursary permission or documented dual-control workflow.
4. Perform transition, audit-history insert and required related state updates transactionally; make retries idempotent. Deliver emails after commit through a recoverable outbox/job.
5. Add tests for skipped stages, forged fromStage, stale/concurrent transitions, missing document evidence, fee-clearance privilege, cross-tenant applicant IDs and duplicate retries.

Severity: HIGH for the stage/prerequisite and document-verification bypass. Fee-clearance permission separation remains a design question pending the canonical entitlement review. Static source evidence only; no runtime exploit or test was performed.


### Student detail and client workflow trace

- The Admin Dashboard student detail server page performs direct session-client reads of the student profile (including DOB, blood group, address, guardian contacts and medical_notes), class_enrollments, attendance and grades. All are filtered by tenant and student ID, but the route's outer requireSchoolAdmin guard currently omits profiles.is_active and base RLS is tenant-wide for the affected tables. This reinforces HIGH-01, HIGH-08, HIGH-16 and HIGH-17; the detail page is not protected merely because its parent layout checks a role.
- The merged directory client receives the entire initial student array, performs search/filter/page slicing in browser memory, and exposes add/edit/delete/active-toggle/credential-generation actions. It includes blood_group and medical_notes in its edit state. The student detail client also exposes delete, active toggle and medical field editing. UI confirmation dialogs are not authorization boundaries; every server action and database policy must independently enforce lifecycle, health permission and tenant/resource scope.
- The current list tabs model only active/enrolled/inactive. They do not represent the complete lifecycle state machine or enrollment outcome history. Directory and detail pages derive current enrollment from the first row whose academic year is_current, then fall back to the first enrollment; they do not consistently honor class_enrollments.is_current and enrollment_outcome. This remains MEDIUM-04.
- The detail page and directory page have separate data-fetching paths. A correction to getStudents alone will not close the direct page-query path. The implementation plan must centralize a safe server loader and reuse explicit DTO projections across list/detail views.

### Portal lifecycle and student portal action trace

- The student portal's exported bundle and mutation actions reuse resolveStudentSessionContext. That resolver checks Auth identity, tenant membership and student profile linkage, but does not select/check profiles.is_active. It loads the student with SELECT * through the privileged pool. This is the common root for the portal impact already recorded under HIGH-08/HIGH-18; do not double-count it.
- The student portal's staff preview branch selects the first active student in the tenant rather than a caller-supplied student ID. Keep this preview explicitly admin-only and never let its data be reused by student self-service paths.
- Portal profile updates, password changes, assignment submission, leave requests and student chat actions all rely on the shared resolver or related session-derived context. Their object-level checks (assignment ownership, leave state, chat membership, message ownership, attachment paths) require an action-by-action review. A shared active-profile fix is necessary but not sufficient.
- portal-lifecycle.ts derives student ownership from Auth user ID for student mode and parent linkage for parent mode, which is preferable to trusting a supplied student ID. It still needs the same active-profile/active-parent and typed relationship capability checks as the main portal resolver. The caller-supplied portalRole selects the branch and must not itself confer authority; each branch must independently prove the corresponding linked identity and child capabilities.

**No additional distinct root cause is counted here.** These observations expand the impact and required coverage for existing findings HIGH-01, HIGH-02, HIGH-04, HIGH-08, HIGH-12, HIGH-16 and HIGH-17.
