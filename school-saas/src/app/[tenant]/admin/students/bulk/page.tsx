import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  readStudentCardSummariesByTenantId,
  readStudentIdCardConfigByTenantId,
} from '@/lib/actions/student-id-card';
import { formatSchoolLocation } from '@/lib/types/student-id-card';
import {
  BulkOperationsClient,
  type BulkStudentRecord,
  type BulkClassOption,
} from './_components/bulk-operations-client';

export default async function BulkOperationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tenant } = await params;
  const { tab } = await searchParams;
  const supabase = await createClient();

  const { data: tenantData } = await supabase
    .from('tenants')
    .select(
      'id, name, slug, logo_url, primary_color, secondary_color, contact_email, contact_phone, address, city, country, domain',
    )
    .eq('slug', tenant)
    .single();

  const tenantId = tenantData?.id;
  if (!tenantId) {
    return (
      <div className="p-8 text-sm text-[hsl(var(--text-tertiary))]">
        Tenant not found.
      </div>
    );
  }

  const { data: currentYearRow } = await supabase
    .from('academic_years')
    .select('name')
    .eq('tenant_id', tenantId)
    .eq('is_current', true)
    .maybeSingle();

  const schoolInfo = {
    name: tenantData.name || tenant,
    slug: tenantData.slug || tenant,
    logoUrl: tenantData.logo_url || null,
    primaryColor: tenantData.primary_color || '#0D2C68',
    secondaryColor: tenantData.secondary_color || '#F4C129',
    location: formatSchoolLocation({
      address: tenantData.address,
      city: tenantData.city,
      country: tenantData.country,
    }),
    contactEmail: tenantData.contact_email || null,
    contactPhone: tenantData.contact_phone || null,
    domain: tenantData.domain || null,
    address: tenantData.address || null,
    city: tenantData.city || null,
    country: tenantData.country || null,
  };

  const [initialIdCardConfig, cardSummaryMap, studentsRes, classRes] = await Promise.all([
    readStudentIdCardConfigByTenantId(tenantId, schoolInfo, currentYearRow?.name || null),
    readStudentCardSummariesByTenantId(tenantId),
    supabase
      .from('students')
      .select(
        `
        id, first_name, last_name, admission_number, email, phone, gender, date_of_birth,
        guardian_name, guardian_phone, guardian_relationship, address, blood_group,
        is_active, admitted_at, avatar_url,
        class_enrollments(
          id,
          sections(id, name, classes(id, name)),
          academic_years(is_current, name)
        )
      `,
      )
      .eq('tenant_id', tenantId)
      .order('first_name', { ascending: true }),
    supabase
      .from('classes')
      .select('id, name, sections(id, name)')
      .eq('tenant_id', tenantId)
      .order('name'),
  ]);

  const houseMap = new Map<string, string>();
  try {
    const pool = getPgPool();
    if (pool) {
      const houseRes = await pool.query(
        `SELECT DISTINCT ON (sra.student_id)
                sra.student_id,
                sh.name AS house_name
           FROM public.student_resource_allocations sra
           JOIN public.school_houses sh ON sh.id = sra.house_id
          WHERE sra.tenant_id = $1
            AND sra.house_id IS NOT NULL
          ORDER BY sra.student_id, sra.created_at DESC`,
        [tenantId],
      );
      for (const row of houseRes.rows) {
        if (row.student_id && row.house_name) {
          houseMap.set(String(row.student_id), String(row.house_name));
        }
      }
    }
  } catch {
    // Non-fatal: students without house allocations remain null
  }

  interface SectionRow {
    id: string;
    name: string;
  }
  interface ClassRow {
    id: string;
    name: string;
    sections?: SectionRow[] | null;
  }
  interface EnrollmentRow {
    id: string;
    sections?: {
      id: string;
      name: string;
      classes?: { id: string; name: string } | null;
    } | null;
    academic_years?: { is_current?: boolean | null; name?: string | null } | null;
  }
  interface StudentRow {
    id: string;
    first_name: string;
    last_name: string;
    admission_number: string | null;
    email: string | null;
    phone: string | null;
    gender: string | null;
    date_of_birth: string | null;
    guardian_name: string | null;
    guardian_phone: string | null;
    guardian_relationship: string | null;
    address: string | null;
    blood_group: string | null;
    is_active: boolean;
    admitted_at: string | null;
    avatar_url: string | null;
    class_enrollments?: EnrollmentRow[] | null;
  }

  const classOptions: BulkClassOption[] = ((classRes.data || []) as unknown as ClassRow[]).map(
    (c) => ({
      id: c.id,
      name: c.name,
      sections: (c.sections || []).map((s) => ({ id: s.id, name: s.name })),
    }),
  );

  const students: BulkStudentRecord[] = (
    (studentsRes.data || []) as unknown as StudentRow[]
  ).map((s) => {
    const currentEnrollment = s.class_enrollments?.find((e) => e.academic_years?.is_current);
    const anyEnrollment = currentEnrollment || s.class_enrollments?.[0];
    const section = anyEnrollment?.sections;
    const cls = section?.classes;
    return {
      id: s.id,
      first_name: s.first_name,
      last_name: s.last_name,
      admission_number: s.admission_number || '—',
      email: s.email,
      phone: s.phone,
      gender: s.gender,
      date_of_birth: s.date_of_birth,
      guardian_name: s.guardian_name,
      guardian_phone: s.guardian_phone,
      guardian_relationship: s.guardian_relationship,
      address: s.address,
      blood_group: s.blood_group,
      is_active: s.is_active,
      admitted_at: s.admitted_at || '',
      avatar_url: s.avatar_url,
      classId: cls?.id || '',
      className: cls?.name || '',
      sectionId: section?.id || '',
      sectionName: section?.name || '',
      houseName: houseMap.get(s.id) || null,
      cardSummary: cardSummaryMap[s.id] || null,
    };
  });

  const initialTab =
    tab === 'ids' ? 'ids' : tab === 'export' ? 'export' : 'import';

  return (
    <BulkOperationsClient
      tenant={tenant}
      schoolInfo={schoolInfo}
      initialIdCardConfig={initialIdCardConfig}
      students={students}
      classOptions={classOptions}
      initialTab={initialTab}
    />
  );
}
