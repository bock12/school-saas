-- ============================================================
-- Migration: 058_documents_module.sql
-- Purpose:
--   Unified Digital Document Vault Module (non-destructive, tenant-scoped):
--   1. Create document enums (entity type, status, visibility)
--   2. Create school_documents and append-only document_access_logs tables
--      (preserves original students, teachers, and parents via ON DELETE RESTRICT)
--   3. Add cross-tenant FK integrity trigger & updated_at trigger
--   4. Enable strict confidential RLS with explicit admin role checks
--      on both USING and WITH CHECK (no teacher/student/parent bulk access)
--   5. Provision private 'school-documents' Supabase Storage bucket when available
--   6. Seed 4 canonical documents.* permissions into public.permissions_catalog
--      (63 + 4 = 67 total canonical permissions)
-- ============================================================

-- ------------------------------------------------------------
-- 1. ENUMS (idempotent)
-- ------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_entity_type') THEN
        CREATE TYPE public.document_entity_type AS ENUM (
            'student',
            'staff',
            'parent',
            'school'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_status') THEN
        CREATE TYPE public.document_status AS ENUM (
            'pending_review',
            'verified',
            'rejected',
            'expired',
            'archived'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_visibility') THEN
        CREATE TYPE public.document_visibility AS ENUM (
            'admin_only',
            'staff',
            'guardian',
            'internal'
        );
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------

-- 2.1 School Documents (unified vault for students, staff/teachers, parents, school)
CREATE TABLE IF NOT EXISTS public.school_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    document_number TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    entity_type public.document_entity_type NOT NULL,
    student_id UUID REFERENCES public.students(id) ON DELETE RESTRICT,
    teacher_id UUID REFERENCES public.teachers(id) ON DELETE RESTRICT,
    parent_id UUID REFERENCES public.parents(id) ON DELETE RESTRICT,
    category TEXT NOT NULL DEFAULT 'other'
        CHECK (category IN (
            'admission',
            'birth_certificate',
            'academic',
            'transcript',
            'medical',
            'finance',
            'discipline',
            'certificate',
            'contract',
            'qualification',
            'security_clearance',
            'id_card',
            'custody',
            'consent_form',
            'policy',
            'other'
        )),
    file_name TEXT,
    file_url TEXT,
    storage_bucket TEXT,
    storage_path TEXT,
    mime_type TEXT,
    file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
    status public.document_status NOT NULL DEFAULT 'pending_review',
    visibility public.document_visibility NOT NULL DEFAULT 'admin_only',
    is_confidential BOOLEAN NOT NULL DEFAULT false,
    issued_on DATE,
    expires_on DATE,
    verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    rejection_reason TEXT,
    tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_school_document_number UNIQUE (tenant_id, document_number),
    CONSTRAINT chk_document_dates CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on),
    CONSTRAINT chk_document_entity_owner CHECK (
        (entity_type = 'student' AND student_id IS NOT NULL AND teacher_id IS NULL AND parent_id IS NULL) OR
        (entity_type = 'staff'   AND teacher_id IS NOT NULL AND student_id IS NULL AND parent_id IS NULL) OR
        (entity_type = 'parent'  AND parent_id  IS NOT NULL AND student_id IS NULL AND teacher_id IS NULL) OR
        (entity_type = 'school'  AND student_id IS NULL     AND teacher_id IS NULL AND parent_id IS NULL)
    ),
    CONSTRAINT chk_document_storage_pair CHECK (
        (storage_bucket IS NULL AND storage_path IS NULL) OR
        (storage_bucket IS NOT NULL AND storage_path IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_school_documents_tenant_entity
    ON public.school_documents (tenant_id, entity_type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_school_documents_student
    ON public.school_documents (tenant_id, student_id)
    WHERE student_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_school_documents_teacher
    ON public.school_documents (tenant_id, teacher_id)
    WHERE teacher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_school_documents_parent
    ON public.school_documents (tenant_id, parent_id)
    WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_school_documents_expiry
    ON public.school_documents (tenant_id, expires_on)
    WHERE expires_on IS NOT NULL AND status <> 'archived';

-- 2.2 Document Access & Lifecycle Audit Log (append-only ledger)
CREATE TABLE IF NOT EXISTS public.document_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES public.school_documents(id) ON DELETE RESTRICT,
    action TEXT NOT NULL
        CHECK (action IN ('uploaded', 'viewed', 'downloaded', 'verified', 'rejected', 'archived', 'restored', 'updated')),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_name TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_access_logs_tenant_date
    ON public.document_access_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_document_access_logs_document
    ON public.document_access_logs (tenant_id, document_id);

-- ------------------------------------------------------------
-- 3. CROSS-TENANT INTEGRITY & updated_at TRIGGERS
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_document_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'school_documents' THEN
        IF NEW.student_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.teacher_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.teachers WHERE id = NEW.teacher_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: teacher_id % does not belong to tenant %', NEW.teacher_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.parent_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.parents WHERE id = NEW.parent_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: parent_id % does not belong to tenant %', NEW.parent_id, NEW.tenant_id;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'document_access_logs' THEN
        SELECT tenant_id INTO v_tenant FROM public.school_documents WHERE id = NEW.document_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: document_id % does not belong to tenant %', NEW.document_id, NEW.tenant_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_school_documents ON public.school_documents;
CREATE TRIGGER trg_tenant_integrity_school_documents
    BEFORE INSERT OR UPDATE ON public.school_documents
    FOR EACH ROW EXECUTE FUNCTION public.validate_document_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_document_access_logs ON public.document_access_logs;
CREATE TRIGGER trg_tenant_integrity_document_access_logs
    BEFORE INSERT OR UPDATE ON public.document_access_logs
    FOR EACH ROW EXECUTE FUNCTION public.validate_document_tenant_integrity();

-- updated_at trigger (document_access_logs is append-only)
DROP TRIGGER IF EXISTS set_updated_at_school_documents ON public.school_documents;
CREATE TRIGGER set_updated_at_school_documents
    BEFORE UPDATE ON public.school_documents
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 4. STRICT CONFIDENTIAL ROW LEVEL SECURITY
--    Document vault records are restricted to school/org/super admins.
-- ------------------------------------------------------------
ALTER TABLE public.school_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_access_logs ENABLE ROW LEVEL SECURITY;

-- school_documents
DROP POLICY IF EXISTS "Admins view school_documents" ON public.school_documents;
DROP POLICY IF EXISTS "Admins manage school_documents" ON public.school_documents;
CREATE POLICY "Admins view school_documents" ON public.school_documents
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins manage school_documents" ON public.school_documents
    FOR ALL TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()))
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- document_access_logs (append-only: SELECT and INSERT only, no UPDATE/DELETE policy)
DROP POLICY IF EXISTS "Admins view document_access_logs" ON public.document_access_logs;
DROP POLICY IF EXISTS "Admins insert document_access_logs" ON public.document_access_logs;
CREATE POLICY "Admins view document_access_logs" ON public.document_access_logs
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));
CREATE POLICY "Admins insert document_access_logs" ON public.document_access_logs
    FOR INSERT TO authenticated
    WITH CHECK (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin()));

-- ------------------------------------------------------------
-- 5. PRIVATE STORAGE BUCKET (idempotent, skipped on plain Postgres)
-- ------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM information_schema.tables
         WHERE table_schema = 'storage'
           AND table_name = 'buckets'
    ) THEN
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'school-documents',
            'school-documents',
            false,
            10485760,
            ARRAY[
                'application/pdf',
                'image/png',
                'image/jpeg',
                'image/webp',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-excel',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'text/plain',
                'text/csv'
            ]
        )
        ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;

-- ------------------------------------------------------------
-- 6. SEED 4 CANONICAL DOCUMENTS PERMISSIONS (63 + 4 = 67)
-- ------------------------------------------------------------
INSERT INTO public.permissions_catalog (permission_key, module, resource, action, description, scope)
VALUES
    ('documents.records.view', 'documents', 'records', 'view', 'View institutional document vault metadata, verification status, and audit logs', 'school'),
    ('documents.records.manage', 'documents', 'records', 'manage', 'Upload, register, update metadata, and generate download links for school documents', 'school'),
    ('documents.records.verify', 'documents', 'records', 'verify', 'Verify or reject submitted student, staff, parent, and school compliance documents', 'school'),
    ('documents.records.archive', 'documents', 'records', 'archive', 'Archive or restore institutional documents while preserving audit history', 'school')
ON CONFLICT (permission_key) DO UPDATE SET
    scope = EXCLUDED.scope,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    updated_at = NOW();

-- ============================================================
-- END OF MIGRATION 058
-- ============================================================
