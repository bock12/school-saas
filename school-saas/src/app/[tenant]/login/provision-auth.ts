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

function buildDisambiguatedSyntheticStudentEmail(
  identifier: string | null | undefined,
  fallbackId: string,
  tenantId: string
): string {
  const baseLocal = sanitizeEmailLocal(identifier || '', `stu-${fallbackId.slice(0, 8).toLowerCase()}`);
  const suffix = sanitizeEmailLocal(fallbackId.slice(0, 6) || tenantId.slice(0, 6), tenantId.slice(0, 6).toLowerCase());
  const tenantTag = sanitizeEmailLocal(tenantId.slice(0, 4), 'sch');
  return `${baseLocal}-${tenantTag}${suffix}@student.schoolsaas.com`;
}

export function buildSyntheticParentEmail(phone: string | null | undefined, fallbackId: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const local = digits || `parent-${fallbackId.slice(0, 8).toLowerCase()}`;
  return `${local}@parent.schoolsaas.com`;
}

function buildDisambiguatedSyntheticParentEmail(
  phone: string | null | undefined,
  fallbackId: string,
  tenantId: string
): string {
  const digits = (phone || '').replace(/\D/g, '');
  const baseLocal = digits || `parent-${fallbackId.slice(0, 8).toLowerCase()}`;
  const suffix = sanitizeEmailLocal(fallbackId.slice(0, 6) || tenantId.slice(0, 6), tenantId.slice(0, 6).toLowerCase());
  const tenantTag = sanitizeEmailLocal(tenantId.slice(0, 4), 'sch');
  return `${baseLocal}-${tenantTag}${suffix}@parent.schoolsaas.com`;
}

function isAlreadyRegisteredAuthError(error: { status?: number; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.status === 422 || Boolean(error.message && error.message.toLowerCase().includes('already registered'));
}

export function isValidEmailFormat(value: string | null | undefined): boolean {
  return Boolean(value && EMAIL_RE.test(value.trim()));
}

export interface ProvisionApplicantInput {
  id?: string | null;
  tenant_id?: string | null;
  student_id_number?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  dob?: string | null;
  address?: string | null;
  parent_name?: string | null;
  parent_email?: string | null;
  parent_phone?: string | null;
  is_direct_student?: boolean;
}

export async function provisionApplicantAuth(
  adminSupabase: ReturnType<typeof createAdminClient>,
  applicant: ProvisionApplicantInput,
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

  // Prefer an already-linked student/parent profile inside this tenant before matching solely by synthetic email
  let linkedProfileFromRecord: { id: string; tenant_id: string; role: string; email?: string | null } | null = null;
  if (role === 'student' && tenantId) {
    let linkedProfileId: string | null = null;
    if (applicant.is_direct_student && applicant.id) {
      const { data: directStu } = await adminSupabase
        .from('students')
        .select('profile_id')
        .eq('tenant_id', tenantId)
        .eq('id', applicant.id)
        .maybeSingle();
      if (directStu?.profile_id) linkedProfileId = String(directStu.profile_id);
    }
    if (!linkedProfileId && applicant.id) {
      const { data: byApp } = await adminSupabase
        .from('students')
        .select('profile_id')
        .eq('tenant_id', tenantId)
        .eq('applicant_id', applicant.id)
        .maybeSingle();
      if (byApp?.profile_id) linkedProfileId = String(byApp.profile_id);
    }
    if (!linkedProfileId && applicant.student_id_number) {
      const { data: byAdm } = await adminSupabase
        .from('students')
        .select('profile_id')
        .eq('tenant_id', tenantId)
        .eq('admission_number', applicant.student_id_number)
        .maybeSingle();
      if (byAdm?.profile_id) linkedProfileId = String(byAdm.profile_id);
    }
    if (linkedProfileId) {
      const { data: prof } = await adminSupabase
        .from('profiles')
        .select('id, tenant_id, role, email')
        .eq('id', linkedProfileId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (prof?.id) {
        linkedProfileFromRecord = prof as { id: string; tenant_id: string; role: string; email?: string | null };
      }
    }
  }

  // Check if a tenant-scoped profile already exists for this login email
  let existingProfile = linkedProfileFromRecord;
  if (!existingProfile) {
    const { data: byEmailProfile } = await adminSupabase
      .from('profiles')
      .select('id, tenant_id, role, email')
      .eq('tenant_id', tenantId)
      .ilike('email', email)
      .maybeSingle();
    if (byEmailProfile?.id) {
      existingProfile = byEmailProfile as { id: string; tenant_id: string; role: string; email?: string | null };
    }
  }

  if (existingProfile?.email) {
    email = String(existingProfile.email).toLowerCase();
  }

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
      if (isAlreadyRegisteredAuthError(authErr)) {
        const fallbackCandidates: string[] = [];
        if (role === 'student') {
          const synthetic = buildSyntheticStudentEmail(applicant.student_id_number, String(applicant.id || 'student'));
          if (synthetic !== email) fallbackCandidates.push(synthetic);
          fallbackCandidates.push(
            buildDisambiguatedSyntheticStudentEmail(
              applicant.student_id_number,
              String(applicant.id || 'student'),
              tenantId
            )
          );
        } else {
          const synthetic = buildSyntheticParentEmail(applicant.parent_phone, String(applicant.id || 'parent'));
          if (synthetic !== email) fallbackCandidates.push(synthetic);
          fallbackCandidates.push(
            buildDisambiguatedSyntheticParentEmail(
              applicant.parent_phone,
              String(applicant.id || 'parent'),
              tenantId
            )
          );
        }

        let created = false;
        for (const candidateEmail of fallbackCandidates) {
          if (candidateEmail === email) continue;
          const retry = await adminSupabase.auth.admin.createUser({
            email: candidateEmail,
            password: passwordUsed,
            email_confirm: true,
            user_metadata: {
              full_name: fullName,
              role,
              tenant_id: tenantId,
              requires_password_change: true,
            },
          });
          if (!retry.error && retry.data?.user) {
            email = candidateEmail;
            authUserId = retry.data.user.id;
            created = true;
            break;
          }
          if (!isAlreadyRegisteredAuthError(retry.error)) {
            break;
          }
        }
        if (!created) {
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

    if (profErr) {
      throw new Error(`Failed to verify linked portal profile: ${profErr.message}`);
    }

    if (!existingProf) {
      // Stale profile_id reference (deleted/missing profile): clear link and re-provision/re-link cleanly
      console.warn('[provisionPortalAccountWithPassword] Clearing stale profile_id link:', linkedProfileId);
      linkedProfileId = '';
      if (params.recordTable && params.recordId) {
        await adminSupabase
          .from(params.recordTable)
          .update({ profile_id: null })
          .eq('id', params.recordId)
          .eq('tenant_id', tenantId);
      }
    } else {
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

  // If student/parent login email is already registered on another tenant, fall back to a school/record-disambiguated synthetic email
  if (createdAuth.error && isAlreadyRegisteredAuthError(createdAuth.error)) {
    const fallbackId = params.recordId || String(randomInt(100000, 999999));
    const fallbackEmails: string[] = [];

    if (role === 'student') {
      fallbackEmails.push(buildSyntheticStudentEmail(params.identifier, fallbackId));
      fallbackEmails.push(buildDisambiguatedSyntheticStudentEmail(params.identifier, fallbackId, tenantId));
    } else if (role === 'parent') {
      fallbackEmails.push(buildSyntheticParentEmail(params.phone, fallbackId));
      fallbackEmails.push(buildDisambiguatedSyntheticParentEmail(params.phone, fallbackId, tenantId));
    }

    for (const candidateEmail of fallbackEmails) {
      if (candidateEmail === authEmail) continue;
      authEmail = candidateEmail;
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
      if (!createdAuth.error || !isAlreadyRegisteredAuthError(createdAuth.error)) {
        break;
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
