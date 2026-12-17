-- Migration: 051_exam_marks.sql
-- Exam Marks Table for Student Assessment Records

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
    marked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policy
CREATE POLICY "Tenant users view exam_marks" ON public.exam_marks
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

CREATE POLICY "Admins manage exam_marks" ON public.exam_marks
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
    );

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_exam_marks_schedule_id ON public.exam_marks(schedule_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student_id ON public.exam_marks(student_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_tenant_id ON public.exam_marks(tenant_id);