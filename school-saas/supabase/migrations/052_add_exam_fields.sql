-- Migration: 052_add_exam_fields.sql
-- Add missing columns to exam system tables for full frontend compatibility

CREATE TABLE IF NOT EXISTS public.exam_results_approval (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
    tenant_id UUID,
    class_name TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    teacher_name TEXT,
    hod_approved BOOLEAN DEFAULT false,
    principal_approved BOOLEAN DEFAULT false,
    status TEXT DEFAULT 'Pending Moderation',
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.exam_malpractices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID,
    tenant_id UUID,
    student_name TEXT NOT NULL,
    candidate_no TEXT,
    subject_name TEXT NOT NULL,
    hall_name TEXT,
    offense_type TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'Pending Review',
    reported_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add columns to exam_results_approval if they don't exist
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS subject_id TEXT;
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS marks_entered_by TEXT;
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS hod_approved_by TEXT;
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS hod_approved_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS principal_approved_by TEXT;
ALTER TABLE public.exam_results_approval ADD COLUMN IF NOT EXISTS principal_approved_at TIMESTAMP WITH TIME ZONE;

-- Add columns to exam_malpractices if they don't exist
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS student_id TEXT;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS exam_schedule_id UUID;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS class_name TEXT;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS resolution TEXT;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS resolved_by TEXT;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS resolved BOOLEAN DEFAULT false;

-- Enable RLS
ALTER TABLE public.exam_results_approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_malpractices ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policy for exam_results_approval
CREATE POLICY "Tenant users view exam_results_approval" ON public.exam_results_approval
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

-- Admin Management Policy for exam_results_approval
CREATE POLICY "Admins manage exam_results_approval" ON public.exam_results_approval
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
    );

-- Tenant Isolation Policy for exam_malpractices
CREATE POLICY "Tenant users view exam_malpractices" ON public.exam_malpractices
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

-- Admin Management Policy for exam_malpractices
CREATE POLICY "Admins manage exam_malpractices" ON public.exam_malpractices
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
    );

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_exam_results_approval_session_id ON public.exam_results_approval(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_approval_tenant_id ON public.exam_results_approval(tenant_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_approval_subject_id ON public.exam_results_approval(subject_id);
CREATE INDEX IF NOT EXISTS idx_exam_malpractices_session_id ON public.exam_malpractices(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_malpractices_student_id ON public.exam_malpractices(student_id);
CREATE INDEX IF NOT EXISTS idx_exam_malpractices_tenant_id ON public.exam_malpractices(tenant_id);
CREATE INDEX IF NOT EXISTS idx_exam_malpractices_subject_id ON public.exam_malpractices(subject_id);
CREATE INDEX IF NOT EXISTS idx_exam_malpractices_exam_schedule_id ON public.exam_malpractices(exam_schedule_id);