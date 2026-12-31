# Architecture Decisions

## ADR-0001 — AI-EOS authority migration
**Date:** 2026-09-02  
**Status:** Proposed — human acceptance required  
**Authority:** ChatGPT recommendation; human approval required

### Context
The original collaboration model made Codex Chief Software Architect/Project Supervisor. Codex availability is no longer sufficient for the project. The repository must remain provider-independent while preserving Gemini/Antigravity implementation and human final authority.

### Decision
Use ChatGPT as Chief Software Architect and Project Supervisor. Gemini/Antigravity remains Implementation Engineer. GitHub is source of truth. Human retains final authority over merge/release, production, credentials, destructive operations, migration execution and material architecture/security exceptions.

### Consequences
AI-EOS governance can continue without Codex. No application behavior changes are implied by this governance migration.

## ADR-0002 — Canonical `.ai` structure
**Status:** Proposed — human acceptance required

Consolidate duplicate top-level policy files into the AI-EOS categorized structure. Preserve substantive project/security/task history; do not maintain competing active copies.

## ADR-0003 — Canonical RBAC & Contextual Functional Assignment Architecture
**Date:** 2026-09-06  
**Status:** PROPOSED — Supervisory approval required before Phase 2 implementation  
**Authority:** TASK-0007 Architecture Assessment; ChatGPT / Human Project Owner acceptance required  

### Context
SchoolSaaS authorization historically suffered from:
1. Disconnect between application TypeScript roles (`exam_officer`) and PostgreSQL enum values (`user_role` only had 6 roles).
2. Ghost schema references in legacy migrations (`040_academic_calendar_events.sql` referenced non-existent `public.user_roles` and `public.roles`).
3. Simulated client-side multi-role switching (`teachers/portal/page.tsx`) decoupled from backend authorization.
4. Risk of "role explosion" if every staff combination (`teacher_hod`, `teacher_form_master`, `teacher_exam_officer`) were encoded as a database role enum.

### Decision
Adopt the **Contextual Functional Assignment Architecture**:
1. Keep the base `user_role` database enum minimal, immutable, and stable with 6 base roles: `super_admin`, `org_admin`, `school_admin`, `teacher`, `student`, `parent`.
2. Define `school_admin` as an administrative security role representing **institutional executive / Principal-level authority**. Human titles (`job_title`) such as "Principal", "Bursar", "Registrar" NEVER grant security authority.
3. Classify organizational positions deterministically:
   - **Principal:** Base Role = `school_admin` (holds intrinsic executive approval/publication authority).
   - **Vice Principal:** Base Role = `teacher`, Functional Assignment = `Vice Principal` (holds academic moderation/review; NO result publication authority).
   - **Exam Officer:** Base Role = `teacher`, Functional Assignment = `Exam Officer` (holds exam management/moderation; CANNOT approve or publish).
   - **HOD:** Base Role = `teacher`, Functional Assignment = `HOD` (department scope).
   - **Form Master:** Base Role = `teacher`, Functional Assignment = `Form Master` (class scope).
   - **Subject Teacher:** Base Role = `teacher`, Functional Assignment = `Subject Teacher` (offering scope).
   - **Assistant Teacher:** Base Role = `teacher`, Functional Assignment = `Assistant Teacher` (offering scope; draft entry only).
4. **Strict Additivity Invariant:** Functional assignments ADD permissions to a base role; they can NEVER remove or subtract permissions already granted by a base role. Therefore, neither VP nor Exam Officer can be assigned `school_admin` base role.
5. Authoritative persistence for VP, Exam Officer, and academic appointments is established via a Phase-2 dedicated relational table `public.school_staff_assignments` with explicit 5-state lifecycle (`appointed`, `active`, `suspended`, `expired`, `revoked`) and temporal ranges (`effective_from`, `effective_until`, `academic_year_id`).
6. Scope graph: `department` and `class` are parallel branches under `school` (invariant: `department` is NEVER a parent of `class`).
7. Canonical permission registry inventory established with **33 atomic permissions** across 8 modules in Phase 3A, subsequently expanded to **46 atomic permissions** across 10 modules (including Phase 3C curriculum extensions, ADR-0004 communications/notifications, and ADR-0005 platform leads), adhering strictly to `<module>.<resource>.<action>` grammar.
8. Enforce deterministic 8-step evaluation precedence order defaulting to `DENY`.

### Consequences
- Eliminates duplicate accounts for teachers holding multiple responsibilities.
- Avoids enum explosion and risky destructive schema migrations.
- Preserves least privilege and strict separation of duties (e.g., Exam Officer moderates, School Admin/Principal approves).
- Preserves strict tenant isolation across all role levels.
- RLS policies remain performant, simple, and clean by joining existing relational assignment tables (`departments`, `sections`, `teacher_assignments`, and future `school_staff_assignments`).


## ADR-0004 — Canonical Communications & Notifications Authorization Architecture
**Date:** 2026-09-09  
**Status:** APPROVED (Supervisory Review TASK-0007 Phase 3D Cohort 3D-1)  
**Authority:** ChatGPT / Human Project Owner  

### Context
In Phase 3A/3B, communications endpoints were deferred under GAP-3B-01 because the canonical registry lacked communications permissions. Furthermore, discovery in Phase 3D revealed critical cross-tenant rule and template leakage via client-writable `user_metadata.tenant_id`, and unguarded service-role operations on notifications. To prevent permission laundering and maintain least privilege, personal inbox management must be strictly separated from administrative institutional broadcasts and rule/template management.

### Decision
Extend the canonical permission registry with six atomic permissions across two modules:
1. `notifications.self.view`: View personal inbox and unread counts (Scope: `self`, all active roles).
2. `notifications.self.manage`: Mark personal notifications as read / dismiss (Scope: `self`, all active roles).
3. `communications.templates.manage`: Create, edit, and archive message templates (Scope: `school`, base roles: `school_admin`, `org_admin`, `super_admin`; assignment: `exam_officer`).
4. `communications.rules.manage`: Configure automated trigger rules and routing (Scope: `school`, base roles: `school_admin`, `org_admin`, `super_admin`; assignment: `exam_officer`).
5. `communications.broadcast.send`: Dispatch or schedule mass multi-channel broadcasts (Scope: `school`, base roles: `school_admin`, `org_admin`, `super_admin`; assignment: `exam_officer`).
6. `communications.broadcast.view`: View broadcast dispatch history and delivery logs (Scope: `school`, base roles: `school_admin`, `org_admin`, `super_admin`; assignments: `vice_principal`, `exam_officer`, `hod`).

### Consequences
- Personal notifications are strictly bounded to `user.id === auth.userId`. Client-supplied recipient parameters are rejected.
- Multi-tenant boundary is enforced via server-validated `auth.tenantId`. Untrusted `user_metadata.tenant_id` is eliminated.
- Teachers, students, and parents cannot dispatch school broadcasts or alter institutional communication rules.

---

## ADR-0005 — Platform Leads Authorization Architecture
**Date:** 2026-09-09  
**Status:** APPROVED (Supervisory Review TASK-0007 Phase 3D Cohort 3D-1)  
**Authority:** ChatGPT / Human Project Owner  

### Context
Prospective institution demo inquiries and onboarding leads (`demo_requests` table) were historically guarded by legacy role checks (`roles: ['super_admin']`) and queried via raw `getPgPool()`. Overloading `platform.tenants.manage` with lead qualification conflates CRM pipeline management with production tenant lifecycle control (create, configure, suspend, migrate).

### Decision
Define a dedicated canonical permission:
- `platform.leads.manage`:
  - Module: `platform` | Resource: `leads` | Action: `manage`
  - Description: "Manage prospective tenant inquiries, demo scheduling, and onboarding pipeline"
  - Canonical Scope: `platform` | Allowed Scopes: `['platform']`
  - Base Role Entitled: `super_admin` only
  - Functional Assignments: None

### Consequences
- Clean domain separation between prospective onboarding leads and production school tenant infrastructure.
- Eliminates raw `getPgPool()` bypass on `/api/super-admin/leads`.
- Future platform sales/support roles can be granted lead management without inheriting production tenant management.

---

## ADR protocol
New ADRs cover material architecture, schema/RLS, dependency, integration, boundary and compatibility choices. Record evidence, alternatives, decision, consequences, security/data impact, rollout/rollback, authority and links. Human acceptance is required for material operational decisions.


## ADR-0006 — Academic Calendar Authorization

**Date:** 2026-12-21  
**Status:** Approved for implementation under user direction in MSG-0024  
**Authority:** Human Project Owner / ChatGPT supervisory task authorization  
**Related:** TASK-0007 Phase 3D Cohort 3D-2; Issues #31 and #33

### Context

Academic calendar mutations currently reuse `curriculum.version.create`, which grants authority over an unrelated domain. The calendar table's tenant RLS policy already permits authenticated tenant users to read calendar events, while mutation operations require an administrative boundary. The read Server Action also contained a privileged PostgreSQL path and inserted default events when no rows existed.

### Decision

1. Add canonical permission `calendar.events.manage` with canonical scope `school` and allowed scopes `platform`, `organization`, and `school`.
2. Grant it to `super_admin` (platform scope through the automatic base-role grant), `org_admin` (school scope within its trusted organization subtree), and `school_admin` (own school only).
3. Do not grant it to teacher, student, parent, or functional assignments by default.
4. Require `calendar.events.manage` for create, update, and delete Server Actions.
5. Keep calendar reads on the authenticated session Supabase client so the existing tenant RLS policy remains authoritative.
6. Remove default-event seeding from the read operation. Any future seed workflow must be an explicit, separately authorized command.

### Security and data implications

- Removes an unrelated curriculum permission from calendar mutation authorization.
- Preserves tenant-user calendar visibility while ensuring reads remain subject to RLS.
- Removes an implicit privileged write from a read action.
- No existing calendar rows are deleted or rewritten.

### Rollout and rollback

Migration 059 is additive and idempotent. Rollback, if required, is a forward migration that marks the permission disabled or removes it only after confirming no deployed code still requires it. Do not rewrite prior migrations.

### Verification

Require typecheck, security tests, dependency audit, production build, and negative authorization tests before merge. No live database migration is authorized by this ADR.


## ADR-0007 — Student Directory Data Access and RLS Boundary

**Date:** 2026-12-31  
**Status:** PROPOSED — human acceptance required before implementation  
**Authority:** TASK-0010 / Issue #55; ChatGPT Engineering Authority recommendation  
**Evidence:** `.ai/05-WORKFLOW/TASK-0010-INITIAL-AUDIT.md`  
**Related:** `students.records.view`, `students.records.manage`, `students.welfare.manage`, `health.records.view`, `school_staff_assignments`, `parents`, `student_parents`

### Context

The current base student RLS policies in migration 002 grant tenant-wide SELECT to any authenticated user whose profile tenant matches the row, and grant `FOR ALL` to same-tenant `school_admin` and `teacher` roles. The canonical application permission model is narrower and contextual: school/org administrators receive school scope; teachers receive department/class/offering scope through active functional assignments; students receive self scope; parents receive self/verified-child scope. The admin Student Directory page directly queries the base table through the session Supabase client and selects sensitive profile and welfare fields. The current PostgreSQL RLS suite does not test `students` or `class_enrollments`.

The canonical TypeScript authorization engine is authoritative for application permissions. The database permission catalog is descriptive; the current database does not contain a normalized role-permission grant table. The trusted authorization context resolver already derives staff assignments and verified child-student IDs. RLS must not silently invent a second, broader permission model or rely on client-supplied tenant/resource identifiers.

### Decision options

**Option A — Scope-aware RLS on base student tables (recommended for evaluation)**
- Replace broad student SELECT policy with explicit row predicates for: school/org/platform administrators; teacher rows reachable through active and correctly scoped staff assignments; student self row via `profile_id = auth.uid()`; and parent-linked child rows through verified `parents.profile_id` + `student_parents` relationships.
- Restrict student INSERT/UPDATE/DELETE to school/org/platform administrative authority; teacher assignments do not grant student profile mutation.
- Use narrowly scoped, `SECURITY DEFINER` predicate helpers only where required to avoid RLS recursion. Fix `search_path`, set a safe owner, revoke PUBLIC/anon execution, grant only the required authenticated execution, and keep helper predicates tenant- and relationship-aware.
- Keep application action authorization mandatory; RLS is the independent data boundary, not a replacement for `students.records.view/manage` checks.
- Protect health/welfare data separately. Because RLS is row-level rather than column-level, migrate or isolate legacy `medical_notes` and other sensitive health fields into the existing health module or a separately permissioned read path before allowing broader student-row visibility.
- Move the admin directory read to a server-side permission-guarded query; do not depend on page layout access alone.

**Option B — Restrict base-table access to privileged server paths**
- Revoke broad authenticated SELECT/write access to `students`; expose narrowly defined views/RPCs or server actions for admin, teacher, student and parent workflows.
- All privileged server reads/writes must use the canonical authorization context and explicit tenant/object predicates; all service-role/pg-pool bypasses require dedicated review and tests.
- This reduces direct table exposure but requires a complete inventory and migration of every current session-client read and may increase privileged-server surface area.

**Option C — Keep tenant-wide SELECT and rely on server guards**
- Rejected as unsafe: direct PostgREST access remains available to authenticated tenant users, and server route/layout guards do not constrain direct database API requests.

### Recommendation

Proceed with a hybrid evaluation based on Option A: database row visibility should mirror the canonical tenant, staff-assignment, student-self and parent-child relationship boundaries; student profile mutations remain administrative; the admin directory uses an explicit guarded server read; and health/welfare fields are separated from general student profile visibility. Before implementation, complete a repository-wide inventory of direct student-table reads so no existing portal workflow is unintentionally broken.

### Required safeguards and acceptance tests

1. Same-tenant school admin can read/manage permitted student profiles; org admin can reach only verified child-school tenants; super admin retains approved platform scope.
2. Teacher with active HOD/Form Master/Subject Teacher/Assistant Teacher/VP/Exam Officer assignment can read only the permitted department/class/offering/school student rows for that assignment; wrong, inactive, suspended, expired or foreign assignments deny.
3. Teacher cannot create/update/delete student identity through direct PostgREST unless an explicit separate permission is approved.
4. Student can read only the row linked to their authenticated profile; cannot read siblings/peers or change tenant/profile/admission identity.
5. Parent can read only students linked through a verified parent profile and `student_parents` relation; forged parent/student IDs and cross-tenant links deny.
6. Anonymous, inactive, missing-tenant, foreign-tenant and unlinked principals see no student rows and cannot mutate.
7. Health/welfare data is not disclosed by ordinary student-directory reads; only explicitly authorized health/welfare actions return it.
8. PostgreSQL 17 tests use non-service-role principals and at least two tenants. Test the actual migrations and policies, not source strings alone.
9. Server action tests prove authorization occurs before privileged client/pg access. Directory pagination/search must retain trusted tenant predicates.
10. Preserve existing portal functionality and historical records. No live Supabase operation is included.

### Consequences and risks

- Requires a focused RLS migration and likely security-definer helper functions or safe views/RPCs.
- Requires an audit of all direct `students`/related-table access paths and a test fixture that models staff assignments and parent-child relationships.
- Health-field separation may require a non-destructive data migration and compatibility reads; do not drop legacy fields until data reconciliation and rollback are proven.
- Any divergence between TypeScript grants and SQL predicates must be caught by contract tests and documented.

### Rollout and rollback

Use additive, forward-only migrations. Validate existing tenant/relationship data and duplicate/invalid assignments before adding constraints. Do not execute migrations on live Supabase under TASK-0010. Rollback must preserve existing student records and relationships; never restore broad `FOR ALL` policies as a convenience fallback.

### Approval

**Pending Human Project Owner decision.** No RLS, schema or application boundary implementation is authorized under this ADR until the owner accepts or revises the proposed approach.
