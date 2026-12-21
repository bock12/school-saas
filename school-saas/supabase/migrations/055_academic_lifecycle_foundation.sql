-- ============================================================
-- Migration: 055_academic_lifecycle_foundation.sql
-- Purpose:
--   GRAD-001 Academic Lifecycle & Graduation Foundation (non-destructive):
--   1. Add student_lifecycle_status enum & columns on public.students
--      (keeps legacy is_active synchronized for terminal exits; never deletes student records)
--   2. Add optional outcome/is_current columns on public.class_enrollments
--   3. Create versioned shared lifecycle/policy/completion/graduation/ceremony/certificate tables
--      (NO alumni table — dedicated alumni functionality deferred by product decision)
--   4. Add cross-tenant FK integrity triggers, dual-control separation-of-duties triggers,
--      and immutability triggers protecting finalized historical records
--   5. Enable strict RLS with explicit role checks on both USING and WITH CHECK
--   6. Seed the 7 canonical graduation.* permissions into public.permissions_catalog (47 + 7 = 54)
--      while preserving canonical_scope enum label 'org'
-- ============================================================

-- ------------------------------------------------------------
-- 1. ENUMS
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'student_lifecycle_status') THEN
        CREATE TYPE public.student_lifecycle_status AS ENUM (
            'active',
            'repeating',
            'deferred',
            'transferred_out',
            'withdrawn',
            'suspended',
            'expelled',
            'graduated',
            'deceased'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lifecycle_policy_type') THEN
        CREATE TYPE public.lifecycle_policy_type AS ENUM (
            'promotion',
            'stage_completion',
            'formal_graduation'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'completion_outcome') THEN
        CREATE TYPE public.completion_outcome AS ENUM (
            'completed',
            'incomplete',
            'deferred',
            'repeating',
            'withdrawn'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'graduation_session_status') THEN
        CREATE TYPE public.graduation_session_status AS ENUM (
            'draft',
            'open',
            'assessment',
            'verification',
            'approval',
            'finalized',
            'completed',
            'cancelled'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'clearance_status') THEN
        CREATE TYPE public.clearance_status AS ENUM (
            'pending',
            'cleared',
            'hold',
            'waived'
        );
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. STUDENT LIFECYCLE COLUMNS & is_active SYNC TRIGGER
-- ------------------------------------------------------------
ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS lifecycle_status public.student_lifecycle_status NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS lifecycle_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_students_tenant_lifecycle_status
    ON public.students (tenant_id, lifecycle_status);

CREATE OR REPLACE FUNCTION public.sync_student_is_active_from_lifecycle()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status THEN
        NEW.lifecycle_updated_at := NOW();
        IF NEW.lifecycle_status IN ('transferred_out', 'withdrawn', 'expelled', 'graduated', 'deceased') THEN
            NEW.is_active := false;
        ELSIF NEW.lifecycle_status IN ('active', 'repeating', 'deferred', 'suspended') THEN
            NEW.is_active := true;
        END IF;
    END IF;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_sync_student_is_active ON public.students;
CREATE TRIGGER trg_sync_student_is_active
    BEFORE INSERT OR UPDATE OF lifecycle_status ON public.students
    FOR EACH ROW EXECUTE FUNCTION public.sync_student_is_active_from_lifecycle();

-- Optional outcome / current flag on class_enrollments
ALTER TABLE public.class_enrollments
    ADD COLUMN IF NOT EXISTS enrollment_outcome TEXT,
    ADD COLUMN IF NOT EXISTS is_current BOOLEAN NOT NULL DEFAULT true;

-- Deduplication-safe partial unique index for one current enrollment per student per academic year
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = 'uniq_class_enrollments_current_student_year'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.class_enrollments
            WHERE is_current = true
            GROUP BY student_id, academic_year_id
            HAVING COUNT(*) > 1
        ) THEN
            CREATE UNIQUE INDEX uniq_class_enrollments_current_student_year
                ON public.class_enrollments (student_id, academic_year_id)
                WHERE is_current = true;
        ELSE
            RAISE NOTICE 'Skipped uniq_class_enrollments_current_student_year due to duplicate active enrollments';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------
-- 3. CORE LIFECYCLE & GRADUATION TABLES
-- ------------------------------------------------------------

-- 3.1 Stage Configuration (maps classes -> completion points / terminal stages)
CREATE TABLE IF NOT EXISTS public.lifecycle_stage_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    stage_code TEXT NOT NULL,
    school_level_code TEXT NOT NULL,
    display_name TEXT NOT NULL,
    is_completion_point BOOLEAN NOT NULL DEFAULT false,
    is_terminal BOOLEAN NOT NULL DEFAULT false,
    next_class_id UUID REFERENCES public.classes(id) ON DELETE RESTRICT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_lifecycle_stage_class UNIQUE (tenant_id, class_id),
    CONSTRAINT chk_terminal_requires_completion CHECK (NOT is_terminal OR is_completion_point)
);

CREATE INDEX IF NOT EXISTS idx_lifecycle_stage_configs_tenant ON public.lifecycle_stage_configs(tenant_id);

-- 3.2 Versioned Shared Policies (promotion | stage_completion | formal_graduation)
CREATE TABLE IF NOT EXISTS public.lifecycle_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    policy_type public.lifecycle_policy_type NOT NULL,
    name TEXT NOT NULL,
    stage_code TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
    effective_to DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    rule_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_lifecycle_policy_version UNIQUE (tenant_id, policy_type, name, version),
    CONSTRAINT chk_lifecycle_policy_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS idx_lifecycle_policies_tenant_type ON public.lifecycle_policies(tenant_id, policy_type);

-- 3.3 Intermediate Academic Cycle Completions (e.g., Primary 6, JSS 3)
CREATE TABLE IF NOT EXISTS public.academic_cycle_completions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    stage_code TEXT NOT NULL,
    policy_id UUID NOT NULL REFERENCES public.lifecycle_policies(id) ON DELETE RESTRICT,
    automated_outcome public.completion_outcome NOT NULL DEFAULT 'incomplete',
    final_outcome public.completion_outcome NOT NULL DEFAULT 'incomplete',
    eligibility_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    policy_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    results_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    override_reason TEXT,
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    is_finalized BOOLEAN NOT NULL DEFAULT false,
    finalized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_finalized_cycle_completion
    ON public.academic_cycle_completions (tenant_id, student_id, academic_year_id, class_id)
    WHERE is_finalized = true;

CREATE INDEX IF NOT EXISTS idx_cycle_completions_tenant_year
    ON public.academic_cycle_completions (tenant_id, academic_year_id, class_id);

-- 3.4 Graduation Sessions (controlled lifecycle)
CREATE TABLE IF NOT EXISTS public.graduation_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    policy_id UUID REFERENCES public.lifecycle_policies(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    graduation_type TEXT NOT NULL DEFAULT 'formal_graduation',
    stage_code TEXT,
    eligible_class_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    completion_period TEXT,
    approval_deadline DATE,
    graduation_date DATE,
    venue TEXT,
    status public.graduation_session_status NOT NULL DEFAULT 'draft',
    responsible_officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cancellation_reason TEXT,
    finalized_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additive upgrade when table already existed from migration 054
ALTER TABLE public.graduation_sessions
    ADD COLUMN IF NOT EXISTS policy_id UUID REFERENCES public.lifecycle_policies(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS graduation_type TEXT DEFAULT 'formal_graduation',
    ADD COLUMN IF NOT EXISTS stage_code TEXT,
    ADD COLUMN IF NOT EXISTS eligible_class_ids UUID[] DEFAULT '{}'::uuid[],
    ADD COLUMN IF NOT EXISTS completion_period TEXT,
    ADD COLUMN IF NOT EXISTS approval_deadline DATE,
    ADD COLUMN IF NOT EXISTS graduation_date DATE,
    ADD COLUMN IF NOT EXISTS venue TEXT,
    ADD COLUMN IF NOT EXISTS status public.graduation_session_status DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS responsible_officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
    ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ;

-- Ensure tenant_id foreign key exists (may have been added by 054)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_name = 'graduation_sessions'
          AND constraint_name = 'fk_graduation_sessions_tenant'
    ) THEN
        ALTER TABLE public.graduation_sessions
            ADD CONSTRAINT fk_graduation_sessions_tenant
                FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_graduation_sessions_tenant_status
    ON public.graduation_sessions (tenant_id, status);

-- 3.5 Graduation Candidates (distinct academic eligibility, clearance, and approval)
CREATE TABLE IF NOT EXISTS public.graduation_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    graduation_session_id UUID NOT NULL REFERENCES public.graduation_sessions(id) ON DELETE RESTRICT,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
    stage_code TEXT,
    policy_id UUID REFERENCES public.lifecycle_policies(id) ON DELETE RESTRICT,
    academic_eligibility TEXT NOT NULL DEFAULT 'incomplete',
    clearance_summary TEXT NOT NULL DEFAULT 'pending',
    approval_status TEXT NOT NULL DEFAULT 'pending',
    eligibility_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    policy_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    results_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    override_reason TEXT,
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    is_finalized BOOLEAN NOT NULL DEFAULT false,
    finalized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additive upgrade when table already existed from migration 054
ALTER TABLE public.graduation_candidates
    ADD COLUMN IF NOT EXISTS academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS stage_code TEXT,
    ADD COLUMN IF NOT EXISTS policy_id UUID REFERENCES public.lifecycle_policies(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS academic_eligibility TEXT DEFAULT 'incomplete',
    ADD COLUMN IF NOT EXISTS clearance_summary TEXT DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS eligibility_reasons JSONB DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS policy_snapshot JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS results_snapshot JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS override_reason TEXT,
    ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS is_finalized BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS graduation_session_id UUID REFERENCES public.graduation_sessions(id) ON DELETE RESTRICT;

-- Add unique constraint on (tenant_id, student_id, graduation_session_id) if not exists
CREATE UNIQUE INDEX IF NOT EXISTS uniq_graduation_candidate_session
    ON public.graduation_candidates (tenant_id, student_id, graduation_session_id);

-- Prevent duplicate finalized terminal graduations for the same student & stage
CREATE UNIQUE INDEX IF NOT EXISTS uniq_finalized_terminal_graduation
    ON public.graduation_candidates (tenant_id, student_id, stage_code)
    WHERE is_finalized = true AND approval_status = 'finalized';

CREATE INDEX IF NOT EXISTS idx_graduation_candidates_session
    ON public.graduation_candidates (tenant_id, graduation_session_id);

-- 3.6 Graduation Clearances
CREATE TABLE IF NOT EXISTS public.graduation_clearances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    candidate_id UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE CASCADE,
    category TEXT NOT NULL
        CHECK (category IN ('financial', 'library', 'laboratory', 'administrative', 'custom')),
    label TEXT NOT NULL,
    status public.clearance_status NOT NULL DEFAULT 'pending',
    notes TEXT,
    cleared_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cleared_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_graduation_clearance_item UNIQUE (tenant_id, candidate_id, category, label)
);

-- Additive upgrade when table already existed from migration 054
ALTER TABLE public.graduation_clearances
    ADD COLUMN IF NOT EXISTS category TEXT
        CHECK (category IN ('financial', 'library', 'laboratory', 'administrative', 'custom')),
    ADD COLUMN IF NOT EXISTS label TEXT,
    ADD COLUMN IF NOT EXISTS cleared_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_graduation_clearance_category_label
    ON public.graduation_clearances (tenant_id, candidate_id, category, label);

-- Populate new columns from the legacy 054 schema when it is present.
-- The canonical 055 schema does not have clearance_type, so reference it
-- dynamically to keep this migration valid for either existing schema.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'graduation_clearances'
          AND column_name = 'clearance_type'
    ) THEN
        EXECUTE $sql$
            UPDATE public.graduation_clearances
               SET category = CASE
                    WHEN clearance_type = 'finance' THEN 'financial'
                    WHEN clearance_type IN ('attendance', 'behavior', 'academic', 'other') THEN 'administrative'
                    WHEN clearance_type = 'department' THEN 'custom'
                    ELSE 'custom'
               END,
                   label = clearance_type
             WHERE category IS NULL
        $sql$;
    END IF;
END $$;

-- Create index for new query patterns
CREATE INDEX IF NOT EXISTS idx_graduation_clearances_candidate
    ON public.graduation_clearances (tenant_id, candidate_id);

-- Add check constraint for category values
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_name = 'graduation_clearances'
          AND constraint_name = 'chk_graduation_clearances_category'
    ) THEN
        ALTER TABLE public.graduation_clearances
            ADD CONSTRAINT chk_graduation_clearances_category
            CHECK (category IN ('financial', 'library', 'laboratory', 'administrative', 'custom'));
    END IF;
END $$;

-- 3.7 Graduation Ceremonies (decoupled from formal graduation status)
CREATE TABLE IF NOT EXISTS public.graduation_ceremonies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    graduation_session_id UUID NOT NULL REFERENCES public.graduation_sessions(id) ON DELETE RESTRICT,
    candidate_id UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE RESTRICT,
    attendance_status TEXT NOT NULL DEFAULT 'invited'
        CHECK (attendance_status IN ('invited', 'confirmed', 'attended', 'absent', 'in_absentia')),
    award_notes TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    recorded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_ceremony_candidate UNIQUE (tenant_id, graduation_session_id, candidate_id)
);

-- 3.8 Graduation Certificates (distinct from academic transcripts; supports reissue/revocation)
CREATE TABLE IF NOT EXISTS public.graduation_certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    candidate_id UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE RESTRICT,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    certificate_number TEXT NOT NULL,
    verification_code TEXT NOT NULL,
    template_key TEXT NOT NULL DEFAULT 'standard_graduation',
    programme_name TEXT NOT NULL,
    graduation_date DATE NOT NULL,
    signatories JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'reissued', 'revoked')),
    reissued_from_id UUID REFERENCES public.graduation_certificates(id) ON DELETE RESTRICT,
    revocation_reason TEXT,
    issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_certificate_number UNIQUE (tenant_id, certificate_number),
    CONSTRAINT uniq_certificate_verification_code UNIQUE (verification_code)
);

CREATE INDEX IF NOT EXISTS idx_graduation_certificates_student
    ON public.graduation_certificates (tenant_id, student_id);

-- 3.9 Append-Only Student Lifecycle Events Audit Log
CREATE TABLE IF NOT EXISTS public.student_lifecycle_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    from_status public.student_lifecycle_status,
    to_status public.student_lifecycle_status NOT NULL,
    event_type TEXT NOT NULL,
    source_entity TEXT NOT NULL,
    source_id UUID,
    reason TEXT,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_lifecycle_events_student
    ON public.student_lifecycle_events (tenant_id, student_id, occurred_at DESC);

-- ------------------------------------------------------------
-- 4. CROSS-TENANT INTEGRITY, DUAL CONTROL & IMMUTABILITY TRIGGERS
-- ------------------------------------------------------------

-- 4.1 Cross-tenant validation on stage configs, completions, sessions, candidates, certificates, events
CREATE OR REPLACE FUNCTION public.validate_lifecycle_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'lifecycle_stage_configs' THEN
        SELECT tenant_id INTO v_tenant FROM public.classes WHERE id = NEW.class_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: class_id % does not belong to tenant %', NEW.class_id, NEW.tenant_id;
        END IF;
        IF NEW.next_class_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.classes WHERE id = NEW.next_class_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: next_class_id % does not belong to tenant %', NEW.next_class_id, NEW.tenant_id;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME IN ('academic_cycle_completions', 'graduation_candidates') THEN
        SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.classes WHERE id = NEW.class_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: class_id % does not belong to tenant %', NEW.class_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.lifecycle_policies WHERE id = NEW.policy_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: policy_id % does not belong to tenant %', NEW.policy_id, NEW.tenant_id;
        END IF;
        IF TG_TABLE_NAME = 'graduation_candidates' THEN
            SELECT tenant_id INTO v_tenant FROM public.graduation_sessions WHERE id = NEW.graduation_session_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: graduation_session_id % does not belong to tenant %', NEW.graduation_session_id, NEW.tenant_id;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'graduation_sessions' THEN
        SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.lifecycle_policies WHERE id = NEW.policy_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: policy_id % does not belong to tenant %', NEW.policy_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'graduation_clearances' THEN
        SELECT tenant_id INTO v_tenant FROM public.graduation_candidates WHERE id = NEW.candidate_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: candidate_id % does not belong to tenant %', NEW.candidate_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'graduation_ceremonies' THEN
        SELECT tenant_id INTO v_tenant FROM public.graduation_sessions WHERE id = NEW.graduation_session_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: graduation_session_id % does not belong to tenant %', NEW.graduation_session_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.graduation_candidates WHERE id = NEW.candidate_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: candidate_id % does not belong to tenant %', NEW.candidate_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'graduation_certificates' THEN
        SELECT tenant_id INTO v_tenant FROM public.graduation_candidates WHERE id = NEW.candidate_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: candidate_id % does not belong to tenant %', NEW.candidate_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'student_lifecycle_events' THEN
        SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_stage_configs ON public.lifecycle_stage_configs;
CREATE TRIGGER trg_tenant_integrity_stage_configs
    BEFORE INSERT OR UPDATE ON public.lifecycle_stage_configs
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_cycle_completions ON public.academic_cycle_completions;
CREATE TRIGGER trg_tenant_integrity_cycle_completions
    BEFORE INSERT OR UPDATE ON public.academic_cycle_completions
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grad_sessions ON public.graduation_sessions;
CREATE TRIGGER trg_tenant_integrity_grad_sessions
    BEFORE INSERT OR UPDATE ON public.graduation_sessions
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grad_candidates ON public.graduation_candidates;
CREATE TRIGGER trg_tenant_integrity_grad_candidates
    BEFORE INSERT OR UPDATE ON public.graduation_candidates
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grad_clearances ON public.graduation_clearances;
CREATE TRIGGER trg_tenant_integrity_grad_clearances
    BEFORE INSERT OR UPDATE ON public.graduation_clearances
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grad_ceremonies ON public.graduation_ceremonies;
CREATE TRIGGER trg_tenant_integrity_grad_ceremonies
    BEFORE INSERT OR UPDATE ON public.graduation_ceremonies
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grad_certificates ON public.graduation_certificates;
CREATE TRIGGER trg_tenant_integrity_grad_certificates
    BEFORE INSERT OR UPDATE ON public.graduation_certificates
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_lifecycle_events ON public.student_lifecycle_events;
CREATE TRIGGER trg_tenant_integrity_lifecycle_events
    BEFORE INSERT OR UPDATE ON public.student_lifecycle_events
    FOR EACH ROW EXECUTE FUNCTION public.validate_lifecycle_tenant_integrity();

-- 4.2 Separation-of-duties trigger (verified_by != approved_by when dual_control enabled)
CREATE OR REPLACE FUNCTION public.enforce_dual_control_approval()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_dual_control BOOLEAN;
BEGIN
    v_dual_control := COALESCE((NEW.policy_snapshot ->> 'dual_control')::boolean, false);
    IF v_dual_control AND NEW.approved_by IS NOT NULL AND NEW.verified_by IS NOT NULL THEN
        IF NEW.verified_by = NEW.approved_by THEN
            RAISE EXCEPTION 'Separation of duties violation: verifier and approver must be different users when dual control is enabled';
        END IF;
    END IF;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_dual_control_cycle_completions ON public.academic_cycle_completions;
CREATE TRIGGER trg_dual_control_cycle_completions
    BEFORE INSERT OR UPDATE ON public.academic_cycle_completions
    FOR EACH ROW EXECUTE FUNCTION public.enforce_dual_control_approval();

DROP TRIGGER IF EXISTS trg_dual_control_grad_candidates ON public.graduation_candidates;
CREATE TRIGGER trg_dual_control_grad_candidates
    BEFORE INSERT OR UPDATE ON public.graduation_candidates
    FOR EACH ROW EXECUTE FUNCTION public.enforce_dual_control_approval();

-- 4.3 Immutability triggers on finalized completion/graduation rows & append-only lifecycle events
CREATE OR REPLACE FUNCTION public.prevent_finalized_record_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
BEGIN
    IF TG_TABLE_NAME = 'student_lifecycle_events' THEN
        RAISE EXCEPTION 'student_lifecycle_events is append-only; UPDATE and DELETE are forbidden';
    END IF;
    IF OLD.is_finalized = true THEN
        RAISE EXCEPTION 'Finalized % record (%) is immutable; record amendments via audit events', TG_TABLE_NAME, OLD.id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$func$;

DROP TRIGGER IF EXISTS trg_immutable_cycle_completions ON public.academic_cycle_completions;
CREATE TRIGGER trg_immutable_cycle_completions
    BEFORE UPDATE OR DELETE ON public.academic_cycle_completions
    FOR EACH ROW EXECUTE FUNCTION public.prevent_finalized_record_mutation();

DROP TRIGGER IF EXISTS trg_immutable_grad_candidates ON public.graduation_candidates;
CREATE TRIGGER trg_immutable_grad_candidates
    BEFORE UPDATE OR DELETE ON public.graduation_candidates
    FOR EACH ROW EXECUTE FUNCTION public.prevent_finalized_record_mutation();

DROP TRIGGER IF EXISTS trg_immutable_lifecycle_events ON public.student_lifecycle_events;
CREATE TRIGGER trg_immutable_lifecycle_events
    BEFORE UPDATE OR DELETE ON public.student_lifecycle_events
    FOR EACH ROW EXECUTE FUNCTION public.prevent_finalized_record_mutation();

-- 4.4 Certificate issuance guard (only finalized formal graduation candidates)
CREATE OR REPLACE FUNCTION public.ensure_candidate_finalized_before_certificate()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_is_finalized BOOLEAN;
    v_status TEXT;
BEGIN
    SELECT is_finalized, approval_status
      INTO v_is_finalized, v_status
      FROM public.graduation_candidates
     WHERE id = NEW.candidate_id AND tenant_id = NEW.tenant_id;

    IF COALESCE(v_is_finalized, false) = false OR v_status IS DISTINCT FROM 'finalized' THEN
        RAISE EXCEPTION 'Certificates may only be issued after formal graduation is finalized';
    END IF;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_ensure_finalized_before_cert ON public.graduation_certificates;
CREATE TRIGGER trg_ensure_finalized_before_cert
    BEFORE INSERT ON public.graduation_certificates
    FOR EACH ROW EXECUTE FUNCTION public.ensure_candidate_finalized_before_certificate();

-- 4.5 updated_at triggers
DROP TRIGGER IF EXISTS set_updated_at_lifecycle_stage_configs ON public.lifecycle_stage_configs;
CREATE TRIGGER set_updated_at_lifecycle_stage_configs BEFORE UPDATE ON public.lifecycle_stage_configs FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_lifecycle_policies ON public.lifecycle_policies;
CREATE TRIGGER set_updated_at_lifecycle_policies BEFORE UPDATE ON public.lifecycle_policies FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_cycle_completions ON public.academic_cycle_completions;
CREATE TRIGGER set_updated_at_cycle_completions BEFORE UPDATE ON public.academic_cycle_completions FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_graduation_sessions ON public.graduation_sessions;
CREATE TRIGGER set_updated_at_graduation_sessions BEFORE UPDATE ON public.graduation_sessions FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_graduation_candidates ON public.graduation_candidates;
CREATE TRIGGER set_updated_at_graduation_candidates BEFORE UPDATE ON public.graduation_candidates FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_graduation_clearances ON public.graduation_clearances;
CREATE TRIGGER set_updated_at_graduation_clearances BEFORE UPDATE ON public.graduation_clearances FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS set_updated_at_graduation_ceremonies ON public.graduation_ceremonies;
CREATE TRIGGER set_updated_at_graduation_ceremonies BEFORE UPDATE ON public.graduation_ceremonies FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 5. STRICT ROW LEVEL SECURITY (role checks on USING + WITH CHECK)
-- ------------------------------------------------------------
ALTER TABLE public.lifecycle_stage_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lifecycle_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_cycle_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_clearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_ceremonies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_lifecycle_events ENABLE ROW LEVEL SECURITY;

-- Stage configs
DROP POLICY IF EXISTS "Staff view lifecycle_stage_configs" ON public.lifecycle_stage_configs;
DROP POLICY IF EXISTS "Admins manage lifecycle_stage_configs" ON public.lifecycle_stage_configs;
CREATE POLICY "Staff view lifecycle_stage_configs" ON public.lifecycle_stage_configs
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage lifecycle_stage_configs" ON public.lifecycle_stage_configs
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Lifecycle policies
DROP POLICY IF EXISTS "Staff view lifecycle_policies" ON public.lifecycle_policies;
DROP POLICY IF EXISTS "Admins manage lifecycle_policies" ON public.lifecycle_policies;
CREATE POLICY "Staff view lifecycle_policies" ON public.lifecycle_policies
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage lifecycle_policies" ON public.lifecycle_policies
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Academic cycle completions
DROP POLICY IF EXISTS "Staff view academic_cycle_completions" ON public.academic_cycle_completions;
DROP POLICY IF EXISTS "Admins manage academic_cycle_completions" ON public.academic_cycle_completions;
CREATE POLICY "Staff view academic_cycle_completions" ON public.academic_cycle_completions
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage academic_cycle_completions" ON public.academic_cycle_completions
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation sessions
DROP POLICY IF EXISTS "Staff view graduation_sessions" ON public.graduation_sessions;
DROP POLICY IF EXISTS "Admins manage graduation_sessions" ON public.graduation_sessions;
CREATE POLICY "Staff view graduation_sessions" ON public.graduation_sessions
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage graduation_sessions" ON public.graduation_sessions
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation candidates
DROP POLICY IF EXISTS "Staff view graduation_candidates" ON public.graduation_candidates;
DROP POLICY IF EXISTS "Admins manage graduation_candidates" ON public.graduation_candidates;
CREATE POLICY "Staff view graduation_candidates" ON public.graduation_candidates
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage graduation_candidates" ON public.graduation_candidates
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation clearances
DROP POLICY IF EXISTS "Admins view graduation_clearances" ON public.graduation_clearances;
DROP POLICY IF EXISTS "Admins manage graduation_clearances" ON public.graduation_clearances;
CREATE POLICY "Admins view graduation_clearances" ON public.graduation_clearances
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage graduation_clearances" ON public.graduation_clearances
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation ceremonies
DROP POLICY IF EXISTS "Staff view graduation_ceremonies" ON public.graduation_ceremonies;
DROP POLICY IF EXISTS "Admins manage graduation_ceremonies" ON public.graduation_ceremonies;
CREATE POLICY "Staff view graduation_ceremonies" ON public.graduation_ceremonies
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage graduation_ceremonies" ON public.graduation_ceremonies
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation certificates
DROP POLICY IF EXISTS "Admins view graduation_certificates" ON public.graduation_certificates;
DROP POLICY IF EXISTS "Admins manage graduation_certificates" ON public.graduation_certificates;
CREATE POLICY "Admins view graduation_certificates" ON public.graduation_certificates
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage graduation_certificates" ON public.graduation_certificates
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Student lifecycle events (append-only audit log)
DROP POLICY IF EXISTS "Admins view student_lifecycle_events" ON public.student_lifecycle_events;
DROP POLICY IF EXISTS "Admins insert student_lifecycle_events" ON public.student_lifecycle_events;
CREATE POLICY "Admins view student_lifecycle_events" ON public.student_lifecycle_events
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins insert student_lifecycle_events" ON public.student_lifecycle_events
    FOR INSERT TO authenticated
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- ------------------------------------------------------------
-- 6. SEED 7 CANONICAL GRADUATION PERMISSIONS (47 + 7 = 54)
--    Preserves canonical_scope enum label 'org' (047 contract).
-- ------------------------------------------------------------
INSERT INTO public.permissions_catalog (permission_key, module, resource, action, description, scope)
VALUES
    ('graduation.policies.manage', 'graduation', 'policies', 'manage', 'Configure academic stage completion points, promotion policies, and formal graduation rules', 'school'),
    ('graduation.sessions.manage', 'graduation', 'sessions', 'manage', 'Create and manage graduation sessions, candidate rosters, and ceremony schedules', 'school'),
    ('graduation.eligibility.verify', 'graduation', 'eligibility', 'verify', 'Verify automated academic completion and graduation eligibility assessments and flag exceptions', 'school'),
    ('graduation.clearance.manage', 'graduation', 'clearance', 'manage', 'Record and update financial, library, laboratory, and administrative clearance decisions', 'school'),
    ('graduation.decisions.approve', 'graduation', 'decisions', 'approve', 'Give final approval, deferral, or finalization to academic completion and formal graduation decisions', 'school'),
    ('graduation.records.view', 'graduation', 'records', 'view', 'View academic cycle completion records, formal graduation registers, and certificate history', 'school'),
    ('graduation.certificates.issue', 'graduation', 'certificates', 'issue', 'Issue, reissue, or revoke official graduation and completion certificates', 'school')
ON CONFLICT (permission_key) DO UPDATE SET
    scope = EXCLUDED.scope,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    updated_at = NOW();

-- ============================================================
-- END OF MIGRATION 055
-- ============================================================
