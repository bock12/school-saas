import { createClient } from '@/lib/supabase/server';
import { StudentDetailClient } from './_components/student-detail-client';
import { notFound } from 'next/navigation';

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
    .select('id')
    .eq('slug', tenant)
    .single();

  const tenantId = tenantData?.id;
  if (!tenantId) notFound();

  // Fetch student with all profile fields
  const { data: student, error: studentError } = await supabase
    .from('students')
    .select(`
      id, first_name, last_name, admission_number, email, gender,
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

  // Fetch current enrollment (for current academic year)
  const currentEnrollment = enrollments?.find(e => e.academic_years?.is_current);
  const currentSection = currentEnrollment?.sections;
  const currentClass = currentSection?.classes;
  const currentAcademicYear = currentEnrollment?.academic_years;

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

  // Group grades by term
  const gradesByTerm = new Map();
  grades?.forEach(g => {
    const termName = g.terms?.name || 'Unknown Term';
    if (!gradesByTerm.has(termName)) {
      gradesByTerm.set(termName, {
        termId: g.terms?.id,
        termName,
        isCurrent: g.terms?.is_current,
        subjects: []
      });
    }
    gradesByTerm.get(termName).subjects.push({
      subjectName: g.subjects?.name || 'Unknown',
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

  // Calculate fee summary
  const totalOutstanding = invoices?.reduce((sum, inv) => sum + (Number(inv.total_amount) - Number(inv.paid_amount)), 0) || 0;
  const totalPaid = invoices?.reduce((sum, inv) => sum + Number(inv.paid_amount), 0) || 0;
  const totalInvoiced = invoices?.reduce((sum, inv) => sum + Number(inv.total_amount), 0) || 0;

  // Build enrollment history for display
  const enrollmentHistory = enrollments?.map(e => ({
    year: e.academic_years?.name || 'Unknown Year',
    grade: e.sections?.classes?.name || 'Unknown Grade',
    stream: e.sections?.name || 'Unknown Section',
    status: e.academic_years?.is_current ? 'Current' : 'Completed',
    academicYearId: e.academic_years?.id,
    sectionId: e.sections?.id,
  })) || [];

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
    // Computed fields
    className: currentClass?.name || '',
    sectionName: currentSection?.name || '',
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
      history: invoices?.flatMap(inv =>
        inv.fee_payments?.map(p => ({
          date: p.paid_at,
          desc: `Payment for ${inv.terms?.name || 'Invoice'}`,
          amount: Number(p.amount),
          method: p.payment_method,
        })) || []
      ) || [],
      invoices: invoices?.map(inv => ({
        id: inv.id,
        term: inv.terms?.name,
        total: Number(inv.total_amount),
        paid: Number(inv.paid_amount),
        balance: Number(inv.total_amount) - Number(inv.paid_amount),
        status: inv.status,
        dueDate: inv.due_date,
        payments: inv.fee_payments?.map(p => ({
          amount: Number(p.amount),
          method: p.payment_method,
          reference: p.reference,
          date: p.paid_at,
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

  const classOptions = (classData || []).map(c => ({
    id: c.id,
    name: c.name,
    sections: (c.sections || []).map(s => ({ id: s.id, name: s.name })),
  }));

  return (
    <StudentDetailClient
      student={studentData}
      classOptions={classOptions}
      tenant={tenant}
    />
  );
}