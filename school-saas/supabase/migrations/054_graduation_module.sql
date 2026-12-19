-- ============================================================
-- Migration 054: Graduation Module
-- Academic graduation lifecycle management with:
--   - graduation_sessions: Academic years/periods for graduation
--   - graduation_candidates: Students identified for graduation
--   - graduation_clearances: Departmental/financial clearance tracking
--   - graduation_approvals: Final approval workflow
--   - certificates: Issued graduation certificates
--   - completion_records: Academic cycle completions (for intermediate grades)
-- ============================================================

-- ============================================================
-- 1. GRADUATION SESSIONS
--    Academic years/periods for graduation processing
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'graduation_status') THEN
    CREATE TYPE graduation_status AS ENUM (
      'not_configured',
      'identifying_candidates',
      'processing',
      'approved',
      'certificates_issued',
      'completed',
      'cancelled',
      'draft',
      'open',
      'assessment',
      'verification',
      'approval',
      'finalized'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.graduation_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id  UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  name            TEXT NOT NULL, -- e.g., "2024-2025 Graduation"
  display_name    TEXT NOT NULL DEFAULT '', -- e.g., "2024 Graduation Ceremony"
  status          graduation_status NOT NULL DEFAULT 'not_configured',
  starts_at       TIMESTAMPTZ,
  ends_at         TIMESTAMPTZ,
  graduation_requirements JSONB NOT NULL DEFAULT '{"credits_required": 24, "minimum_gpa": 2.0, "fee_clearance_required": true}',
  certificate_template JSONB DEFAULT '{"layout": "traditional", "include_transcript": true}',
  created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, academic_year_id)
);

CREATE INDEX IF NOT EXISTS idx_graduation_sessions_tenant_id ON public.graduation_sessions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_graduation_sessions_academic_year ON public.graduation_sessions(academic_year_id);
CREATE INDEX IF NOT EXISTS idx_graduation_sessions_status ON public.graduation_sessions(status);

-- ============================================================
-- 2. GRADUATION CANDIDATES
--    Students identified for graduation from a session
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'candidate_clearance_status') THEN
    CREATE TYPE candidate_clearance_status AS ENUM (
      'pending',
      'in_progress',
      'cleared',
      'not_cleared',
      'hold',
      'waived'
    );
  END IF;git

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'candidate_status') THEN
    CREATE TYPE candidate_status AS ENUM (
      'not_eligible',
      'eligible',
      'ineligible',
      'on_hold',
      'graduated',
      'postponed'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.graduation_candidates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  graduation_session_id UUID NOT NULL REFERENCES public.graduation_sessions(id) ON DELETE CASCADE,
  student_id        UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id          UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id        UUID REFERENCES public.sections(id) ON DELETE SET NULL,
  nominating_term_id UUID REFERENCES public.terms(id) ON DELETE SET NULL,

  -- Academic metrics (computed from grades)
  total_credits     NUMERIC(6,2),
  cumulative_gpa    NUMERIC(4,2),
  gpa_calculation_method TEXT NOT NULL DEFAULT 'weighted' CHECK (gpa_calculation_method IN ('weighted', 'simple')),

  -- Status tracking
  eligibility_status  candidate_status NOT NULL DEFAULT 'not_eligible',
  academic_review_notes TEXT,
  nominated_at        TIMESTAMPTZ,
  last_eligibility_check TIMESTAMPTZ DEFAULT NOW(),

  -- Clearance status (can be updated per clearance type)
  fee_clearance_status  candidate_clearance_status NOT NULL DEFAULT 'pending',
  attendance_clearance_status candidate_clearance_status NOT NULL DEFAULT 'pending',
  behavior_clearance_status candidate_clearance_status NOT NULL DEFAULT 'pending',
  other_clearances JSONB DEFAULT '{}', -- Additional departmental clearances

  -- Financial clearance (critical for bursar integration)
  total_fee_amount    NUMERIC(10,2) DEFAULT 0,
  paid_amount         NUMERIC(10,2) DEFAULT 0,
  outstanding_balance NUMERIC(10,2) DEFAULT 0,

  -- Approval flow
  approval_status     TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'on_hold')),
  approval_notes      TEXT,
  approved_at         TIMESTAMPTZ,
  approved_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(tenant_id, graduation_session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_graduation_candidates_session_id ON public.graduation_candidates(graduation_session_id);
CREATE INDEX IF NOT EXISTS idx_graduation_candidates_student_id ON public.graduation_candidates(student_id);
CREATE INDEX IF NOT EXISTS idx_graduation_candidates_class_id ON public.graduation_candidates(class_id);
CREATE INDEX IF NOT EXISTS idx_graduation_candidates_approval ON public.graduation_candidates(approval_status);

-- Support both the legacy 054 eligibility column and the canonical 055 name.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'eligibility_status'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_graduation_candidates_eligibility ON public.graduation_candidates(eligibility_status)';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'academic_eligibility'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_graduation_candidates_eligibility ON public.graduation_candidates(academic_eligibility)';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'fee_clearance_status'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_graduation_candidates_fee_status ON public.graduation_candidates(fee_clearance_status)';
  END IF;
END $$;

-- ============================================================
-- 3. GRADUATION CLEARANCES
--    Detailed clearance tracking for departments/roles
-- ============================================================

CREATE TABLE IF NOT EXISTS public.graduation_clearances (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  candidate_id      UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE CASCADE,
  clearance_type    TEXT NOT NULL CHECK (clearance_type IN ('finance', 'attendance', 'behavior', 'academic', 'department', 'other')),
  department_id     UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  status            candidate_clearance_status NOT NULL DEFAULT 'pending',
  required          BOOLEAN NOT NULL DEFAULT true,
  waived            BOOLEAN NOT NULL DEFAULT false,
  waived_reason     TEXT,
  waived_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  waived_at         TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  completed_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes             TEXT,
  evidence_url      TEXT, -- Document link for verification

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, candidate_id, clearance_type)
);

CREATE INDEX IF NOT EXISTS idx_clearances_candidate_id ON public.graduation_clearances(candidate_id);
CREATE INDEX IF NOT EXISTS idx_clearances_status ON public.graduation_clearances(status);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_clearances'
      AND column_name = 'clearance_type'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_clearances_type ON public.graduation_clearances(clearance_type)';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_clearances'
      AND column_name = 'department_id'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_clearances_department ON public.graduation_clearances(department_id)';
  END IF;
END $$;

-- ============================================================
-- 4. GRADUATION APPROVALS
--    Multi-stage approval workflow for graduation decisions
-- ============================================================

CREATE TABLE IF NOT EXISTS public.graduation_approvals (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  candidate_id      UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE CASCADE,
  graduation_session_id UUID NOT NULL REFERENCES public.graduation_sessions(id) ON DELETE CASCADE,

  approval_step     TEXT NOT NULL CHECK (approval_step IN ('principal', 'academic_office', 'bursar', 'registrar', 'final')),
  approver_type     TEXT NOT NULL CHECK (approver_type IN ('principal', 'head_teacher', 'bursar', 'registrar', 'admin', 'super_admin')),
  approver_id       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approver_name     TEXT, -- cached for deletion scenarios

  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'skipped')),
  decision_notes    TEXT,
  decided_at        TIMESTAMPTZ,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, candidate_id, approval_step)
);

CREATE INDEX IF NOT EXISTS idx_approvals_candidate_id ON public.graduation_approvals(candidate_id);
CREATE INDEX IF NOT EXISTS idx_approvals_session_id ON public.graduation_approvals(graduation_session_id);
CREATE INDEX IF NOT EXISTS idx_approvals_approver ON public.graduation_approvals(approver_type, approver_id);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON public.graduation_approvals(status);

-- ============================================================
-- 5. CERTIFICATES
--    Issued graduation certificates and transcripts
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'certificate_type') THEN
    CREATE TYPE certificate_type AS ENUM ('diploma', 'transcript', 'certification', 'provisional');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'certificate_status') THEN
    CREATE TYPE certificate_status AS ENUM ('pending', 'generated', 'issued', 'revoked', 'reissued');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.certificates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  candidate_id      UUID NOT NULL REFERENCES public.graduation_candidates(id) ON DELETE CASCADE,
  graduation_session_id UUID NOT NULL REFERENCES public.graduation_sessions(id) ON DELETE CASCADE,

  certificate_type  certificate_type NOT NULL,
  certificate_number TEXT NOT NULL, -- Unique school-issued number

  -- Certificate metadata
  title             TEXT NOT NULL, -- What the certificate certifies
  awarded_date      DATE NOT NULL,
  valid_from        DATE NOT NULL,
  valid_to          DATE, -- For provisional certs

  -- Student details (cached at issuance)
  student_name      TEXT NOT NULL,
  student_id_number TEXT,
  admission_number  TEXT,
  class_attended    TEXT,

  -- Academic results
  graduation_gpa    NUMERIC(4,2),
  total_credits     NUMERIC(6,2),
  subjects          JSONB, -- List of completed subjects/credits

  -- Issuance tracking
  status            certificate_status NOT NULL DEFAULT 'pending',
  issued_at         TIMESTAMPTZ,
  issued_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  issued_to         TEXT, -- Recipient email or identifier
  delivery_method   TEXT NOT NULL DEFAULT 'email' CHECK (delivery_method IN ('email', 'print', 'download', 'postal')),

  -- Verification
  verification_code TEXT NOT NULL, -- Short code for verification
  qr_code_data      JSONB, -- Data for QR code generation

  -- PDF/Storage
  pdf_url           TEXT,
  file_hash         TEXT, -- For tamper detection

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_cert_number_per_tenant UNIQUE (tenant_id, certificate_number)
);

CREATE INDEX IF NOT EXISTS idx_certificates_candidate_id ON public.certificates(candidate_id);
CREATE INDEX IF NOT EXISTS idx_certificates_certificate_number ON public.certificates(certificate_number);
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates(status);
CREATE INDEX IF NOT EXISTS idx_certificates_verification_code ON public.certificates(verification_code);

-- ============================================================
-- 6. COMPLETION RECORDS
--    Academic cycle completions (for intermediate grades like Primary 6, JSS 3)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.completion_records (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id        UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  graduation_session_id UUID REFERENCES public.graduation_sessions(id) ON DELETE SET NULL,

  -- Completion type
  completion_type   TEXT NOT NULL CHECK (completion_type IN ('graduation', 'promotion', 'level_completion', 'retention', 'transitional')),
  level_completed   TEXT NOT NULL, -- e.g., "JSS 3", "Primary 6", "SSS 3"
  class_attended    TEXT,

  -- Academic metrics at completion
  cumulative_gpa    NUMERIC(4,2),
  total_credits     NUMERIC(6,2),
  completion_date   DATE NOT NULL,

  -- Next steps
  next_level        TEXT, -- e.g., "SSS 1" after JSS 3 promotion
  next_class_id     UUID REFERENCES public.classes(id) ON DELETE SET NULL,

  -- Status
  is_graduating      BOOLEAN NOT NULL DEFAULT false, -- True for final graduation
  automated_outcome  TEXT,
  final_outcome      TEXT,
  is_finalized       BOOLEAN NOT NULL DEFAULT false,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_completion_per_student_level UNIQUE (tenant_id, student_id, completion_type, level_completed)
);

ALTER TABLE public.completion_records
  ADD COLUMN IF NOT EXISTS automated_outcome TEXT,
  ADD COLUMN IF NOT EXISTS final_outcome TEXT,
  ADD COLUMN IF NOT EXISTS is_finalized BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_completion_records_student_id ON public.completion_records(student_id);
CREATE INDEX IF NOT EXISTS idx_completion_records_complete_type ON public.completion_records(completion_type);
CREATE INDEX IF NOT EXISTS idx_completion_records_level ON public.completion_records(level_completed);
CREATE INDEX IF NOT EXISTS idx_completion_records_is_graduating ON public.completion_records(is_graduating);

-- ============================================================
-- 7. GRADUATION AUDIT LOG
--    Track all graduation-related actions for audit trail
-- ============================================================

CREATE TABLE IF NOT EXISTS public.graduation_audit_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  graduation_session_id UUID REFERENCES public.graduation_sessions(id) ON DELETE SET NULL,
  candidate_id      UUID REFERENCES public.graduation_candidates(id) ON DELETE SET NULL,

  action            TEXT NOT NULL,
  action_category   TEXT NOT NULL CHECK (action_category IN ('eligibility', 'clearance', 'approval', 'certificate', 'configuration', 'system')),
  actor_id          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name        TEXT,
  actor_role        TEXT,

  details           JSONB, -- Additional context
  ip_address        TEXT,
  user_agent        TEXT,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_id ON public.graduation_audit_log(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON public.graduation_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON public.graduation_audit_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON public.graduation_audit_log(created_at);

-- ============================================================
-- 8. HELPER FUNCTIONS
--    Utility functions for graduation operations
-- ============================================================

-- Function to check if candidate is eligible based on all clearances
CREATE OR REPLACE FUNCTION public.check_graduation_eligibility(p_candidate_id UUID)
RETURNS TABLE (
  is_eligible BOOLEAN,
  missing_clearances TEXT[],
  fee_status TEXT,
  academic_status TEXT,
  total_credits NUMERIC,
  gpa NUMERIC
) AS $$
DECLARE
  v_missing TEXT[] := ARRAY[]::TEXT[];
  v_fee_status TEXT;
  v_academic_status TEXT;
  v_total_credits NUMERIC;
  v_gpa NUMERIC;
  v_has_column BOOLEAN;
  v_clearance_missing BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'fee_clearance_status'
  ) INTO v_has_column;

  IF v_has_column THEN
    EXECUTE 'SELECT fee_clearance_status::text FROM public.graduation_candidates WHERE id = $1'
      INTO v_fee_status USING p_candidate_id;
  ELSE
    EXECUTE 'SELECT clearance_summary::text FROM public.graduation_candidates WHERE id = $1'
      INTO v_fee_status USING p_candidate_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'eligibility_status'
  ) INTO v_has_column;

  IF v_has_column THEN
    EXECUTE 'SELECT eligibility_status::text FROM public.graduation_candidates WHERE id = $1'
      INTO v_academic_status USING p_candidate_id;
  ELSE
    EXECUTE 'SELECT academic_eligibility::text FROM public.graduation_candidates WHERE id = $1'
      INTO v_academic_status USING p_candidate_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'total_credits'
  ) THEN
    EXECUTE 'SELECT total_credits FROM public.graduation_candidates WHERE id = $1'
      INTO v_total_credits USING p_candidate_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'cumulative_gpa'
  ) THEN
    EXECUTE 'SELECT cumulative_gpa FROM public.graduation_candidates WHERE id = $1'
      INTO v_gpa USING p_candidate_id;
  END IF;

  -- Check fee clearance
  IF COALESCE(v_fee_status, 'pending') NOT IN ('cleared', 'waived') THEN
    v_missing := array_append(v_missing, 'fee');
  END IF;

  -- Check attendance/behavior using whichever clearance schema is installed.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_clearances'
      AND column_name = 'clearance_type'
  ) THEN
    EXECUTE $sql$
      SELECT EXISTS (
        SELECT 1 FROM public.graduation_clearances
        WHERE candidate_id = $1
          AND clearance_type IN ('attendance', 'behavior')
          AND status::text NOT IN ('cleared', 'waived')
      )
    $sql$ INTO v_clearance_missing USING p_candidate_id;
  ELSE
    EXECUTE $sql$
      SELECT EXISTS (
        SELECT 1 FROM public.graduation_clearances
        WHERE candidate_id = $1
          AND category = 'administrative'
          AND label IN ('attendance', 'behavior')
          AND status::text NOT IN ('cleared', 'waived')
      )
    $sql$ INTO v_clearance_missing USING p_candidate_id;
  END IF;

  IF v_clearance_missing THEN
    v_missing := array_append(v_missing, 'attendance_or_behavior');
  END IF;

  RETURN QUERY
  SELECT
    (cardinality(v_missing) = 0) AS is_eligible,
    v_missing AS missing_clearances,
    v_fee_status AS fee_status,
    v_academic_status AS academic_status,
    v_total_credits AS total_credits,
    v_gpa AS gpa;
END;
$$ LANGUAGE plpgsql;

-- Function to calculate GPA for a student
CREATE OR REPLACE FUNCTION public.calculate_student_gpa(p_student_id UUID, p_term_ids UUID[])
RETURNS NUMERIC(4,2) AS $$
DECLARE
  v_gpa NUMERIC(4,2) := 0;
  v_total_points NUMERIC := 0;
  v_total_credits NUMERIC := 0;
BEGIN
  SELECT
    COALESCE(SUM(g.score * sub.credit_hours), 0) / NULLIF(SUM(sub.credit_hours), 0)
  INTO v_gpa
  FROM public.grades g
  JOIN public.subjects sub ON sub.id = g.subject_id
  WHERE g.student_id = p_student_id
    AND g.term_id = ANY(p_term_ids)
    AND g.score IS NOT NULL;

  RETURN COALESCE(v_gpa, 0);
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- 9. ROW LEVEL SECURITY POLICIES
-- ============================================================

-- Enable RLS on all new tables
ALTER TABLE public.graduation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_clearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.completion_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_audit_log ENABLE ROW LEVEL SECURITY;

-- Graduation Sessions RLS policies (aligned with 055_academic_lifecycle_foundation.sql)
DROP POLICY IF EXISTS "Tenant admins view graduation_sessions" ON public.graduation_sessions;
DROP POLICY IF EXISTS "School admins manage graduation_sessions" ON public.graduation_sessions;
DROP POLICY IF EXISTS "Staff view graduation_sessions" ON public.graduation_sessions;
DROP POLICY IF EXISTS "Admins manage graduation_sessions" ON public.graduation_sessions;
CREATE POLICY "Staff view graduation_sessions"
  ON public.graduation_sessions FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));

CREATE POLICY "Admins manage graduation_sessions"
  ON public.graduation_sessions FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation Candidates RLS policies
-- Note: Bursar-specific policies for fee clearance use permission-based auth (finance.invoices.manage)
-- via server actions, not RLS. This aligns with DECISIONS.md: bursary operations use permissions, not roles.
DROP POLICY IF EXISTS "Staff view graduation_candidates" ON public.graduation_candidates;
DROP POLICY IF EXISTS "Admins manage graduation_candidates" ON public.graduation_candidates;
CREATE POLICY "Staff view graduation_candidates"
  ON public.graduation_candidates FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));

CREATE POLICY "Admins manage graduation_candidates"
  ON public.graduation_candidates FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation Clearances RLS policies
DROP POLICY IF EXISTS "School admins view clearances" ON public.graduation_clearances;
DROP POLICY IF EXISTS "School admins manage clearances" ON public.graduation_clearances;
DROP POLICY IF EXISTS "Admins view graduation_clearances" ON public.graduation_clearances;
DROP POLICY IF EXISTS "Admins manage graduation_clearances" ON public.graduation_clearances;
CREATE POLICY "Admins view graduation_clearances"
  ON public.graduation_clearances FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

CREATE POLICY "Admins manage graduation_clearances"
  ON public.graduation_clearances FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Graduation Approvals RLS policies
-- Note: Bursar approver type is allowed via permission-based auth (finance.invoices.manage) server action
DROP POLICY IF EXISTS "Approvers view approvals" ON public.graduation_approvals;
DROP POLICY IF EXISTS "Approvers manage approvals" ON public.graduation_approvals;
DROP POLICY IF EXISTS "Staff view graduation_approvals" ON public.graduation_approvals;
DROP POLICY IF EXISTS "Admins manage graduation_approvals" ON public.graduation_approvals;
CREATE POLICY "Staff view graduation_approvals"
  ON public.graduation_approvals FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));

CREATE POLICY "Admins manage graduation_approvals"
  ON public.graduation_approvals FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Certificates RLS policies
DROP POLICY IF EXISTS "School admins view certificates" ON public.certificates;
DROP POLICY IF EXISTS "Admins issue certificates" ON public.certificates;
DROP POLICY IF EXISTS "Admins view graduation_certificates" ON public.certificates;
DROP POLICY IF EXISTS "Admins manage graduation_certificates" ON public.certificates;
CREATE POLICY "Admins view graduation_certificates"
  ON public.certificates FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

CREATE POLICY "Admins manage graduation_certificates"
  ON public.certificates FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Completion Records RLS policies
DROP POLICY IF EXISTS "School admins view completion_records" ON public.completion_records;
DROP POLICY IF EXISTS "School admins manage completion_records" ON public.completion_records;
DROP POLICY IF EXISTS "Admins view completion_records" ON public.completion_records;
DROP POLICY IF EXISTS "Admins manage completion_records" ON public.completion_records;
DROP POLICY IF EXISTS "Admins view student_lifecycle_events" ON public.completion_records;
DROP POLICY IF EXISTS "Admins insert student_lifecycle_events" ON public.completion_records;
CREATE POLICY "Admins view completion_records"
  ON public.completion_records FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

CREATE POLICY "Admins manage completion_records"
  ON public.completion_records FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- Audit Log RLS policy
DROP POLICY IF EXISTS "Super admins view audit_log" ON public.graduation_audit_log;
DROP POLICY IF EXISTS "Admins view graduation_audit_log" ON public.graduation_audit_log;
DROP POLICY IF EXISTS "Admins insert graduation_audit_log" ON public.graduation_audit_log;
DROP POLICY IF EXISTS "Admins view student_lifecycle_events" ON public.graduation_audit_log;
DROP POLICY IF EXISTS "Admins insert student_lifecycle_events" ON public.graduation_audit_log;
CREATE POLICY "Admins view graduation_audit_log"
  ON public.graduation_audit_log FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

CREATE POLICY "Admins insert graduation_audit_log"
  ON public.graduation_audit_log FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- ============================================================
-- 10. TRIGGERS FOR AUTOMATION
-- ============================================================

-- Auto-update timestamps
CREATE OR REPLACE FUNCTION public.set_graduation_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS graduation_sessions_updated_at ON public.graduation_sessions;
CREATE TRIGGER graduation_sessions_updated_at
  BEFORE UPDATE ON public.graduation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_updated_at();

DROP TRIGGER IF EXISTS graduation_candidates_updated_at ON public.graduation_candidates;
CREATE TRIGGER graduation_candidates_updated_at
  BEFORE UPDATE ON public.graduation_candidates
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_updated_at();

DROP TRIGGER IF EXISTS graduation_clearances_updated_at ON public.graduation_clearances;
CREATE TRIGGER graduation_clearances_updated_at
  BEFORE UPDATE ON public.graduation_clearances
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_updated_at();

DROP TRIGGER IF EXISTS graduation_approvals_updated_at ON public.graduation_approvals;
CREATE TRIGGER graduation_approvals_updated_at
  BEFORE UPDATE ON public.graduation_approvals
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_updated_at();

DROP TRIGGER IF EXISTS completion_records_updated_at ON public.completion_records;
CREATE TRIGGER completion_records_updated_at
  BEFORE UPDATE ON public.completion_records
  FOR EACH ROW EXECUTE FUNCTION public.set_graduation_updated_at();

-- ============================================================
-- 11. INDEXES FOR PERFORMANCE
-- ============================================================

-- Already created above, but ensure all necessary indexes exist
CREATE INDEX IF NOT EXISTS idx_graduation_sessions_tenant_status ON public.graduation_sessions(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_graduation_candidates_session_approval ON public.graduation_candidates(graduation_session_id, approval_status);
CREATE INDEX IF NOT EXISTS idx_clearances_candidate_status ON public.graduation_clearances(candidate_id, status);
CREATE INDEX IF NOT EXISTS idx_approvals_session_status ON public.graduation_approvals(graduation_session_id, status);
CREATE INDEX IF NOT EXISTS idx_certificates_session_status ON public.certificates(graduation_session_id, status);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'eligibility_status'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_graduation_candidates_session_eligibility ON public.graduation_candidates(graduation_session_id, eligibility_status)';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'graduation_candidates'
      AND column_name = 'academic_eligibility'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_graduation_candidates_session_eligibility ON public.graduation_candidates(graduation_session_id, academic_eligibility)';
  END IF;
END $$;

-- ============================================================
-- 12. END OF MIGRATION
-- ============================================================
