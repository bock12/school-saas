import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';
import { StudentDetailClient } from './_components/student-detail-client';
import { notFound } from 'next/navigation';
import { getStudentDisciplineSummary } from '@/lib/actions/discipline';
import { readStudentIdCardConfigByTenantId } from '@/lib/actions/student-id-card';
import { formatSchoolLocation } from '@/lib/types/student-id-card';

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const supabase = await createClient();

  // Resolve tenant
  const { data: tenantData } = await supabase
    .from('tenants')
    .select('id, name, slug, logo_url, primary_color, secondary_color, contact_email, contact_phone, address, city, country, domain')
    .eq('slug', tenant)
    .single();

  const tenantId = tenantData?.id;
  if (!tenantId) notFound();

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

  // Fetch student with all profile fields
  const { data: student, error: studentError } = await supabase
    .from('students')
    .select(`
      id, profile_id, first_name, last_name, admission_number, email, gender,
      date_of_birth, blood_group, address, phone,
      guardian_name, guardian_phone, guardian_email, guardian_relationship,
      medical_notes, avatar_url, is_active, admitted_at
    `)
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (studentError || !student) notFound();

  // Fetch enrollment history with section, class, academic year
  const { data: enrollments } = await supabase
    .from('class_enrollments')
    .select(`
      id, academic_year_id, section_id, roll_number, enrolled_at,
      sections(id, name, classes(id, name)),
      academic_years(id, name, is_current)
    `)
    .eq('student_id', id)
    .eq('tenant_id', tenantId)
    .order('enrolled_at', { ascending: false });

  type EnrollmentRow = {
    id: string;
    academic_year_id: string;
    section_id: string;
    roll_number: number | null;
    enrolled_at: string;
    sections: Array<{ id: string; name: string; classes: Array<{ id: string; name: string }> }>;
    academic_years: Array<{ id: string; name: string; is_current: boolean }>;
  };

  const enrollmentsTyped = (enrollments || []) as EnrollmentRow[];

  // Fetch current enrollment (for current academic year)
  const currentEnrollment = enrollmentsTyped.find(e => e.academic_years?.[0]?.is_current);
  const currentSection = currentEnrollment?.sections?.[0];
  const currentClass = currentSection?.classes?.[0];
  const currentAcademicYear = currentEnrollment?.academic_years?.[0];

  // Fetch attendance summary and recent logs
  const { data: attendanceLogs } = await supabase
    .from('attendance')
    .select('date, status')
    .eq('student_id', id)
    .eq('tenant_id', tenantId)
    .order('date', { ascending: false })
    .limit(30);

  // Calculate attendance stats
  const presentCount = attendanceLogs?.filter(a => a.status === 'present').length || 0;
  const absentCount = attendanceLogs?.filter(a => a.status === 'absent').length || 0;
  const lateCount = attendanceLogs?.filter(a => a.status === 'late').length || 0;
  const totalCount = attendanceLogs?.length || 0;
  const attendanceRate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  // Fetch grades with subject, term, section
  const { data: grades } = await supabase
    .from('grades')
    .select(`
      id, score, max_score, grade_letter, remarks,
      subject_id, term_id, section_id,
      subjects(id, name),
      terms(id, name, is_current, sort_order),
      sections(id, name, classes(id, name))
    `)
    .eq('student_id', id)
    .eq('tenant_id', tenantId)
    .order('terms(sort_order)', { ascending: true });

  type GradeRow = {
    id: string;
    score: number | null;
    max_score: number;
    grade_letter: string | null;
    remarks: string | null;
    subject_id: string;
    term_id: string;
    section_id: string;
    subjects: Array<{ id: string; name: string }>;
    terms: Array<{ id: string; name: string; is_current: boolean; sort_order: number }>;
    sections: Array<{ id: string; name: string; classes: Array<{ id: string; name: string }> }>;
  };

  const gradesTyped = (grades || []) as GradeRow[];

  // Group grades by term
  const gradesByTerm = new Map();
  gradesTyped.forEach(g => {
    const term = g.terms?.[0];
    const termName = term?.name || 'Unknown Term';
    if (!gradesByTerm.has(termName)) {
      gradesByTerm.set(termName, {
        termId: term?.id,
        termName,
        isCurrent: term?.is_current,
        subjects: []
      });
    }
    gradesByTerm.get(termName).subjects.push({
      subjectName: g.subjects?.[0]?.name || 'Unknown',
      teacherName: '', // Would need teachers table join
      grade: g.grade_letter || '',
      score: g.score,
      maxScore: g.max_score,
      remarks: g.remarks,
    });
  });

  // Fetch fee invoices and payments
  const { data: invoices } = await supabase
    .from('fee_invoices')
    .select(`
      id, term_id, total_amount, paid_amount, status, due_date, items, created_at,
      terms(id, name),
      fee_payments(id, amount, payment_method, reference, paid_at)
    `)
    .eq('student_id', id)
    .eq('tenant_id', tenantId)
    .order('due_date', { ascending: false });

  type InvoiceRow = {
    id: string;
    term_id: string;
    total_amount: number;
    paid_amount: number;
    status: string;
    due_date: string | null;
    items: Array<{ fee_type_id: string; name: string; amount: number }>;
    created_at: string;
    terms: Array<{ id: string; name: string }>;
    fee_payments: Array<{ id: string; amount: number; payment_method: string; reference: string | null; paid_at: string | null }>;
  };

  const invoicesTyped = (invoices || []) as InvoiceRow[];

  // Calculate fee summary
  const totalOutstanding = invoicesTyped.reduce((sum, inv) => sum + (Number(inv.total_amount) - Number(inv.paid_amount)), 0) || 0;
  const totalPaid = invoicesTyped.reduce((sum, inv) => sum + Number(inv.paid_amount), 0) || 0;
  const totalInvoiced = invoicesTyped.reduce((sum, inv) => sum + Number(inv.total_amount), 0) || 0;

  // Build enrollment history for display
  const enrollmentHistory = enrollmentsTyped.map(e => ({
    year: e.academic_years?.[0]?.name || 'Unknown Year',
    grade: e.sections?.[0]?.classes?.[0]?.name || 'Unknown Grade',
    stream: e.sections?.[0]?.name || 'Unknown Section',
    status: e.academic_years?.[0]?.is_current ? 'Current' : 'Completed',
    academicYearId: e.academic_years?.[0]?.id,
    sectionId: e.sections?.[0]?.id,
  })) || [];

  let houseName: string | null = null;
  try {
    const pool = getPgPool();
    if (pool) {
      const houseRes = await pool.query(
        `SELECT sh.name
           FROM public.student_resource_allocations sra
           JOIN public.school_houses sh ON sh.id = sra.house_id
          WHERE sra.tenant_id = $1
            AND sra.student_id = $2
            AND sra.house_id IS NOT NULL
          ORDER BY sra.created_at DESC
          LIMIT 1`,
        [tenantId, id],
      );
      if (houseRes.rows[0]?.name) {
        houseName = String(houseRes.rows[0].name);
      }
    }
  } catch {
    // Non-fatal: student may have no house allocation yet
  }

  // Format student data for client component
  const studentData = {
    id: student.id,
    first_name: student.first_name,
    last_name: student.last_name,
    admission_number: student.admission_number,
    email: student.email,
    phone: student.phone,
    gender: student.gender,
    date_of_birth: student.date_of_birth,
    blood_group: student.blood_group,
    address: student.address,
    guardian_name: student.guardian_name,
    guardian_phone: student.guardian_phone,
    guardian_email: student.guardian_email,
    guardian_relationship: student.guardian_relationship,
    medical_notes: student.medical_notes,
    avatar_url: student.avatar_url,
    is_active: student.is_active,
    admitted_at: student.admitted_at,
    hasPortalAccount: Boolean(student.profile_id),
    // Computed fields
    className: currentClass?.name || '',
    sectionName: currentSection?.name || '',
    house_name: houseName,
    academicYearName: currentAcademicYear?.name || '',
    enrollmentHistory,
    attendance: {
      present: presentCount,
      absent: absentCount,
      late: lateCount,
      rate: attendanceRate,
      recent: attendanceLogs?.slice(0, 10).map(a => ({
        date: a.date,
        status: a.status.charAt(0).toUpperCase() + a.status.slice(1),
      })) || [],
    },
    grades: Array.from(gradesByTerm.values()),
    finance: {
      balance: totalOutstanding,
      totalPaid,
      totalInvoiced,
      history: invoicesTyped.flatMap(inv =>
        inv.fee_payments?.map(p => ({
          date: p.paid_at || '',
          desc: `Payment for ${inv.terms?.[0]?.name || 'Invoice'}`,
          amount: Number(p.amount),
          method: p.payment_method,
        })) || []
      ) || [],
      invoices: invoicesTyped.map(inv => ({
        id: inv.id,
        term: inv.terms?.[0]?.name,
        total: Number(inv.total_amount),
        paid: Number(inv.paid_amount),
        balance: Number(inv.total_amount) - Number(inv.paid_amount),
        status: inv.status,
        dueDate: inv.due_date || '',
        payments: inv.fee_payments?.map(p => ({
          amount: Number(p.amount),
          method: p.payment_method,
          reference: p.reference || '',
          date: p.paid_at || '',
        })) || [],
      })) || [],
    },
  };

  // Fetch class options for edit modal
  const { data: classData } = await supabase
    .from('classes')
    .select('id, name, sections(id, name)')
    .eq('tenant_id', tenantId)
    .order('name');

  type ClassRow = {
    id: string;
    name: string;
    sections: Array<{ id: string; name: string }>;
  };

  const classDataTyped = (classData || []) as ClassRow[];

  const classOptions = classDataTyped.map(c => ({
    id: c.id,
    name: c.name,
    sections: (c.sections || []).map(s => ({ id: s.id, name: s.name })),
  }));

  const [disciplineRes, initialIdCardConfig] = await Promise.all([
    getStudentDisciplineSummary(tenant, id).catch(() => ({
      success: false as const,
      data: undefined,
    })),
    readStudentIdCardConfigByTenantId(
      tenantId,
      schoolInfo,
      currentAcademicYear?.name || null,
    ),
  ]);

  return (
    <StudentDetailClient
      student={studentData}
      classOptions={classOptions}
      tenant={tenant}
      schoolInfo={schoolInfo}
      initialIdCardConfig={initialIdCardConfig}
      disciplineSummary={disciplineRes.success ? disciplineRes.data : undefined}
    />
  );
}