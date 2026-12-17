-- Migration: 053_exam_categories.sql
-- Exam Categories Table for Assessment Configuration

CREATE TABLE IF NOT EXISTS public.exam_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    name TEXT NOT NULL,
    weight NUMERIC NOT NULL DEFAULT 0,
    max_score NUMERIC NOT NULL DEFAULT 100,
    pass_score NUMERIC NOT NULL DEFAULT 50,
    type TEXT NOT NULL DEFAULT 'General',
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.exam_categories ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policy
CREATE POLICY "Tenant users view exam_categories" ON public.exam_categories
    FOR SELECT TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

-- Admin Management Policy
CREATE POLICY "Admins manage exam_categories" ON public.exam_categories
    FOR ALL TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
    );

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_exam_categories_tenant_id ON public.exam_categories(tenant_id);
CREATE INDEX IF NOT EXISTS idx_exam_categories_type ON public.exam_categories(type);
CREATE INDEX IF NOT EXISTS idx_exam_categories_active ON public.exam_categories(is_active);