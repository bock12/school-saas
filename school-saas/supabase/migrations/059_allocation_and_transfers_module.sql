-- ============================================================
-- Migration: 059_allocation_and_transfers_module.sql
-- Purpose:
--   Class & Resource Allocation + Student Transfers Module (non-destructive, tenant-scoped):
--   1. Create school_houses, hostel_rooms, student_resource_allocations, student_transfers
--      (preserves students via ON DELETE RESTRICT)
--   2. Add cross-tenant FK integrity trigger & updated_at triggers
--   3. Enable strict RLS with explicit admin role checks on USING and WITH CHECK
--   4. Seed no new permission keys (reuses canonical students.records.view / students.records.manage)
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------

-- 1.1 School Houses (e.g., Blue House, Mandela House)
CREATE TABLE IF NOT EXISTS public.school_houses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1',
    motto TEXT,
    capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_school_house_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_school_houses_tenant
    ON public.school_houses (tenant_id, is_active, name);

-- 1.2 Hostel / Dormitory Rooms
CREATE TABLE IF NOT EXISTS public.hostel_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    block_name TEXT NOT NULL,
    room_number TEXT NOT NULL,
    gender_policy TEXT NOT NULL DEFAULT 'mixed'
        CHECK (gender_policy IN ('mixed', 'male', 'female')),
    capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_hostel_room_block_number UNIQUE (tenant_id, block_name, room_number)
);

CREATE INDEX IF NOT EXISTS idx_hostel_rooms_tenant
    ON public.hostel_rooms (tenant_id, is_active, block_name, room_number);

-- 1.3 Student House & Hostel Resource Allocations (per Academic Year)
CREATE TABLE IF NOT EXISTS public.student_resource_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
    house_id UUID REFERENCES public.school_houses(id) ON DELETE SET NULL,
    hostel_room_id UUID REFERENCES public.hostel_rooms(id) ON DELETE SET NULL,
    bed_label TEXT,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_student_resource_allocation_year UNIQUE (tenant_id, student_id, academic_year_id)
);

CREATE INDEX IF NOT EXISTS idx_sra_tenant_year
    ON public.student_resource_allocations (tenant_id, academic_year_id);

CREATE INDEX IF NOT EXISTS idx_sra_house
    ON public.student_resource_allocations (tenant_id, house_id)
    WHERE house_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sra_hostel_room
    ON public.student_resource_allocations (tenant_id, hostel_room_id)
    WHERE hostel_room_id IS NOT NULL;

-- 1.4 Student Transfers (Incoming Admissions & Outgoing Withdrawals)
CREATE TABLE IF NOT EXISTS public.student_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    transfer_number TEXT NOT NULL,
    certificate_number TEXT,
    direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
    student_id UUID REFERENCES public.students(id) ON DELETE RESTRICT,
    student_name TEXT NOT NULL,
    student_code TEXT,
    gender public.gender_type,
    date_of_birth DATE,
    guardian_name TEXT,
    guardian_phone TEXT,
    guardian_email TEXT,
    target_class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
    target_section_id UUID REFERENCES public.sections(id) ON DELETE SET NULL,
    academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
    class_label TEXT NOT NULL,
    associated_school TEXT NOT NULL,
    transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
    reason TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'verification'
        CHECK (status IN ('verification', 'approved', 'completed', 'cancelled')),
    clearance_fees TEXT NOT NULL DEFAULT 'pending'
        CHECK (clearance_fees IN ('pending', 'cleared', 'hold', 'waived')),
    clearance_library TEXT NOT NULL DEFAULT 'pending'
        CHECK (clearance_library IN ('pending', 'cleared', 'hold', 'waived')),
    clearance_documents TEXT NOT NULL DEFAULT 'pending'
        CHECK (clearance_documents IN ('pending', 'cleared', 'hold', 'waived')),
    previous_records_verified BOOLEAN NOT NULL DEFAULT false,
    certificate_issued_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_student_transfer_number UNIQUE (tenant_id, transfer_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_student_transfer_cert_number
    ON public.student_transfers (tenant_id, certificate_number)
    WHERE certificate_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_transfers_tenant_dir_status
    ON public.student_transfers (tenant_id, direction, status, transfer_date DESC);

CREATE INDEX IF NOT EXISTS idx_student_transfers_student
    ON public.student_transfers (tenant_id, student_id)
    WHERE student_id IS NOT NULL;

-- ------------------------------------------------------------
-- 2. CROSS-TENANT INTEGRITY & UPDATED_AT TRIGGERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_allocation_transfer_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'student_resource_allocations' THEN
        SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
        END IF;

        SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
        END IF;

        IF NEW.house_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.school_houses WHERE id = NEW.house_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: house_id % does not belong to tenant %', NEW.house_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.hostel_room_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.hostel_rooms WHERE id = NEW.hostel_room_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: hostel_room_id % does not belong to tenant %', NEW.hostel_room_id, NEW.tenant_id;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'student_transfers' THEN
        IF NEW.student_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.target_class_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.classes WHERE id = NEW.target_class_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: target_class_id % does not belong to tenant %', NEW.target_class_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.target_section_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.sections WHERE id = NEW.target_section_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: target_section_id % does not belong to tenant %', NEW.target_section_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.academic_year_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_sra ON public.student_resource_allocations;
CREATE TRIGGER trg_tenant_integrity_sra
    BEFORE INSERT OR UPDATE ON public.student_resource_allocations
    FOR EACH ROW EXECUTE FUNCTION public.validate_allocation_transfer_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_student_transfers ON public.student_transfers;
CREATE TRIGGER trg_tenant_integrity_student_transfers
    BEFORE INSERT OR UPDATE ON public.student_transfers
    FOR EACH ROW EXECUTE FUNCTION public.validate_allocation_transfer_tenant_integrity();

DROP TRIGGER IF EXISTS set_updated_at_school_houses ON public.school_houses;
CREATE TRIGGER set_updated_at_school_houses
    BEFORE UPDATE ON public.school_houses
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_hostel_rooms ON public.hostel_rooms;
CREATE TRIGGER set_updated_at_hostel_rooms
    BEFORE UPDATE ON public.hostel_rooms
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_student_resource_allocations ON public.student_resource_allocations;
CREATE TRIGGER set_updated_at_student_resource_allocations
    BEFORE UPDATE ON public.student_resource_allocations
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_student_transfers ON public.student_transfers;
CREATE TRIGGER set_updated_at_student_transfers
    BEFORE UPDATE ON public.student_transfers
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 3. STRICT RLS POLICIES
-- ------------------------------------------------------------

ALTER TABLE public.school_houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostel_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_resource_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_transfers ENABLE ROW LEVEL SECURITY;

-- school_houses
DROP POLICY IF EXISTS "Admins manage school_houses" ON public.school_houses;
CREATE POLICY "Admins manage school_houses" ON public.school_houses
    FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    );

-- hostel_rooms
DROP POLICY IF EXISTS "Admins manage hostel_rooms" ON public.hostel_rooms;
CREATE POLICY "Admins manage hostel_rooms" ON public.hostel_rooms
    FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    );

-- student_resource_allocations
DROP POLICY IF EXISTS "Admins manage student_resource_allocations" ON public.student_resource_allocations;
CREATE POLICY "Admins manage student_resource_allocations" ON public.student_resource_allocations
    FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    );

-- student_transfers
DROP POLICY IF EXISTS "Admins manage student_transfers" ON public.student_transfers;
CREATE POLICY "Admins manage student_transfers" ON public.student_transfers
    FOR ALL TO authenticated
    USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    )
    WITH CHECK (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin())
        )
    );
