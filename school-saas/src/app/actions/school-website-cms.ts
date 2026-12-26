'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';
import { isValidTenantSlug } from '@/lib/tenant-url';
import type { PublicTenant } from '@/lib/public-tenant';
import { getGoogleMapsApiKey } from '@/lib/google-maps-config';
import {
  getDefaultSchoolWebsiteConfig,
  isSafeCmsImageUrl,
  isSafeCmsLinkUrl,
  mergeSchoolWebsiteConfig,
  type SchoolApplicantSummary,
  type SchoolCalendarEventSummary,
  type SchoolInquiryRecord,
  type SchoolWebsiteConfig,
  type WebsiteCmsSectionKey,
} from '@/lib/types/school-website-cms';

const ALLOWED_ADMIN_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);
const VALID_INQUIRY_STATUSES = new Set(['new', 'in_review', 'resolved']);
const VALID_SECTIONS = new Set<WebsiteCmsSectionKey>([
  'general',
  'home',
  'about',
  'academics',
  'admissions',
  'studentLife',
  'news',
  'contact',
  'media',
  'navigation',
  'seo',
  'pages',
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SECTION_LABELS: Record<WebsiteCmsSectionKey, string> = {
  general: 'Header, Footer & General Settings',
  home: 'Home Page',
  about: 'About Us',
  academics: 'Academics',
  admissions: 'Admissions',
  studentLife: 'Student Life',
  news: 'News & Events',
  contact: 'Contact Us',
  media: 'Media Library',
  navigation: 'Navigation & Menus',
  seo: 'SEO & Analytics',
  pages: 'Website Pages',
};

interface AuthorizedTenantContext {
  userId: string;
  userName: string;
  tenant: PublicTenant;
}

async function authorizeSchoolWebsiteAdmin(
  tenantSlug: string
): Promise<{ ok: true; ctx: AuthorizedTenantContext } | { ok: false; error: string }> {
  const cleanSlug = typeof tenantSlug === 'string' ? tenantSlug.trim().toLowerCase() : '';
  if (!cleanSlug || !isValidTenantSlug(cleanSlug)) {
    return { ok: false, error: 'Invalid school identifier.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'Authentication required. Please sign in again.' };
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role, tenant_id, full_name')
    .eq('id', user.id)
    .single();

  if (profileError || !profile || !ALLOWED_ADMIN_ROLES.has(profile.role)) {
    return { ok: false, error: 'You do not have permission to manage the school website.' };
  }

  const { data: school, error: schoolError } = await supabase
    .from('tenants')
    .select('id, name, slug, type, logo_url, primary_color, contact_email, contact_phone, address, city, country, school_type, parent_id')
    .eq('slug', cleanSlug)
    .single();

  if (schoolError || !school) {
    return { ok: false, error: 'School record not found.' };
  }

  const isSuperAdmin = profile.role === 'super_admin';
  const isDirectMember = profile.tenant_id === school.id;
  const isParentOrgAdmin =
    profile.role === 'org_admin' &&
    school.parent_id != null &&
    profile.tenant_id === school.parent_id;

  if (!isSuperAdmin && !isDirectMember && !isParentOrgAdmin) {
    return { ok: false, error: 'You are not authorized for this school workspace.' };
  }

  return {
    ok: true,
    ctx: {
      userId: user.id,
      userName: (typeof profile.full_name === 'string' && profile.full_name.trim()) || user.email?.split('@')[0] || 'Administrator',
      tenant: school as PublicTenant,
    },
  };
}

async function ensureWebsiteTableExists() {
  const pool = getPgPool();
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.school_website_configs (
      tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
      config JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_published BOOLEAN NOT NULL DEFAULT true,
      updated_by UUID NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_school_website_configs_published
      ON public.school_website_configs(is_published);
  `);
}

function sanitizeValue(value: unknown, key?: string): unknown {
  if (typeof value === 'string') {
    const trimmed = value.slice(0, 6000);
    if (key && /(image|photo|logo|avatar)/i.test(key)) {
      if (!trimmed.trim()) return '';
      return isSafeCmsImageUrl(trimmed) ? trimmed.trim() : '';
    }
    if (key && /(url|href|fromPath|toPath)/i.test(key)) {
      if (!trimmed.trim()) return '';
      return isSafeCmsLinkUrl(trimmed) ? trimmed.trim() : '';
    }
    return trimmed;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 80).map((item) => sanitizeValue(item, key));
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      output[k] = sanitizeValue(v, k);
    }
    return output;
  }
  return null;
}

function revalidateSchoolPublicRoutes(tenantSlug: string) {
  const routes = ['', '/about', '/academics', '/admissions', '/student-life', '/news', '/contact'];
  for (const suffix of routes) {
    revalidatePath(`/${tenantSlug}${suffix}`);
  }
  revalidatePath(`/${tenantSlug}/admin/website`);
}

async function readStoredConfig(tenantId: string): Promise<{
  config: Partial<SchoolWebsiteConfig> | null;
  isPublished: boolean;
  updatedAt?: string;
}> {
  const pool = getPgPool();
  if (pool) {
    try {
      await ensureWebsiteTableExists();
      const result = await pool.query(
        `SELECT config, is_published, updated_at FROM public.school_website_configs WHERE tenant_id = $1 LIMIT 1`,
        [tenantId]
      );
      if (result.rows.length > 0) {
        const row = result.rows[0];
        return {
          config: (row.config as Partial<SchoolWebsiteConfig>) ?? null,
          isPublished: row.is_published !== false,
          updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
        };
      }
      return { config: null, isPublished: true };
    } catch {
      // Fall through to Supabase REST client
    }
  }

  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from('school_website_configs')
      .select('config, is_published, updated_at')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (data) {
      return {
        config: (data.config as Partial<SchoolWebsiteConfig>) ?? null,
        isPublished: data.is_published !== false,
        updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
      };
    }
  } catch {
    // Table may not exist yet in Supabase REST cache
  }

  return { config: null, isPublished: true };
}

async function writeStoredConfig(
  tenantId: string,
  userId: string,
  config: SchoolWebsiteConfig,
  isPublished: boolean
): Promise<{ success: boolean; error?: string }> {
  const pool = getPgPool();
  if (pool) {
    try {
      await ensureWebsiteTableExists();
      await pool.query(
        `INSERT INTO public.school_website_configs (tenant_id, config, is_published, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, $4, NOW())
         ON CONFLICT (tenant_id) DO UPDATE SET
           config = EXCLUDED.config,
           is_published = EXCLUDED.is_published,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [tenantId, JSON.stringify(config), isPublished, userId]
      );
      return { success: true };
    } catch (err) {
      console.warn('[school-website-cms] PG save failed, trying Supabase:', err);
    }
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from('school_website_configs')
      .upsert(
        {
          tenant_id: tenantId,
          config,
          is_published: isPublished,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'tenant_id' }
      );

    if (error) {
      console.warn('[school-website-cms] Supabase save error:', error.message);
      return {
        success: false,
        error: 'Unable to save website settings right now. Please try again.',
      };
    }
    return { success: true };
  } catch (err) {
    console.warn('[school-website-cms] Unexpected save error:', err);
    return {
      success: false,
      error: 'Unable to save website settings right now. Please try again.',
    };
  }
}

export async function getSchoolWebsiteCmsAction(
  tenantSlug: string
): Promise<{ success: boolean; data?: SchoolWebsiteConfig; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const defaults = getDefaultSchoolWebsiteConfig(auth.ctx.tenant);
  const stored = await readStoredConfig(auth.ctx.tenant.id);
  const merged = mergeSchoolWebsiteConfig(defaults, stored.config);
  merged.isPublished = stored.isPublished;
  merged.updatedAt = stored.updatedAt;

  return { success: true, data: merged };
}

export async function saveSchoolWebsiteSectionAction<K extends WebsiteCmsSectionKey>(
  tenantSlug: string,
  sectionKey: K,
  sectionData: SchoolWebsiteConfig[K]
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  if (!VALID_SECTIONS.has(sectionKey)) {
    return { success: false, error: 'Unsupported website section.' };
  }

  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const defaults = getDefaultSchoolWebsiteConfig(auth.ctx.tenant);
  const stored = await readStoredConfig(auth.ctx.tenant.id);
  const current = mergeSchoolWebsiteConfig(defaults, stored.config);

  const sanitized = sanitizeValue(sectionData, sectionKey) as SchoolWebsiteConfig[K];
  const serializedSize = JSON.stringify(sanitized).length;
  if (serializedSize > 250_000) {
    return { success: false, error: 'This section exceeds the maximum allowed size.' };
  }

  const nowIso = new Date().toISOString();
  const nextActivity = [
    {
      id: `act-${Date.now()}`,
      actor: auth.ctx.userName,
      action: `Updated ${SECTION_LABELS[sectionKey]}`,
      timestamp: nowIso,
    },
    ...(current.pages?.activityLog ?? []),
  ].slice(0, 20);

  const basePages = sectionKey === 'pages'
    ? (sanitized as SchoolWebsiteConfig['pages'])
    : current.pages;

  const nextConfig: SchoolWebsiteConfig = {
    ...current,
    [sectionKey]: sanitized,
    pages: {
      items: basePages?.items ?? defaults.pages.items,
      activityLog: nextActivity,
    },
    isPublished: stored.isPublished,
    updatedAt: nowIso,
  };

  const result = await writeStoredConfig(
    auth.ctx.tenant.id,
    auth.ctx.userId,
    nextConfig,
    stored.isPublished
  );
  if (!result.success) return result;

  revalidateSchoolPublicRoutes(auth.ctx.tenant.slug);
  return { success: true, updatedAt: nowIso };
}

export async function saveSchoolWebsitePublishStateAction(
  tenantSlug: string,
  isPublished: boolean
): Promise<{ success: boolean; isPublished?: boolean; updatedAt?: string; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const defaults = getDefaultSchoolWebsiteConfig(auth.ctx.tenant);
  const stored = await readStoredConfig(auth.ctx.tenant.id);
  const current = mergeSchoolWebsiteConfig(defaults, stored.config);
  const nextPublished = Boolean(isPublished);
  const nowIso = new Date().toISOString();

  const nextConfig: SchoolWebsiteConfig = {
    ...current,
    isPublished: nextPublished,
    updatedAt: nowIso,
  };

  const result = await writeStoredConfig(
    auth.ctx.tenant.id,
    auth.ctx.userId,
    nextConfig,
    nextPublished
  );
  if (!result.success) return result;

  revalidateSchoolPublicRoutes(auth.ctx.tenant.slug);
  return { success: true, isPublished: nextPublished, updatedAt: nowIso };
}

export async function resetSchoolWebsiteSectionAction(
  tenantSlug: string,
  sectionKey: WebsiteCmsSectionKey
): Promise<{ success: boolean; data?: SchoolWebsiteConfig; error?: string }> {
  if (!VALID_SECTIONS.has(sectionKey)) {
    return { success: false, error: 'Unsupported website section.' };
  }

  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const defaults = getDefaultSchoolWebsiteConfig(auth.ctx.tenant);
  const stored = await readStoredConfig(auth.ctx.tenant.id);
  const current = mergeSchoolWebsiteConfig(defaults, stored.config);
  const nowIso = new Date().toISOString();

  const nextConfig: SchoolWebsiteConfig = {
    ...current,
    [sectionKey]: defaults[sectionKey],
    isPublished: stored.isPublished,
    updatedAt: nowIso,
  };

  const result = await writeStoredConfig(
    auth.ctx.tenant.id,
    auth.ctx.userId,
    nextConfig,
    stored.isPublished
  );
  if (!result.success) return result;

  revalidateSchoolPublicRoutes(auth.ctx.tenant.slug);
  return { success: true, data: nextConfig };
}

export async function getSchoolInquiriesAction(
  tenantSlug: string
): Promise<{ success: boolean; data?: SchoolInquiryRecord[]; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, sender_name, sender_email, sender_phone, topic, message, reference_code, status, created_at
         FROM public.school_inquiries
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [auth.ctx.tenant.id]
      );
      return {
        success: true,
        data: result.rows.map((r) => ({
          id: String(r.id),
          sender_name: String(r.sender_name ?? ''),
          sender_email: String(r.sender_email ?? ''),
          sender_phone: r.sender_phone ? String(r.sender_phone) : null,
          topic: String(r.topic ?? 'General Inquiry'),
          message: String(r.message ?? ''),
          reference_code: String(r.reference_code ?? ''),
          status: VALID_INQUIRY_STATUSES.has(String(r.status))
            ? (String(r.status) as SchoolInquiryRecord['status'])
            : 'new',
          created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        })),
      };
    } catch {
      // Fall through to Supabase or return empty list if table does not exist yet
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('school_inquiries')
      .select('id, sender_name, sender_email, sender_phone, topic, message, reference_code, status, created_at')
      .eq('tenant_id', auth.ctx.tenant.id)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) {
      return { success: true, data: [] };
    }

    return {
      success: true,
      data: data.map((r) => ({
        id: String(r.id),
        sender_name: String(r.sender_name ?? ''),
        sender_email: String(r.sender_email ?? ''),
        sender_phone: r.sender_phone ? String(r.sender_phone) : null,
        topic: String(r.topic ?? 'General Inquiry'),
        message: String(r.message ?? ''),
        reference_code: String(r.reference_code ?? ''),
        status: VALID_INQUIRY_STATUSES.has(String(r.status))
          ? (String(r.status) as SchoolInquiryRecord['status'])
          : 'new',
        created_at: String(r.created_at ?? new Date().toISOString()),
      })),
    };
  } catch {
    return { success: true, data: [] };
  }
}

export async function updateSchoolInquiryStatusAction(
  tenantSlug: string,
  inquiryId: string,
  status: SchoolInquiryRecord['status']
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_RE.test(inquiryId)) {
    return { success: false, error: 'Invalid inquiry identifier.' };
  }
  if (!VALID_INQUIRY_STATUSES.has(status)) {
    return { success: false, error: 'Invalid status value.' };
  }

  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const pool = getPgPool();
  if (pool) {
    try {
      await pool.query(
        `UPDATE public.school_inquiries SET status = $1 WHERE id = $2 AND tenant_id = $3`,
        [status, inquiryId, auth.ctx.tenant.id]
      );
      return { success: true };
    } catch {
      // Fall through to Supabase
    }
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('school_inquiries')
    .update({ status })
    .eq('id', inquiryId)
    .eq('tenant_id', auth.ctx.tenant.id);

  if (error) {
    return { success: false, error: 'Failed to update inquiry status.' };
  }
  return { success: true };
}

export async function deleteSchoolInquiryAction(
  tenantSlug: string,
  inquiryId: string
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_RE.test(inquiryId)) {
    return { success: false, error: 'Invalid inquiry identifier.' };
  }

  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const pool = getPgPool();
  if (pool) {
    try {
      await pool.query(
        `DELETE FROM public.school_inquiries WHERE id = $1 AND tenant_id = $2`,
        [inquiryId, auth.ctx.tenant.id]
      );
      return { success: true };
    } catch {
      // Fall through to Supabase
    }
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('school_inquiries')
    .delete()
    .eq('id', inquiryId)
    .eq('tenant_id', auth.ctx.tenant.id);

  if (error) {
    return { success: false, error: 'Failed to delete inquiry.' };
  }
  return { success: true };
}

export async function revalidateSchoolWebsiteCacheAction(
  tenantSlug: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  revalidateSchoolPublicRoutes(auth.ctx.tenant.slug);
  return { success: true };
}

export async function getSchoolCmsApplicantsAction(
  tenantSlug: string
): Promise<{ success: boolean; data?: SchoolApplicantSummary[]; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, first_name, last_name, target_grade, parent_name, parent_relation,
                parent_email, parent_phone, city, stage, docs_verified,
                assessment_score, interview_score, created_at
         FROM public.applicants
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [auth.ctx.tenant.id]
      );
      return {
        success: true,
        data: result.rows.map((r) => ({
          id: String(r.id),
          first_name: String(r.first_name ?? ''),
          last_name: String(r.last_name ?? ''),
          target_grade: String(r.target_grade ?? ''),
          parent_name: String(r.parent_name ?? ''),
          parent_relation: String(r.parent_relation ?? ''),
          parent_email: String(r.parent_email ?? ''),
          parent_phone: String(r.parent_phone ?? ''),
          city: String(r.city ?? ''),
          stage: String(r.stage ?? 'Application'),
          docs_verified: Boolean(r.docs_verified),
          assessment_score: r.assessment_score != null ? Number(r.assessment_score) : null,
          interview_score: r.interview_score != null ? Number(r.interview_score) : null,
          created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        })),
      };
    } catch {
      // Fall through to Supabase client
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('applicants')
      .select('id, first_name, last_name, target_grade, parent_name, parent_relation, parent_email, parent_phone, city, stage, docs_verified, assessment_score, interview_score, created_at')
      .eq('tenant_id', auth.ctx.tenant.id)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) return { success: true, data: [] };

    return {
      success: true,
      data: data.map((r) => ({
        id: String(r.id),
        first_name: String(r.first_name ?? ''),
        last_name: String(r.last_name ?? ''),
        target_grade: String(r.target_grade ?? ''),
        parent_name: String(r.parent_name ?? ''),
        parent_relation: String(r.parent_relation ?? ''),
        parent_email: String(r.parent_email ?? ''),
        parent_phone: String(r.parent_phone ?? ''),
        city: String(r.city ?? ''),
        stage: String(r.stage ?? 'Application'),
        docs_verified: Boolean(r.docs_verified),
        assessment_score: r.assessment_score != null ? Number(r.assessment_score) : null,
        interview_score: r.interview_score != null ? Number(r.interview_score) : null,
        created_at: String(r.created_at ?? new Date().toISOString()),
      })),
    };
  } catch {
    return { success: true, data: [] };
  }
}

export async function getSchoolCmsCalendarEventsAction(
  tenantSlug: string
): Promise<{ success: boolean; data?: SchoolCalendarEventSummary[]; error?: string }> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, title, category, start_date, end_date, location, is_published
         FROM public.academic_calendar_events
         WHERE tenant_id = $1
         ORDER BY start_date ASC
         LIMIT 200`,
        [auth.ctx.tenant.id]
      );
      return {
        success: true,
        data: result.rows.map((r) => ({
          id: String(r.id),
          title: String(r.title ?? ''),
          category: String(r.category ?? 'Academic'),
          start_date: r.start_date ? String(r.start_date).slice(0, 10) : '',
          end_date: r.end_date ? String(r.end_date).slice(0, 10) : '',
          location: r.location ? String(r.location) : null,
          is_published: r.is_published !== false,
        })),
      };
    } catch {
      // Fall through to Supabase client
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('academic_calendar_events')
      .select('id, title, category, start_date, end_date, location, is_published')
      .eq('tenant_id', auth.ctx.tenant.id)
      .order('start_date', { ascending: true })
      .limit(200);

    if (error || !data) return { success: true, data: [] };

    return {
      success: true,
      data: data.map((r) => ({
        id: String(r.id),
        title: String(r.title ?? ''),
        category: String(r.category ?? 'Academic'),
        start_date: String(r.start_date ?? '').slice(0, 10),
        end_date: String(r.end_date ?? '').slice(0, 10),
        location: r.location ? String(r.location) : null,
        is_published: r.is_published !== false,
      })),
    };
  } catch {
    return { success: true, data: [] };
  }
}

export async function geocodeSchoolAddressAction(
  tenantSlug: string,
  addressQuery: string
): Promise<{
  success: boolean;
  lat?: number;
  lng?: number;
  formattedAddress?: string;
  placeId?: string;
  quotaExceeded?: boolean;
  error?: string;
}> {
  const auth = await authorizeSchoolWebsiteAdmin(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const cleanQuery = typeof addressQuery === 'string' ? addressQuery.trim() : '';
  if (cleanQuery.length < 3 || cleanQuery.length > 300) {
    return {
      success: false,
      error: 'Enter an address or location name between 3 and 300 characters.',
    };
  }

  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return {
      success: false,
      error: 'Google Maps API key is not configured on the server.',
    };
  }

  try {
    const endpoint = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(cleanQuery)}`;
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      cache: 'no-store',
    });

    const payload = (await response.json().catch(() => null)) as {
      results?: Array<{
        placeId?: string;
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
      }>;
      error?: { status?: string; message?: string };
    } | null;

    if (response.status === 429 || payload?.error?.status === 'RESOURCE_EXHAUSTED') {
      return {
        success: false,
        quotaExceeded: true,
        error: 'Google Maps Platform quota reached for geocoding.',
      };
    }

    if (!response.ok) {
      return {
        success: false,
        error:
          payload?.error?.message ||
          'Could not look up coordinates for that address. Try adjusting the address or placing a pin directly on the map.',
      };
    }

    const first = payload?.results?.[0];
    const lat = first?.location?.latitude;
    const lng = first?.location?.longitude;

    if (typeof lat !== 'number' || typeof lng !== 'number') {
      return {
        success: false,
        error: 'No coordinates were found for that address. Try a nearby street or city.',
      };
    }

    return {
      success: true,
      lat,
      lng,
      formattedAddress: first?.formattedAddress || cleanQuery,
      placeId: first?.placeId || '',
    };
  } catch {
    return {
      success: false,
      error: 'Network error while looking up address coordinates.',
    };
  }
}
