-- ============================================================
-- Migration: 054_exam_rls_and_schema_alignment.sql
-- Purpose:
--   Prerequisite remediation before GRAD-001 (Academic Lifecycle & Graduation):
--   1. Reconcile exam_marks inside supabase/migrations/ (idempotent; preserves legacy Migrations_051_exam_marks.sql history)
--   2. Create missing exam_results_publication and exam_invigilation tables
--   3. Add nullable FK bridge columns (academic_year_id, term_id, student_uuid)
--   4. Fix 052/053/051 RLS regressions: restore 046 boundaries & add explicit role checks to WITH CHECK
--   5. Reconcile public.permissions_catalog with all 47 canonical permissions in permissions-registry.ts
--      (retains existing canonical_scope enum label 'org' for 047 backwards compatibility)
-- ============================================================

-- ------------------------------------------------------------
-- 1. ENSURE public.exam_marks EXISTS & ADD SAFE BRIDGE / UNIQUE GUARD
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exam_marks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
    schedule_id UUID REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
    tenant_id UUID,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    admission_number TEXT,
    class_name TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    ca_score NUMERIC DEFAULT 0,
    exam_score NUMERIC DEFAULT 0,
    total_score NUMERIC GENERATED ALWAYS AS (COALESCE(ca_score, 0) + COALESCE(exam_score, 0)) STORED,
    grade TEXT,
    status TEXT DEFAULT 'Pending Finalization',
    marked_by UUID,
    marked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Nullable authoritative UUID bridge (keeps legacy student_id TEXT intact)
ALTER TABLE public.exam_marks
    ADD COLUMN IF NOT EXISTS student_uuid UUID REFERENCES public.students(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_exam_marks_schedule_id ON public.exam_marks(schedule_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student_id ON public.exam_marks(student_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student_uuid ON public.exam_marks(student_uuid) WHERE student_uuid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_exam_marks_tenant_id ON public.exam_marks(tenant_id);

-- Add unique index on (tenant_id, schedule_id, student_id) only if existing data has no duplicates
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = 'uniq_exam_marks_tenant_schedule_student'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.exam_marks
            WHERE tenant_id IS NOT NULL AND schedule_id IS NOT NULL
            GROUP BY tenant_id, schedule_id, student_id
            HAVING COUNT(*) > 1
        ) THEN
            CREATE UNIQUE INDEX uniq_exam_marks_tenant_schedule_student
                ON public.exam_marks (tenant_id, schedule_id, student_id)
                WHERE tenant_id IS NOT NULL AND schedule_id IS NOT NULL;
        ELSE
            RAISE NOTICE 'Skipped uniq_exam_marks_tenant_schedule_student due to existing duplicate rows in public.exam_marks';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. CREATE MISSING EXAM TABLES REFERENCED BY SERVER ACTIONS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exam_results_publication (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    release_date DATE,
    published BOOLEAN NOT NULL DEFAULT false,
    portal_visibility BOOLEAN NOT NULL DEFAULT false,
    published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_results_publication_tenant_id ON public.exam_results_publication(tenant_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_publication_session_id ON public.exam_results_publication(session_id);

CREATE TABLE IF NOT EXISTS public.exam_invigilation (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    teacher_id TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'Assigned',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_invigilation_tenant_id ON public.exam_invigilation(tenant_id);
CREATE INDEX IF NOT EXISTS idx_exam_invigilation_schedule_id ON public.exam_invigilation(schedule_id);

-- ------------------------------------------------------------
-- 3. ADD NULLABLE FK BRIDGE COLUMNS FOR FUTURE ELIGIBILITY ENGINE
-- ------------------------------------------------------------
ALTER TABLE public.exam_sessions
    ADD COLUMN IF NOT EXISTS academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS term_id UUID REFERENCES public.terms(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_exam_sessions_academic_year_id ON public.exam_sessions(academic_year_id) WHERE academic_year_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_exam_sessions_term_id ON public.exam_sessions(term_id) WHERE term_id IS NOT NULL;

-- Ensure subject_id exists on exam_malpractices (referenced by 052 index)
ALTER TABLE public.exam_malpractices
    ADD COLUMN IF NOT EXISTS subject_id TEXT;

CREATE INDEX IF NOT EXISTS idx_exam_malpractices_subject_id ON public.exam_malpractices(subject_id) WHERE subject_id IS NOT NULL;

-- Ensure updated_at triggers exist on newly managed exam tables
DROP TRIGGER IF EXISTS set_updated_at_exam_marks ON public.exam_marks;
CREATE TRIGGER set_updated_at_exam_marks
    BEFORE UPDATE ON public.exam_marks
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_exam_categories ON public.exam_categories;
CREATE TRIGGER set_updated_at_exam_categories
    BEFORE UPDATE ON public.exam_categories
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_exam_results_publication ON public.exam_results_publication;
CREATE TRIGGER set_updated_at_exam_results_publication
    BEFORE UPDATE ON public.exam_results_publication
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 4. REMEDIATE RLS REGRESSIONS FROM 051 / 052 / 053 & COVER NEW TABLES
-- ------------------------------------------------------------
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results_approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_malpractices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results_publication ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_invigilation ENABLE ROW LEVEL SECURITY;

-- EXAM MARKS: staff read within tenant; privileged admins manage (USING + WITH CHECK)
DROP POLICY IF EXISTS "Tenant users view exam_marks" ON public.exam_marks;
DROP POLICY IF EXISTS "Staff view exam_marks" ON public.exam_marks;
DROP POLICY IF EXISTS "Admins manage exam_marks" ON public.exam_marks;

CREATE POLICY "Staff view exam_marks" ON public.exam_marks
    FOR SELECT TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (
            public.is_school_admin()
            OR public.is_org_admin()
            OR public.is_super_admin()
            OR public.is_teacher()
        )
    );

CREATE POLICY "Admins manage exam_marks" ON public.exam_marks
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- EXAM RESULTS APPROVAL: restore strict 046 privileged-only boundary
DROP POLICY IF EXISTS "Tenant users view exam_results_approval" ON public.exam_results_approval;
DROP POLICY IF EXISTS "Admins manage exam_results_approval" ON public.exam_results_approval;
DROP POLICY IF EXISTS "Privileged roles view exam_results_approval" ON public.exam_results_approval;
DROP POLICY IF EXISTS "Privileged roles insert exam_results_approval" ON public.exam_results_approval;
DROP POLICY IF EXISTS "Admins update exam_results_approval" ON public.exam_results_approval;
DROP POLICY IF EXISTS "Admins delete exam_results_approval" ON public.exam_results_approval;

CREATE POLICY "Privileged roles view exam_results_approval" ON public.exam_results_approval
    FOR SELECT TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

CREATE POLICY "Privileged roles insert exam_results_approval" ON public.exam_results_approval
    FOR INSERT TO authenticated
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

CREATE POLICY "Admins update exam_results_approval" ON public.exam_results_approval
    FOR UPDATE TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

CREATE POLICY "Admins delete exam_results_approval" ON public.exam_results_approval
    FOR DELETE TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- EXAM MALPRACTICES: restore strict 046 privileged-only boundary
DROP POLICY IF EXISTS "Tenant users view exam_malpractices" ON public.exam_malpractices;
DROP POLICY IF EXISTS "Admins manage exam_malpractices" ON public.exam_malpractices;
DROP POLICY IF EXISTS "Privileged roles view exam_malpractices" ON public.exam_malpractices;
DROP POLICY IF EXISTS "Privileged roles insert exam_malpractices" ON public.exam_malpractices;

CREATE POLICY "Privileged roles view exam_malpractices" ON public.exam_malpractices
    FOR SELECT TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

CREATE POLICY "Privileged roles insert exam_malpractices" ON public.exam_malpractices
    FOR INSERT TO authenticated
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

CREATE POLICY "Admins manage exam_malpractices" ON public.exam_malpractices
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- EXAM CATEGORIES: tenant read; hardened admin write (USING + WITH CHECK)
DROP POLICY IF EXISTS "Tenant users view exam_categories" ON public.exam_categories;
DROP POLICY IF EXISTS "Admins manage exam_categories" ON public.exam_categories;

CREATE POLICY "Tenant users view exam_categories" ON public.exam_categories
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

CREATE POLICY "Admins manage exam_categories" ON public.exam_categories
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- EXAM RESULTS PUBLICATION: tenant sees only published+visible rows; admins see & manage all
DROP POLICY IF EXISTS "Tenant users view published exam_results_publication" ON public.exam_results_publication;
DROP POLICY IF EXISTS "Admins manage exam_results_publication" ON public.exam_results_publication;

CREATE POLICY "Tenant users view published exam_results_publication" ON public.exam_results_publication
    FOR SELECT TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (
            (published = true AND portal_visibility = true)
            OR public.is_school_admin()
            OR public.is_org_admin()
            OR public.is_super_admin()
        )
    );

CREATE POLICY "Admins manage exam_results_publication" ON public.exam_results_publication
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- EXAM INVIGILATION: staff read within tenant; admins manage
DROP POLICY IF EXISTS "Staff view exam_invigilation" ON public.exam_invigilation;
DROP POLICY IF EXISTS "Admins manage exam_invigilation" ON public.exam_invigilation;

CREATE POLICY "Staff view exam_invigilation" ON public.exam_invigilation
    FOR SELECT TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (
            public.is_school_admin()
            OR public.is_org_admin()
            OR public.is_super_admin()
            OR public.is_teacher()
        )
    );

CREATE POLICY "Admins manage exam_invigilation" ON public.exam_invigilation
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- ------------------------------------------------------------
-- 5. RECONCILE public.permissions_catalog TO ALL 47 CANONICAL PERMISSIONS
--    Adds the 14 permissions present in src/lib/auth/permissions-registry.ts
--    that were added after migration 047 (33 + 14 = 47).
--    Preserves canonical_scope enum label 'org' (047 contract).
-- ------------------------------------------------------------
INSERT INTO public.permissions_catalog (permission_key, module, resource, action, description, scope)
VALUES
    ('admissions.applicants.manage', 'admissions', 'applicants', 'manage', 'Update applicant demographic records, contact details, and biographical information', 'school'),
    ('admissions.applicants.evaluate', 'admissions', 'applicants', 'evaluate', 'Record interview scores, entrance assessment marks, and verify national exam aggregates', 'school'),
    ('admissions.applicants.place', 'admissions', 'applicants', 'place', 'Allocate senior secondary school applicants to academic stream tracks', 'school'),
    ('admissions.letters.dispatch', 'admissions', 'letters', 'dispatch', 'Generate and record official dispatch of formal admission decision letters to applicants', 'school'),
    ('admissions.applicants.enroll', 'admissions', 'applicants', 'enroll', 'Execute master enrollment transaction converting an admitted applicant into an active student record', 'school'),
    ('curriculum.lesson_plan.generate', 'curriculum', 'lesson_plan', 'generate', 'Generate ephemeral classroom instructional lesson plans from published curriculum topics using AI', 'offering'),
    ('exams.categories.manage', 'exams', 'categories', 'manage', 'Configure assessment categories, weight allocations, and passing thresholds', 'school'),
    ('notifications.self.view', 'notifications', 'self', 'view', 'View personal incoming notifications and unread badge counts', 'self'),
    ('notifications.self.manage', 'notifications', 'self', 'manage', 'Update status of personal notifications (mark as read, dismiss)', 'self'),
    ('communications.templates.manage', 'communications', 'templates', 'manage', 'Create, edit, and archive institutional communication message templates', 'school'),
    ('communications.rules.manage', 'communications', 'rules', 'manage', 'Configure automated event-driven communication trigger rules and channel routing', 'school'),
    ('communications.broadcast.view', 'communications', 'broadcast', 'view', 'View broadcast dispatch history, recipient delivery logs, and delivery metrics', 'school'),
    ('communications.broadcast.send', 'communications', 'broadcast', 'send', 'Dispatch or schedule mass multi-channel communication broadcasts to school audiences', 'school'),
    ('platform.leads.manage', 'platform', 'leads', 'manage', 'Manage prospective tenant inquiries, demo scheduling, and onboarding pipeline', 'platform')
ON CONFLICT (permission_key) DO UPDATE SET
    scope = EXCLUDED.scope,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    updated_at = NOW();

-- ============================================================
-- END OF MIGRATION 054
-- ============================================================
