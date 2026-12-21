-- ============================================================
-- Migration: 056_alumni_network_module.sql
-- Purpose:
--   Full Alumni Network Module (non-destructive, tenant-scoped):
--   1. Create alumni enums (requests, events, RSVPs, donations, payment methods)
--   2. Create alumni_profiles, alumni_requests, alumni_events,
--      alumni_event_rsvps, and alumni_donations tables
--      (preserves original public.students records via ON DELETE RESTRICT)
--   3. Add cross-tenant FK integrity trigger & updated_at triggers
--   4. Enable strict RLS with explicit role checks on USING & WITH CHECK
--   5. Seed 5 canonical alumni.* permissions into public.permissions_catalog
--      (54 + 5 = 59 total canonical permissions)
-- ============================================================

-- ------------------------------------------------------------
-- 1. ENUMS (idempotent)
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_request_type') THEN
        CREATE TYPE public.alumni_request_type AS ENUM (
            'transcript',
            'recommendation_letter',
            'certificate_reissue',
            'enrollment_verification',
            'other'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_request_status') THEN
        CREATE TYPE public.alumni_request_status AS ENUM (
            'pending',
            'in_progress',
            'ready',
            'fulfilled',
            'rejected',
            'cancelled'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_event_status') THEN
        CREATE TYPE public.alumni_event_status AS ENUM (
            'draft',
            'published',
            'completed',
            'cancelled'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_rsvp_status') THEN
        CREATE TYPE public.alumni_rsvp_status AS ENUM (
            'invited',
            'attending',
            'declined',
            'checked_in',
            'no_show'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_donation_status') THEN
        CREATE TYPE public.alumni_donation_status AS ENUM (
            'pledged',
            'completed',
            'refunded',
            'cancelled'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alumni_payment_method') THEN
        CREATE TYPE public.alumni_payment_method AS ENUM (
            'bank_transfer',
            'cash',
            'card',
            'mobile_money',
            'cheque',
            'other'
        );
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------

-- 2.1 Alumni Profiles (optionally linked to preserved public.students record)
CREATE TABLE IF NOT EXISTS public.alumni_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID REFERENCES public.students(id) ON DELETE RESTRICT,
    full_name TEXT NOT NULL,
    graduation_year INTEGER CHECK (graduation_year IS NULL OR (graduation_year >= 1900 AND graduation_year <= 2200)),
    cohort_label TEXT,
    programme_name TEXT,
    email TEXT,
    phone TEXT,
    current_city TEXT,
    current_country TEXT,
    current_organization TEXT,
    current_job_title TEXT,
    linkedin_url TEXT,
    bio TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT false,
    consent_directory_visible BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_alumni_profile_student
    ON public.alumni_profiles (tenant_id, student_id)
    WHERE student_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_tenant_year
    ON public.alumni_profiles (tenant_id, graduation_year DESC);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_tenant_active
    ON public.alumni_profiles (tenant_id, is_active);

-- 2.2 Alumni Requests (transcripts, recommendation letters, verifications, etc.)
CREATE TABLE IF NOT EXISTS public.alumni_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    alumni_id UUID NOT NULL REFERENCES public.alumni_profiles(id) ON DELETE RESTRICT,
    request_type public.alumni_request_type NOT NULL DEFAULT 'transcript',
    subject TEXT NOT NULL,
    details TEXT,
    recipient_name TEXT,
    recipient_email TEXT,
    recipient_address TEXT,
    delivery_method TEXT NOT NULL DEFAULT 'email'
        CHECK (delivery_method IN ('email', 'pickup', 'postal', 'digital_portal')),
    priority TEXT NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status public.alumni_request_status NOT NULL DEFAULT 'pending',
    assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolution_notes TEXT,
    document_url TEXT,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_date DATE,
    fulfilled_at TIMESTAMPTZ,
    fulfilled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alumni_requests_tenant_status
    ON public.alumni_requests (tenant_id, status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_alumni_requests_alumni
    ON public.alumni_requests (tenant_id, alumni_id);

-- 2.3 Alumni Events (reunions, prize giving, networking, fundraisers)
CREATE TABLE IF NOT EXISTS public.alumni_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    event_type TEXT NOT NULL DEFAULT 'reunion'
        CHECK (event_type IN ('reunion', 'networking', 'prize_giving', 'fundraiser', 'webinar', 'workshop', 'other')),
    location TEXT,
    is_virtual BOOLEAN NOT NULL DEFAULT false,
    virtual_url TEXT,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ,
    capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
    ticket_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (ticket_price >= 0),
    currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) BETWEEN 3 AND 6),
    status public.alumni_event_status NOT NULL DEFAULT 'draft',
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_alumni_event_dates CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_alumni_events_tenant_starts
    ON public.alumni_events (tenant_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS idx_alumni_events_tenant_status
    ON public.alumni_events (tenant_id, status);

-- 2.4 Alumni Event RSVPs & Check-ins
CREATE TABLE IF NOT EXISTS public.alumni_event_rsvps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES public.alumni_events(id) ON DELETE CASCADE,
    alumni_id UUID NOT NULL REFERENCES public.alumni_profiles(id) ON DELETE RESTRICT,
    rsvp_status public.alumni_rsvp_status NOT NULL DEFAULT 'invited',
    guest_count INTEGER NOT NULL DEFAULT 0 CHECK (guest_count >= 0 AND guest_count <= 20),
    amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
    notes TEXT,
    checked_in_at TIMESTAMPTZ,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_alumni_event_rsvp UNIQUE (tenant_id, event_id, alumni_id)
);

CREATE INDEX IF NOT EXISTS idx_alumni_rsvps_event
    ON public.alumni_event_rsvps (tenant_id, event_id);

CREATE INDEX IF NOT EXISTS idx_alumni_rsvps_alumni
    ON public.alumni_event_rsvps (tenant_id, alumni_id);

-- 2.5 Alumni Donations & Giving Ledger
CREATE TABLE IF NOT EXISTS public.alumni_donations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    alumni_id UUID REFERENCES public.alumni_profiles(id) ON DELETE SET NULL,
    donor_name TEXT NOT NULL,
    campaign_name TEXT,
    purpose TEXT,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) BETWEEN 3 AND 6),
    payment_method public.alumni_payment_method NOT NULL DEFAULT 'bank_transfer',
    reference_number TEXT,
    receipt_number TEXT NOT NULL,
    status public.alumni_donation_status NOT NULL DEFAULT 'completed',
    donated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_anonymous BOOLEAN NOT NULL DEFAULT false,
    notes TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_alumni_donation_receipt UNIQUE (tenant_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_alumni_donations_tenant_date
    ON public.alumni_donations (tenant_id, donated_at DESC);

CREATE INDEX IF NOT EXISTS idx_alumni_donations_alumni
    ON public.alumni_donations (tenant_id, alumni_id);

CREATE INDEX IF NOT EXISTS idx_alumni_donations_status
    ON public.alumni_donations (tenant_id, status);

-- ------------------------------------------------------------
-- 3. CROSS-TENANT INTEGRITY & updated_at TRIGGERS
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_alumni_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'alumni_profiles' THEN
        IF NEW.student_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'alumni_requests' THEN
        SELECT tenant_id INTO v_tenant FROM public.alumni_profiles WHERE id = NEW.alumni_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: alumni_id % does not belong to tenant %', NEW.alumni_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'alumni_event_rsvps' THEN
        SELECT tenant_id INTO v_tenant FROM public.alumni_events WHERE id = NEW.event_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: event_id % does not belong to tenant %', NEW.event_id, NEW.tenant_id;
        END IF;
        SELECT tenant_id INTO v_tenant FROM public.alumni_profiles WHERE id = NEW.alumni_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: alumni_id % does not belong to tenant %', NEW.alumni_id, NEW.tenant_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'alumni_donations' THEN
        IF NEW.alumni_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.alumni_profiles WHERE id = NEW.alumni_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: alumni_id % does not belong to tenant %', NEW.alumni_id, NEW.tenant_id;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_alumni_profiles ON public.alumni_profiles;
CREATE TRIGGER trg_tenant_integrity_alumni_profiles
    BEFORE INSERT OR UPDATE ON public.alumni_profiles
    FOR EACH ROW EXECUTE FUNCTION public.validate_alumni_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_alumni_requests ON public.alumni_requests;
CREATE TRIGGER trg_tenant_integrity_alumni_requests
    BEFORE INSERT OR UPDATE ON public.alumni_requests
    FOR EACH ROW EXECUTE FUNCTION public.validate_alumni_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_alumni_event_rsvps ON public.alumni_event_rsvps;
CREATE TRIGGER trg_tenant_integrity_alumni_event_rsvps
    BEFORE INSERT OR UPDATE ON public.alumni_event_rsvps
    FOR EACH ROW EXECUTE FUNCTION public.validate_alumni_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_alumni_donations ON public.alumni_donations;
CREATE TRIGGER trg_tenant_integrity_alumni_donations
    BEFORE INSERT OR UPDATE ON public.alumni_donations
    FOR EACH ROW EXECUTE FUNCTION public.validate_alumni_tenant_integrity();

-- updated_at triggers (reuses public.handle_updated_at())
DROP TRIGGER IF EXISTS set_updated_at_alumni_profiles ON public.alumni_profiles;
CREATE TRIGGER set_updated_at_alumni_profiles BEFORE UPDATE ON public.alumni_profiles FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_alumni_requests ON public.alumni_requests;
CREATE TRIGGER set_updated_at_alumni_requests BEFORE UPDATE ON public.alumni_requests FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_alumni_events ON public.alumni_events;
CREATE TRIGGER set_updated_at_alumni_events BEFORE UPDATE ON public.alumni_events FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_alumni_event_rsvps ON public.alumni_event_rsvps;
CREATE TRIGGER set_updated_at_alumni_event_rsvps BEFORE UPDATE ON public.alumni_event_rsvps FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_alumni_donations ON public.alumni_donations;
CREATE TRIGGER set_updated_at_alumni_donations BEFORE UPDATE ON public.alumni_donations FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 4. STRICT ROW LEVEL SECURITY (explicit role checks on USING + WITH CHECK)
-- ------------------------------------------------------------
ALTER TABLE public.alumni_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumni_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumni_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumni_event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumni_donations ENABLE ROW LEVEL SECURITY;

-- alumni_profiles
DROP POLICY IF EXISTS "Staff view alumni_profiles" ON public.alumni_profiles;
DROP POLICY IF EXISTS "Admins manage alumni_profiles" ON public.alumni_profiles;
CREATE POLICY "Staff view alumni_profiles" ON public.alumni_profiles
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage alumni_profiles" ON public.alumni_profiles
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- alumni_requests
DROP POLICY IF EXISTS "Admins view alumni_requests" ON public.alumni_requests;
DROP POLICY IF EXISTS "Admins manage alumni_requests" ON public.alumni_requests;
CREATE POLICY "Admins view alumni_requests" ON public.alumni_requests
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage alumni_requests" ON public.alumni_requests
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- alumni_events
DROP POLICY IF EXISTS "Staff view alumni_events" ON public.alumni_events;
DROP POLICY IF EXISTS "Admins manage alumni_events" ON public.alumni_events;
CREATE POLICY "Staff view alumni_events" ON public.alumni_events
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage alumni_events" ON public.alumni_events
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- alumni_event_rsvps
DROP POLICY IF EXISTS "Staff view alumni_event_rsvps" ON public.alumni_event_rsvps;
DROP POLICY IF EXISTS "Admins manage alumni_event_rsvps" ON public.alumni_event_rsvps;
CREATE POLICY "Staff view alumni_event_rsvps" ON public.alumni_event_rsvps
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin() OR public.is_teacher()));
CREATE POLICY "Admins manage alumni_event_rsvps" ON public.alumni_event_rsvps
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- alumni_donations (admin-only financial records)
DROP POLICY IF EXISTS "Admins view alumni_donations" ON public.alumni_donations;
DROP POLICY IF EXISTS "Admins manage alumni_donations" ON public.alumni_donations;
CREATE POLICY "Admins view alumni_donations" ON public.alumni_donations
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage alumni_donations" ON public.alumni_donations
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- ------------------------------------------------------------
-- 5. SEED 5 CANONICAL ALUMNI PERMISSIONS (54 + 5 = 59)
-- ------------------------------------------------------------
INSERT INTO public.permissions_catalog (permission_key, module, resource, action, description, scope)
VALUES
    ('alumni.records.view', 'alumni', 'records', 'view', 'View alumni directory, engagement history, and summary metrics', 'school'),
    ('alumni.records.manage', 'alumni', 'records', 'manage', 'Create, update, verify, archive, and sync graduated students into the alumni directory', 'school'),
    ('alumni.requests.manage', 'alumni', 'requests', 'manage', 'Create, assign, review, fulfill, or reject alumni document and recommendation requests', 'school'),
    ('alumni.events.manage', 'alumni', 'events', 'manage', 'Create, publish, manage, and record RSVPs and check-ins for alumni events', 'school'),
    ('alumni.donations.manage', 'alumni', 'donations', 'manage', 'Record, update, and issue receipts for alumni donations and fundraising pledges', 'school')
ON CONFLICT (permission_key) DO UPDATE SET
    scope = EXCLUDED.scope,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    updated_at = NOW();

-- ============================================================
-- END OF MIGRATION 056
-- ============================================================
