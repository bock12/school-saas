-- ============================================================
-- Migration: 057_medical_health_module.sql
-- Purpose:
--   Full Medical & Health Center Module (non-destructive, tenant-scoped):
--   1. Create health enums (allergy severity, visit status, triage level,
--      medication route, immunization status)
--   2. Create student_health_profiles, student_allergies, clinic_visits,
--      student_medications, medication_administration_logs, and
--      student_immunizations tables
--      (preserves original public.students records via ON DELETE RESTRICT)
--   3. Add cross-tenant FK integrity trigger & updated_at triggers
--   4. Enable strict confidential RLS with explicit admin role checks
--      on both USING and WITH CHECK (no teacher/student/parent bulk access)
--   5. Seed 4 canonical health.* permissions into public.permissions_catalog
--      (59 + 4 = 63 total canonical permissions)
-- ============================================================

-- ------------------------------------------------------------
-- 1. ENUMS (idempotent)
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'health_allergy_severity') THEN
        CREATE TYPE public.health_allergy_severity AS ENUM (
            'mild',
            'moderate',
            'severe',
            'anaphylactic'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'health_visit_status') THEN
        CREATE TYPE public.health_visit_status AS ENUM (
            'observation',
            'treated',
            'sent_home',
            'referred',
            'closed'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'health_triage_level') THEN
        CREATE TYPE public.health_triage_level AS ENUM (
            'routine',
            'urgent',
            'emergency'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'health_medication_route') THEN
        CREATE TYPE public.health_medication_route AS ENUM (
            'oral',
            'inhaled',
            'injection',
            'topical',
            'eye_ear_drop',
            'other'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'health_immunization_status') THEN
        CREATE TYPE public.health_immunization_status AS ENUM (
            'completed',
            'due',
            'overdue',
            'exempt',
            'declined'
        );
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------

-- 2.1 Student Health Profiles (one confidential profile per student)
CREATE TABLE IF NOT EXISTS public.student_health_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    blood_group TEXT,
    genotype TEXT,
    chronic_conditions TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    allergies_summary TEXT,
    dietary_restrictions TEXT,
    activity_restrictions TEXT,
    emergency_action_plan TEXT,
    physician_name TEXT,
    physician_phone TEXT,
    insurance_provider TEXT,
    insurance_policy_number TEXT,
    emergency_contact_name TEXT,
    emergency_contact_phone TEXT,
    emergency_contact_relationship TEXT,
    emergency_consent_given BOOLEAN NOT NULL DEFAULT false,
    emergency_consent_date DATE,
    has_medical_alert BOOLEAN NOT NULL DEFAULT false,
    medical_alert_summary TEXT,
    clinical_notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_student_health_profile UNIQUE (tenant_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_student_health_profiles_alert
    ON public.student_health_profiles (tenant_id, has_medical_alert);

-- 2.2 Structured Student Allergies
CREATE TABLE IF NOT EXISTS public.student_allergies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    allergen TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other'
        CHECK (category IN ('food', 'medication', 'environmental', 'insect', 'other')),
    severity public.health_allergy_severity NOT NULL DEFAULT 'moderate',
    reaction TEXT,
    treatment_protocol TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_allergies_tenant_student
    ON public.student_allergies (tenant_id, student_id, is_active);

CREATE INDEX IF NOT EXISTS idx_student_allergies_severity
    ON public.student_allergies (tenant_id, severity)
    WHERE is_active = true;

-- 2.3 Clinic / Sickbay Visits
CREATE TABLE IF NOT EXISTS public.clinic_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    visit_number TEXT NOT NULL,
    visit_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    triage_level public.health_triage_level NOT NULL DEFAULT 'routine',
    chief_complaint TEXT NOT NULL,
    symptoms TEXT,
    temperature_c NUMERIC(4,1) CHECK (temperature_c IS NULL OR (temperature_c >= 30.0 AND temperature_c <= 45.0)),
    pulse_bpm INTEGER CHECK (pulse_bpm IS NULL OR (pulse_bpm >= 20 AND pulse_bpm <= 250)),
    blood_pressure TEXT,
    respiratory_rate INTEGER CHECK (respiratory_rate IS NULL OR (respiratory_rate >= 5 AND respiratory_rate <= 80)),
    spo2_percent INTEGER CHECK (spo2_percent IS NULL OR (spo2_percent >= 50 AND spo2_percent <= 100)),
    weight_kg NUMERIC(5,2) CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg <= 300)),
    assessment TEXT,
    treatment_given TEXT,
    disposition public.health_visit_status NOT NULL DEFAULT 'observation',
    parent_notified BOOLEAN NOT NULL DEFAULT false,
    parent_notified_at TIMESTAMPTZ,
    parent_notified_channel TEXT
        CHECK (parent_notified_channel IS NULL OR parent_notified_channel IN ('phone', 'sms', 'email', 'in_person')),
    referral_facility TEXT,
    referral_notes TEXT,
    follow_up_date DATE,
    discharged_at TIMESTAMPTZ,
    attending_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    attending_staff_name TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_clinic_visit_number UNIQUE (tenant_id, visit_number)
);

CREATE INDEX IF NOT EXISTS idx_clinic_visits_tenant_date
    ON public.clinic_visits (tenant_id, visit_at DESC);

CREATE INDEX IF NOT EXISTS idx_clinic_visits_tenant_disposition
    ON public.clinic_visits (tenant_id, disposition);

CREATE INDEX IF NOT EXISTS idx_clinic_visits_student
    ON public.clinic_visits (tenant_id, student_id, visit_at DESC);

-- 2.4 Student Medications (standing & PRN prescriptions held at clinic)
CREATE TABLE IF NOT EXISTS public.student_medications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    medication_name TEXT NOT NULL,
    dosage TEXT NOT NULL,
    route public.health_medication_route NOT NULL DEFAULT 'oral',
    frequency TEXT,
    schedule_notes TEXT,
    prescriber_name TEXT,
    storage_location TEXT,
    expires_on DATE,
    quantity_on_hand NUMERIC(10,2) CHECK (quantity_on_hand IS NULL OR quantity_on_hand >= 0),
    guardian_authorized BOOLEAN NOT NULL DEFAULT false,
    guardian_authorized_at DATE,
    is_prn BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_medications_tenant_active
    ON public.student_medications (tenant_id, is_active, expires_on);

CREATE INDEX IF NOT EXISTS idx_student_medications_student
    ON public.student_medications (tenant_id, student_id);

-- 2.5 Medication Administration Log (immutable audit ledger)
CREATE TABLE IF NOT EXISTS public.medication_administration_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    medication_id UUID NOT NULL REFERENCES public.student_medications(id) ON DELETE RESTRICT,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    visit_id UUID REFERENCES public.clinic_visits(id) ON DELETE SET NULL,
    dose_given TEXT NOT NULL,
    administered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    administered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    administered_by_name TEXT,
    witness_name TEXT,
    outcome_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_med_admin_logs_tenant_date
    ON public.medication_administration_logs (tenant_id, administered_at DESC);

CREATE INDEX IF NOT EXISTS idx_med_admin_logs_medication
    ON public.medication_administration_logs (tenant_id, medication_id);

-- 2.6 Student Immunizations & Vaccination History
CREATE TABLE IF NOT EXISTS public.student_immunizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    vaccine_name TEXT NOT NULL,
    dose_label TEXT,
    administered_on DATE,
    next_due_on DATE,
    lot_number TEXT,
    provider_name TEXT,
    status public.health_immunization_status NOT NULL DEFAULT 'completed',
    certificate_url TEXT,
    notes TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_immunizations_tenant_status
    ON public.student_immunizations (tenant_id, status, next_due_on);

CREATE INDEX IF NOT EXISTS idx_student_immunizations_student
    ON public.student_immunizations (tenant_id, student_id);

-- ------------------------------------------------------------
-- 3. CROSS-TENANT INTEGRITY & updated_at TRIGGERS
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_health_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
    v_student UUID;
BEGIN
    SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
    IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
        RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
    END IF;

    IF TG_TABLE_NAME = 'medication_administration_logs' THEN
        SELECT tenant_id, student_id INTO v_tenant, v_student
          FROM public.student_medications
         WHERE id = NEW.medication_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id OR v_student IS DISTINCT FROM NEW.student_id THEN
            RAISE EXCEPTION 'Cross-tenant or student mismatch: medication_id % does not match tenant/student', NEW.medication_id;
        END IF;

        IF NEW.visit_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.clinic_visits WHERE id = NEW.visit_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: visit_id % does not belong to tenant %', NEW.visit_id, NEW.tenant_id;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_student_health_profiles ON public.student_health_profiles;
CREATE TRIGGER trg_tenant_integrity_student_health_profiles
    BEFORE INSERT OR UPDATE ON public.student_health_profiles
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_student_allergies ON public.student_allergies;
CREATE TRIGGER trg_tenant_integrity_student_allergies
    BEFORE INSERT OR UPDATE ON public.student_allergies
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_clinic_visits ON public.clinic_visits;
CREATE TRIGGER trg_tenant_integrity_clinic_visits
    BEFORE INSERT OR UPDATE ON public.clinic_visits
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_student_medications ON public.student_medications;
CREATE TRIGGER trg_tenant_integrity_student_medications
    BEFORE INSERT OR UPDATE ON public.student_medications
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_med_admin_logs ON public.medication_administration_logs;
CREATE TRIGGER trg_tenant_integrity_med_admin_logs
    BEFORE INSERT OR UPDATE ON public.medication_administration_logs
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_student_immunizations ON public.student_immunizations;
CREATE TRIGGER trg_tenant_integrity_student_immunizations
    BEFORE INSERT OR UPDATE ON public.student_immunizations
    FOR EACH ROW EXECUTE FUNCTION public.validate_health_tenant_integrity();

-- updated_at triggers (medication_administration_logs is append-only)
DROP TRIGGER IF EXISTS set_updated_at_student_health_profiles ON public.student_health_profiles;
CREATE TRIGGER set_updated_at_student_health_profiles BEFORE UPDATE ON public.student_health_profiles FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_student_allergies ON public.student_allergies;
CREATE TRIGGER set_updated_at_student_allergies BEFORE UPDATE ON public.student_allergies FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_clinic_visits ON public.clinic_visits;
CREATE TRIGGER set_updated_at_clinic_visits BEFORE UPDATE ON public.clinic_visits FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_student_medications ON public.student_medications;
CREATE TRIGGER set_updated_at_student_medications BEFORE UPDATE ON public.student_medications FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_student_immunizations ON public.student_immunizations;
CREATE TRIGGER set_updated_at_student_immunizations BEFORE UPDATE ON public.student_immunizations FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 4. STRICT CONFIDENTIAL ROW LEVEL SECURITY
--    Health records are strictly restricted to school/org/super admins.
-- ------------------------------------------------------------
ALTER TABLE public.student_health_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_allergies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_medications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medication_administration_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_immunizations ENABLE ROW LEVEL SECURITY;

-- student_health_profiles
DROP POLICY IF EXISTS "Admins view student_health_profiles" ON public.student_health_profiles;
DROP POLICY IF EXISTS "Admins manage student_health_profiles" ON public.student_health_profiles;
CREATE POLICY "Admins view student_health_profiles" ON public.student_health_profiles
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage student_health_profiles" ON public.student_health_profiles
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- student_allergies
DROP POLICY IF EXISTS "Admins view student_allergies" ON public.student_allergies;
DROP POLICY IF EXISTS "Admins manage student_allergies" ON public.student_allergies;
CREATE POLICY "Admins view student_allergies" ON public.student_allergies
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage student_allergies" ON public.student_allergies
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- clinic_visits
DROP POLICY IF EXISTS "Admins view clinic_visits" ON public.clinic_visits;
DROP POLICY IF EXISTS "Admins manage clinic_visits" ON public.clinic_visits;
CREATE POLICY "Admins view clinic_visits" ON public.clinic_visits
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage clinic_visits" ON public.clinic_visits
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- student_medications
DROP POLICY IF EXISTS "Admins view student_medications" ON public.student_medications;
DROP POLICY IF EXISTS "Admins manage student_medications" ON public.student_medications;
CREATE POLICY "Admins view student_medications" ON public.student_medications
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage student_medications" ON public.student_medications
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- medication_administration_logs (append-only: SELECT and INSERT only, no UPDATE/DELETE policy)
DROP POLICY IF EXISTS "Admins view medication_administration_logs" ON public.medication_administration_logs;
DROP POLICY IF EXISTS "Admins insert medication_administration_logs" ON public.medication_administration_logs;
CREATE POLICY "Admins view medication_administration_logs" ON public.medication_administration_logs
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins insert medication_administration_logs" ON public.medication_administration_logs
    FOR INSERT TO authenticated
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- student_immunizations
DROP POLICY IF EXISTS "Admins view student_immunizations" ON public.student_immunizations;
DROP POLICY IF EXISTS "Admins manage student_immunizations" ON public.student_immunizations;
CREATE POLICY "Admins view student_immunizations" ON public.student_immunizations
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage student_immunizations" ON public.student_immunizations
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- ------------------------------------------------------------
-- 5. SEED 4 CANONICAL HEALTH PERMISSIONS (59 + 4 = 63)
-- ------------------------------------------------------------
INSERT INTO public.permissions_catalog (permission_key, module, resource, action, description, scope)
VALUES
    ('health.records.view', 'health', 'records', 'view', 'View confidential student health profiles, allergies, clinic visits, medications, and immunizations', 'school'),
    ('health.records.manage', 'health', 'records', 'manage', 'Create, update, and verify student health profiles, allergies, and immunization records', 'school'),
    ('health.visits.manage', 'health', 'visits', 'manage', 'Record clinic visits, vitals, treatments, parent notifications, and hospital referrals', 'school'),
    ('health.medications.manage', 'health', 'medications', 'manage', 'Manage prescribed student medications and log medication administration events', 'school')
ON CONFLICT (permission_key) DO UPDATE SET
    scope = EXCLUDED.scope,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    updated_at = NOW();

-- ============================================================
-- END OF MIGRATION 057
-- ============================================================
