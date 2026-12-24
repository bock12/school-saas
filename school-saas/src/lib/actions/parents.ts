'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PARENT_AUDIENCE_TYPES = [
  'parents',
  'parent',
  'all',
  'all_parents',
  'all_community',
  'parents_by_class',
  'parents_exam_candidates',
];

export type ParentPortalRole =
  | 'parent_guardian'
  | 'sponsor'
  | 'emergency_contact'
  | 'authorized_guardian';

function deriveParentPortalRole(link: {
  relationship: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
}): ParentPortalRole {
  const rel = (link.relationship || '').trim().toLowerCase();
  if (rel === 'sponsor') return 'sponsor';
  if (link.isPrimary || rel === 'father' || rel === 'mother' || rel === 'parent') {
    return 'parent_guardian';
  }
  if (link.isEmergencyContact) return 'emergency_contact';
  return 'authorized_guardian';
}

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('relation') || msg.includes('column'));
}

async function authorizeParentsRead(tenantSlug: string) {
  const viewAuth = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (viewAuth.ok) return viewAuth;

  return authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeParentsManage(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
}

function revalidateParentsPaths(tenantSlug: string) {
  revalidatePath(`/${tenantSlug}/admin/parents`);
  revalidatePath(`/${tenantSlug}/admin/parents/contacts`);
  revalidatePath(`/${tenantSlug}/admin/parents/families`);
  revalidatePath(`/${tenantSlug}/admin/parents/relationships`);
  revalidatePath(`/${tenantSlug}/admin/parents/portal-approvals`);
  revalidatePath(`/${tenantSlug}/admin/parents/emergency`);
  revalidatePath(`/${tenantSlug}/admin/parents/communication`);
  revalidatePath(`/${tenantSlug}/admin/parents/reports`);
  revalidatePath(`/${tenantSlug}/admin/parents/bulk`);
  revalidatePath(`/${tenantSlug}/admin/parents/portal`);
  revalidatePath(`/${tenantSlug}/parent`);
}

// ─────────────────────────────────────────────────────────────
// 1. Dashboard & Reports
// ─────────────────────────────────────────────────────────────

export interface ParentsDashboardSummary {
  totalParents: number;
  activeRelations: number;
  financialSponsors: number;
  portalRegisteredCount: number;
  portalActivationRate: number;
  missingGuardianStudents: number;
  missingEmergencyStudents: number;
  relationshipBreakdown: Array<{ relationship: string; count: number }>;
  monthlyRegistrations: Array<{ label: string; count: number }>;
  siblingDistribution: Array<{ label: string; count: number }>;
  totalNotificationsSent: number;
  deliverySuccessRate: number;
}

export async function getParentsDashboardSummary(
  tenantSlug: string,
): Promise<{ success: boolean; data: ParentsDashboardSummary; error?: string }> {
  const empty: ParentsDashboardSummary = {
    totalParents: 0,
    activeRelations: 0,
    financialSponsors: 0,
    portalRegisteredCount: 0,
    portalActivationRate: 0,
    missingGuardianStudents: 0,
    missingEmergencyStudents: 0,
    relationshipBreakdown: [],
    monthlyRegistrations: [],
    siblingDistribution: [],
    totalNotificationsSent: 0,
    deliverySuccessRate: 0,
  };

  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, data: empty, error: auth.error };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [
      countsRes,
      relRes,
      monthlyRes,
      siblingRes,
      missingRes,
    ] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*)::int AS total_parents,
           COUNT(*) FILTER (WHERE profile_id IS NOT NULL)::int AS portal_registered,
           (SELECT COUNT(*)::int FROM public.student_parents sp WHERE sp.tenant_id = $1) AS active_relations,
           (
             SELECT COUNT(DISTINCT p2.id)::int
               FROM public.parents p2
               JOIN public.student_parents sp2 ON sp2.parent_id = p2.id AND sp2.tenant_id = p2.tenant_id
              WHERE p2.tenant_id = $1
                AND (LOWER(sp2.relationship) = 'sponsor' OR sp2.is_primary = true)
           ) AS financial_sponsors
         FROM public.parents p
        WHERE p.tenant_id = $1`,
        [tenantId],
      ),
      pool.query(
        `SELECT COALESCE(NULLIF(TRIM(relationship), ''), 'Guardian') AS relationship,
                COUNT(*)::int AS count
           FROM public.student_parents
          WHERE tenant_id = $1
          GROUP BY 1
          ORDER BY count DESC`,
        [tenantId],
      ),
      pool.query(
        `WITH months AS (
           SELECT generate_series(
             date_trunc('month', NOW()) - interval '5 months',
             date_trunc('month', NOW()),
             interval '1 month'
           ) AS m
         )
         SELECT TO_CHAR(months.m, 'Mon') AS label,
                COUNT(p.id)::int AS count
           FROM months
           LEFT JOIN public.parents p
             ON p.tenant_id = $1
            AND date_trunc('month', p.created_at) = months.m
          GROUP BY months.m
          ORDER BY months.m ASC`,
        [tenantId],
      ),
      pool.query(
        `WITH per_parent AS (
           SELECT p.id, COUNT(DISTINCT sp.student_id)::int AS child_count
             FROM public.parents p
             LEFT JOIN public.student_parents sp ON sp.parent_id = p.id AND sp.tenant_id = p.tenant_id
            WHERE p.tenant_id = $1
            GROUP BY p.id
         )
         SELECT
           COUNT(*) FILTER (WHERE child_count = 1)::int AS one_child,
           COUNT(*) FILTER (WHERE child_count = 2)::int AS two_children,
           COUNT(*) FILTER (WHERE child_count >= 3)::int AS three_plus
           FROM per_parent`,
        [tenantId],
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (
             WHERE NOT EXISTS (
               SELECT 1 FROM public.student_parents sp
                WHERE sp.student_id = st.id AND sp.tenant_id = st.tenant_id
             )
           )::int AS missing_guardian,
           COUNT(*) FILTER (
             WHERE NOT EXISTS (
               SELECT 1 FROM public.student_parents sp
                WHERE sp.student_id = st.id AND sp.tenant_id = st.tenant_id AND sp.is_emergency_contact = true
             )
           )::int AS missing_emergency
         FROM public.students st
        WHERE st.tenant_id = $1 AND st.is_active = true`,
        [tenantId],
      ),
    ]);

    const c = countsRes.rows[0] || {};
    const totalParents = Number(c.total_parents) || 0;
    const portalRegisteredCount = Number(c.portal_registered) || 0;
    const portalActivationRate =
      totalParents > 0 ? Math.round((portalRegisteredCount / totalParents) * 1000) / 10 : 0;

    let totalNotificationsSent = 0;
    let deliverySuccessRate = 0;
    try {
      const notifRes = await pool.query(
        `SELECT
           COUNT(DISTINCT n.id)::int AS sent_count,
           COUNT(nd.id)::int AS total_deliveries,
           COUNT(nd.id) FILTER (WHERE nd.status IN ('sent', 'delivered', 'read'))::int AS ok_deliveries
         FROM public.notifications n
         LEFT JOIN public.notification_deliveries nd ON nd.notification_id = n.id
        WHERE n.tenant_id = $1
          AND (
            n.audience_type = ANY($2::text[])
            OR COALESCE(n.metadata->>'target_group', '') = 'parents'
          )`,
        [tenantId, PARENT_AUDIENCE_TYPES],
      );
      const nr = notifRes.rows[0] || {};
      totalNotificationsSent = Number(nr.sent_count) || 0;
      const totDel = Number(nr.total_deliveries) || 0;
      const okDel = Number(nr.ok_deliveries) || 0;
      deliverySuccessRate = totDel > 0 ? Math.round((okDel / totDel) * 100) : totalNotificationsSent > 0 ? 100 : 0;
    } catch {
      // notifications table optional
    }

    const sibRow = siblingRes.rows[0] || {};

    return {
      success: true,
      data: {
        totalParents,
        activeRelations: Number(c.active_relations) || 0,
        financialSponsors: Number(c.financial_sponsors) || 0,
        portalRegisteredCount,
        portalActivationRate,
        missingGuardianStudents: Number(missingRes.rows[0]?.missing_guardian) || 0,
        missingEmergencyStudents: Number(missingRes.rows[0]?.missing_emergency) || 0,
        relationshipBreakdown: relRes.rows.map((r) => ({
          relationship: String(r.relationship),
          count: Number(r.count) || 0,
        })),
        monthlyRegistrations: monthlyRes.rows.map((r) => ({
          label: String(r.label),
          count: Number(r.count) || 0,
        })),
        siblingDistribution: [
          { label: '1 Child', count: Number(sibRow.one_child) || 0 },
          { label: '2 Children', count: Number(sibRow.two_children) || 0 },
          { label: '3+ Children', count: Number(sibRow.three_plus) || 0 },
        ],
        totalNotificationsSent,
        deliverySuccessRate,
      },
    };
  } catch (err) {
    return {
      success: false,
      data: empty,
      error: err instanceof Error ? err.message : 'Failed to load parents analytics.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. Family Groups Directory
// ─────────────────────────────────────────────────────────────

export interface FamilySiblingChild {
  studentId: string;
  fullName: string;
  admissionNumber: string | null;
  className: string | null;
  relationship: string;
  outstandingBalance: number;
}

export interface FamilyGroupRecord {
  parentId: string;
  familyLabel: string;
  representativeName: string;
  phone: string;
  email: string | null;
  address: string | null;
  isSponsor: boolean;
  portalActive: boolean;
  consolidatedBalance: number;
  children: FamilySiblingChild[];
}

export interface StudentOptionItem {
  id: string;
  fullName: string;
  admissionNumber: string | null;
}

export interface ParentOptionItem {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  portalActive: boolean;
}

export async function getFamilyGroupsWorkspace(tenantSlug: string): Promise<{
  success: boolean;
  data: {
    families: FamilyGroupRecord[];
    students: StudentOptionItem[];
    parents: ParentOptionItem[];
    canManage: boolean;
  };
  error?: string;
}> {
  const empty = { families: [], students: [], parents: [], canManage: false };
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const manageAuth = await authorizeParentsManage(tenantSlug);
  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [parentsRes, linksRes, studentsRes, balanceRes] = await Promise.all([
      pool.query(
        `SELECT id, first_name, last_name, phone, email, address, profile_id
           FROM public.parents
          WHERE tenant_id = $1
          ORDER BY last_name ASC, first_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT sp.parent_id, sp.student_id, sp.relationship, sp.is_primary,
                st.first_name, st.last_name, st.admission_number,
                COALESCE(c.name, '') AS class_name,
                COALESCE(sec.name, '') AS section_name
           FROM public.student_parents sp
           JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = sp.tenant_id
           LEFT JOIN LATERAL (
             SELECT e.section_id
               FROM public.enrollments e
              WHERE e.student_id = st.id AND e.tenant_id = st.tenant_id AND e.status = 'active'
              ORDER BY e.created_at DESC
              LIMIT 1
           ) enr ON true
           LEFT JOIN public.sections sec ON sec.id = enr.section_id AND sec.tenant_id = sp.tenant_id
           LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sp.tenant_id
          WHERE sp.tenant_id = $1
            AND st.is_active = true
          ORDER BY st.first_name ASC, st.last_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, first_name, last_name, admission_number
           FROM public.students
          WHERE tenant_id = $1 AND is_active = true
          ORDER BY first_name ASC, last_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT student_id,
                COALESCE(SUM(GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))), 0)::numeric AS balance
           FROM public.fee_invoices
          WHERE tenant_id = $1
            AND COALESCE(status::text, 'pending') NOT IN ('paid', 'cancelled')
          GROUP BY student_id`,
        [tenantId],
      ).catch(() => ({ rows: [] as Array<{ student_id: string; balance: string }> })),
    ]);

    const balanceByStudent = new Map<string, number>();
    for (const r of balanceRes.rows) {
      balanceByStudent.set(String(r.student_id), Number(r.balance) || 0);
    }

    const linksByParent = new Map<string, { children: FamilySiblingChild[]; isSponsor: boolean }>();
    for (const r of linksRes.rows) {
      const pid = String(r.parent_id);
      const bucket = linksByParent.get(pid) ?? { children: [], isSponsor: false };
      const stId = String(r.student_id);
      const cls = [r.class_name, r.section_name].filter(Boolean).join(' · ') || null;
      bucket.children.push({
        studentId: stId,
        fullName: `${r.first_name} ${r.last_name}`.trim(),
        admissionNumber: r.admission_number ? String(r.admission_number) : null,
        className: cls,
        relationship: String(r.relationship || 'Guardian'),
        outstandingBalance: balanceByStudent.get(stId) ?? 0,
      });
      if (String(r.relationship).toLowerCase() === 'sponsor' || Boolean(r.is_primary)) {
        bucket.isSponsor = true;
      }
      linksByParent.set(pid, bucket);
    }

    const families: FamilyGroupRecord[] = parentsRes.rows
      .map((p) => {
        const pid = String(p.id);
        const linked = linksByParent.get(pid) ?? { children: [], isSponsor: false };
        const fullName = `${p.first_name} ${p.last_name}`.trim();
        const consolidatedBalance = linked.children.reduce((s, ch) => s + ch.outstandingBalance, 0);
        return {
          parentId: pid,
          familyLabel: `${p.last_name || fullName} Family Household`,
          representativeName: fullName,
          phone: String(p.phone || ''),
          email: p.email ? String(p.email) : null,
          address: p.address ? String(p.address) : null,
          isSponsor: linked.isSponsor,
          portalActive: Boolean(p.profile_id),
          consolidatedBalance,
          children: linked.children,
        };
      })
      .sort((a, b) => b.children.length - a.children.length || a.representativeName.localeCompare(b.representativeName));

    const students: StudentOptionItem[] = studentsRes.rows.map((s) => ({
      id: String(s.id),
      fullName: `${s.first_name} ${s.last_name}`.trim(),
      admissionNumber: s.admission_number ? String(s.admission_number) : null,
    }));

    const parents: ParentOptionItem[] = parentsRes.rows.map((p) => ({
      id: String(p.id),
      fullName: `${p.first_name} ${p.last_name}`.trim(),
      phone: String(p.phone || ''),
      email: p.email ? String(p.email) : null,
      portalActive: Boolean(p.profile_id),
    }));

    return {
      success: true,
      data: { families, students, parents, canManage: manageAuth.ok },
    };
  } catch (err) {
    return {
      success: false,
      data: { ...empty, canManage: manageAuth.ok },
      error: err instanceof Error ? err.message : 'Failed to load family groups.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. Relationships & Permissions Matrix
// ─────────────────────────────────────────────────────────────

export interface RelationshipLinkRow {
  linkId: string;
  parentId: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string | null;
  portalActive: boolean;
  studentId: string;
  studentName: string;
  admissionNumber: string | null;
  className: string | null;
  relationship: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
}

export async function getRelationshipsWorkspace(tenantSlug: string): Promise<{
  success: boolean;
  data: {
    links: RelationshipLinkRow[];
    parents: ParentOptionItem[];
    students: StudentOptionItem[];
    canManage: boolean;
  };
  error?: string;
}> {
  const empty = { links: [], parents: [], students: [], canManage: false };
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const manageAuth = await authorizeParentsManage(tenantSlug);
  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [linksRes, parentsRes, studentsRes] = await Promise.all([
      pool.query(
        `SELECT sp.id AS link_id,
                sp.parent_id,
                p.first_name AS parent_first,
                p.last_name AS parent_last,
                p.phone AS parent_phone,
                p.email AS parent_email,
                p.profile_id AS parent_profile_id,
                sp.student_id,
                st.first_name AS student_first,
                st.last_name AS student_last,
                st.admission_number,
                COALESCE(c.name, '') AS class_name,
                COALESCE(sec.name, '') AS section_name,
                sp.relationship,
                COALESCE(sp.is_primary, false) AS is_primary,
                COALESCE(sp.is_emergency_contact, false) AS is_emergency_contact
           FROM public.student_parents sp
           JOIN public.parents p ON p.id = sp.parent_id AND p.tenant_id = sp.tenant_id
           JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = sp.tenant_id
           LEFT JOIN LATERAL (
             SELECT e.section_id
               FROM public.enrollments e
              WHERE e.student_id = st.id AND e.tenant_id = st.tenant_id AND e.status = 'active'
              ORDER BY e.created_at DESC
              LIMIT 1
           ) enr ON true
           LEFT JOIN public.sections sec ON sec.id = enr.section_id AND sec.tenant_id = sp.tenant_id
           LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sp.tenant_id
          WHERE sp.tenant_id = $1
          ORDER BY p.last_name ASC, p.first_name ASC, st.first_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, first_name, last_name, phone, email, profile_id
           FROM public.parents
          WHERE tenant_id = $1
          ORDER BY first_name ASC, last_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, first_name, last_name, admission_number
           FROM public.students
          WHERE tenant_id = $1 AND is_active = true
          ORDER BY first_name ASC, last_name ASC`,
        [tenantId],
      ),
    ]);

    return {
      success: true,
      data: {
        links: linksRes.rows.map((r) => ({
          linkId: String(r.link_id),
          parentId: String(r.parent_id),
          parentName: `${r.parent_first} ${r.parent_last}`.trim(),
          parentPhone: String(r.parent_phone || ''),
          parentEmail: r.parent_email ? String(r.parent_email) : null,
          portalActive: Boolean(r.parent_profile_id),
          studentId: String(r.student_id),
          studentName: `${r.student_first} ${r.student_last}`.trim(),
          admissionNumber: r.admission_number ? String(r.admission_number) : null,
          className: [r.class_name, r.section_name].filter(Boolean).join(' · ') || null,
          relationship: String(r.relationship || 'Guardian'),
          isPrimary: Boolean(r.is_primary),
          isEmergencyContact: Boolean(r.is_emergency_contact),
        })),
        parents: parentsRes.rows.map((p) => ({
          id: String(p.id),
          fullName: `${p.first_name} ${p.last_name}`.trim(),
          phone: String(p.phone || ''),
          email: p.email ? String(p.email) : null,
          portalActive: Boolean(p.profile_id),
        })),
        students: studentsRes.rows.map((s) => ({
          id: String(s.id),
          fullName: `${s.first_name} ${s.last_name}`.trim(),
          admissionNumber: s.admission_number ? String(s.admission_number) : null,
        })),
        canManage: manageAuth.ok,
      },
    };
  } catch (err) {
    return {
      success: false,
      data: { ...empty, canManage: manageAuth.ok },
      error: err instanceof Error ? err.message : 'Failed to load relationships.',
    };
  }
}

export async function upsertStudentParentRelationship(
  tenantSlug: string,
  payload: {
    parentId: string;
    studentId: string;
    relationship: string;
    isPrimary: boolean;
    isEmergencyContact: boolean;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!UUID_RE.test(payload.parentId) || !UUID_RE.test(payload.studentId)) {
    return { success: false, error: 'Valid parent and student selections are required.' };
  }

  const relationship = payload.relationship.trim() || 'Guardian';
  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'parents', id: payload.parentId, label: 'Parent contact' },
      { table: 'students', id: payload.studentId, label: 'Student' },
    ]);

    await pool.query(
      `INSERT INTO public.student_parents (
         tenant_id, student_id, parent_id, relationship, is_primary, is_emergency_contact
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (student_id, parent_id) DO UPDATE SET
         relationship = EXCLUDED.relationship,
         is_primary = EXCLUDED.is_primary,
         is_emergency_contact = EXCLUDED.is_emergency_contact`,
      [
        tenantId,
        payload.studentId,
        payload.parentId,
        relationship,
        Boolean(payload.isPrimary),
        Boolean(payload.isEmergencyContact),
      ],
    );

    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save relationship.',
    };
  }
}

export async function deleteStudentParentRelationship(
  tenantSlug: string,
  linkId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  if (!UUID_RE.test(linkId)) return { success: false, error: 'Invalid relationship link ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `DELETE FROM public.student_parents WHERE id = $1 AND tenant_id = $2 RETURNING id`,
      [linkId, auth.target.tenantId],
    );
    if (res.rows.length === 0) {
      return { success: false, error: 'Relationship link not found.' };
    }
    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to remove relationship link.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Portal Registrations & Approvals
// ─────────────────────────────────────────────────────────────

export interface ParentPortalApprovalRow {
  parentId: string;
  fullName: string;
  phone: string;
  email: string | null;
  profileId: string | null;
  matchingProfileId: string | null;
  isActive: boolean;
  linkedStudentsLabel: string;
  relationshipSummary: string;
  status: 'approved' | 'pending_link' | 'suspended';
  createdAt: string;
}

export async function getParentPortalApprovalsWorkspace(tenantSlug: string): Promise<{
  success: boolean;
  data: { rows: ParentPortalApprovalRow[]; canManage: boolean };
  error?: string;
}> {
  const empty = { rows: [], canManage: false };
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const manageAuth = await authorizeParentsManage(tenantSlug);
  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT
         p.id AS parent_id,
         p.first_name,
         p.last_name,
         p.phone,
         p.email,
         p.profile_id,
         COALESCE(p.is_active, true) AS is_active,
         p.created_at,
         matched.id AS matching_profile_id,
         COALESCE(
           STRING_AGG(DISTINCT (st.first_name || ' ' || st.last_name), ', '),
           ''
         ) AS linked_students,
         COALESCE(
           STRING_AGG(DISTINCT sp.relationship, ' · '),
           'Unlinked'
         ) AS relationships
       FROM public.parents p
       LEFT JOIN public.student_parents sp ON sp.parent_id = p.id AND sp.tenant_id = p.tenant_id
       LEFT JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = p.tenant_id
       LEFT JOIN public.profiles matched
         ON p.profile_id IS NULL
        AND p.email IS NOT NULL
        AND LOWER(matched.email) = LOWER(p.email)
        AND matched.tenant_id = p.tenant_id
      WHERE p.tenant_id = $1
      GROUP BY p.id, matched.id
      ORDER BY (p.profile_id IS NULL) DESC, p.is_active ASC, p.created_at DESC`,
      [tenantId],
    );

    const rows: ParentPortalApprovalRow[] = res.rows.map((r) => {
      const hasProfile = Boolean(r.profile_id);
      const isActive = Boolean(r.is_active);
      const status: 'approved' | 'pending_link' | 'suspended' = !isActive
        ? 'suspended'
        : hasProfile
          ? 'approved'
          : 'pending_link';
      return {
        parentId: String(r.parent_id),
        fullName: `${r.first_name} ${r.last_name}`.trim(),
        phone: String(r.phone || ''),
        email: r.email ? String(r.email) : null,
        profileId: r.profile_id ? String(r.profile_id) : null,
        matchingProfileId: r.matching_profile_id ? String(r.matching_profile_id) : null,
        isActive,
        linkedStudentsLabel: r.linked_students ? String(r.linked_students) : 'No linked student yet',
        relationshipSummary: String(r.relationships || 'Unlinked'),
        status,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      };
    });

    return { success: true, data: { rows, canManage: manageAuth.ok } };
  } catch (err) {
    return {
      success: false,
      data: { ...empty, canManage: manageAuth.ok },
      error: err instanceof Error ? err.message : 'Failed to load portal approvals.',
    };
  }
}

export async function updateParentPortalAccess(
  tenantSlug: string,
  parentId: string,
  mode: 'approve' | 'suspend',
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!UUID_RE.test(parentId)) return { success: false, error: 'Invalid parent ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'parents', id: parentId, label: 'Parent contact' },
    ]);

    if (mode === 'approve') {
      const parentRes = await pool.query(
        `SELECT id, email, profile_id FROM public.parents WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [parentId, tenantId],
      );
      const row = parentRes.rows[0];
      if (!row) return { success: false, error: 'Parent record not found.' };

      let resolvedProfileId: string | null = row.profile_id ? String(row.profile_id) : null;
      if (!resolvedProfileId && row.email) {
        const matchRes = await pool.query(
          `SELECT id FROM public.profiles WHERE tenant_id = $1 AND LOWER(email) = LOWER($2) LIMIT 1`,
          [tenantId, String(row.email)],
        );
        if (matchRes.rows[0]?.id) {
          resolvedProfileId = String(matchRes.rows[0].id);
        }
      }

      await pool.query(
        `UPDATE public.parents
            SET is_active = true,
                profile_id = COALESCE($1, profile_id)
          WHERE id = $2 AND tenant_id = $3`,
        [resolvedProfileId, parentId, tenantId],
      );
    } else {
      await pool.query(
        `UPDATE public.parents SET is_active = false WHERE id = $1 AND tenant_id = $2`,
        [parentId, tenantId],
      );
    }

    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update portal access.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. Emergency Contact Priority Lists
// ─────────────────────────────────────────────────────────────

export interface EmergencyContactItem {
  linkId: string | null;
  parentId: string | null;
  priority: number;
  name: string;
  relationship: string;
  phone: string;
  email: string | null;
  isPrimary: boolean;
  isEmergencyContact: boolean;
}

export interface StudentEmergencyCard {
  studentId: string;
  studentName: string;
  admissionNumber: string | null;
  className: string | null;
  medicalAlert: string | null;
  contacts: EmergencyContactItem[];
}

export async function getEmergencyContactsWorkspace(tenantSlug: string): Promise<{
  success: boolean;
  data: { students: StudentEmergencyCard[]; canManage: boolean };
  error?: string;
}> {
  const empty = { students: [], canManage: false };
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const manageAuth = await authorizeParentsManage(tenantSlug);
  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [studentsRes, linksRes, healthRes] = await Promise.all([
      pool.query(
        `SELECT st.id, st.first_name, st.last_name, st.admission_number,
                st.guardian_name, st.guardian_phone, st.guardian_email,
                COALESCE(c.name, '') AS class_name,
                COALESCE(sec.name, '') AS section_name
           FROM public.students st
           LEFT JOIN LATERAL (
             SELECT e.section_id
               FROM public.enrollments e
              WHERE e.student_id = st.id AND e.tenant_id = st.tenant_id AND e.status = 'active'
              ORDER BY e.created_at DESC
              LIMIT 1
           ) enr ON true
           LEFT JOIN public.sections sec ON sec.id = enr.section_id AND sec.tenant_id = st.tenant_id
           LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = st.tenant_id
          WHERE st.tenant_id = $1 AND st.is_active = true
          ORDER BY c.sort_order NULLS LAST, st.first_name ASC, st.last_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT sp.id AS link_id, sp.student_id, sp.parent_id,
                p.first_name, p.last_name, p.phone, p.email,
                sp.relationship,
                COALESCE(sp.is_primary, false) AS is_primary,
                COALESCE(sp.is_emergency_contact, false) AS is_emergency_contact
           FROM public.student_parents sp
           JOIN public.parents p ON p.id = sp.parent_id AND p.tenant_id = sp.tenant_id
          WHERE sp.tenant_id = $1
          ORDER BY COALESCE(sp.is_emergency_contact, false) DESC, COALESCE(sp.is_primary, false) DESC, sp.created_at ASC`,
        [tenantId],
      ),
      pool
        .query(
          `SELECT student_id,
                  COALESCE(NULLIF(medical_alert_summary, ''), NULLIF(allergies_summary, '')) AS alert_text
             FROM public.student_health_profiles
            WHERE tenant_id = $1
              AND (has_medical_alert = true OR NULLIF(allergies_summary, '') IS NOT NULL)`,
          [tenantId],
        )
        .catch(() => ({ rows: [] as Array<{ student_id: string; alert_text: string | null }> })),
    ]);

    const alertByStudent = new Map<string, string>();
    for (const h of healthRes.rows) {
      if (h.alert_text) alertByStudent.set(String(h.student_id), String(h.alert_text));
    }

    const contactsByStudent = new Map<string, EmergencyContactItem[]>();
    for (const l of linksRes.rows) {
      const sid = String(l.student_id);
      const arr = contactsByStudent.get(sid) ?? [];
      arr.push({
        linkId: String(l.link_id),
        parentId: String(l.parent_id),
        priority: arr.length + 1,
        name: `${l.first_name} ${l.last_name}`.trim(),
        relationship: String(l.relationship || 'Guardian'),
        phone: String(l.phone || ''),
        email: l.email ? String(l.email) : null,
        isPrimary: Boolean(l.is_primary),
        isEmergencyContact: Boolean(l.is_emergency_contact),
      });
      contactsByStudent.set(sid, arr);
    }

    const students: StudentEmergencyCard[] = studentsRes.rows.map((st) => {
      const sid = String(st.id);
      let contacts = contactsByStudent.get(sid) ?? [];
      if (contacts.length === 0 && (st.guardian_name || st.guardian_phone)) {
        contacts = [
          {
            linkId: null,
            parentId: null,
            priority: 1,
            name: String(st.guardian_name || 'Primary Guardian'),
            relationship: 'On-File Guardian',
            phone: String(st.guardian_phone || 'Not recorded'),
            email: st.guardian_email ? String(st.guardian_email) : null,
            isPrimary: true,
            isEmergencyContact: true,
          },
        ];
      }

      return {
        studentId: sid,
        studentName: `${st.first_name} ${st.last_name}`.trim(),
        admissionNumber: st.admission_number ? String(st.admission_number) : null,
        className: [st.class_name, st.section_name].filter(Boolean).join(' · ') || null,
        medicalAlert: alertByStudent.get(sid) ?? null,
        contacts,
      };
    });

    return { success: true, data: { students, canManage: manageAuth.ok } };
  } catch (err) {
    return {
      success: false,
      data: { ...empty, canManage: manageAuth.ok },
      error: err instanceof Error ? err.message : 'Failed to load emergency directory.',
    };
  }
}

export async function toggleEmergencyPriority(
  tenantSlug: string,
  linkId: string,
  isEmergencyContact: boolean,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  if (!UUID_RE.test(linkId)) return { success: false, error: 'Invalid relationship link ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `UPDATE public.student_parents
          SET is_emergency_contact = $1
        WHERE id = $2 AND tenant_id = $3
        RETURNING id`,
      [Boolean(isEmergencyContact), linkId, auth.target.tenantId],
    );
    if (res.rows.length === 0) return { success: false, error: 'Contact link not found.' };
    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update emergency priority.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. Parent Communication Logs & Announcements
// ─────────────────────────────────────────────────────────────

export interface ParentCommunicationRecord {
  id: string;
  title: string;
  body: string;
  channel: string;
  priority: string;
  recipientsLabel: string;
  recipientCount: number;
  status: string;
  sentAt: string;
}

export async function getParentCommunicationsWorkspace(tenantSlug: string): Promise<{
  success: boolean;
  data: {
    logs: ParentCommunicationRecord[];
    parentsWithPortalCount: number;
    totalParentsCount: number;
    canManage: boolean;
  };
  error?: string;
}> {
  const empty = {
    logs: [],
    parentsWithPortalCount: 0,
    totalParentsCount: 0,
    canManage: false,
  };

  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const manageAuth = await authorizeParentsManage(tenantSlug);
  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const countsRes = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE profile_id IS NOT NULL)::int AS portal_ready
         FROM public.parents WHERE tenant_id = $1`,
      [tenantId],
    );
    const totalParentsCount = Number(countsRes.rows[0]?.total) || 0;
    const parentsWithPortalCount = Number(countsRes.rows[0]?.portal_ready) || 0;

    let logs: ParentCommunicationRecord[] = [];
    try {
      const notifRes = await pool.query(
        `SELECT
           n.id,
           n.title,
           n.body,
           n.priority,
           n.audience_type,
           n.status,
           COALESCE(n.sent_at, n.created_at) AS sent_at,
           n.metadata,
           COUNT(DISTINCT nr.id)::int AS recipient_count
         FROM public.notifications n
         LEFT JOIN public.notification_recipients nr ON nr.notification_id = n.id
        WHERE n.tenant_id = $1
          AND (
            n.audience_type = ANY($2::text[])
            OR COALESCE(n.metadata->>'target_group', '') = 'parents'
          )
        GROUP BY n.id
        ORDER BY COALESCE(n.sent_at, n.created_at) DESC
        LIMIT 100`,
        [tenantId, PARENT_AUDIENCE_TYPES],
      );

      logs = notifRes.rows.map((r) => {
        const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<
          string,
          unknown
        >;
        return {
          id: String(r.id),
          title: String(r.title),
          body: String(r.body),
          channel: String(meta.channel || 'In-App Portal'),
          priority: String(r.priority || 'normal'),
          recipientsLabel: String(
            meta.audience_label ||
              (r.audience_type === 'all' ? 'All School Contacts' : 'Registered Parents'),
          ),
          recipientCount: Number(r.recipient_count) || 0,
          status: String(r.status || 'sent'),
          sentAt: r.sent_at instanceof Date ? r.sent_at.toISOString() : String(r.sent_at),
        };
      });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    return {
      success: true,
      data: {
        logs,
        parentsWithPortalCount,
        totalParentsCount,
        canManage: manageAuth.ok,
      },
    };
  } catch (err) {
    return {
      success: false,
      data: { ...empty, canManage: manageAuth.ok },
      error: err instanceof Error ? err.message : 'Failed to load communication logs.',
    };
  }
}

export async function dispatchParentAnnouncement(
  tenantSlug: string,
  payload: {
    title: string;
    body: string;
    channel: 'in_app' | 'email' | 'sms';
    priority: 'low' | 'normal' | 'high' | 'urgent';
    audienceLabel: string;
  },
): Promise<{ success: boolean; recipientCount?: number; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;
  const title = payload.title?.trim() || '';
  const body = payload.body?.trim() || '';
  if (!title || !body) {
    return { success: false, error: 'Announcement title and message body are required.' };
  }

  const channel = ['in_app', 'email', 'sms'].includes(payload.channel)
    ? payload.channel
    : 'in_app';
  const priority = ['low', 'normal', 'high', 'urgent'].includes(payload.priority)
    ? payload.priority
    : 'normal';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const insertNotif = await client.query(
      `INSERT INTO public.notifications (
         tenant_id, title, body, notification_type, priority, audience_type,
         created_by, sent_at, status, metadata
       ) VALUES ($1, $2, $3, 'announcement', $4, 'parents', $5, NOW(), 'sent', $6::jsonb)
       RETURNING id`,
      [
        tenantId,
        title,
        body,
        priority,
        actorId,
        JSON.stringify({
          target_group: 'parents',
          channel: channel === 'in_app' ? 'In-App Portal' : channel.toUpperCase(),
          audience_label: payload.audienceLabel.trim() || 'Registered Parents',
        }),
      ],
    );

    const notificationId = String(insertNotif.rows[0].id);

    const parentsRes = await client.query(
      `SELECT DISTINCT profile_id
         FROM public.parents
        WHERE tenant_id = $1
          AND profile_id IS NOT NULL
          AND COALESCE(is_active, true) = true`,
      [tenantId],
    );

    let recipientCount = 0;
    for (const row of parentsRes.rows) {
      const uid = String(row.profile_id);
      const recRes = await client.query(
        `INSERT INTO public.notification_recipients (notification_id, user_id, status)
         VALUES ($1, $2, 'unread')
         ON CONFLICT (notification_id, user_id) DO NOTHING
         RETURNING id`,
        [notificationId, uid],
      );
      if (recRes.rows[0]?.id) {
        recipientCount++;
        await client.query(
          `INSERT INTO public.notification_deliveries (
             notification_id, recipient_id, channel, status, sent_at
           ) VALUES ($1, $2, $3, 'sent', NOW())`,
          [notificationId, String(recRes.rows[0].id), channel],
        );
      }
    }

    await client.query('COMMIT');
    revalidateParentsPaths(tenantSlug);
    return { success: true, recipientCount };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to dispatch announcement.',
    };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// 7. Parent Detail 360° Extras (used by Server Component)
// ─────────────────────────────────────────────────────────────

export interface Parent360Extras {
  outstandingBalance: number;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    studentName: string;
    totalAmount: number;
    paidAmount: number;
    status: string;
    dueDate: string | null;
  }>;
  payments: Array<{
    id: string;
    description: string;
    amount: number;
    method: string;
    paidAt: string;
  }>;
  communications: Array<{
    id: string;
    date: string;
    channel: string;
    subject: string;
    body: string;
  }>;
  documents: Array<{
    id: string;
    title: string;
    category: string;
    createdAt: string;
    fileSizeBytes: number | null;
  }>;
}

export async function getParent360Extras(
  tenantId: string,
  parentId: string,
  profileId: string | null,
  studentIds: string[],
): Promise<Parent360Extras> {
  const empty: Parent360Extras = {
    outstandingBalance: 0,
    invoices: [],
    payments: [],
    communications: [],
    documents: [],
  };

  const pool = getPgPool();
  if (!pool) return empty;

  try {
    let invoices: Parent360Extras['invoices'] = [];
    let payments: Parent360Extras['payments'] = [];
    let outstandingBalance = 0;

    if (studentIds.length > 0) {
      try {
        const invRes = await pool.query(
          `SELECT fi.id, fi.invoice_number, fi.total_amount, fi.paid_amount, fi.status, fi.due_date,
                  (st.first_name || ' ' || st.last_name) AS student_name
             FROM public.fee_invoices fi
             JOIN public.students st ON st.id = fi.student_id AND st.tenant_id = fi.tenant_id
            WHERE fi.tenant_id = $1 AND fi.student_id = ANY($2::uuid[])
            ORDER BY fi.created_at DESC
            LIMIT 25`,
          [tenantId, studentIds],
        );
        invoices = invRes.rows.map((r) => {
          const total = Number(r.total_amount) || 0;
          const paid = Number(r.paid_amount) || 0;
          if (r.status !== 'paid' && r.status !== 'cancelled') {
            outstandingBalance += Math.max(0, total - paid);
          }
          return {
            id: String(r.id),
            invoiceNumber: String(r.invoice_number || String(r.id).slice(0, 8)),
            studentName: String(r.student_name),
            totalAmount: total,
            paidAmount: paid,
            status: String(r.status || 'pending'),
            dueDate: r.due_date ? String(r.due_date).slice(0, 10) : null,
          };
        });

        const payRes = await pool.query(
          `SELECT fp.id, fp.amount, fp.payment_method, fp.paid_at, fi.invoice_number,
                  (st.first_name || ' ' || st.last_name) AS student_name
             FROM public.fee_payments fp
             JOIN public.fee_invoices fi ON fi.id = fp.invoice_id AND fi.tenant_id = fp.tenant_id
             JOIN public.students st ON st.id = fi.student_id AND st.tenant_id = fi.tenant_id
            WHERE fp.tenant_id = $1 AND fi.student_id = ANY($2::uuid[])
            ORDER BY fp.paid_at DESC
            LIMIT 25`,
          [tenantId, studentIds],
        );
        payments = payRes.rows.map((r) => ({
          id: String(r.id),
          description: `${r.student_name} · Inv ${r.invoice_number || String(r.id).slice(0, 8)}`,
          amount: Number(r.amount) || 0,
          method: String(r.payment_method || 'cash').replace(/_/g, ' '),
          paidAt: r.paid_at instanceof Date ? r.paid_at.toISOString() : String(r.paid_at),
        }));
      } catch {
        // fees tables optional
      }
    }

    let communications: Parent360Extras['communications'] = [];
    try {
      const commRes = await pool.query(
        `SELECT n.id, n.title, n.body, COALESCE(n.sent_at, n.created_at) AS sent_at, n.metadata
           FROM public.notifications n
           LEFT JOIN public.notification_recipients nr
             ON nr.notification_id = n.id AND nr.user_id = $2
          WHERE n.tenant_id = $1
            AND (
              nr.id IS NOT NULL
              OR n.audience_type = ANY($3::text[])
              OR COALESCE(n.metadata->>'target_parent_id', '') = $4
            )
          ORDER BY COALESCE(n.sent_at, n.created_at) DESC
          LIMIT 20`,
        [tenantId, profileId, PARENT_AUDIENCE_TYPES, parentId],
      );
      communications = commRes.rows.map((r) => {
        const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<
          string,
          unknown
        >;
        return {
          id: String(r.id),
          date: r.sent_at instanceof Date ? r.sent_at.toISOString() : String(r.sent_at),
          channel: String(meta.channel || 'Portal'),
          subject: String(r.title),
          body: String(r.body),
        };
      });
    } catch {
      // notifications optional
    }

    let documents: Parent360Extras['documents'] = [];
    try {
      const docsRes = await pool.query(
        `SELECT id, title, category, created_at, file_size_bytes
           FROM public.school_documents
          WHERE tenant_id = $1 AND parent_id = $2
          ORDER BY created_at DESC
          LIMIT 25`,
        [tenantId, parentId],
      );
      documents = docsRes.rows.map((d) => ({
        id: String(d.id),
        title: String(d.title),
        category: String(d.category || 'document'),
        createdAt: d.created_at instanceof Date ? d.created_at.toISOString() : String(d.created_at),
        fileSizeBytes: d.file_size_bytes !== null ? Number(d.file_size_bytes) : null,
      }));
    } catch {
      // school_documents optional
    }

    return { outstandingBalance, invoices, payments, communications, documents };
  } catch {
    return empty;
  }
}

// ─────────────────────────────────────────────────────────────
// 8. Bulk Import & Gate Passes
// ─────────────────────────────────────────────────────────────

export interface BulkParentImportRow {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  occupation?: string;
  address?: string;
}

export async function bulkImportParents(
  tenantSlug: string,
  rows: BulkParentImportRow[],
): Promise<{ success: boolean; insertedCount: number; skippedCount: number; errors: string[] }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) {
    return { success: false, insertedCount: 0, skippedCount: 0, errors: [auth.error || 'Unauthorized'] };
  }

  const tenantId = auth.target.tenantId;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, insertedCount: 0, skippedCount: 0, errors: ['No rows supplied.'] };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, insertedCount: 0, skippedCount: 0, errors: ['Database unavailable.'] };
  }

  let insertedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < Math.min(rows.length, 500); i++) {
    const r = rows[i];
    const firstName = r.firstName?.trim() || '';
    const lastName = r.lastName?.trim() || '';
    const phone = r.phone?.trim() || '';
    const email = r.email?.trim() || null;

    if (!firstName || !lastName || !phone) {
      skippedCount++;
      errors.push(`Row ${i + 1}: firstName, lastName, and phone are required.`);
      continue;
    }

    try {
      const dupRes = await pool.query(
        `SELECT id FROM public.parents
          WHERE tenant_id = $1 AND (phone = $2 OR ($3::text IS NOT NULL AND LOWER(email) = LOWER($3)))
          LIMIT 1`,
        [tenantId, phone, email],
      );
      if (dupRes.rows.length > 0) {
        skippedCount++;
        errors.push(`Row ${i + 1} (${firstName} ${lastName}): duplicate phone or email.`);
        continue;
      }

      await pool.query(
        `INSERT INTO public.parents (tenant_id, first_name, last_name, phone, email, occupation, address)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          tenantId,
          firstName,
          lastName,
          phone,
          email,
          r.occupation?.trim() || null,
          r.address?.trim() || null,
        ],
      );
      insertedCount++;
    } catch (err) {
      skippedCount++;
      errors.push(
        `Row ${i + 1}: ${err instanceof Error ? err.message : 'Failed to insert row.'}`,
      );
    }
  }

  revalidateParentsPaths(tenantSlug);
  return { success: insertedCount > 0 || errors.length === 0, insertedCount, skippedCount, errors };
}

export async function bulkLinkParentsByIdentifiers(
  tenantSlug: string,
  rows: Array<{ parentPhoneOrEmail: string; studentAdmissionNo: string; relationship?: string }>,
): Promise<{ success: boolean; linkedCount: number; skippedCount: number; errors: string[] }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) {
    return { success: false, linkedCount: 0, skippedCount: 0, errors: [auth.error || 'Unauthorized'] };
  }

  const tenantId = auth.target.tenantId;
  const pool = getPgPool();
  if (!pool) {
    return { success: false, linkedCount: 0, skippedCount: 0, errors: ['Database unavailable.'] };
  }

  let linkedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < Math.min(rows.length, 500); i++) {
    const r = rows[i];
    const contactKey = r.parentPhoneOrEmail?.trim() || '';
    const adm = r.studentAdmissionNo?.trim() || '';
    const relationship = r.relationship?.trim() || 'Guardian';

    if (!contactKey || !adm) {
      skippedCount++;
      errors.push(`Row ${i + 1}: missing parent contact or student admission number.`);
      continue;
    }

    try {
      const [parentRes, studentRes] = await Promise.all([
        pool.query(
          `SELECT id FROM public.parents
            WHERE tenant_id = $1 AND (phone = $2 OR LOWER(email) = LOWER($2))
            LIMIT 1`,
          [tenantId, contactKey],
        ),
        pool.query(
          `SELECT id FROM public.students
            WHERE tenant_id = $1 AND LOWER(admission_number) = LOWER($2)
            LIMIT 1`,
          [tenantId, adm],
        ),
      ]);

      const parentId = parentRes.rows[0]?.id;
      const studentId = studentRes.rows[0]?.id;
      if (!parentId || !studentId) {
        skippedCount++;
        errors.push(`Row ${i + 1}: parent (${contactKey}) or student (${adm}) not found.`);
        continue;
      }

      await pool.query(
        `INSERT INTO public.student_parents (tenant_id, student_id, parent_id, relationship, is_primary)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (student_id, parent_id) DO UPDATE SET relationship = EXCLUDED.relationship`,
        [tenantId, studentId, parentId, relationship],
      );
      linkedCount++;
    } catch (err) {
      skippedCount++;
      errors.push(`Row ${i + 1}: ${err instanceof Error ? err.message : 'Link error.'}`);
    }
  }

  revalidateParentsPaths(tenantSlug);
  return { success: linkedCount > 0 || errors.length === 0, linkedCount, skippedCount, errors };
}

export interface ParentGatePassRecord {
  parentId: string;
  parentName: string;
  phone: string;
  passCode: string;
  childrenNames: string[];
}

export async function getGatePassRoster(tenantSlug: string): Promise<{
  success: boolean;
  data: ParentGatePassRecord[];
  schoolName: string;
  error?: string;
}> {
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], schoolName: '', error: auth.error };

  const tenantId = auth.target.tenantId;
  const pool = getPgPool();
  if (!pool) return { success: false, data: [], schoolName: '', error: 'Database unavailable.' };

  try {
    const [tenantRes, rowsRes] = await Promise.all([
      pool.query(`SELECT name FROM public.tenants WHERE id = $1 LIMIT 1`, [tenantId]),
      pool.query(
        `SELECT p.id, p.first_name, p.last_name, p.phone,
                ARRAY_AGG(DISTINCT (st.first_name || ' ' || st.last_name))
                  FILTER (WHERE st.id IS NOT NULL) AS children
           FROM public.parents p
           LEFT JOIN public.student_parents sp ON sp.parent_id = p.id AND sp.tenant_id = p.tenant_id
           LEFT JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = p.tenant_id
          WHERE p.tenant_id = $1 AND COALESCE(p.is_active, true) = true
          GROUP BY p.id
          ORDER BY p.last_name ASC, p.first_name ASC
          LIMIT 200`,
        [tenantId],
      ),
    ]);

    return {
      success: true,
      schoolName: String(tenantRes.rows[0]?.name || 'School'),
      data: rowsRes.rows.map((r) => ({
        parentId: String(r.id),
        parentName: `${r.first_name} ${r.last_name}`.trim(),
        phone: String(r.phone || ''),
        passCode: `GP-${String(r.id).slice(0, 8).toUpperCase()}`,
        childrenNames: Array.isArray(r.children) ? r.children.map(String) : [],
      })),
    };
  } catch (err) {
    return {
      success: false,
      data: [],
      schoolName: '',
      error: err instanceof Error ? err.message : 'Failed to load gate pass roster.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 9. Parent Portal Workspace (shared by /[tenant]/parent & /[tenant]/admin/parents/portal)
// ─────────────────────────────────────────────────────────────

export interface PortalAttendanceLogItem {
  id: string;
  date: string;
  status: string;
  remarks: string | null;
}

export interface PortalAttendanceBreakdown {
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
}

export interface PortalPaymentReceiptItem {
  id: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
}

export interface PortalUpdateRequestItem {
  id: string;
  studentId: string;
  studentName: string;
  field: string;
  proposedValue: string;
  status: string;
  notes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PortalChildData {
  id: string;
  name: string;
  className: string;
  stream: string;
  house: string;
  dob: string;
  admissionNo: string;
  gpa: string;
  attendancePercent: string;
  attendanceBreakdown: PortalAttendanceBreakdown;
  attendanceLogs: PortalAttendanceLogItem[];
  feeStatus: string;
  outstandingBalance: number;
  clinicAlerts: string;
  homeroomTeacher: string;
  relationship: string;
  portalRole: ParentPortalRole;
  recentGrades: Array<{ subject: string; score: number; grade: string }>;
  todayClasses: Array<{ time: string; subject: string; teacher: string; room: string }>;
  invoices: Array<{ id: string; invoiceNumber: string; totalAmount: number; paidAmount: number; status: string }>;
  payments: PortalPaymentReceiptItem[];
}

export interface ParentPortalWorkspaceData {
  viewerRole: 'parent' | 'admin_preview';
  parentRecord: {
    id: string;
    fullName: string;
    phone: string;
    email: string;
    address: string;
    relationshipRole: string;
    portalRole: ParentPortalRole;
  } | null;
  availableHouseholds: Array<{ id: string; fullName: string; childCount: number }>;
  children: PortalChildData[];
  announcements: Array<{ id: string; title: string; body: string; sentAt: string }>;
  updateRequests: PortalUpdateRequestItem[];
}

export async function getParentPortalWorkspace(
  tenantSlug: string,
  adminPreviewParentId?: string,
): Promise<{ success: boolean; data: ParentPortalWorkspaceData; error?: string }> {
  const empty: ParentPortalWorkspaceData = {
    viewerRole: 'parent',
    parentRecord: null,
    availableHouseholds: [],
    children: [],
    announcements: [],
    updateRequests: [],
  };

  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  if (!cleanSlug) return { success: false, data: empty, error: 'School not found.' };

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { success: false, data: empty, error: 'Please sign in to access the Parent Portal.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const tenantRes = await pool.query(
      `SELECT id FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1`,
      [cleanSlug],
    );
    const tenantId = tenantRes.rows[0]?.id ? String(tenantRes.rows[0].id) : '';
    if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

    // Check if logged-in user is directly a parent in this school first
    const ownParentRes = await pool.query(
      `SELECT id, profile_id, first_name, last_name, phone, email, address
         FROM public.parents
        WHERE tenant_id = $1 AND profile_id = $2 AND COALESCE(is_active, true) = true
        LIMIT 1`,
      [tenantId, user.id],
    );

    const adminAuth = await authorizeParentsRead(tenantSlug);
    const isAdmin = adminAuth.ok;

    let activeParent = ownParentRes.rows[0] || null;
    let viewerRole: 'parent' | 'admin_preview' = 'parent';
    let availableHouseholds: Array<{ id: string; fullName: string; childCount: number }> = [];

    if (isAdmin && (!activeParent || adminPreviewParentId)) {
      viewerRole = 'admin_preview';
      const householdsRes = await pool.query(
        `SELECT p.id, p.first_name, p.last_name,
                COUNT(DISTINCT sp.student_id)::int AS child_count
           FROM public.parents p
           JOIN public.student_parents sp ON sp.parent_id = p.id AND sp.tenant_id = p.tenant_id
           JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = p.tenant_id
          WHERE p.tenant_id = $1 AND st.is_active = true
          GROUP BY p.id
          ORDER BY child_count DESC, p.last_name ASC
          LIMIT 50`,
        [tenantId],
      );
      availableHouseholds = householdsRes.rows.map((h) => ({
        id: String(h.id),
        fullName: `${h.first_name} ${h.last_name}`.trim(),
        childCount: Number(h.child_count) || 0,
      }));

      const targetParentId =
        adminPreviewParentId && UUID_RE.test(adminPreviewParentId)
          ? adminPreviewParentId
          : availableHouseholds[0]?.id || null;

      if (targetParentId) {
        const previewRes = await pool.query(
          `SELECT id, profile_id, first_name, last_name, phone, email, address
             FROM public.parents
            WHERE tenant_id = $1 AND id = $2
            LIMIT 1`,
          [tenantId, targetParentId],
        );
        activeParent = previewRes.rows[0] || activeParent;
      }
    }

    if (!activeParent) {
      return {
        success: true,
        data: { ...empty, viewerRole, availableHouseholds },
      };
    }

    const activeParentId = String(activeParent.id);

    const childrenRes = await pool.query(
      `SELECT
         st.id,
         st.first_name,
         st.last_name,
         st.admission_number,
         st.date_of_birth,
         sp.relationship,
         COALESCE(sp.is_primary, false) AS is_primary,
         COALESCE(sp.is_emergency_contact, false) AS is_emergency_contact,
         COALESCE(c.name, 'Unassigned Class') AS class_name,
         COALESCE(sec.name, '') AS section_name,
         sec.id AS section_id,
         COALESCE(NULLIF(TRIM(ht.first_name || ' ' || ht.last_name), ''), 'Homeroom Unassigned') AS homeroom_teacher,
         COALESCE(sh.name, 'Unassigned') AS house_name
       FROM public.student_parents sp
       JOIN public.students st ON st.id = sp.student_id AND st.tenant_id = sp.tenant_id
       LEFT JOIN LATERAL (
         SELECT e.section_id
           FROM public.enrollments e
          WHERE e.student_id = st.id AND e.tenant_id = st.tenant_id AND e.status = 'active'
          ORDER BY e.created_at DESC
          LIMIT 1
       ) enr ON true
       LEFT JOIN public.sections sec ON sec.id = enr.section_id AND sec.tenant_id = st.tenant_id
       LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = st.tenant_id
       LEFT JOIN public.teachers ht ON ht.id = sec.class_teacher_id AND ht.tenant_id = st.tenant_id
       LEFT JOIN LATERAL (
         SELECT sra.house_id
           FROM public.student_resource_allocations sra
          WHERE sra.student_id = st.id AND sra.tenant_id = st.tenant_id
          ORDER BY sra.updated_at DESC
          LIMIT 1
       ) alloc ON true
       LEFT JOIN public.school_houses sh ON sh.id = alloc.house_id AND sh.tenant_id = st.tenant_id
      WHERE sp.tenant_id = $1
        AND sp.parent_id = $2
        AND st.is_active = true
      ORDER BY sp.is_primary DESC, st.first_name ASC`,
      [tenantId, activeParentId],
    );

    const children: PortalChildData[] = [];
    for (const ch of childrenRes.rows) {
      const sid = String(ch.id);
      const portalRole = deriveParentPortalRole({
        relationship: String(ch.relationship || 'Guardian'),
        isPrimary: Boolean(ch.is_primary),
        isEmergencyContact: Boolean(ch.is_emergency_contact),
      });

      const [attRes, attLogsRes, gradesRes, invRes, payRes, healthRes, ttRes] = await Promise.all([
        pool
          .query(
            `SELECT
               COUNT(*)::int AS total_days,
               COUNT(*) FILTER (WHERE status = 'present')::int AS present_count,
               COUNT(*) FILTER (WHERE status = 'absent')::int AS absent_count,
               COUNT(*) FILTER (WHERE status = 'late')::int AS late_count,
               COUNT(*) FILTER (WHERE status = 'excused')::int AS excused_count,
               COUNT(*) FILTER (WHERE status IN ('present', 'late', 'excused'))::int AS present_days
             FROM public.attendance
            WHERE tenant_id = $1 AND student_id = $2`,
            [tenantId, sid],
          )
          .catch(() => ({
            rows: [
              {
                total_days: 0,
                present_count: 0,
                absent_count: 0,
                late_count: 0,
                excused_count: 0,
                present_days: 0,
              },
            ],
          })),
        pool
          .query(
            `SELECT id, date::text AS att_date, status::text AS status, remarks
               FROM public.attendance
              WHERE tenant_id = $1 AND student_id = $2
              ORDER BY date DESC
              LIMIT 20`,
            [tenantId, sid],
          )
          .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
        pool
          .query(
            `SELECT s.name AS subject_name,
                    COALESCE(g.score, 0)::numeric AS score,
                    COALESCE(g.grade_letter, '-') AS grade_letter
               FROM public.grades g
               JOIN public.subjects s ON s.id = g.subject_id AND s.tenant_id = g.tenant_id
              WHERE g.tenant_id = $1 AND g.student_id = $2
              ORDER BY g.updated_at DESC
              LIMIT 8`,
            [tenantId, sid],
          )
          .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
        pool
          .query(
            `SELECT id, invoice_number, total_amount, paid_amount, status
               FROM public.fee_invoices
              WHERE tenant_id = $1 AND student_id = $2
              ORDER BY created_at DESC
              LIMIT 10`,
            [tenantId, sid],
          )
          .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
        pool
          .query(
            `SELECT fp.id, fp.amount, fp.payment_method, fp.reference, fp.paid_at, fi.invoice_number
               FROM public.fee_payments fp
               JOIN public.fee_invoices fi ON fi.id = fp.invoice_id AND fi.tenant_id = fp.tenant_id
              WHERE fp.tenant_id = $1 AND fi.student_id = $2
              ORDER BY fp.paid_at DESC
              LIMIT 15`,
            [tenantId, sid],
          )
          .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
        pool
          .query(
            `SELECT allergies_summary, medical_alert_summary, has_medical_alert
               FROM public.student_health_profiles
              WHERE tenant_id = $1 AND student_id = $2
              LIMIT 1`,
            [tenantId, sid],
          )
          .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
        ch.section_id
          ? pool
              .query(
                `SELECT te.slot_key, te.subject_name, te.teacher_name, te.room_name
                   FROM public.timetable_entries te
                   JOIN public.timetables tt ON tt.id = te.timetable_id AND tt.tenant_id = te.tenant_id
                  WHERE te.tenant_id = $1
                    AND te.class_section_id = $2
                    AND tt.status = 'published'
                    AND te.day_of_week = EXTRACT(DOW FROM CURRENT_DATE)::int
                  ORDER BY te.slot_key ASC
                  LIMIT 8`,
                [tenantId, String(ch.section_id)],
              )
              .catch(() => ({ rows: [] as Array<Record<string, unknown>> }))
          : Promise.resolve({ rows: [] as Array<Record<string, unknown>> }),
      ]);

      const totDays = Number(attRes.rows[0]?.total_days) || 0;
      const presDays = Number(attRes.rows[0]?.present_days) || 0;
      const attendancePercent =
        totDays > 0 ? `${((presDays / totDays) * 100).toFixed(1)}%` : 'No logs yet';

      const attendanceBreakdown: PortalAttendanceBreakdown = {
        present: Number(attRes.rows[0]?.present_count) || 0,
        absent: Number(attRes.rows[0]?.absent_count) || 0,
        late: Number(attRes.rows[0]?.late_count) || 0,
        excused: Number(attRes.rows[0]?.excused_count) || 0,
        total: totDays,
      };

      const attendanceLogs: PortalAttendanceLogItem[] = attLogsRes.rows.map((a) => ({
        id: String(a.id),
        date: String(a.att_date || '').slice(0, 10),
        status: String(a.status || 'present'),
        remarks: a.remarks ? String(a.remarks) : null,
      }));

      const recentGrades = gradesRes.rows.map((g) => ({
        subject: String(g.subject_name),
        score: Number(g.score) || 0,
        grade: String(g.grade_letter || '-'),
      }));
      const avgScore =
        recentGrades.length > 0
          ? (
              recentGrades.reduce((s, r) => s + r.score, 0) / recentGrades.length
            ).toFixed(1)
          : null;

      const invoices = invRes.rows.map((inv) => ({
        id: String(inv.id),
        invoiceNumber: String(inv.invoice_number || String(inv.id).slice(0, 8)),
        totalAmount: Number(inv.total_amount) || 0,
        paidAmount: Number(inv.paid_amount) || 0,
        status: String(inv.status || 'pending'),
      }));
      const outstandingBalance = invoices
        .filter((i) => i.status !== 'paid' && i.status !== 'cancelled')
        .reduce((s, i) => s + Math.max(0, i.totalAmount - i.paidAmount), 0);

      const payments: PortalPaymentReceiptItem[] = payRes.rows.map((p) => ({
        id: String(p.id),
        invoiceNumber: String(p.invoice_number || 'INV'),
        amount: Number(p.amount) || 0,
        method: String(p.payment_method || 'cash').replace(/_/g, ' '),
        reference: p.reference ? String(p.reference) : null,
        paidAt: p.paid_at instanceof Date ? p.paid_at.toISOString() : String(p.paid_at),
      }));

      const hRow = healthRes.rows[0];
      const clinicAlerts = hRow
        ? String(
            hRow.medical_alert_summary ||
              hRow.allergies_summary ||
              (hRow.has_medical_alert ? 'Active clinic alert logged' : 'No active medical alerts'),
          )
        : 'No active medical conditions logged';

      const todayClasses = ttRes.rows.map((t) => ({
        time: String(t.slot_key || 'Period'),
        subject: String(t.subject_name || 'Subject'),
        teacher: String(t.teacher_name || ch.homeroom_teacher),
        room: String(t.room_name || 'Main Block'),
      }));

      // Enforce server-side scope redaction for signed-in parent sessions
      const enforce = viewerRole === 'parent';
      const hideAcademics = enforce && (portalRole === 'sponsor' || portalRole === 'emergency_contact');
      const hideAttendance = enforce && (portalRole === 'sponsor' || portalRole === 'emergency_contact');
      const hideTimetable = enforce && (portalRole === 'sponsor' || portalRole === 'emergency_contact');
      const hideFees = enforce && (portalRole === 'emergency_contact' || portalRole === 'authorized_guardian');
      const hideHealth = enforce && (portalRole === 'sponsor' || portalRole === 'authorized_guardian');

      children.push({
        id: sid,
        name: `${ch.first_name} ${ch.last_name}`.trim(),
        className: String(ch.class_name),
        stream: ch.section_name ? `${ch.class_name} · ${ch.section_name}` : String(ch.class_name),
        house: String(ch.house_name || 'Unassigned'),
        dob: ch.date_of_birth ? String(ch.date_of_birth).slice(0, 10) : 'Not recorded',
        admissionNo: ch.admission_number ? String(ch.admission_number) : 'Pending ID',
        gpa: hideAcademics ? 'Restricted' : avgScore ? `${avgScore}% avg` : 'Pending scores',
        attendancePercent: hideAttendance ? 'Restricted' : attendancePercent,
        attendanceBreakdown: hideAttendance
          ? { present: 0, absent: 0, late: 0, excused: 0, total: 0 }
          : attendanceBreakdown,
        attendanceLogs: hideAttendance ? [] : attendanceLogs,
        feeStatus: hideFees
          ? 'Restricted'
          : invoices.length === 0
            ? 'No Invoices'
            : outstandingBalance > 0
              ? 'Outstanding Balance'
              : 'Fully Cleared',
        outstandingBalance: hideFees ? 0 : outstandingBalance,
        clinicAlerts: hideHealth ? 'Restricted' : clinicAlerts,
        homeroomTeacher: String(ch.homeroom_teacher),
        relationship: String(ch.relationship || 'Guardian'),
        portalRole,
        recentGrades: hideAcademics ? [] : recentGrades,
        todayClasses: hideTimetable ? [] : todayClasses,
        invoices: hideFees ? [] : invoices,
        payments: hideFees ? [] : payments,
      });
    }

    const activeProfileId = activeParent.profile_id ? String(activeParent.profile_id) : null;
    let announcements: Array<{ id: string; title: string; body: string; sentAt: string }> = [];
    try {
      const annRes = await pool.query(
        `SELECT DISTINCT n.id, n.title, n.body, COALESCE(n.sent_at, n.created_at) AS sent_at
           FROM public.notifications n
           LEFT JOIN public.notification_recipients nr
             ON nr.notification_id = n.id AND $3::uuid IS NOT NULL AND nr.user_id = $3::uuid
          WHERE n.tenant_id = $1
            AND (
              nr.id IS NOT NULL
              OR n.audience_type = ANY($2::text[])
              OR COALESCE(n.metadata->>'target_group', '') = 'parents'
              OR COALESCE(n.metadata->>'target_parent_id', '') = $4
            )
          ORDER BY COALESCE(n.sent_at, n.created_at) DESC
          LIMIT 12`,
        [tenantId, PARENT_AUDIENCE_TYPES, activeProfileId, activeParentId],
      );
      announcements = annRes.rows.map((a) => ({
        id: String(a.id),
        title: String(a.title),
        body: String(a.body),
        sentAt: a.sent_at instanceof Date ? a.sent_at.toISOString() : String(a.sent_at),
      }));
    } catch {
      // optional
    }

    let updateRequests: PortalUpdateRequestItem[] = [];
    const childIds = children.map((c) => c.id);
    if (childIds.length > 0) {
      try {
        const reqRes = await pool.query(
          `SELECT id, status, notes, created_at, resolved_at, metadata
             FROM public.approval_requests
            WHERE tenant_id = $1
              AND COALESCE(metadata->>'source', '') = 'parent_portal'
              AND COALESCE(metadata->>'student_id', '') = ANY($2::text[])
            ORDER BY created_at DESC
            LIMIT 25`,
          [tenantId, childIds],
        );
        const childNameMap = new Map(children.map((c) => [c.id, c.name]));
        updateRequests = reqRes.rows.map((r) => {
          const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>;
          const sid = String(meta.student_id || '');
          return {
            id: String(r.id),
            studentId: sid,
            studentName: childNameMap.get(sid) || 'Student',
            field: String(meta.field || 'Record Update'),
            proposedValue: String(meta.proposed_value || ''),
            status: String(r.status || 'pending'),
            notes: r.notes ? String(r.notes) : null,
            createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
            resolvedAt: r.resolved_at
              ? r.resolved_at instanceof Date
                ? r.resolved_at.toISOString()
                : String(r.resolved_at)
              : null,
          };
        });
      } catch {
        // approval_requests optional
      }
    }

    return {
      success: true,
      data: {
        viewerRole,
        parentRecord: {
          id: activeParentId,
          fullName: `${activeParent.first_name} ${activeParent.last_name}`.trim(),
          phone: String(activeParent.phone || ''),
          email: String(activeParent.email || ''),
          address: String(activeParent.address || ''),
          relationshipRole: children[0]?.relationship || 'Guardian',
          portalRole: children[0]?.portalRole || 'parent_guardian',
        },
        availableHouseholds,
        children,
        announcements,
        updateRequests,
      },
    };
  } catch (err) {
    return {
      success: false,
      data: empty,
      error: err instanceof Error ? err.message : 'Failed to load parent portal workspace.',
    };
  }
}

export async function updateParentContactPreferences(
  tenantSlug: string,
  payload: { parentId: string; phone: string; email?: string | null; address?: string | null },
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  if (!cleanSlug || !UUID_RE.test(payload.parentId)) {
    return { success: false, error: 'Invalid parent identifier.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Authentication required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const adminAuth = await authorizeParentsManage(tenantSlug);
    const tenantRes = await pool.query(
      `SELECT id FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1`,
      [cleanSlug],
    );
    const tenantId = tenantRes.rows[0]?.id ? String(tenantRes.rows[0].id) : '';
    if (!tenantId) return { success: false, error: 'School not found.' };

    if (!adminAuth.ok) {
      const ownRes = await pool.query(
        `SELECT id FROM public.parents WHERE id = $1 AND tenant_id = $2 AND profile_id = $3 LIMIT 1`,
        [payload.parentId, tenantId, user.id],
      );
      if (ownRes.rows.length === 0) {
        return { success: false, error: 'Not authorized to update this parent profile.' };
      }
    }

    const phone = payload.phone.trim();
    if (!phone) return { success: false, error: 'Mobile number cannot be empty.' };

    await pool.query(
      `UPDATE public.parents
          SET phone = $1, email = $2, address = $3
        WHERE id = $4 AND tenant_id = $5`,
      [phone, payload.email?.trim() || null, payload.address?.trim() || null, payload.parentId, tenantId],
    );

    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update contact preferences.',
    };
  }
}

export async function submitParentRecordUpdateRequest(
  tenantSlug: string,
  payload: { studentId: string; field: string; proposedValue: string },
): Promise<{ success: boolean; error?: string }> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  if (!cleanSlug || !UUID_RE.test(payload.studentId)) {
    return { success: false, error: 'Invalid student selection.' };
  }
  const field = payload.field.trim();
  const proposedValue = payload.proposedValue.trim();
  if (!field || !proposedValue) {
    return { success: false, error: 'Please select a field and enter the proposed value.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Authentication required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const tenantRes = await pool.query(
      `SELECT id FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1`,
      [cleanSlug],
    );
    const tenantId = tenantRes.rows[0]?.id ? String(tenantRes.rows[0].id) : '';
    if (!tenantId) return { success: false, error: 'School not found.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'students', id: payload.studentId, label: 'Student' },
    ]);

    const adminAuth = await authorizeParentsRead(tenantSlug);
    if (!adminAuth.ok) {
      const linkCheck = await pool.query(
        `SELECT 1
           FROM public.student_parents sp
           JOIN public.parents pa ON pa.id = sp.parent_id AND pa.tenant_id = sp.tenant_id
          WHERE sp.tenant_id = $1 AND sp.student_id = $2 AND pa.profile_id = $3
          LIMIT 1`,
        [tenantId, payload.studentId, user.id],
      );
      if (linkCheck.rows.length === 0) {
        return { success: false, error: 'You are not linked to this student.' };
      }
    }

    const stuRes = await pool.query(
      `SELECT first_name, last_name FROM public.students WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [payload.studentId, tenantId],
    );
    const stuName = stuRes.rows[0]
      ? `${stuRes.rows[0].first_name} ${stuRes.rows[0].last_name}`.trim()
      : 'Student';

    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, description, type, priority, status, requester_id,
         requester_name, current_stage, metadata
       ) VALUES ($1, $2, $3, 'custom', 'medium', 'pending', $4, $5, 'Registrar Review', $6::jsonb)`,
      [
        tenantId,
        `Record Update Request: ${stuName} (${field})`,
        `Proposed ${field}: ${proposedValue}`,
        user.id,
        user.email || 'Parent Portal User',
        JSON.stringify({
          source: 'parent_portal',
          student_id: payload.studentId,
          field,
          proposed_value: proposedValue,
        }),
      ],
    );

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to lodge update request.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 10. Parent 360 Management & Registrar Update Request Queue
// ─────────────────────────────────────────────────────────────

export async function updateParentProfile(
  tenantSlug: string,
  payload: {
    parentId: string;
    firstName: string;
    lastName: string;
    phone: string;
    email?: string | null;
    occupation?: string | null;
    address?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!UUID_RE.test(payload.parentId)) {
    return { success: false, error: 'Invalid parent identifier.' };
  }

  const firstName = payload.firstName.trim();
  const lastName = payload.lastName.trim();
  const phone = payload.phone.trim();
  const email = payload.email?.trim() || null;
  if (!firstName || !lastName || !phone) {
    return { success: false, error: 'First name, last name, and phone number are required.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'parents', id: payload.parentId, label: 'Parent contact' },
    ]);

    const dupRes = await pool.query(
      `SELECT id FROM public.parents
        WHERE tenant_id = $1
          AND id <> $2
          AND (phone = $3 OR ($4::text IS NOT NULL AND LOWER(email) = LOWER($4)))
        LIMIT 1`,
      [tenantId, payload.parentId, phone, email],
    );
    if (dupRes.rows.length > 0) {
      return {
        success: false,
        error: 'Another parent record already uses this phone number or email address.',
      };
    }

    await pool.query(
      `UPDATE public.parents
          SET first_name = $1,
              last_name = $2,
              phone = $3,
              email = $4,
              occupation = $5,
              address = $6
        WHERE id = $7 AND tenant_id = $8`,
      [
        firstName,
        lastName,
        phone,
        email,
        payload.occupation?.trim() || null,
        payload.address?.trim() || null,
        payload.parentId,
        tenantId,
      ],
    );

    revalidateParentsPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/parents/${payload.parentId}`);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update parent profile.',
    };
  }
}

export async function sendDirectParentMessage(
  tenantSlug: string,
  payload: {
    parentId: string;
    title: string;
    body: string;
    channel: 'in_app' | 'email' | 'sms';
    priority: 'low' | 'normal' | 'high' | 'urgent';
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;
  if (!UUID_RE.test(payload.parentId)) {
    return { success: false, error: 'Invalid parent identifier.' };
  }

  const title = payload.title?.trim() || '';
  const body = payload.body?.trim() || '';
  if (!title || !body) {
    return { success: false, error: 'Subject and message content are required.' };
  }

  const channel = ['in_app', 'email', 'sms'].includes(payload.channel)
    ? payload.channel
    : 'in_app';
  const priority = ['low', 'normal', 'high', 'urgent'].includes(payload.priority)
    ? payload.priority
    : 'normal';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const pRes = await client.query(
      `SELECT id, first_name, last_name, profile_id
         FROM public.parents
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [payload.parentId, tenantId],
    );
    const parentRow = pRes.rows[0];
    if (!parentRow) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Parent record not found.' };
    }

    const parentName = `${parentRow.first_name} ${parentRow.last_name}`.trim();
    const insertNotif = await client.query(
      `INSERT INTO public.notifications (
         tenant_id, title, body, notification_type, priority, audience_type,
         created_by, sent_at, status, metadata
       ) VALUES ($1, $2, $3, 'direct_message', $4, 'custom', $5, NOW(), 'sent', $6::jsonb)
       RETURNING id`,
      [
        tenantId,
        title,
        body,
        priority,
        actorId,
        JSON.stringify({
          target_parent_id: payload.parentId,
          channel: channel === 'in_app' ? 'In-App Portal' : channel.toUpperCase(),
          audience_label: `Direct: ${parentName}`,
        }),
      ],
    );
    const notificationId = String(insertNotif.rows[0].id);

    if (parentRow.profile_id) {
      const recRes = await client.query(
        `INSERT INTO public.notification_recipients (notification_id, user_id, status)
         VALUES ($1, $2, 'unread')
         ON CONFLICT (notification_id, user_id) DO NOTHING
         RETURNING id`,
        [notificationId, String(parentRow.profile_id)],
      );
      if (recRes.rows[0]?.id) {
        await client.query(
          `INSERT INTO public.notification_deliveries (
             notification_id, recipient_id, channel, status, sent_at
           ) VALUES ($1, $2, $3, 'sent', NOW())`,
          [notificationId, String(recRes.rows[0].id), channel],
        );
      }
    }

    await client.query('COMMIT');
    revalidateParentsPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/parents/${payload.parentId}`);
    return { success: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to send direct message.',
    };
  } finally {
    client.release();
  }
}

export interface AdminParentUpdateRequestRow {
  id: string;
  title: string;
  studentId: string;
  studentName: string;
  requesterName: string;
  field: string;
  proposedValue: string;
  status: string;
  notes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export async function getParentRecordUpdateRequests(tenantSlug: string): Promise<{
  success: boolean;
  data: AdminParentUpdateRequestRow[];
  error?: string;
}> {
  const auth = await authorizeParentsRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  const pool = getPgPool();
  if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT ar.id, ar.title, ar.requester_name, ar.status, ar.notes, ar.created_at, ar.resolved_at,
              ar.metadata,
              COALESCE(NULLIF(TRIM(st.first_name || ' ' || st.last_name), ''), 'Student') AS student_name
         FROM public.approval_requests ar
         LEFT JOIN public.students st
           ON st.tenant_id = ar.tenant_id
          AND st.id::text = COALESCE(ar.metadata->>'student_id', '')
        WHERE ar.tenant_id = $1
          AND COALESCE(ar.metadata->>'source', '') = 'parent_portal'
        ORDER BY (ar.status = 'pending') DESC, ar.created_at DESC
        LIMIT 100`,
      [tenantId],
    );

    return {
      success: true,
      data: res.rows.map((r) => {
        const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>;
        return {
          id: String(r.id),
          title: String(r.title || 'Record Update Request'),
          studentId: String(meta.student_id || ''),
          studentName: String(r.student_name || 'Student'),
          requesterName: String(r.requester_name || 'Parent Portal User'),
          field: String(meta.field || 'Record Field'),
          proposedValue: String(meta.proposed_value || ''),
          status: String(r.status || 'pending'),
          notes: r.notes ? String(r.notes) : null,
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          resolvedAt: r.resolved_at
            ? r.resolved_at instanceof Date
              ? r.resolved_at.toISOString()
              : String(r.resolved_at)
            : null,
        };
      }),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: true, data: [] };
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load record update requests.',
    };
  }
}

export async function resolveParentRecordUpdateRequest(
  tenantSlug: string,
  requestId: string,
  decision: 'approved' | 'rejected',
  notes?: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeParentsManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!UUID_RE.test(requestId)) {
    return { success: false, error: 'Invalid request identifier.' };
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    return { success: false, error: 'Invalid decision.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `UPDATE public.approval_requests
          SET status = $1,
              resolved_by = $2,
              resolved_at = NOW(),
              notes = $3,
              current_stage = $4
        WHERE id = $5
          AND tenant_id = $6
          AND COALESCE(metadata->>'source', '') = 'parent_portal'
        RETURNING id`,
      [
        decision,
        auth.user.id,
        notes?.trim() || null,
        decision === 'approved' ? 'Approved by Registrar' : 'Rejected by Registrar',
        requestId,
        tenantId,
      ],
    );
    if (res.rows.length === 0) {
      return { success: false, error: 'Update request not found.' };
    }

    revalidateParentsPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to resolve update request.',
    };
  }
}
