import { requireSchoolAdmin } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';
import { getParent360Extras } from '@/lib/actions/parents';
import { ParentDetailClient } from './parent-detail-client';
import { notFound } from 'next/navigation';

interface LinkedChildRow {
  linkId: string;
  id: string;
  name: string;
  grade: string;
  admissionNumber: string;
  stream: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
  status: string;
}

export default async function ParentDetailPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const { school: org } = await requireSchoolAdmin(tenant);

  const supabase = await createClient();

  const [{ data: parent }, { data: allStudents }] = await Promise.all([
    supabase
      .from('parents')
      .select(
        `
        *,
        student_parents (
          id,
          relationship,
          is_primary,
          is_emergency_contact,
          students (
            id,
            first_name,
            last_name,
            admission_number
          )
        )
      `,
      )
      .eq('id', id)
      .eq('tenant_id', org.id)
      .single(),
    supabase
      .from('students')
      .select('id, first_name, last_name, admission_number')
      .eq('tenant_id', org.id)
      .eq('is_active', true)
      .order('first_name', { ascending: true }),
  ]);

  if (!parent) {
    notFound();
  }

  interface ParentLinkItem {
    id: string;
    relationship: string | null;
    is_primary: boolean | null;
    is_emergency_contact: boolean | null;
    students: {
      id: string;
      first_name: string;
      last_name: string;
      admission_number: string | null;
    } | null;
  }

  const rawLinks = (parent.student_parents || []) as unknown as ParentLinkItem[];
  const studentIds = rawLinks
    .map((sp) => sp.students?.id)
    .filter((sid): sid is string => Boolean(sid));

  const classLabelByStudent = new Map<string, string>();
  const pool = getPgPool();
  if (pool && studentIds.length > 0) {
    try {
      const clsRes = await pool.query(
        `SELECT DISTINCT ON (e.student_id)
                e.student_id,
                COALESCE(c.name, '') AS class_name,
                COALESCE(sec.name, '') AS section_name
           FROM public.enrollments e
           LEFT JOIN public.sections sec ON sec.id = e.section_id AND sec.tenant_id = e.tenant_id
           LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = e.tenant_id
          WHERE e.tenant_id = $1 AND e.student_id = ANY($2::uuid[]) AND e.status = 'active'
          ORDER BY e.student_id, e.created_at DESC`,
        [org.id, studentIds],
      );
      for (const r of clsRes.rows) {
        const label = [r.class_name, r.section_name].filter(Boolean).join(' · ');
        if (label) classLabelByStudent.set(String(r.student_id), label);
      }
    } catch {
      // enrollment lookup optional
    }
  }

  const extras = await getParent360Extras(
    org.id,
    String(parent.id),
    parent.profile_id ? String(parent.profile_id) : null,
    studentIds,
  );

  const formattedParent = {
    id: String(parent.id),
    name: `${parent.first_name} ${parent.last_name}`.trim(),
    first_name: String(parent.first_name || ''),
    last_name: String(parent.last_name || ''),
    phone: String(parent.phone || ''),
    email: parent.email ? String(parent.email) : '',
    occupation: parent.occupation ? String(parent.occupation) : '',
    address: parent.address ? String(parent.address) : '',
    is_active: parent.is_active !== false,
    portalStatus:
      parent.is_active === false
        ? 'Suspended'
        : parent.profile_id
          ? 'Active'
          : 'Unregistered',
    prefContact: parent.email ? 'Email & Phone' : 'Phone',
    outstanding_balance: extras.outstandingBalance,
  };

  const linkedChildren: LinkedChildRow[] = rawLinks
    .filter((sp) => Boolean(sp.students?.id))
    .map((sp) => {
      const st = sp.students!;
      return {
        linkId: String(sp.id),
        id: st.id,
        name: `${st.first_name} ${st.last_name}`.trim(),
        grade: classLabelByStudent.get(st.id) || 'Unassigned Class',
        admissionNumber: st.admission_number || 'Pending ID',
        stream: sp.relationship || 'Guardian',
        isPrimary: Boolean(sp.is_primary),
        isEmergencyContact: Boolean(sp.is_emergency_contact),
        status: sp.is_primary
          ? 'Primary Guardian'
          : sp.is_emergency_contact
            ? 'Emergency Contact'
            : 'Secondary Contact',
      };
    });

  const studentOptions = (allStudents || []).map((s) => ({
    id: String(s.id),
    fullName: `${s.first_name} ${s.last_name}`.trim(),
    admissionNumber: s.admission_number ? String(s.admission_number) : null,
  }));

  return (
    <ParentDetailClient
      tenant={tenant}
      parent={formattedParent}
      linkedChildren={linkedChildren}
      extras={extras}
      studentOptions={studentOptions}
    />
  );
}
