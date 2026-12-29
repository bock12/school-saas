import 'server-only';
import { randomInt } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';

export type ProvisionableRole =
  | 'student'
  | 'parent'
  | 'teacher'
  | 'exam_officer'
  | 'school_admin'
  | 'org_admin';

export interface ProvisionedCredentialResult {
  userId: string;
  role: ProvisionableRole;
  fullName: string;
  loginId: string;
  authEmail: string;
  tempPassword: string;
  mode: 'created' | 'reset';
}

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnpqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SPECIAL_CHARS = '!@#$%^&*';
const ALL_PASSWORD_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SPECIAL_CHARS;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function generateSecureTempPassword(length = 12): string {
  const safeLength = Math.max(10, Math.min(32, length));
  const chars: string[] = [
    UPPER_CHARS[randomInt(UPPER_CHARS.length)],
    LOWER_CHARS[randomInt(LOWER_CHARS.length)],
    DIGIT_CHARS[randomInt(DIGIT_CHARS.length)],
    SPECIAL_CHARS[randomInt(SPECIAL_CHARS.length)],
  ];

  for (let i = chars.length; i < safeLength; i++) {
    chars.push(ALL_PASSWORD_CHARS[randomInt(ALL_PASSWORD_CHARS.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

function sanitizeEmailLocal(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function buildSyntheticStudentEmail(identifier: string | null | undefined, fallbackId: string): string {
  const local = sanitizeEmailLocal(identifier || '', `stu-${fallbackId.slice(0, 8).toLowerCase()}`);
  return `${local}@student.schoolsaas.com`;
}

export function buildSyntheticParentEmail(phone: string | null | undefined, fallbackId: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const local = digits || `parent-${fallbackId.slice(0, 8).toLowerCase()}`;
  return `${local}@parent.schoolsaas.com`;
}

export function isValidEmailFormat(value: string | null | undefined): boolean {
  return Boolean(value && EMAIL_RE.test(value.trim()));
}

export async function provisionApplicantAuth(
  adminSupabase: ReturnType<typeof createAdminClient>,
  applicant: any,
  role: 'student' | 'parent',
  passwordUsed: string,
  options: { resetIfExists?: boolean } = {}
): Promise<{ email: string; userId?: string; mode?: 'created' | 'reset' | 'existing' }> {
  let email = '';
  if (role === 'student') {
    email = buildSyntheticStudentEmail(applicant.student_id_number, String(applicant.id || 'student'));
  } else {
    email = isValidEmailFormat(applicant.parent_email)
      ? String(applicant.parent_email).trim().toLowerCase()
      : buildSyntheticParentEmail(applicant.parent_phone, String(applicant.id || 'parent'));
  }

  const fullName =
    role === 'student'
      ? `${applicant.first_name || ''} ${applicant.last_name || ''}`.trim() || 'Student'
      : applicant.parent_name || 'Parent Guardian';

  const tenantId = String(applicant.tenant_id || '');
  const phone = role === 'student' ? applicant.phone || null : applicant.parent_phone || null;

  // Check if a tenant-scoped profile already exists for this login email
  const { data: existingProfile } = await adminSupabase
    .from('profiles')
    .select('id, tenant_id, role')
    .eq('tenant_id', tenantId)
    .ilike('email', email)
    .maybeSingle();

  let authUserId = existingProfile?.id ? String(existingProfile.id) : '';
  let mode: 'created' | 'reset' | 'existing' = 'created';

  if (authUserId) {
    if (options.resetIfExists) {
      const { error: updErr } = await adminSupabase.auth.admin.updateUserById(authUserId, {
        password: passwordUsed,
        user_metadata: {
          full_name: fullName,
          role,
          tenant_id: tenantId,
          requires_password_change: true,
        },
      });
      if (updErr) {
        throw new Error(`Failed to update portal credentials: ${updErr.message}`);
      }
      await adminSupabase
        .from('profiles')
        .update({
          is_active: true,
          requires_password_change: true,
          full_name: fullName,
          ...(phone ? { phone } : {}),
        })
        .eq('id', authUserId);
      mode = 'reset';
    } else {
      mode = 'existing';
    }
  } else {
    // Authoritative Supabase Auth Admin API
    const { data: authData, error: authErr } = await adminSupabase.auth.admin.createUser({
      email,
      password: passwordUsed,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role,
        tenant_id: tenantId,
        requires_password_change: true,
      },
    });

    if (authErr) {
      if (authErr.status === 422 || (authErr.message && authErr.message.toLowerCase().includes('already registered'))) {
        // Fallback to synthetic student/parent email if real email conflicts across platform
        if (role === 'student' && email !== buildSyntheticStudentEmail(applicant.student_id_number, String(applicant.id || 'student'))) {
          email = buildSyntheticStudentEmail(applicant.student_id_number, String(applicant.id || 'student'));
          const retry = await adminSupabase.auth.admin.createUser({
            email,
            password: passwordUsed,
            email_confirm: true,
            user_metadata: {
              full_name: fullName,
              role,
              tenant_id: tenantId,
              requires_password_change: true,
            },
          });
          if (retry.error || !retry.data?.user) {
            return { email, mode: 'existing' };
          }
          authUserId = retry.data.user.id;
        } else {
          return { email, mode: 'existing' };
        }
      } else {
        throw new Error(`Failed to create auth user: ${authErr.message}`);
      }
    } else if (authData?.user) {
      authUserId = authData.user.id;
    }

    if (authUserId) {
      const { error: profileUpsertErr } = await adminSupabase.from('profiles').upsert(
        {
          id: authUserId,
          tenant_id: tenantId,
          role,
          full_name: fullName,
          email,
          phone,
          is_active: true,
          requires_password_change: true,
        },
        { onConflict: 'id' }
      );
      if (profileUpsertErr) {
        console.error('[provisionApplicantAuth] Failed to upsert profile:', profileUpsertErr.message);
      }
    }
  }

  if (authUserId) {
    if (role === 'student') {
      if (applicant.is_direct_student && applicant.id) {
        await adminSupabase
          .from('students')
          .update({ profile_id: authUserId })
          .eq('id', applicant.id)
          .eq('tenant_id', tenantId);
      } else {
        // Link existing student created by enroll_applicant RPC or insertStudentRecord
        let existingStudentId: string | null = null;
        if (applicant.id) {
          const { data: byApp } = await adminSupabase
            .from('students')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('applicant_id', applicant.id)
            .maybeSingle();
          if (byApp?.id) existingStudentId = String(byApp.id);
        }
        if (!existingStudentId && applicant.student_id_number) {
          const { data: byAdm } = await adminSupabase
            .from('students')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('admission_number', applicant.student_id_number)
            .maybeSingle();
          if (byAdm?.id) existingStudentId = String(byAdm.id);
        }

        if (existingStudentId) {
          await adminSupabase
            .from('students')
            .update({ profile_id: authUserId })
            .eq('id', existingStudentId)
            .eq('tenant_id', tenantId);
        } else {
          await adminSupabase.from('students').insert({
            tenant_id: tenantId,
            applicant_id: applicant.id || null,
            profile_id: authUserId,
            admission_number: applicant.student_id_number,
            first_name: applicant.first_name || 'Student',
            last_name: applicant.last_name || 'Name',
            date_of_birth: applicant.dob || null,
            email: isValidEmailFormat(applicant.email) ? String(applicant.email).trim().toLowerCase() : null,
            phone: applicant.phone || null,
            address: applicant.address || null,
            guardian_name: applicant.parent_name || null,
            guardian_phone: applicant.parent_phone || null,
            guardian_email: applicant.parent_email || null,
            is_active: true,
          });
        }
      }
    } else {
      // Parent record: link existing row inserted by enroll_applicant or by phone/email, else insert
      let existingParentId: string | null = null;
      if (isValidEmailFormat(applicant.parent_email)) {
        const { data: byEmail } = await adminSupabase
          .from('parents')
          .select('id')
          .eq('tenant_id', tenantId)
          .ilike('email', String(applicant.parent_email).trim())
          .maybeSingle();
        if (byEmail?.id) existingParentId = String(byEmail.id);
      }
      if (!existingParentId && applicant.parent_phone) {
        const { data: byPhone } = await adminSupabase
          .from('parents')
          .select('id')
          .eq('tenant_id', tenantId)
          .eq('phone', String(applicant.parent_phone).trim())
          .maybeSingle();
        if (byPhone?.id) existingParentId = String(byPhone.id);
      }

      if (existingParentId) {
        await adminSupabase
          .from('parents')
          .update({ profile_id: authUserId, is_active: true })
          .eq('id', existingParentId)
          .eq('tenant_id', tenantId);
      } else {
        await adminSupabase.from('parents').insert({
          tenant_id: tenantId,
          profile_id: authUserId,
          first_name: fullName.split(' ')[0] || 'Parent',
          last_name: fullName.split(' ').slice(1).join(' ') || 'Guardian',
          email: isValidEmailFormat(applicant.parent_email) ? String(applicant.parent_email).trim().toLowerCase() : email,
          phone: applicant.parent_phone || 'N/A',
          address: applicant.address || null,
          is_active: true,
        });
      }
    }
  }

  return { email, userId: authUserId || undefined, mode };
}

export async function provisionPortalAccountWithPassword(params: {
  adminSupabase: ReturnType<typeof createAdminClient>;
  tenantId: string;
  role: ProvisionableRole;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  identifier?: string | null;
  jobTitle?: string | null;
  recordTable?: 'students' | 'parents' | 'teachers';
  recordId?: string | null;
  existingProfileId?: string | null;
  customPassword?: string | null;
  resetExistingPassword?: boolean;
}): Promise<ProvisionedCredentialResult> {
  const { adminSupabase, tenantId, role } = params;
  const cleanFullName = params.fullName.trim() || 'Portal User';
  const customPwd = params.customPassword?.trim() || '';
  if (customPwd && customPwd.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const password = customPwd || generateSecureTempPassword(12);

  let authEmail = '';
  if (isValidEmailFormat(params.email)) {
    authEmail = String(params.email).trim().toLowerCase();
  } else if (role === 'student') {
    authEmail = buildSyntheticStudentEmail(params.identifier, params.recordId || 'student');
  } else if (role === 'parent') {
    authEmail = buildSyntheticParentEmail(params.phone, params.recordId || 'parent');
  } else {
    throw new Error('A valid email address is required to provision this account.');
  }

  let linkedProfileId = params.existingProfileId?.trim() || '';
  if (!linkedProfileId && params.recordTable && params.recordId) {
    const { data: rec } = await adminSupabase
      .from(params.recordTable)
      .select('profile_id')
      .eq('id', params.recordId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (rec?.profile_id) {
      linkedProfileId = String(rec.profile_id);
    }
  }

  // Case 1: Reset password on linked profile
  if (linkedProfileId) {
    const { data: existingProf, error: profErr } = await adminSupabase
      .from('profiles')
      .select('id, tenant_id, email, role')
      .eq('id', linkedProfileId)
      .maybeSingle();

    if (profErr || !existingProf) {
      throw new Error('Linked portal profile was not found.');
    }
    if (existingProf.tenant_id !== tenantId) {
      throw new Error('Cannot reset credentials for a profile belonging to another school.');
    }

    const effectiveAuthEmail = existingProf.email ? String(existingProf.email).toLowerCase() : authEmail;
    const { error: updErr } = await adminSupabase.auth.admin.updateUserById(linkedProfileId, {
      password,
      user_metadata: {
        full_name: cleanFullName,
        role: existingProf.role || role,
        tenant_id: tenantId,
        requires_password_change: true,
      },
    });
    if (updErr) {
      throw new Error(`Failed to reset login password: ${updErr.message}`);
    }

    await adminSupabase
      .from('profiles')
      .update({
        requires_password_change: true,
        is_active: true,
      })
      .eq('id', linkedProfileId);

    const loginId =
      role === 'student'
        ? params.identifier?.trim() || effectiveAuthEmail
        : role === 'parent'
          ? (isValidEmailFormat(params.email) ? authEmail : params.phone?.trim() || effectiveAuthEmail)
          : effectiveAuthEmail;

    return {
      userId: linkedProfileId,
      role: (existingProf.role as ProvisionableRole) || role,
      fullName: cleanFullName,
      loginId,
      authEmail: effectiveAuthEmail,
      tempPassword: password,
      mode: 'reset',
    };
  }

  // Case 2: Check if a profile with this email already exists inside this tenant
  const { data: matchedTenantProfile } = await adminSupabase
    .from('profiles')
    .select('id, email, role')
    .eq('tenant_id', tenantId)
    .ilike('email', authEmail)
    .maybeSingle();

  if (matchedTenantProfile?.id) {
    if (!params.resetExistingPassword && !params.recordId) {
      throw new Error(`An account with login "${authEmail}" already exists for this school.`);
    }

    const matchedId = String(matchedTenantProfile.id);
    const { error: updErr } = await adminSupabase.auth.admin.updateUserById(matchedId, {
      password,
      user_metadata: {
        full_name: cleanFullName,
        role: matchedTenantProfile.role || role,
        tenant_id: tenantId,
        requires_password_change: true,
      },
    });
    if (updErr) {
      throw new Error(`Failed to reset existing account credentials: ${updErr.message}`);
    }

    await adminSupabase
      .from('profiles')
      .update({
        requires_password_change: true,
        is_active: true,
      })
      .eq('id', matchedId);

    if (params.recordTable && params.recordId) {
      await adminSupabase
        .from(params.recordTable)
        .update({ profile_id: matchedId, ...(params.recordTable === 'parents' ? { is_active: true } : {}) })
        .eq('id', params.recordId)
        .eq('tenant_id', tenantId);
    }

    const effectiveEmail = matchedTenantProfile.email ? String(matchedTenantProfile.email).toLowerCase() : authEmail;
    const loginId =
      role === 'student'
        ? params.identifier?.trim() || effectiveEmail
        : role === 'parent'
          ? (isValidEmailFormat(params.email) ? effectiveEmail : params.phone?.trim() || effectiveEmail)
          : effectiveEmail;

    return {
      userId: matchedId,
      role: (matchedTenantProfile.role as ProvisionableRole) || role,
      fullName: cleanFullName,
      loginId,
      authEmail: effectiveEmail,
      tempPassword: password,
      mode: 'reset',
    };
  }

  // Case 3: Create brand-new Auth user via Supabase Admin API
  let createdAuth = await adminSupabase.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: cleanFullName,
      role,
      tenant_id: tenantId,
      requires_password_change: true,
    },
  });

  // If student/parent has a personal email already registered on another tenant, fall back to school-scoped login email
  if (
    createdAuth.error &&
    (createdAuth.error.status === 422 || createdAuth.error.message.toLowerCase().includes('already registered'))
  ) {
    if (role === 'student') {
      const synthetic = buildSyntheticStudentEmail(params.identifier, params.recordId || String(randomInt(100000, 999999)));
      if (synthetic !== authEmail) {
        authEmail = synthetic;
        createdAuth = await adminSupabase.auth.admin.createUser({
          email: authEmail,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: cleanFullName,
            role,
            tenant_id: tenantId,
            requires_password_change: true,
          },
        });
      }
    } else if (role === 'parent') {
      const synthetic = buildSyntheticParentEmail(params.phone, params.recordId || String(randomInt(100000, 999999)));
      if (synthetic !== authEmail) {
        authEmail = synthetic;
        createdAuth = await adminSupabase.auth.admin.createUser({
          email: authEmail,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: cleanFullName,
            role,
            tenant_id: tenantId,
            requires_password_change: true,
          },
        });
      }
    }
  }

  if (createdAuth.error || !createdAuth.data?.user) {
    throw new Error(createdAuth.error?.message || 'Failed to create portal account.');
  }

  const userId = createdAuth.data.user.id;

  const { error: profInsertErr } = await adminSupabase.from('profiles').upsert(
    {
      id: userId,
      tenant_id: tenantId,
      role,
      full_name: cleanFullName,
      email: authEmail,
      phone: params.phone?.trim() || null,
      job_title: params.jobTitle?.trim() || null,
      staff_id: role === 'teacher' || role === 'exam_officer' ? params.identifier?.trim() || null : null,
      is_active: true,
      requires_password_change: true,
    },
    { onConflict: 'id' }
  );

  if (profInsertErr) {
    throw new Error(`Account created, but profile setup failed: ${profInsertErr.message}`);
  }

  if (params.recordTable && params.recordId) {
    const updateFields: Record<string, unknown> = { profile_id: userId };
    if (params.recordTable === 'parents') {
      updateFields.is_active = true;
    }
    const { error: linkErr } = await adminSupabase
      .from(params.recordTable)
      .update(updateFields)
      .eq('id', params.recordId)
      .eq('tenant_id', tenantId);
    if (linkErr) {
      throw new Error(`Portal account created, but failed to link record: ${linkErr.message}`);
    }
  }

  const loginId =
    role === 'student'
      ? params.identifier?.trim() || authEmail
      : role === 'parent'
        ? (isValidEmailFormat(params.email) ? authEmail : params.phone?.trim() || authEmail)
        : authEmail;

  return {
    userId,
    role,
    fullName: cleanFullName,
    loginId,
    authEmail,
    tempPassword: password,
    mode: 'created',
  };
}
