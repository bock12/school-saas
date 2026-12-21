'use server';

import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';

export interface PortalClearanceItem {
  category: string;
  label: string;
  status: string;
  notes: string | null;
  cleared_at: string | null;
}

export interface PortalCertificateItem {
  id: string;
  certificate_number: string;
  verification_code: string;
  programme_name: string;
  graduation_date: string;
  signatories: Array<{ name: string; title: string }>;
  status: 'issued' | 'reissued' | 'revoked';
  revocation_reason: string | null;
  issued_at: string;
}

export interface PortalCandidateSummary {
  candidate_id: string;
  session_name: string;
  graduation_date: string | null;
  venue: string | null;
  stage_code: string | null;
  class_name: string | null;
  academic_eligibility: string;
  clearance_summary: string;
  approval_status: string;
  is_finalized: boolean;
  ceremony_status: string | null;
  award_notes: string | null;
  clearances: PortalClearanceItem[];
}

export interface PortalStudentGraduationView {
  student_id: string;
  student_name: string;
  admission_number: string | null;
  lifecycle_status: string;
  school_name: string;
  candidates: PortalCandidateSummary[];
  certificates: PortalCertificateItem[];
}

/**
 * Session-scoped graduation status reader for Student and Parent portals.
 * Strictly derives ownership from the authenticated session user (`supabase.auth.getUser()`).
 * Never accepts or trusts an unverified client-supplied `studentId`.
 */
export async function getPortalGraduationStatus(
  tenantSlug: string,
  portalRole: 'student' | 'parent',
): Promise<{
  success: boolean;
  data: PortalStudentGraduationView[];
  error?: string;
}> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  if (!cleanSlug) {
    return { success: false, data: [], error: 'School not found.' };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, data: [], error: 'Please sign in to view graduation status.' };
    }

    const pool = getPgPool();
    if (!pool) {
      return { success: false, data: [], error: 'Database connection is temporarily unavailable.' };
    }

    const tenantRes = await pool.query(
      'SELECT id, name FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1',
      [cleanSlug],
    );
    if (tenantRes.rows.length === 0) {
      return { success: false, data: [], error: 'School not found.' };
    }
    const tenantId = String(tenantRes.rows[0].id);
    const schoolName = String(tenantRes.rows[0].name);

    // Derive owned student records strictly from authenticated session user.id
    let studentRows: Array<{
      id: string;
      student_name: string;
      admission_number: string | null;
      lifecycle_status: string;
    }> = [];

    if (portalRole === 'student') {
      const res = await pool.query(
        `SELECT s.id,
                COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS student_name,
                s.admission_number,
                COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status
           FROM public.students s
           LEFT JOIN public.profiles p ON p.id = s.profile_id
          WHERE s.tenant_id = $1
            AND s.profile_id = $2
          LIMIT 5`,
        [tenantId, user.id],
      );
      studentRows = res.rows;
    } else {
      const res = await pool.query(
        `SELECT DISTINCT s.id,
                COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS student_name,
                s.admission_number,
                COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status
           FROM public.parents pa
           JOIN public.student_parents sp ON sp.parent_id = pa.id AND sp.tenant_id = pa.tenant_id
           JOIN public.students s ON s.id = sp.student_id AND s.tenant_id = pa.tenant_id
           LEFT JOIN public.profiles p ON p.id = s.profile_id
          WHERE pa.tenant_id = $1
            AND pa.profile_id = $2
            AND COALESCE(pa.is_active, true) = true
          ORDER BY student_name ASC`,
        [tenantId, user.id],
      );
      studentRows = res.rows;
    }

    if (studentRows.length === 0) {
      return { success: true, data: [] };
    }

    const studentIds = studentRows.map((s) => s.id);

    let candidateRows: Array<Record<string, unknown>> = [];
    try {
      const candRes = await pool.query(
        `SELECT gc.id AS candidate_id,
                gc.student_id,
                gc.stage_code,
                gc.academic_eligibility,
                gc.clearance_summary,
                gc.approval_status,
                gc.is_finalized,
                gs.name AS session_name,
                gs.graduation_date::text AS graduation_date,
                gs.venue,
                c.name AS class_name,
                cer.attendance_status AS ceremony_status,
                cer.award_notes
           FROM public.graduation_candidates gc
           JOIN public.graduation_sessions gs ON gs.id = gc.graduation_session_id AND gs.tenant_id = gc.tenant_id
           LEFT JOIN public.classes c ON c.id = gc.class_id AND c.tenant_id = gc.tenant_id
           LEFT JOIN public.graduation_ceremonies cer ON cer.candidate_id = gc.id AND cer.tenant_id = gc.tenant_id
          WHERE gc.tenant_id = $1
            AND gc.student_id = ANY($2::uuid[])
          ORDER BY gs.graduation_date DESC NULLS LAST, gc.created_at DESC`,
        [tenantId, studentIds],
      );
      candidateRows = candRes.rows;
    } catch {
      // Optional tables before migration 055.
    }

    const candidateIds = candidateRows.map((c) => String(c.candidate_id));
    const clearancesByCandidate = new Map<string, PortalClearanceItem[]>();
    if (candidateIds.length > 0) {
      try {
        const clrRes = await pool.query(
          `SELECT candidate_id, category, label, status, notes, cleared_at::text AS cleared_at
             FROM public.graduation_clearances
            WHERE tenant_id = $1 AND candidate_id = ANY($2::uuid[])
            ORDER BY category ASC, label ASC`,
          [tenantId, candidateIds],
        );
        for (const row of clrRes.rows) {
          const cid = String(row.candidate_id);
          const list = clearancesByCandidate.get(cid) || [];
          list.push({
            category: String(row.category),
            label: String(row.label),
            status: String(row.status),
            notes: row.notes ? String(row.notes) : null,
            cleared_at: row.cleared_at ? String(row.cleared_at) : null,
          });
          clearancesByCandidate.set(cid, list);
        }
      } catch {
        // Optional table fallback.
      }
    }

    const certsByStudent = new Map<string, PortalCertificateItem[]>();
    try {
      const certRes = await pool.query(
        `SELECT id, student_id, certificate_number, verification_code, programme_name,
                graduation_date::text AS graduation_date, signatories, status, revocation_reason, issued_at::text AS issued_at
           FROM public.graduation_certificates
          WHERE tenant_id = $1 AND student_id = ANY($2::uuid[])
          ORDER BY issued_at DESC`,
        [tenantId, studentIds],
      );
      for (const row of certRes.rows) {
        const sid = String(row.student_id);
        const list = certsByStudent.get(sid) || [];
        const rawSignatories: unknown[] = Array.isArray(row.signatories) ? row.signatories : [];
        const signatories = rawSignatories
          .filter(
            (s: unknown): s is { name: string; title: string } =>
              s !== null && typeof s === 'object' && 'name' in s && 'title' in s,
          )
          .map((s) => ({ name: String(s.name), title: String(s.title) }));
        list.push({
          id: String(row.id),
          certificate_number: String(row.certificate_number),
          verification_code: String(row.verification_code),
          programme_name: String(row.programme_name),
          graduation_date: String(row.graduation_date),
          signatories,
          status: row.status as 'issued' | 'reissued' | 'revoked',
          revocation_reason: row.revocation_reason ? String(row.revocation_reason) : null,
          issued_at: String(row.issued_at),
        });
        certsByStudent.set(sid, list);
      }
    } catch {
      // Optional table fallback.
    }

    const data: PortalStudentGraduationView[] = studentRows.map((s) => ({
      student_id: s.id,
      student_name: s.student_name,
      admission_number: s.admission_number,
      lifecycle_status: s.lifecycle_status,
      school_name: schoolName,
      candidates: candidateRows
        .filter((c) => String(c.student_id) === s.id)
        .map((c) => {
          const cid = String(c.candidate_id);
          return {
            candidate_id: cid,
            session_name: String(c.session_name),
            graduation_date: c.graduation_date ? String(c.graduation_date) : null,
            venue: c.venue ? String(c.venue) : null,
            stage_code: c.stage_code ? String(c.stage_code) : null,
            class_name: c.class_name ? String(c.class_name) : null,
            academic_eligibility: String(c.academic_eligibility || 'incomplete'),
            clearance_summary: String(c.clearance_summary || 'pending'),
            approval_status: String(c.approval_status || 'pending'),
            is_finalized: Boolean(c.is_finalized),
            ceremony_status: c.ceremony_status ? String(c.ceremony_status) : null,
            award_notes: c.award_notes ? String(c.award_notes) : null,
            clearances: clearancesByCandidate.get(cid) || [],
          };
        }),
      certificates: certsByStudent.get(s.id) || [],
    }));

    return { success: true, data };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Could not load graduation status.',
    };
  }
}
