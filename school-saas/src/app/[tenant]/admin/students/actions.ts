'use server';

import { revalidatePath } from 'next/cache';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';

export async function addStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;

  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const sectionId = formData.get('section_id') as string | null;

  const tenantId = authorization.target.tenantId;

  // 2. Insert the student
  const admissionNumber = `ADM-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const { data: student, error: studentError } = await supabase
    .from('students')
    .insert({
      tenant_id: tenantId,
      first_name: formData.get('first_name') as string,
      last_name: formData.get('last_name') as string,
      email: (formData.get('email') as string) || null,
      phone: (formData.get('phone') as string) || null,
      gender: (formData.get('gender') as string) || null,
      date_of_birth: (formData.get('date_of_birth') as string) || null,
      guardian_name: (formData.get('guardian_name') as string) || null,
      guardian_phone: (formData.get('guardian_phone') as string) || null,
      avatar_url: (formData.get('avatar_url') as string) || null,
      admission_number: admissionNumber,
      is_active: true,
      admitted_at: new Date().toISOString(),
    })
    .select('id')
    .single();

  if (studentError || !student) {
    console.error('Error adding student:', studentError);
    return { success: false, error: studentError?.message || 'Failed to add student.' };
  }

  // 3. If a section was selected, find the current academic year and enroll
  if (sectionId) {
    const { data: yearData } = await supabase
      .from('academic_years')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('is_current', true)
      .single();

    if (yearData) {
      await supabase.from('class_enrollments').insert({
        tenant_id: tenantId,
        student_id: student.id,
        section_id: sectionId,
        academic_year_id: yearData.id,
      });
    }
  }

  revalidatePath(`/${tenant}/admin/students`);
  revalidatePath(`/${tenant}/admin/students/admissions`);
  return { success: true };
}

export async function updateStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;

  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  // Verify student belongs to this tenant
  const { data: existingStudent, error: fetchError } = await supabase
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('tenant_id', tenantId)
    .single();

  if (fetchError || !existingStudent) {
    return { success: false, error: 'Student not found.' };
  }

  const { error: updateError } = await supabase
    .from('students')
    .update({
      first_name: formData.get('first_name') as string,
      last_name: formData.get('last_name') as string,
      email: (formData.get('email') as string) || null,
      phone: (formData.get('phone') as string) || null,
      gender: (formData.get('gender') as string) || null,
      guardian_name: (formData.get('guardian_name') as string) || null,
      guardian_phone: (formData.get('guardian_phone') as string) || null,
      avatar_url: (formData.get('avatar_url') as string) || null,
      date_of_birth: (formData.get('date_of_birth') as string) || null,
      blood_group: (formData.get('blood_group') as string) || null,
      address: (formData.get('address') as string) || null,
      guardian_email: (formData.get('guardian_email') as string) || null,
      guardian_relationship: (formData.get('guardian_relationship') as string) || null,
      medical_notes: (formData.get('medical_notes') as string) || null,
    })
    .eq('id', studentId)
    .eq('tenant_id', tenantId);

  if (updateError) {
    console.error('Error updating student:', updateError);
    return { success: false, error: updateError.message };
  }

  // Handle section enrollment update
  const sectionId = formData.get('section_id') as string | null;
  if (sectionId) {
    const { data: yearData } = await supabase
      .from('academic_years')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('is_current', true)
      .single();

    if (yearData) {
      // Upsert enrollment for current academic year
      await supabase.from('class_enrollments').upsert({
        tenant_id: tenantId,
        student_id: studentId,
        section_id: sectionId,
        academic_year_id: yearData.id,
      }, { onConflict: 'student_id,academic_year_id' });
    }
  }

  revalidatePath(`/${tenant}/admin/students`);
  revalidatePath(`/${tenant}/admin/students/${studentId}`);
  return { success: true };
}

export async function deleteStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;

  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  // Verify student belongs to this tenant
  const { data: existingStudent, error: fetchError } = await supabase
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('tenant_id', tenantId)
    .single();

  if (fetchError || !existingStudent) {
    return { success: false, error: 'Student not found.' };
  }

  // Delete related enrollments first (foreign key constraints)
  await supabase.from('class_enrollments').delete().eq('student_id', studentId).eq('tenant_id', tenantId);

  // Delete the student
  const { error: deleteError } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
    .eq('tenant_id', tenantId);

  if (deleteError) {
    console.error('Error deleting student:', deleteError);
    return { success: false, error: deleteError.message };
  }

  revalidatePath(`/${tenant}/admin/students`);
  return { success: true };
}

export async function toggleStudentActive(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;
  const isActive = formData.get('is_active') === 'true';

  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  // Verify student belongs to this tenant
  const { data: existingStudent, error: fetchError } = await supabase
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('tenant_id', tenantId)
    .single();

  if (fetchError || !existingStudent) {
    return { success: false, error: 'Student not found.' };
  }

  const { error: updateError } = await supabase
    .from('students')
    .update({ is_active: isActive })
    .eq('id', studentId)
    .eq('tenant_id', tenantId);

  if (updateError) {
    console.error('Error toggling student active status:', updateError);
    return { success: false, error: updateError.message };
  }

  revalidatePath(`/${tenant}/admin/students`);
  revalidatePath(`/${tenant}/admin/students/${studentId}`);
  return { success: true };
}
