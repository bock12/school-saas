'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getPgPool,
  isPgPoolBusy,
  isPgPoolExhaustedError,
  markPgPoolBusy,
} from '@/lib/db/pg-fallback';
import { tenantPath } from '@/lib/tenant-url';
import { buildSyntheticStudentEmail } from './provision-auth';

function sanitizePostgrestToken(raw: string): string {
  return raw.replace(/[,()%*\\]/g, '').trim();
}

export async function loginToTenant(
  tenantSlug: string,
  formData: FormData
): Promise<{ error?: string; redirectTo?: string }> {
  const identifier = (formData.get('identifier') || formData.get('email')) as string;
  const password = formData.get('password') as string;

  if (!identifier || !password) {
    return { error: 'Email, Phone, or Student ID and password are required' };
  }

  const cleanId = identifier.trim();
  const cleanLower = cleanId.toLowerCase();

  // Helper to normalize phone numbers (strips non-digits and removes country code 232 or leading 0)
  const getPhoneDigits = (ph: string) => (ph || '').replace(/\D/g, '');
  const normalizePhone = (ph: string) => {
    const d = getPhoneDigits(ph);
    if (!d) return '';
    if (d.startsWith('232') && d.length > 3) return d.slice(3);
    if (d.startsWith('0') && d.length > 1) return d.slice(1);
    return d;
  };

  const inputPhoneNorm = normalizePhone(cleanId);
  const adminSupabase = createAdminClient();
  const pool = getPgPool();

  // 1. Resolve Super Admin authentication
  const isSuperAdminPortal = tenantSlug === 'admin' || tenantSlug === 'super-admin';
  const supabase = await createClient();

  let emailToAuth = cleanLower;
  if (emailToAuth === 'superadmin' || emailToAuth === 'super_admin' || emailToAuth === 'admin') {
    emailToAuth = 'superadmin@schoolsaas.com';
  }

  if (isSuperAdminPortal || emailToAuth.includes('superadmin')) {
    const { data: saAuthData, error: saAuthErr } = await supabase.auth.signInWithPassword({
      email: emailToAuth,
      password,
    });

    if (saAuthErr) {
      return { error: saAuthErr.message };
    }

    if (saAuthData?.user) {
      const { data: saProfile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', saAuthData.user.id)
        .single();

      if (saProfile?.role === 'super_admin') {
        return { redirectTo: '/super-admin' };
      } else {
        await supabase.auth.signOut();
        return { error: 'Access denied. Account is not a Super Administrator.' };
      }
    }
  }

  // 1b. Resolve Tenant via Supabase REST first (avoids PG session-mode pool slots), fallback to PG Pool
  let tenant: { id: string; name: string; slug: string; parent_id: string | null } | null = null;
  let adminTenantLookupSucceeded = false;
  try {
    const { data: tenantData, error: tenantError } = await adminSupabase
      .from('tenants')
      .select('id, name, slug, parent_id')
      .eq('slug', tenantSlug)
      .maybeSingle();

    if (!tenantError) {
      adminTenantLookupSucceeded = true;
      if (tenantData) {
        tenant = tenantData;
      }
    }
  } catch {
    // Fallback to direct PG below
  }

  if (!adminTenantLookupSucceeded && !tenant && pool && !isPgPoolBusy()) {
    try {
      const res = await pool.query(
        `SELECT id, name, slug, parent_id
         FROM tenants
         WHERE slug = $1
         LIMIT 1`,
        [tenantSlug]
      );
      if (res.rows.length > 0) {
        tenant = res.rows[0];
      }
    } catch (pgErr) {
      if (isPgPoolExhaustedError(pgErr)) {
        markPgPoolBusy();
      } else {
        console.warn(
          '[loginToTenant] Direct PG lookup error:',
          pgErr instanceof Error ? pgErr.message : String(pgErr)
        );
      }
    }
  }

  if (!tenant) {
    return { error: 'School portal not found' };
  }

  // Helper to verify profile after successful signInWithPassword and compute destination
  const completeAuthenticatedRedirect = async (userId: string, userMetadata?: Record<string, unknown>) => {
    let profile: {
      role: string;
      tenant_id: string | null;
      is_active?: boolean | null;
      requires_password_change?: boolean | null;
    } | null = null;

    if (pool) {
      try {
        const pRes = await pool.query(
          `SELECT role, tenant_id, is_active, requires_password_change
           FROM profiles
           WHERE id = $1
           LIMIT 1`,
          [userId]
        );
        if (pRes.rows.length > 0) {
          profile = pRes.rows[0];
        }
      } catch (e) {
        console.warn('[loginToTenant] PG post-auth profile lookup error:', e);
      }
    }

    if (!profile) {
      const { data: profileData } = await adminSupabase
        .from('profiles')
        .select('role, tenant_id, is_active, requires_password_change')
        .eq('id', userId)
        .maybeSingle();
      profile = profileData;
    }

    if (!profile) {
      await supabase.auth.signOut();
      return { error: 'User profile not found. Please contact administrator.' };
    }

    if (profile.is_active === false) {
      await supabase.auth.signOut();
      return { error: 'Your portal account is inactive. Please contact your school administrator.' };
    }

    // Tenant scope verification
    if (profile.role !== 'super_admin' && profile.tenant_id !== tenant!.id) {
      let isOrgAdminAccess = false;
      let targetTenantSlug: string | null = null;

      if (profile.role === 'org_admin' && tenant!.parent_id === profile.tenant_id) {
        isOrgAdminAccess = true;
      }

      if (!isOrgAdminAccess && profile.tenant_id) {
        const { data: userTenant } = await adminSupabase
          .from('tenants')
          .select('slug, parent_id')
          .eq('id', profile.tenant_id)
          .maybeSingle();

        if (userTenant && userTenant.parent_id === tenant!.id) {
          targetTenantSlug = userTenant.slug;
        }
      }

      if (!isOrgAdminAccess && !targetTenantSlug) {
        await supabase.auth.signOut();
        return { error: 'Access denied. Your account does not belong to this school portal.' };
      }

      const activeSlug = targetTenantSlug || tenantSlug;
      if (profile.requires_password_change || userMetadata?.requires_password_change === true) {
        return { redirectTo: tenantPath(activeSlug, '/set-password') };
      }

      let rolePath = tenantPath(activeSlug, '/admin');
      if (profile.role === 'teacher') rolePath = tenantPath(activeSlug, '/teacher');
      if (profile.role === 'student') rolePath = tenantPath(activeSlug, '/student');
      if (profile.role === 'parent') rolePath = tenantPath(activeSlug, '/parent');
      if (profile.role === 'exam_officer') rolePath = tenantPath(activeSlug, '/exam-office');
      return { redirectTo: rolePath };
    }

    // Best-effort last login timestamp
    void adminSupabase
      .from('profiles')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', userId);

    if (profile.requires_password_change || userMetadata?.requires_password_change === true) {
      return { redirectTo: tenantPath(tenantSlug, '/set-password') };
    }

    let rolePath = tenantPath(tenantSlug, '/admin');
    if (profile.role === 'super_admin') rolePath = '/super-admin';
    if (profile.role === 'teacher') rolePath = tenantPath(tenantSlug, '/teacher');
    if (profile.role === 'student') rolePath = tenantPath(tenantSlug, '/student');
    if (profile.role === 'parent') rolePath = tenantPath(tenantSlug, '/parent');
    if (profile.role === 'exam_officer') rolePath = tenantPath(tenantSlug, '/exam-office');

    return { redirectTo: rolePath };
  };

  // 2. Targeted fetch of Applicant records
  let searchToken = cleanId;
  if (cleanLower.includes('@student.schoolsaas.com')) {
    searchToken = cleanLower.split('@')[0];
  }

  const safeToken = sanitizePostgrestToken(searchToken);
  const safeClean = sanitizePostgrestToken(cleanId);
  const safePhoneNorm = sanitizePostgrestToken(inputPhoneNorm);

  const applicantOrClauses: string[] = [];
  if (safeToken) {
    applicantOrClauses.push(`student_username.ilike.${safeToken}`);
    applicantOrClauses.push(`student_id_number.ilike.${safeToken}`);
  }
  if (safeClean) {
    applicantOrClauses.push(`parent_username.ilike.${safeClean}`);
    applicantOrClauses.push(`parent_email.ilike.${safeClean}`);
    applicantOrClauses.push(`email.ilike.${safeClean}`);
  }
  if (safePhoneNorm.length >= 6) {
    applicantOrClauses.push(`parent_phone.ilike.%${safePhoneNorm}%`);
    applicantOrClauses.push(`phone.ilike.%${safePhoneNorm}%`);
  }
  if (cleanLower.startsWith('app-') && cleanLower.length >= 12) {
    const idSub = sanitizePostgrestToken(cleanLower.replace('app-', ''));
    if (idSub) {
      applicantOrClauses.push(`id.ilike.${idSub}%`);
    }
  }

  let matchedApplicant: any = null;
  if (applicantOrClauses.length > 0) {
    const { data: applicantsResData } = await adminSupabase
      .from('applicants')
      .select(
        'id, tenant_id, stage, account_provisioned, student_username, student_id_number, parent_username, parent_email, parent_phone, phone, email, first_name, last_name, dob, address, created_at'
      )
      .eq('tenant_id', tenant.id)
      .or(applicantOrClauses.join(','))
      .limit(10);

    const applicants = applicantsResData || [];
    if (applicants.length > 0) {
      const matchApplicant = (a: any) => {
        const sUser = (a.student_username || '').toLowerCase();
        const sId = (a.student_id_number || '').toLowerCase();
        const pUser = (a.parent_username || '').toLowerCase();
        const pEmail = (a.parent_email || '').toLowerCase();
        const pPhoneNorm = normalizePhone(a.parent_phone || '');
        const sPhoneNorm = normalizePhone(a.phone || '');
        const appRef = `app-${a.id.substring(0, 8).toLowerCase()}`;

        const phoneMatched =
          (inputPhoneNorm.length >= 6 &&
            pPhoneNorm.length >= 6 &&
            (pPhoneNorm === inputPhoneNorm ||
              pPhoneNorm.endsWith(inputPhoneNorm) ||
              inputPhoneNorm.endsWith(pPhoneNorm))) ||
          (inputPhoneNorm.length >= 6 &&
            sPhoneNorm.length >= 6 &&
            (sPhoneNorm === inputPhoneNorm ||
              sPhoneNorm.endsWith(inputPhoneNorm) ||
              inputPhoneNorm.endsWith(sPhoneNorm)));

        return (
          sUser === cleanLower ||
          sUser === searchToken.toLowerCase() ||
          sId === cleanLower ||
          sId === searchToken.toLowerCase() ||
          pUser === cleanLower ||
          pEmail === cleanLower ||
          phoneMatched ||
          appRef === cleanLower
        );
      };

      matchedApplicant =
        applicants.find((a) => (a.account_provisioned || a.stage === 'Allocation') && matchApplicant(a)) ||
        applicants.find((a) => matchApplicant(a));
    }
  }

  // 2b. Fallback for directly-created students (students table with or without applicant)
  let matchedDirectStudent: {
    id: string;
    profile_id: string | null;
    admission_number: string | null;
    email: string | null;
  } | null = null;

  if (!matchedApplicant) {
    const studentOrClauses: string[] = [];
    if (safeToken) {
      studentOrClauses.push(`admission_number.ilike.${safeToken}`);
    }
    if (safeClean) {
      studentOrClauses.push(`email.ilike.${safeClean}`);
    }
    if (safePhoneNorm.length >= 6) {
      studentOrClauses.push(`phone.ilike.%${safePhoneNorm}%`);
    }

    if (studentOrClauses.length > 0) {
      const { data: directStudents } = await adminSupabase
        .from('students')
        .select('id, profile_id, admission_number, email, phone')
        .eq('tenant_id', tenant.id)
        .or(studentOrClauses.join(','))
        .limit(5);

      if (directStudents && directStudents.length > 0) {
        matchedDirectStudent =
          directStudents.find(
            (s) =>
              (s.admission_number || '').toLowerCase() === searchToken.toLowerCase() ||
              (s.email || '').toLowerCase() === cleanLower
          ) || directStudents[0];
      }
    }
  }

  // 2c. Fallback for directly-created parents (parents table lookup by phone/email)
  let matchedDirectParent: {
    id: string;
    profile_id: string | null;
    email: string | null;
    phone: string | null;
  } | null = null;

  if (!matchedApplicant && !matchedDirectStudent) {
    const parentOrClauses: string[] = [];
    if (safeClean) {
      parentOrClauses.push(`email.ilike.${safeClean}`);
    }
    if (safePhoneNorm.length >= 6) {
      parentOrClauses.push(`phone.ilike.%${safePhoneNorm}%`);
    }

    if (parentOrClauses.length > 0) {
      const { data: directParents } = await adminSupabase
        .from('parents')
        .select('id, profile_id, email, phone')
        .eq('tenant_id', tenant.id)
        .or(parentOrClauses.join(','))
        .limit(5);

      if (directParents && directParents.length > 0) {
        matchedDirectParent =
          directParents.find((p) => (p.email || '').toLowerCase() === cleanLower) || directParents[0];
      }
    }
  }

  // 3. Handle Student / Parent Auth login (via linked profile email, real email, or synthetic login email)
  if (matchedApplicant) {
    const isStudentMatch =
      (matchedApplicant.student_username &&
        matchedApplicant.student_username.toLowerCase() === searchToken.toLowerCase()) ||
      (matchedApplicant.student_id_number &&
        matchedApplicant.student_id_number.toLowerCase() === searchToken.toLowerCase()) ||
      cleanLower.includes('@student.schoolsaas.com') ||
      cleanLower.startsWith('stu-');

    const intendedRole: 'student' | 'parent' = isStudentMatch ? 'student' : 'parent';

    if (intendedRole === 'student') {
      // Resolve exact auth email via linked students.profile_id if available
      let studentAuthEmail = buildSyntheticStudentEmail(
        matchedApplicant.student_id_number,
        String(matchedApplicant.id)
      );
      const { data: linkedStudent } = await adminSupabase
        .from('students')
        .select('profile_id')
        .eq('tenant_id', tenant.id)
        .eq('applicant_id', matchedApplicant.id)
        .maybeSingle();

      if (linkedStudent?.profile_id) {
        const { data: linkedProf } = await adminSupabase
          .from('profiles')
          .select('email')
          .eq('id', linkedStudent.profile_id)
          .maybeSingle();
        if (linkedProf?.email) {
          studentAuthEmail = linkedProf.email.toLowerCase();
        }
      }

      const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: studentAuthEmail,
        password,
      });
      if (!signInErr && authData?.user) {
        return completeAuthenticatedRedirect(authData.user.id, authData.user.user_metadata);
      }

      return { error: 'Invalid Student password. Please check your credentials and try again.' };
    } else {
      const pPhone = matchedApplicant.parent_phone
        ? matchedApplicant.parent_phone.replace(/\D/g, '')
        : `parent_${matchedApplicant.id.substring(0, 8)}`;
      const parentEmail = matchedApplicant.parent_email || `${pPhone}@parent.schoolsaas.com`;

      const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: String(parentEmail).trim().toLowerCase(),
        password,
      });
      if (!signInErr && authData?.user) {
        return completeAuthenticatedRedirect(authData.user.id, authData.user.user_metadata);
      }

      return { error: 'Invalid Parent password. Please check your credentials and try again.' };
    }
  }

  if (matchedDirectStudent) {
    let studentAuthEmail = buildSyntheticStudentEmail(
      matchedDirectStudent.admission_number,
      matchedDirectStudent.id
    );

    if (matchedDirectStudent.profile_id) {
      const { data: linkedProf } = await adminSupabase
        .from('profiles')
        .select('email')
        .eq('id', matchedDirectStudent.profile_id)
        .maybeSingle();
      if (linkedProf?.email) {
        studentAuthEmail = linkedProf.email.toLowerCase();
      }
    } else if (matchedDirectStudent.email && matchedDirectStudent.email.includes('@')) {
      studentAuthEmail = matchedDirectStudent.email.toLowerCase();
    }

    const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
      email: studentAuthEmail,
      password,
    });
    if (!signInErr && authData?.user) {
      return completeAuthenticatedRedirect(authData.user.id, authData.user.user_metadata);
    }

    // Fallback check: try personal email if synthetic didn't match and personal email exists
    if (
      matchedDirectStudent.email &&
      matchedDirectStudent.email.toLowerCase() !== studentAuthEmail
    ) {
      const retry = await supabase.auth.signInWithPassword({
        email: matchedDirectStudent.email.toLowerCase(),
        password,
      });
      if (!retry.error && retry.data?.user) {
        return completeAuthenticatedRedirect(retry.data.user.id, retry.data.user.user_metadata);
      }
    }

    return {
      error: matchedDirectStudent.profile_id
        ? 'Invalid Student password. Please check your credentials and try again.'
        : 'Student portal account has not been activated yet. Please ask your school administrator to generate login credentials.',
    };
  }

  if (matchedDirectParent) {
    let parentAuthEmail = '';
    if (matchedDirectParent.profile_id) {
      const { data: linkedProf } = await adminSupabase
        .from('profiles')
        .select('email')
        .eq('id', matchedDirectParent.profile_id)
        .maybeSingle();
      if (linkedProf?.email) {
        parentAuthEmail = linkedProf.email.toLowerCase();
      }
    }
    if (!parentAuthEmail && matchedDirectParent.email) {
      parentAuthEmail = matchedDirectParent.email.toLowerCase();
    }
    if (!parentAuthEmail && matchedDirectParent.phone) {
      const digits = matchedDirectParent.phone.replace(/\D/g, '');
      if (digits) parentAuthEmail = `${digits}@parent.schoolsaas.com`;
    }

    if (parentAuthEmail) {
      const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: parentAuthEmail,
        password,
      });
      if (!signInErr && authData?.user) {
        return completeAuthenticatedRedirect(authData.user.id, authData.user.user_metadata);
      }
      return {
        error: matchedDirectParent.profile_id
          ? 'Invalid Parent password. Please check your credentials and try again.'
          : 'Parent portal account has not been activated yet. Please contact your school administrator.',
      };
    }
  }

  // 4. Staff / Admin / Teacher login via Supabase Auth email (or staff_id / phone resolution)
  let emailToSignIn = cleanLower;
  let matchedStaffProfile: any = null;

  if (pool) {
    try {
      const pRes = await pool.query(
        `SELECT id, email, role, tenant_id, full_name, requires_password_change
         FROM profiles
         WHERE LOWER(email) = $1 OR staff_id = $2 OR phone = $2
         LIMIT 5`,
        [cleanLower, cleanId]
      );
      if (pRes.rows.length > 0) {
        matchedStaffProfile =
          pRes.rows.find((p: any) => p.tenant_id === tenant.id) ||
          pRes.rows.find((p: any) => p.tenant_id === tenant.parent_id) ||
          pRes.rows[0];
        if (matchedStaffProfile?.email) {
          emailToSignIn = matchedStaffProfile.email.toLowerCase();
        }
      }
    } catch (pgStaffErr) {
      console.warn('[loginToTenant] PG staff profile lookup error:', pgStaffErr);
    }
  }

  if (!matchedStaffProfile) {
    const staffOrClauses: string[] = [];
    if (safeClean) {
      staffOrClauses.push(`email.ilike.${safeClean}`);
      staffOrClauses.push(`staff_id.ilike.${safeClean}`);
    }
    if (safePhoneNorm.length >= 6) {
      staffOrClauses.push(`phone.ilike.%${safePhoneNorm}%`);
    }

    if (staffOrClauses.length > 0) {
      const { data: staffProfiles } = await adminSupabase
        .from('profiles')
        .select('id, email, role, tenant_id, full_name, requires_password_change')
        .or(staffOrClauses.join(','))
        .limit(5);

      if (staffProfiles && staffProfiles.length > 0) {
        matchedStaffProfile =
          staffProfiles.find((p) => p.tenant_id === tenant.id) ||
          staffProfiles.find((p) => p.tenant_id === tenant.parent_id) ||
          staffProfiles[0];

        if (matchedStaffProfile?.email) {
          emailToSignIn = matchedStaffProfile.email.toLowerCase();
        }
      }
    }
  }

  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: emailToSignIn,
    password,
  });

  if (authError || !authData?.user) {
    if (matchedStaffProfile) {
      return {
        error:
          'Invalid password. If you received an invite email, please check your inbox or set your password.',
      };
    }
    return {
      error: 'Invalid login credentials. Please check your Email, Phone Number, or Staff/Student ID.',
    };
  }

  return completeAuthenticatedRedirect(authData.user.id, authData.user.user_metadata);
}

export async function signOut(tenantSlug?: string): Promise<{ redirectTo: string }> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return { redirectTo: tenantSlug ? tenantPath(tenantSlug, '/login') : '/' };
}
