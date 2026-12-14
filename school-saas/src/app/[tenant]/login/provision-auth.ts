import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

export async function provisionApplicantAuth(
  adminSupabase: ReturnType<typeof createAdminClient>,
  applicant: any,
  role: 'student' | 'parent',
  passwordUsed: string
) {
  let email = '';
  if (role === 'student') {
    email = `${applicant.student_id_number?.toLowerCase() || applicant.id.substring(0, 8)}@student.schoolsaas.com`;
  } else {
    const pPhone = applicant.parent_phone ? applicant.parent_phone.replace(/\D/g, '') : `parent_${applicant.id.substring(0, 8)}`;
    email = applicant.parent_email || `${pPhone}@parent.schoolsaas.com`;
  }

  const fullName = role === 'student'
    ? `${applicant.first_name || ''} ${applicant.last_name || ''}`.trim() || 'Student'
    : applicant.parent_name || 'Parent Guardian';

  // 1. Authoritative Supabase Auth Admin API
  let authUserId = '';
  const { data: authData, error: authErr } = await adminSupabase.auth.admin.createUser({
    email,
    password: passwordUsed,
    email_confirm: true,
  });

  if (authErr) {
    if (authErr.status === 422 || (authErr.message && authErr.message.toLowerCase().includes('already registered'))) {
      // User already exists — return existing email without overwriting password
      console.warn('[provisionApplicantAuth] User already registered for email:', email);
      return { email };
    }

    console.error('[provisionApplicantAuth] Auth Admin API user creation failed:', authErr.message);
    throw new Error(`Failed to create auth user: ${authErr.message}`);
  }

  if (authData?.user) {
    authUserId = authData.user.id;

    try {
      const { error: profileInsErr } = await adminSupabase.from('profiles').insert({
        id: authUserId,
        tenant_id: applicant.tenant_id,
        role: role,
        full_name: fullName,
        email: email,
        phone: role === 'student' ? applicant.phone : applicant.parent_phone,
        requires_password_change: true
      });
      if (profileInsErr) {
        console.error('[provisionApplicantAuth] Failed to insert profile:', profileInsErr.message);
      }
    } catch (err) {
      console.error('[provisionApplicantAuth] Profile insert exception:', err);
    }

    if (role === 'student') {
      if (applicant.is_direct_student) {
        try {
          const { error: stuUpdErr } = await adminSupabase.from('students')
            .update({ profile_id: authUserId, email })
            .eq('id', applicant.id);
          if (stuUpdErr) {
            console.error('[provisionApplicantAuth] Failed to update direct student:', stuUpdErr.message);
          }
        } catch (err) {
          console.error('[provisionApplicantAuth] Direct student update exception:', err);
        }
      } else {
        try {
          const { error: stuInsErr } = await adminSupabase.from('students').insert({
            tenant_id: applicant.tenant_id,
            profile_id: authUserId,
            admission_number: applicant.student_id_number,
            first_name: applicant.first_name || 'Student',
            last_name: applicant.last_name || 'Name',
            date_of_birth: applicant.dob,
            email: email,
            phone: applicant.phone,
            address: applicant.address,
            guardian_name: applicant.parent_name,
            guardian_phone: applicant.parent_phone,
            guardian_email: applicant.parent_email,
            is_active: true
          });
          if (stuInsErr) {
            console.error('[provisionApplicantAuth] Failed to insert student:', stuInsErr.message);
          }
        } catch (err) {
          console.error('[provisionApplicantAuth] Student insert exception:', err);
        }
      }
    } else {
      try {
        const { error: parInsErr } = await adminSupabase.from('parents').insert({
          tenant_id: applicant.tenant_id,
          profile_id: authUserId,
          first_name: fullName.split(' ')[0] || 'Parent',
          last_name: fullName.split(' ').slice(1).join(' ') || 'Guardian',
          email: email,
          phone: applicant.parent_phone,
          address: applicant.address,
          is_active: true
        });
        if (parInsErr) {
          console.error('[provisionApplicantAuth] Failed to insert parent:', parInsErr.message);
        }
      } catch (err) {
        console.error('[provisionApplicantAuth] Parent insert exception:', err);
      }
    }
  }

  return { email };
}
