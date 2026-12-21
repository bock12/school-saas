'use server';

import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  canTransitionDonationStatus,
  canTransitionEventStatus,
  canTransitionRequestStatus,
  isValidEmailAddress,
  isValidGraduationYear,
  normalizeCurrencyCode,
  parsePositiveAmount,
  sanitizeSafeHttpUrl,
  type AlumniDonationStatus,
  type AlumniEventStatus,
  type AlumniEventType,
  type AlumniPaymentMethod,
  type AlumniRequestStatus,
  type AlumniRequestType,
  type AlumniRsvpStatus,
} from '@/lib/alumni/validation';
import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_REQUEST_TYPES = new Set<AlumniRequestType>([
  'transcript',
  'recommendation_letter',
  'certificate_reissue',
  'enrollment_verification',
  'other',
]);
const VALID_REQUEST_STATUSES = new Set<AlumniRequestStatus>([
  'pending',
  'in_progress',
  'ready',
  'fulfilled',
  'rejected',
  'cancelled',
]);
const VALID_DELIVERY_METHODS = new Set(['email', 'pickup', 'postal', 'digital_portal']);
const VALID_PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const VALID_EVENT_TYPES = new Set<AlumniEventType>([
  'reunion',
  'networking',
  'prize_giving',
  'fundraiser',
  'webinar',
  'workshop',
  'other',
]);
const VALID_EVENT_STATUSES = new Set<AlumniEventStatus>([
  'draft',
  'published',
  'completed',
  'cancelled',
]);
const VALID_RSVP_STATUSES = new Set<AlumniRsvpStatus>([
  'invited',
  'attending',
  'declined',
  'checked_in',
  'no_show',
]);
const VALID_DONATION_STATUSES = new Set<AlumniDonationStatus>([
  'pledged',
  'completed',
  'refunded',
  'cancelled',
]);
const VALID_PAYMENT_METHODS = new Set<AlumniPaymentMethod>([
  'bank_transfer',
  'cash',
  'card',
  'mobile_money',
  'cheque',
  'other',
]);

// ─────────────────────────────────────────────────────────────
// PUBLIC TYPES
// ─────────────────────────────────────────────────────────────

export interface AlumniProfileRecord {
  id: string;
  tenant_id: string;
  student_id: string | null;
  admission_number?: string | null;
  full_name: string;
  graduation_year: number | null;
  cohort_label: string | null;
  programme_name: string | null;
  email: string | null;
  phone: string | null;
  current_city: string | null;
  current_country: string | null;
  current_organization: string | null;
  current_job_title: string | null;
  linkedin_url: string | null;
  bio: string | null;
  is_verified: boolean;
  consent_directory_visible: boolean;
  is_active: boolean;
  total_donated?: number;
  created_at: string;
  updated_at: string;
}

export interface AlumniRequestRecord {
  id: string;
  tenant_id: string;
  alumni_id: string;
  alumni_name?: string;
  alumni_email?: string | null;
  request_type: AlumniRequestType;
  subject: string;
  details: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_address: string | null;
  delivery_method: 'email' | 'pickup' | 'postal' | 'digital_portal';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: AlumniRequestStatus;
  assigned_to: string | null;
  resolution_notes: string | null;
  document_url: string | null;
  requested_at: string;
  due_date: string | null;
  fulfilled_at: string | null;
  fulfilled_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlumniEventRecord {
  id: string;
  tenant_id: string;
  title: string;
  description: string | null;
  event_type: AlumniEventType;
  location: string | null;
  is_virtual: boolean;
  virtual_url: string | null;
  starts_at: string;
  ends_at: string | null;
  capacity: number | null;
  ticket_price: number;
  currency: string;
  status: AlumniEventStatus;
  rsvp_count?: number;
  attending_count?: number;
  checked_in_count?: number;
  created_at: string;
  updated_at: string;
}

export interface AlumniEventRsvpRecord {
  id: string;
  tenant_id: string;
  event_id: string;
  alumni_id: string;
  alumni_name?: string;
  alumni_email?: string | null;
  graduation_year?: number | null;
  rsvp_status: AlumniRsvpStatus;
  guest_count: number;
  amount_paid: number;
  notes: string | null;
  checked_in_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlumniDonationRecord {
  id: string;
  tenant_id: string;
  alumni_id: string | null;
  alumni_name?: string | null;
  donor_name: string;
  campaign_name: string | null;
  purpose: string | null;
  amount: number;
  currency: string;
  payment_method: AlumniPaymentMethod;
  reference_number: string | null;
  receipt_number: string;
  status: AlumniDonationStatus;
  donated_at: string;
  is_anonymous: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlumniOverviewData {
  profiles: AlumniProfileRecord[];
  requests: AlumniRequestRecord[];
  events: AlumniEventRecord[];
  donations: AlumniDonationRecord[];
  unlinkedGraduatesCount: number;
}

function generateReceiptNumber(donatedAt?: string): string {
  const parsed = donatedAt ? new Date(donatedAt) : new Date();
  const year = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DON-${year}-${suffix}`;
}

function revalidateAlumniPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/students/alumni`);
}

// ─────────────────────────────────────────────────────────────
// 1. OVERVIEW & GRADUATED STUDENT SYNC
// ─────────────────────────────────────────────────────────────

export async function getAlumniOverview(
  tenantSlug: string,
): Promise<{ success: boolean; data?: AlumniOverviewData; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'alumni.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const [profilesRes, requestsRes, eventsRes, donationsRes, unlinkedRes] = await Promise.all([
        pool.query(
          `SELECT ap.*,
                  s.admission_number,
                  COALESCE(
                    (SELECT SUM(d.amount) FROM public.alumni_donations d
                      WHERE d.tenant_id = ap.tenant_id
                        AND d.alumni_id = ap.id
                        AND d.status = 'completed'),
                    0
                  )::numeric AS total_donated
             FROM public.alumni_profiles ap
             LEFT JOIN public.students s ON s.id = ap.student_id AND s.tenant_id = ap.tenant_id
            WHERE ap.tenant_id = $1
            ORDER BY ap.is_active DESC, ap.graduation_year DESC NULLS LAST, ap.full_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT ar.*,
                  ap.full_name AS alumni_name,
                  ap.email AS alumni_email
             FROM public.alumni_requests ar
             JOIN public.alumni_profiles ap ON ap.id = ar.alumni_id AND ap.tenant_id = ar.tenant_id
            WHERE ar.tenant_id = $1
            ORDER BY ar.requested_at DESC`,
          [tenantId],
        ),
        pool.query(
          `SELECT ae.*,
                  COALESCE((SELECT COUNT(*) FROM public.alumni_event_rsvps r WHERE r.tenant_id = ae.tenant_id AND r.event_id = ae.id), 0)::int AS rsvp_count,
                  COALESCE((SELECT COUNT(*) FROM public.alumni_event_rsvps r WHERE r.tenant_id = ae.tenant_id AND r.event_id = ae.id AND r.rsvp_status IN ('attending', 'checked_in')), 0)::int AS attending_count,
                  COALESCE((SELECT COUNT(*) FROM public.alumni_event_rsvps r WHERE r.tenant_id = ae.tenant_id AND r.event_id = ae.id AND r.rsvp_status = 'checked_in'), 0)::int AS checked_in_count
             FROM public.alumni_events ae
            WHERE ae.tenant_id = $1
            ORDER BY ae.starts_at DESC`,
          [tenantId],
        ),
        pool.query(
          `SELECT ad.*,
                  ap.full_name AS alumni_name
             FROM public.alumni_donations ad
             LEFT JOIN public.alumni_profiles ap ON ap.id = ad.alumni_id AND ap.tenant_id = ad.tenant_id
            WHERE ad.tenant_id = $1
            ORDER BY ad.donated_at DESC`,
          [tenantId],
        ),
        pool.query(
          `SELECT COUNT(*)::int AS cnt
             FROM public.students s
            WHERE s.tenant_id = $1
              AND s.lifecycle_status = 'graduated'
              AND NOT EXISTS (
                SELECT 1 FROM public.alumni_profiles ap
                 WHERE ap.tenant_id = s.tenant_id AND ap.student_id = s.id
              )`,
          [tenantId],
        ),
      ]);

      return {
        success: true,
        data: {
          profiles: profilesRes.rows.map((r) => ({ ...r, total_donated: Number(r.total_donated || 0) })),
          requests: requestsRes.rows,
          events: eventsRes.rows.map((r) => ({ ...r, ticket_price: Number(r.ticket_price || 0) })),
          donations: donationsRes.rows.map((r) => ({ ...r, amount: Number(r.amount || 0) })),
          unlinkedGraduatesCount: Number(unlinkedRes.rows[0]?.cnt || 0),
        },
      };
    }

    const admin = createAdminClient();
    const [profilesQ, requestsQ, eventsQ, donationsQ, graduatedQ] = await Promise.all([
      admin.from('alumni_profiles').select('*').eq('tenant_id', tenantId).order('full_name', { ascending: true }),
      admin.from('alumni_requests').select('*').eq('tenant_id', tenantId).order('requested_at', { ascending: false }),
      admin.from('alumni_events').select('*').eq('tenant_id', tenantId).order('starts_at', { ascending: false }),
      admin.from('alumni_donations').select('*').eq('tenant_id', tenantId).order('donated_at', { ascending: false }),
      admin.from('students').select('id').eq('tenant_id', tenantId).eq('lifecycle_status', 'graduated'),
    ]);

    if (profilesQ.error) throw profilesQ.error;
    if (requestsQ.error) throw requestsQ.error;
    if (eventsQ.error) throw eventsQ.error;
    if (donationsQ.error) throw donationsQ.error;

    const profiles = (profilesQ.data || []) as AlumniProfileRecord[];
    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const linkedStudentIds = new Set(profiles.map((p) => p.student_id).filter(Boolean));
    const graduatedIds = (graduatedQ.error ? [] : graduatedQ.data || []).map((s: { id: string }) => s.id);
    const unlinkedGraduatesCount = graduatedIds.filter((id: string) => !linkedStudentIds.has(id)).length;

    const donationTotals = new Map<string, number>();
    const donations = ((donationsQ.data || []) as AlumniDonationRecord[]).map((d) => {
      const amount = Number(d.amount || 0);
      if (d.alumni_id && d.status === 'completed') {
        donationTotals.set(d.alumni_id, (donationTotals.get(d.alumni_id) ?? 0) + amount);
      }
      return {
        ...d,
        amount,
        alumni_name: d.alumni_id ? profileMap.get(d.alumni_id)?.full_name ?? null : null,
      };
    });

    const requests = ((requestsQ.data || []) as AlumniRequestRecord[]).map((r) => ({
      ...r,
      alumni_name: profileMap.get(r.alumni_id)?.full_name ?? 'Unknown',
      alumni_email: profileMap.get(r.alumni_id)?.email ?? null,
    }));

    const events = ((eventsQ.data || []) as AlumniEventRecord[]).map((e) => ({
      ...e,
      ticket_price: Number(e.ticket_price || 0),
    }));

    return {
      success: true,
      data: {
        profiles: profiles.map((p) => ({ ...p, total_donated: donationTotals.get(p.id) ?? 0 })),
        requests,
        events,
        donations,
        unlinkedGraduatesCount,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load alumni overview.',
    };
  }
}

export async function syncGraduatedStudentsToAlumni(
  tenantSlug: string,
): Promise<{ success: boolean; created: number; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.records.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, created: 0, error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.alumni_profiles (
           tenant_id, student_id, full_name, graduation_year, cohort_label,
           programme_name, email, phone, is_verified, consent_directory_visible,
           is_active, created_by
         )
         SELECT s.tenant_id,
                s.id,
                TRIM(CONCAT(s.first_name, ' ', s.last_name)),
                COALESCE(
                  EXTRACT(YEAR FROM gc.finalized_at)::int,
                  EXTRACT(YEAR FROM s.lifecycle_updated_at)::int,
                  EXTRACT(YEAR FROM NOW())::int
                ),
                COALESCE(
                  'Class of ' || EXTRACT(YEAR FROM COALESCE(gc.finalized_at, s.lifecycle_updated_at, NOW()))::int::text,
                  NULL
                ),
                c.name,
                s.email,
                s.phone,
                true,
                true,
                true,
                $2
           FROM public.students s
           LEFT JOIN LATERAL (
             SELECT finalized_at, class_id
               FROM public.graduation_candidates
              WHERE tenant_id = s.tenant_id
                AND student_id = s.id
                AND is_finalized = true
              ORDER BY finalized_at DESC NULLS LAST
              LIMIT 1
           ) gc ON true
           LEFT JOIN public.classes c ON c.id = gc.class_id AND c.tenant_id = s.tenant_id
          WHERE s.tenant_id = $1
            AND s.lifecycle_status = 'graduated'
            AND NOT EXISTS (
              SELECT 1 FROM public.alumni_profiles ap
               WHERE ap.tenant_id = s.tenant_id AND ap.student_id = s.id
            )
         ON CONFLICT DO NOTHING`,
        [tenantId, actorId],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true, created: res.rowCount ?? 0 };
    }

    const admin = createAdminClient();
    const { data: students, error: stuErr } = await admin
      .from('students')
      .select('id, first_name, last_name, email, phone, lifecycle_updated_at')
      .eq('tenant_id', tenantId)
      .eq('lifecycle_status', 'graduated');
    if (stuErr) throw stuErr;

    const { data: existing, error: exErr } = await admin
      .from('alumni_profiles')
      .select('student_id')
      .eq('tenant_id', tenantId)
      .not('student_id', 'is', null);
    if (exErr) throw exErr;

    const existingIds = new Set((existing || []).map((r: { student_id: string }) => r.student_id));
    const toInsert = (students || [])
      .filter((s: { id: string }) => !existingIds.has(s.id))
      .map((s: { id: string; first_name: string; last_name: string; email?: string | null; phone?: string | null; lifecycle_updated_at?: string | null }) => {
        const yr = s.lifecycle_updated_at ? new Date(s.lifecycle_updated_at).getFullYear() : new Date().getFullYear();
        return {
          tenant_id: tenantId,
          student_id: s.id,
          full_name: `${s.first_name} ${s.last_name}`.trim(),
          graduation_year: yr,
          cohort_label: `Class of ${yr}`,
          email: s.email || null,
          phone: s.phone || null,
          is_verified: true,
          consent_directory_visible: true,
          is_active: true,
          created_by: actorId,
        };
      });

    if (toInsert.length > 0) {
      const { error: insErr } = await admin.from('alumni_profiles').insert(toInsert);
      if (insErr) throw insErr;
    }

    revalidateAlumniPaths(tenantSlug);
    return { success: true, created: toInsert.length };
  } catch (err: unknown) {
    return {
      success: false,
      created: 0,
      error: err instanceof Error ? err.message : 'Failed to sync graduated students.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. ALUMNI DIRECTORY CRUD (SOFT-ARCHIVE, NO HARD DELETE)
// ─────────────────────────────────────────────────────────────

export interface AlumniProfileInput {
  full_name: string;
  student_id?: string | null;
  graduation_year?: number | null;
  cohort_label?: string | null;
  programme_name?: string | null;
  email?: string | null;
  phone?: string | null;
  current_city?: string | null;
  current_country?: string | null;
  current_organization?: string | null;
  current_job_title?: string | null;
  linkedin_url?: string | null;
  bio?: string | null;
  is_verified?: boolean;
  consent_directory_visible?: boolean;
}

export async function createAlumniProfile(
  tenantSlug: string,
  payload: AlumniProfileInput,
): Promise<{ success: boolean; data?: AlumniProfileRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.records.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const fullName = payload.full_name?.trim();
    if (!fullName) return { success: false, error: 'Full name is required.' };
    if (payload.student_id && !UUID_PATTERN.test(payload.student_id)) {
      return { success: false, error: 'Invalid student identifier.' };
    }
    if (!isValidEmailAddress(payload.email)) {
      return { success: false, error: 'Please provide a valid email address.' };
    }
    if (!isValidGraduationYear(payload.graduation_year)) {
      return { success: false, error: 'Graduation year must be between 1900 and 2200.' };
    }
    const safeLinkedin = payload.linkedin_url?.trim() ? sanitizeSafeHttpUrl(payload.linkedin_url) : null;
    if (payload.linkedin_url?.trim() && !safeLinkedin) {
      return { success: false, error: 'LinkedIn URL must start with http:// or https://.' };
    }

    const gradYear = payload.graduation_year ?? null;
    const cohortLabel =
      payload.cohort_label?.trim() || (gradYear ? `Class of ${gradYear}` : null);

    const values = [
      tenantId,
      payload.student_id || null,
      fullName,
      gradYear,
      cohortLabel,
      payload.programme_name?.trim() || null,
      payload.email?.trim() || null,
      payload.phone?.trim() || null,
      payload.current_city?.trim() || null,
      payload.current_country?.trim() || null,
      payload.current_organization?.trim() || null,
      payload.current_job_title?.trim() || null,
      safeLinkedin,
      payload.bio?.trim() || null,
      Boolean(payload.is_verified),
      payload.consent_directory_visible !== false,
      actorId,
    ];

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.alumni_profiles (
           tenant_id, student_id, full_name, graduation_year, cohort_label,
           programme_name, email, phone, current_city, current_country,
           current_organization, current_job_title, linkedin_url, bio,
           is_verified, consent_directory_visible, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        values,
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true, data: { ...res.rows[0], total_donated: 0 } };
    }

    const { data, error } = await createAdminClient()
      .from('alumni_profiles')
      .insert({
        tenant_id: values[0],
        student_id: values[1],
        full_name: values[2],
        graduation_year: values[3],
        cohort_label: values[4],
        programme_name: values[5],
        email: values[6],
        phone: values[7],
        current_city: values[8],
        current_country: values[9],
        current_organization: values[10],
        current_job_title: values[11],
        linkedin_url: values[12],
        bio: values[13],
        is_verified: values[14],
        consent_directory_visible: values[15],
        created_by: values[16],
      })
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true, data: { ...(data as AlumniProfileRecord), total_donated: 0 } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create alumni profile.',
    };
  }
}

export async function updateAlumniProfile(
  tenantSlug: string,
  alumniId: string,
  payload: Partial<AlumniProfileInput> & { is_active?: boolean },
): Promise<{ success: boolean; data?: AlumniProfileRecord; error?: string }> {
  if (!UUID_PATTERN.test(alumniId)) {
    return { success: false, error: 'Invalid alumni identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_profile', id: alumniId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (payload.email !== undefined && !isValidEmailAddress(payload.email)) {
      return { success: false, error: 'Please provide a valid email address.' };
    }
    if (payload.graduation_year !== undefined && !isValidGraduationYear(payload.graduation_year)) {
      return { success: false, error: 'Graduation year must be between 1900 and 2200.' };
    }
    let safeLinkedin: string | null | undefined;
    if (payload.linkedin_url !== undefined) {
      if (!payload.linkedin_url?.trim()) {
        safeLinkedin = null;
      } else {
        safeLinkedin = sanitizeSafeHttpUrl(payload.linkedin_url);
        if (!safeLinkedin) {
          return { success: false, error: 'LinkedIn URL must start with http:// or https://.' };
        }
      }
    }

    const updates: Record<string, unknown> = {};
    if (payload.full_name !== undefined) {
      const n = payload.full_name.trim();
      if (!n) return { success: false, error: 'Full name cannot be empty.' };
      updates.full_name = n;
    }
    if (payload.graduation_year !== undefined) updates.graduation_year = payload.graduation_year ?? null;
    if (payload.cohort_label !== undefined) updates.cohort_label = payload.cohort_label?.trim() || null;
    if (payload.programme_name !== undefined) updates.programme_name = payload.programme_name?.trim() || null;
    if (payload.email !== undefined) updates.email = payload.email?.trim() || null;
    if (payload.phone !== undefined) updates.phone = payload.phone?.trim() || null;
    if (payload.current_city !== undefined) updates.current_city = payload.current_city?.trim() || null;
    if (payload.current_country !== undefined) updates.current_country = payload.current_country?.trim() || null;
    if (payload.current_organization !== undefined) updates.current_organization = payload.current_organization?.trim() || null;
    if (payload.current_job_title !== undefined) updates.current_job_title = payload.current_job_title?.trim() || null;
    if (safeLinkedin !== undefined) updates.linkedin_url = safeLinkedin;
    if (payload.bio !== undefined) updates.bio = payload.bio?.trim() || null;
    if (payload.is_verified !== undefined) updates.is_verified = Boolean(payload.is_verified);
    if (payload.consent_directory_visible !== undefined) updates.consent_directory_visible = Boolean(payload.consent_directory_visible);
    if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

    const keys = Object.keys(updates);
    if (keys.length === 0) return { success: false, error: 'No changes provided.' };

    const pool = getPgPool();
    if (pool) {
      const sets = keys.map((k, idx) => `${k} = $${idx + 3}`);
      const res = await pool.query(
        `UPDATE public.alumni_profiles
            SET ${sets.join(', ')}, updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2
          RETURNING *`,
        [tenantId, alumniId, ...keys.map((k) => updates[k])],
      );
      if (res.rows.length === 0) return { success: false, error: 'Alumni profile not found.' };
      revalidateAlumniPaths(tenantSlug);
      return { success: true, data: res.rows[0] };
    }

    const { data, error } = await createAdminClient()
      .from('alumni_profiles')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('id', alumniId)
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true, data: data as AlumniProfileRecord };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update alumni profile.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. ALUMNI REQUESTS WORKFLOW
// ─────────────────────────────────────────────────────────────

export async function createAlumniRequest(
  tenantSlug: string,
  payload: {
    alumni_id: string;
    request_type: AlumniRequestType;
    subject: string;
    details?: string | null;
    recipient_name?: string | null;
    recipient_email?: string | null;
    recipient_address?: string | null;
    delivery_method?: 'email' | 'pickup' | 'postal' | 'digital_portal';
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    due_date?: string | null;
  },
): Promise<{ success: boolean; data?: AlumniRequestRecord; error?: string }> {
  if (!UUID_PATTERN.test(payload.alumni_id)) {
    return { success: false, error: 'Invalid alumni identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.requests.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_profile', id: payload.alumni_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (!VALID_REQUEST_TYPES.has(payload.request_type)) {
      return { success: false, error: 'Invalid request type.' };
    }
    const subject = payload.subject?.trim();
    if (!subject) return { success: false, error: 'Request subject is required.' };
    if (!isValidEmailAddress(payload.recipient_email)) {
      return { success: false, error: 'Please provide a valid recipient email address.' };
    }
    const delivery = payload.delivery_method && VALID_DELIVERY_METHODS.has(payload.delivery_method)
      ? payload.delivery_method
      : 'email';
    const priority = payload.priority && VALID_PRIORITIES.has(payload.priority)
      ? payload.priority
      : 'normal';

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.alumni_requests (
           tenant_id, alumni_id, request_type, subject, details,
           recipient_name, recipient_email, recipient_address,
           delivery_method, priority, status, due_date, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',$11,$12)
         RETURNING *`,
        [
          tenantId,
          payload.alumni_id,
          payload.request_type,
          subject,
          payload.details?.trim() || null,
          payload.recipient_name?.trim() || null,
          payload.recipient_email?.trim() || null,
          payload.recipient_address?.trim() || null,
          delivery,
          priority,
          payload.due_date || null,
          actorId,
        ],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true, data: res.rows[0] };
    }

    const { data, error } = await createAdminClient()
      .from('alumni_requests')
      .insert({
        tenant_id: tenantId,
        alumni_id: payload.alumni_id,
        request_type: payload.request_type,
        subject,
        details: payload.details?.trim() || null,
        recipient_name: payload.recipient_name?.trim() || null,
        recipient_email: payload.recipient_email?.trim() || null,
        recipient_address: payload.recipient_address?.trim() || null,
        delivery_method: delivery,
        priority,
        status: 'pending',
        due_date: payload.due_date || null,
        created_by: actorId,
      })
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true, data: data as AlumniRequestRecord };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create alumni request.',
    };
  }
}

export async function updateAlumniRequestStatus(
  tenantSlug: string,
  requestId: string,
  payload: {
    status: AlumniRequestStatus;
    resolution_notes?: string | null;
    document_url?: string | null;
  },
): Promise<{ success: boolean; data?: AlumniRequestRecord; error?: string }> {
  if (!UUID_PATTERN.test(requestId)) {
    return { success: false, error: 'Invalid request identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.requests.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_request', id: requestId },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (!VALID_REQUEST_STATUSES.has(payload.status)) {
      return { success: false, error: 'Invalid request status.' };
    }
    const safeDocUrl = payload.document_url?.trim() ? sanitizeSafeHttpUrl(payload.document_url) : null;
    if (payload.document_url?.trim() && !safeDocUrl) {
      return { success: false, error: 'Document URL must start with http:// or https://.' };
    }

    const pool = getPgPool();
    if (pool) {
      const currentRes = await pool.query(
        `SELECT status FROM public.alumni_requests WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, requestId],
      );
      if (currentRes.rows.length === 0) return { success: false, error: 'Request not found.' };
      const currentStatus = currentRes.rows[0].status as AlumniRequestStatus;
      if (!canTransitionRequestStatus(currentStatus, payload.status)) {
        return {
          success: false,
          error: `Cannot move request from "${currentStatus}" to "${payload.status}".`,
        };
      }

      const isFulfilled = payload.status === 'fulfilled';
      const res = await pool.query(
        `UPDATE public.alumni_requests
            SET status = $3,
                resolution_notes = COALESCE($4, resolution_notes),
                document_url = COALESCE($5, document_url),
                fulfilled_at = CASE WHEN $6 THEN NOW() ELSE fulfilled_at END,
                fulfilled_by = CASE WHEN $6 THEN $7 ELSE fulfilled_by END,
                updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2
          RETURNING *`,
        [
          tenantId,
          requestId,
          payload.status,
          payload.resolution_notes !== undefined ? payload.resolution_notes?.trim() || null : null,
          payload.document_url !== undefined ? safeDocUrl : null,
          isFulfilled,
          actorId,
        ],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true, data: res.rows[0] };
    }

    const admin = createAdminClient();
    const { data: current, error: curErr } = await admin
      .from('alumni_requests')
      .select('status')
      .eq('tenant_id', tenantId)
      .eq('id', requestId)
      .single();
    if (curErr || !current) return { success: false, error: 'Request not found.' };
    if (!canTransitionRequestStatus(current.status as AlumniRequestStatus, payload.status)) {
      return {
        success: false,
        error: `Cannot move request from "${current.status}" to "${payload.status}".`,
      };
    }

    const patch: Record<string, unknown> = {
      status: payload.status,
      updated_at: new Date().toISOString(),
    };
    if (payload.resolution_notes !== undefined) patch.resolution_notes = payload.resolution_notes?.trim() || null;
    if (payload.document_url !== undefined) patch.document_url = safeDocUrl;
    if (payload.status === 'fulfilled') {
      patch.fulfilled_at = new Date().toISOString();
      patch.fulfilled_by = actorId;
    }

    const { data, error } = await admin
      .from('alumni_requests')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', requestId)
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true, data: data as AlumniRequestRecord };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update alumni request.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. ALUMNI EVENTS & RSVPs
// ─────────────────────────────────────────────────────────────

export async function createAlumniEvent(
  tenantSlug: string,
  payload: {
    title: string;
    description?: string | null;
    event_type: AlumniEventType;
    location?: string | null;
    is_virtual?: boolean;
    virtual_url?: string | null;
    starts_at: string;
    ends_at?: string | null;
    capacity?: number | null;
    ticket_price?: number;
    currency?: string;
    status?: AlumniEventStatus;
  },
): Promise<{ success: boolean; data?: AlumniEventRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.events.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const title = payload.title?.trim();
    if (!title) return { success: false, error: 'Event title is required.' };
    if (!VALID_EVENT_TYPES.has(payload.event_type)) {
      return { success: false, error: 'Invalid event type.' };
    }
    if (!payload.starts_at || Number.isNaN(new Date(payload.starts_at).getTime())) {
      return { success: false, error: 'A valid start date/time is required.' };
    }
    if (payload.ends_at && new Date(payload.ends_at) < new Date(payload.starts_at)) {
      return { success: false, error: 'End time must be after the start time.' };
    }
    const safeVirtualUrl = payload.virtual_url?.trim() ? sanitizeSafeHttpUrl(payload.virtual_url) : null;
    if (payload.virtual_url?.trim() && !safeVirtualUrl) {
      return { success: false, error: 'Virtual URL must start with http:// or https://.' };
    }
    const ticketPrice = Number(payload.ticket_price ?? 0);
    if (!Number.isFinite(ticketPrice) || ticketPrice < 0) {
      return { success: false, error: 'Ticket price must be zero or greater.' };
    }
    const capacity = payload.capacity ? Math.floor(Number(payload.capacity)) : null;
    if (capacity !== null && (!Number.isFinite(capacity) || capacity <= 0)) {
      return { success: false, error: 'Capacity must be a positive whole number.' };
    }
    const currency = normalizeCurrencyCode(payload.currency, 'USD');
    const status = payload.status && VALID_EVENT_STATUSES.has(payload.status) ? payload.status : 'draft';

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.alumni_events (
           tenant_id, title, description, event_type, location, is_virtual, virtual_url,
           starts_at, ends_at, capacity, ticket_price, currency, status, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          tenantId,
          title,
          payload.description?.trim() || null,
          payload.event_type,
          payload.location?.trim() || null,
          Boolean(payload.is_virtual),
          safeVirtualUrl,
          payload.starts_at,
          payload.ends_at || null,
          capacity,
          Math.round(ticketPrice * 100) / 100,
          currency,
          status,
          actorId,
        ],
      );
      revalidateAlumniPaths(tenantSlug);
      return {
        success: true,
        data: { ...res.rows[0], ticket_price: Number(res.rows[0].ticket_price || 0), rsvp_count: 0, attending_count: 0, checked_in_count: 0 },
      };
    }

    const { data, error } = await createAdminClient()
      .from('alumni_events')
      .insert({
        tenant_id: tenantId,
        title,
        description: payload.description?.trim() || null,
        event_type: payload.event_type,
        location: payload.location?.trim() || null,
        is_virtual: Boolean(payload.is_virtual),
        virtual_url: safeVirtualUrl,
        starts_at: payload.starts_at,
        ends_at: payload.ends_at || null,
        capacity,
        ticket_price: Math.round(ticketPrice * 100) / 100,
        currency,
        status,
        created_by: actorId,
      })
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return {
      success: true,
      data: { ...(data as AlumniEventRecord), ticket_price: Number(data.ticket_price || 0), rsvp_count: 0, attending_count: 0, checked_in_count: 0 },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create alumni event.',
    };
  }
}

export async function updateAlumniEventStatus(
  tenantSlug: string,
  eventId: string,
  nextStatus: AlumniEventStatus,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(eventId)) {
    return { success: false, error: 'Invalid event identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.events.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_event', id: eventId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };
    if (!VALID_EVENT_STATUSES.has(nextStatus)) {
      return { success: false, error: 'Invalid event status.' };
    }

    const pool = getPgPool();
    if (pool) {
      const cur = await pool.query(
        `SELECT status FROM public.alumni_events WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, eventId],
      );
      if (cur.rows.length === 0) return { success: false, error: 'Event not found.' };
      if (!canTransitionEventStatus(cur.rows[0].status as AlumniEventStatus, nextStatus)) {
        return {
          success: false,
          error: `Cannot move event from "${cur.rows[0].status}" to "${nextStatus}".`,
        };
      }
      await pool.query(
        `UPDATE public.alumni_events SET status = $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
        [tenantId, eventId, nextStatus],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data: current, error: curErr } = await admin
      .from('alumni_events')
      .select('status')
      .eq('tenant_id', tenantId)
      .eq('id', eventId)
      .single();
    if (curErr || !current) return { success: false, error: 'Event not found.' };
    if (!canTransitionEventStatus(current.status as AlumniEventStatus, nextStatus)) {
      return {
        success: false,
        error: `Cannot move event from "${current.status}" to "${nextStatus}".`,
      };
    }
    const { error } = await admin
      .from('alumni_events')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('id', eventId);
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update event status.',
    };
  }
}

export async function getEventRsvps(
  tenantSlug: string,
  eventId: string,
): Promise<{ success: boolean; data: AlumniEventRsvpRecord[]; error?: string }> {
  if (!UUID_PATTERN.test(eventId)) {
    return { success: false, data: [], error: 'Invalid event identifier.' };
  }
  const authorization = await authorizeServerAction({
    permission: 'alumni.records.view',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'alumni_event', id: eventId },
  });
  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT r.*,
                ap.full_name AS alumni_name,
                ap.email AS alumni_email,
                ap.graduation_year
           FROM public.alumni_event_rsvps r
           JOIN public.alumni_profiles ap ON ap.id = r.alumni_id AND ap.tenant_id = r.tenant_id
          WHERE r.tenant_id = $1 AND r.event_id = $2
          ORDER BY ap.full_name ASC`,
        [tenantId, eventId],
      );
      return {
        success: true,
        data: res.rows.map((r) => ({ ...r, amount_paid: Number(r.amount_paid || 0) })),
      };
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('alumni_event_rsvps')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('event_id', eventId);
    if (error) throw error;
    const { data: profiles } = await admin
      .from('alumni_profiles')
      .select('id, full_name, email, graduation_year')
      .eq('tenant_id', tenantId);
    const pMap = new Map(
      (profiles || []).map((p: { id: string; full_name: string; email: string | null; graduation_year: number | null }) => [p.id, p]),
    );
    return {
      success: true,
      data: ((data || []) as AlumniEventRsvpRecord[]).map((r) => {
        const p = pMap.get(r.alumni_id);
        return {
          ...r,
          amount_paid: Number(r.amount_paid || 0),
          alumni_name: p?.full_name ?? 'Unknown',
          alumni_email: p?.email ?? null,
          graduation_year: p?.graduation_year ?? null,
        };
      }),
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load event RSVPs.',
    };
  }
}

export async function upsertAlumniEventRsvp(
  tenantSlug: string,
  payload: {
    event_id: string;
    alumni_id: string;
    rsvp_status: AlumniRsvpStatus;
    guest_count?: number;
    amount_paid?: number;
    notes?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.event_id) || !UUID_PATTERN.test(payload.alumni_id)) {
    return { success: false, error: 'Invalid event or alumni identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.events.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_event', id: payload.event_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };
    if (!VALID_RSVP_STATUSES.has(payload.rsvp_status)) {
      return { success: false, error: 'Invalid RSVP status.' };
    }
    const guestCount = Math.max(0, Math.min(20, Math.floor(Number(payload.guest_count ?? 0))));
    const amountPaid = Math.max(0, Math.round(Number(payload.amount_paid ?? 0) * 100) / 100);
    const isCheckIn = payload.rsvp_status === 'checked_in';

    const pool = getPgPool();
    if (pool) {
      // Ensure alumni_id also belongs to tenant
      const alumniCheck = await pool.query(
        `SELECT id FROM public.alumni_profiles WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, payload.alumni_id],
      );
      if (alumniCheck.rows.length === 0) {
        return { success: false, error: 'Alumni profile not found for this school.' };
      }

      await pool.query(
        `INSERT INTO public.alumni_event_rsvps (
           tenant_id, event_id, alumni_id, rsvp_status, guest_count, amount_paid,
           notes, checked_in_at, recorded_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $8 THEN NOW() ELSE NULL END, $9)
         ON CONFLICT (tenant_id, event_id, alumni_id)
         DO UPDATE SET
           rsvp_status = EXCLUDED.rsvp_status,
           guest_count = EXCLUDED.guest_count,
           amount_paid = EXCLUDED.amount_paid,
           notes = COALESCE(EXCLUDED.notes, public.alumni_event_rsvps.notes),
           checked_in_at = CASE WHEN $8 THEN COALESCE(public.alumni_event_rsvps.checked_in_at, NOW()) ELSE public.alumni_event_rsvps.checked_in_at END,
           recorded_by = EXCLUDED.recorded_by,
           updated_at = NOW()`,
        [
          tenantId,
          payload.event_id,
          payload.alumni_id,
          payload.rsvp_status,
          guestCount,
          amountPaid,
          payload.notes?.trim() || null,
          isCheckIn,
          actorId,
        ],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data: alumniRow } = await admin
      .from('alumni_profiles')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('id', payload.alumni_id)
      .maybeSingle();
    if (!alumniRow) return { success: false, error: 'Alumni profile not found for this school.' };

    const { error } = await admin.from('alumni_event_rsvps').upsert(
      {
        tenant_id: tenantId,
        event_id: payload.event_id,
        alumni_id: payload.alumni_id,
        rsvp_status: payload.rsvp_status,
        guest_count: guestCount,
        amount_paid: amountPaid,
        notes: payload.notes?.trim() || null,
        checked_in_at: isCheckIn ? new Date().toISOString() : null,
        recorded_by: actorId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,event_id,alumni_id' },
    );
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save event RSVP.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. ALUMNI DONATIONS & RECEIPTS
// ─────────────────────────────────────────────────────────────

export async function recordAlumniDonation(
  tenantSlug: string,
  payload: {
    alumni_id?: string | null;
    donor_name: string;
    campaign_name?: string | null;
    purpose?: string | null;
    amount: number;
    currency?: string;
    payment_method: AlumniPaymentMethod;
    reference_number?: string | null;
    status?: AlumniDonationStatus;
    donated_at?: string;
    is_anonymous?: boolean;
    notes?: string | null;
  },
): Promise<{ success: boolean; data?: AlumniDonationRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.donations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (payload.alumni_id && !UUID_PATTERN.test(payload.alumni_id)) {
      return { success: false, error: 'Invalid alumni identifier.' };
    }
    const donorName = payload.is_anonymous ? 'Anonymous Donor' : payload.donor_name?.trim();
    if (!donorName) return { success: false, error: 'Donor name is required.' };
    const amount = parsePositiveAmount(payload.amount);
    if (amount === null) {
      return { success: false, error: 'Donation amount must be greater than zero.' };
    }
    if (!VALID_PAYMENT_METHODS.has(payload.payment_method)) {
      return { success: false, error: 'Invalid payment method.' };
    }
    const status = payload.status && VALID_DONATION_STATUSES.has(payload.status) ? payload.status : 'completed';
    const currency = normalizeCurrencyCode(payload.currency, 'USD');
    const donatedAt = payload.donated_at && !Number.isNaN(new Date(payload.donated_at).getTime())
      ? new Date(payload.donated_at).toISOString()
      : new Date().toISOString();
    const receiptNumber = generateReceiptNumber(donatedAt);

    const pool = getPgPool();
    if (pool) {
      if (payload.alumni_id) {
        const check = await pool.query(
          `SELECT id FROM public.alumni_profiles WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
          [tenantId, payload.alumni_id],
        );
        if (check.rows.length === 0) {
          return { success: false, error: 'Linked alumni profile not found for this school.' };
        }
      }
      const res = await pool.query(
        `INSERT INTO public.alumni_donations (
           tenant_id, alumni_id, donor_name, campaign_name, purpose,
           amount, currency, payment_method, reference_number, receipt_number,
           status, donated_at, is_anonymous, notes, recorded_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [
          tenantId,
          payload.alumni_id || null,
          donorName,
          payload.campaign_name?.trim() || null,
          payload.purpose?.trim() || null,
          amount,
          currency,
          payload.payment_method,
          payload.reference_number?.trim() || null,
          receiptNumber,
          status,
          donatedAt,
          Boolean(payload.is_anonymous),
          payload.notes?.trim() || null,
          actorId,
        ],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true, data: { ...res.rows[0], amount: Number(res.rows[0].amount) } };
    }

    const admin = createAdminClient();
    if (payload.alumni_id) {
      const { data: alumniRow } = await admin
        .from('alumni_profiles')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('id', payload.alumni_id)
        .maybeSingle();
      if (!alumniRow) return { success: false, error: 'Linked alumni profile not found for this school.' };
    }
    const { data, error } = await admin
      .from('alumni_donations')
      .insert({
        tenant_id: tenantId,
        alumni_id: payload.alumni_id || null,
        donor_name: donorName,
        campaign_name: payload.campaign_name?.trim() || null,
        purpose: payload.purpose?.trim() || null,
        amount,
        currency,
        payment_method: payload.payment_method,
        reference_number: payload.reference_number?.trim() || null,
        receipt_number: receiptNumber,
        status,
        donated_at: donatedAt,
        is_anonymous: Boolean(payload.is_anonymous),
        notes: payload.notes?.trim() || null,
        recorded_by: actorId,
      })
      .select('*')
      .single();
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true, data: { ...(data as AlumniDonationRecord), amount: Number(data.amount) } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record donation.',
    };
  }
}

export async function updateAlumniDonationStatus(
  tenantSlug: string,
  donationId: string,
  nextStatus: AlumniDonationStatus,
  notes?: string | null,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(donationId)) {
    return { success: false, error: 'Invalid donation identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'alumni.donations.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'alumni_donation', id: donationId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };
    if (!VALID_DONATION_STATUSES.has(nextStatus)) {
      return { success: false, error: 'Invalid donation status.' };
    }

    const pool = getPgPool();
    if (pool) {
      const cur = await pool.query(
        `SELECT status FROM public.alumni_donations WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, donationId],
      );
      if (cur.rows.length === 0) return { success: false, error: 'Donation not found.' };
      if (!canTransitionDonationStatus(cur.rows[0].status as AlumniDonationStatus, nextStatus)) {
        return {
          success: false,
          error: `Cannot move donation from "${cur.rows[0].status}" to "${nextStatus}".`,
        };
      }
      await pool.query(
        `UPDATE public.alumni_donations
            SET status = $3,
                notes = COALESCE($4, notes),
                updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, donationId, nextStatus, notes?.trim() || null],
      );
      revalidateAlumniPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data: current, error: curErr } = await admin
      .from('alumni_donations')
      .select('status')
      .eq('tenant_id', tenantId)
      .eq('id', donationId)
      .single();
    if (curErr || !current) return { success: false, error: 'Donation not found.' };
    if (!canTransitionDonationStatus(current.status as AlumniDonationStatus, nextStatus)) {
      return {
        success: false,
        error: `Cannot move donation from "${current.status}" to "${nextStatus}".`,
      };
    }
    const patch: Record<string, unknown> = {
      status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    if (notes !== undefined) patch.notes = notes?.trim() || null;

    const { error } = await admin
      .from('alumni_donations')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', donationId);
    if (error) throw error;
    revalidateAlumniPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update donation status.',
    };
  }
}
