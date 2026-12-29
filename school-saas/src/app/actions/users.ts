'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { createAuthoritativeInvitation } from '@/lib/auth/invitations';
import { getPgPool } from '@/lib/db/pg-fallback';
import { upsertOfficerSignatureDirect } from '@/lib/actions/officer-signatures';
import {
  sanitizeSignatureDataUrl,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';
import { buildTenantAuthCallbackUrl } from '@/lib/tenant-url';
import { sanitizeProfileAvatarUrl } from '@/lib/utils/avatar-crop';
import {
  generateSecureTempPassword,
  isValidEmailFormat,
  provisionPortalAccountWithPassword,
  type ProvisionedCredentialResult,
} from '@/app/[tenant]/login/provision-auth';

export interface OfficialSignaturePayload {
  roleDesignation: OfficerSignatureRole;
  signatureDataUrl: string;
  captureMethod?: SignatureCaptureMethod;
  customTitle?: string | null;
}

// Reusing AdminRole type pattern
export type AppRole = 'super_admin' | 'org_admin' | 'school_admin' | 'teacher' | 'student' | 'parent' | 'exam_officer';

type ActorRole = AppRole;

type ProfileRecord = {
  id: string;
  tenant_id: string | null;
  role: ActorRole;
  email: string | null;
  full_name?: string | null;
  is_active?: boolean | null;
};

type TenantRecord = {
  id: string;
  slug: string;
  parent_id: string | null;
  type: string | null;
};

type ActionResult = { success: true } | { success: false; error: string };

const SCHOOL_ADMIN_MANAGEABLE_ROLES = new Set<ActorRole>(['teacher', 'student', 'parent', 'exam_officer']);
const ORG_ADMIN_ASSIGNABLE_ROLES = new Set<ActorRole>(['org_admin', 'school_admin', 'teacher', 'student', 'parent', 'exam_officer']);

async function getActorProfile(): Promise<ProfileRecord | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, tenant_id, role, email, full_name, is_active')
    .eq('id', user.id)
    .single();

  if (!profile?.is_active) return null;

  return profile as ProfileRecord;
}

async function getTargetProfile(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<ProfileRecord | null> {
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, tenant_id, role, email, full_name, is_active')
    .eq('id', userId)
    .single();

  return (profile as ProfileRecord | null) ?? null;
}

async function getTenant(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  tenantId: string | null
): Promise<TenantRecord | null> {
  if (!tenantId) return null;

  const { data: tenant } = await supabaseAdmin
    .from('tenants')
    .select('id, slug, parent_id, type')
    .eq('id', tenantId)
    .single();

  return (tenant as TenantRecord | null) ?? null;
}

async function getTenantBySlug(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  tenantSlug: string
): Promise<TenantRecord | null> {
  const { data: tenant } = await supabaseAdmin
    .from('tenants')
    .select('id, slug, parent_id, type')
    .eq('slug', tenantSlug)
    .single();

  return (tenant as TenantRecord | null) ?? null;
}

async function canManageTarget(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  actor: ProfileRecord,
  target: ProfileRecord
) {
  if (actor.id === target.id) {
    return { allowed: false, error: 'You cannot perform this action on your own account.' };
  }

  if (actor.role === 'super_admin') {
    return { allowed: true };
  }

  if (target.role === 'super_admin') {
    return { allowed: false, error: 'Only super admins can manage super admin accounts.' };
  }

  if (!actor.tenant_id || !target.tenant_id) {
    return { allowed: false, error: 'User tenant scope could not be verified.' };
  }

  if (actor.role === 'org_admin') {
    if (target.tenant_id === actor.tenant_id) {
      return { allowed: true };
    }

    const targetTenant = await getTenant(supabaseAdmin, target.tenant_id);
    if (targetTenant?.parent_id === actor.tenant_id) {
      return { allowed: true };
    }

    return { allowed: false, error: 'Target user is outside your organization.' };
  }

  if (actor.role === 'school_admin') {
    if (target.tenant_id !== actor.tenant_id) {
      return { allowed: false, error: 'Target user is outside your school.' };
    }

    if (!SCHOOL_ADMIN_MANAGEABLE_ROLES.has(target.role)) {
      return { allowed: false, error: 'School admins cannot manage admin accounts.' };
    }

    return { allowed: true };
  }

  return { allowed: false, error: 'You do not have permission to manage users.' };
}

async function authorizeUserAction(userId: string) {
  const supabaseAdmin = createAdminClient();
  const actor = await getActorProfile();

  if (!actor) {
    return { success: false as const, error: 'Authentication required.' };
  }

  const target = await getTargetProfile(supabaseAdmin, userId);
  if (!target) {
    return { success: false as const, error: 'Target user was not found.' };
  }

  const access = await canManageTarget(supabaseAdmin, actor, target);
  if (!access.allowed) {
    return { success: false as const, error: access.error ?? 'User action is not allowed.' };
  }

  return { success: true as const, supabaseAdmin, actor, target };
}

function canAssignRole(actor: ProfileRecord, target: ProfileRecord, nextRole: ActorRole) {
  if (actor.role === 'super_admin') return { allowed: true };

  if (nextRole === 'super_admin') {
    return { allowed: false, error: 'Only super admins can assign the super admin role.' };
  }

  if (actor.role === 'org_admin') {
    if (!ORG_ADMIN_ASSIGNABLE_ROLES.has(nextRole)) {
      return { allowed: false, error: 'This role cannot be assigned by an org admin.' };
    }
    return { allowed: true };
  }

  if (actor.role === 'school_admin') {
    if (!SCHOOL_ADMIN_MANAGEABLE_ROLES.has(target.role) || !SCHOOL_ADMIN_MANAGEABLE_ROLES.has(nextRole)) {
      return { allowed: false, error: 'School admins can assign only teacher, student, parent, or exam officer roles.' };
    }
    return { allowed: true };
  }

  return { allowed: false, error: 'You do not have permission to assign roles.' };
}

export async function toggleUserStatus(userId: string, currentStatus: boolean): Promise<ActionResult> {
  const auth = await authorizeUserAction(userId);
  if (!auth.success) return auth;

  const { supabaseAdmin } = auth;
  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ is_active: !currentStatus })
    .eq('id', userId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function updateUserRole(
  userId: string,
  role: AppRole,
  jobTitle?: string,
  officialSignature?: OfficialSignaturePayload | null
): Promise<ActionResult> {
  const auth = await authorizeUserAction(userId);
  if (!auth.success) return auth;

  const { supabaseAdmin, actor, target } = auth;
  const assignment = canAssignRole(actor, target, role);
  if (!assignment.allowed) {
    return { success: false, error: assignment.error ?? 'Role assignment is not allowed.' };
  }

  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ role, job_title: jobTitle ?? null })
    .eq('id', userId);

  if (error) return { success: false, error: error.message };
  
  // Update the auth user's metadata as well so it's in sync
  const { data: user } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (user?.user?.user_metadata) {
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      user_metadata: {
        ...user.user.user_metadata,
        role,
        job_title: jobTitle ?? null
      }
    });
  }

  if (officialSignature && target.tenant_id) {
    const cleanSig = sanitizeSignatureDataUrl(officialSignature.signatureDataUrl);
    if (cleanSig) {
      const pool = getPgPool();
      if (pool) {
        await upsertOfficerSignatureDirect(pool, {
          tenantId: target.tenant_id,
          actorId: actor.id,
          roleDesignation: officialSignature.roleDesignation,
          officerName: target.full_name || target.email || 'Staff Officer',
          customTitle: officialSignature.customTitle ?? (jobTitle || null),
          signatureDataUrl: cleanSig,
          captureMethod: officialSignature.captureMethod || 'drawn',
          profileId: target.id,
        }).catch(() => undefined);
      }
    }
  }

  return { success: true };
}

export async function deleteUserAccount(userId: string) {
  const auth = await authorizeUserAction(userId);
  if (!auth.success) return auth;

  const { supabaseAdmin } = auth;
  
  // Deleting from auth.users cascades to profiles automatically
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function sendPasswordReset(email: string, tenantSlug: string) {
  const supabaseAdmin = createAdminClient();
  const actor = await getActorProfile();
  if (!actor) {
    return { success: false, error: 'Authentication required.' };
  }

  const tenant = await getTenantBySlug(supabaseAdmin, tenantSlug);
  if (!tenant) {
    return { success: false, error: 'Tenant was not found.' };
  }

  const { data: target } = await supabaseAdmin
    .from('profiles')
    .select('id, tenant_id, role, email, full_name, is_active')
    .eq('email', email)
    .maybeSingle();

  if (!target) {
    return { success: false, error: 'Target user was not found.' };
  }

  const targetProfile = target as ProfileRecord;
  if (targetProfile.tenant_id !== tenant.id) {
    return { success: false, error: 'Target user does not belong to this tenant.' };
  }

  const access = await canManageTarget(supabaseAdmin, actor, targetProfile);
  if (!access.allowed) {
    return { success: false, error: access.error ?? 'Password reset is not allowed.' };
  }

  // Redirect to the tenant's password reset page
  const redirectTo = buildTenantAuthCallbackUrl(tenantSlug, '/set-password');

  const { error } = await supabaseAdmin.auth.resetPasswordForEmail(email, {
    redirectTo
  });

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function resetUserPasswordManually(userId: string, newPassword?: string) {
  const auth = await authorizeUserAction(userId);
  if (!auth.success) return auth;

  const { supabaseAdmin, target } = auth;
  const trimmed = newPassword?.trim() || '';
  if (trimmed && trimmed.length < 8) {
    return { success: false as const, error: 'Password must be at least 8 characters long.' };
  }

  const finalPassword = trimmed || generateSecureTempPassword(12);
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);

  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: finalPassword,
    user_metadata: {
      ...(authUser?.user?.user_metadata || {}),
      role: target.role,
      tenant_id: target.tenant_id,
      requires_password_change: true,
    },
  });

  if (error) return { success: false as const, error: error.message };

  await supabaseAdmin
    .from('profiles')
    .update({ requires_password_change: true, is_active: true })
    .eq('id', userId);

  return { success: true as const, tempPassword: finalPassword };
}

export async function provisionSchoolUserAccount(
  tenantSlug: string,
  input: {
    role: AppRole;
    fullName: string;
    email?: string;
    phone?: string;
    identifier?: string;
    jobTitle?: string;
    method: 'password' | 'invite';
    password?: string;
    officialSignature?: OfficialSignaturePayload | null;
  }
): Promise<{
  success: boolean;
  method?: 'password' | 'invite';
  email?: string;
  credential?: ProvisionedCredentialResult;
  error?: string;
}> {
  const supabaseAdmin = createAdminClient();
  const actor = await getActorProfile();
  if (!actor) {
    return { success: false, error: 'Authentication required.' };
  }

  const tenant = await getTenantBySlug(supabaseAdmin, tenantSlug);
  if (!tenant) {
    return { success: false, error: 'School not found.' };
  }

  // Enforce tenant scope & role assignment hierarchy
  if (actor.role === 'super_admin') {
    // Allowed across tenants
  } else if (actor.role === 'org_admin') {
    const inOrg = tenant.id === actor.tenant_id || tenant.parent_id === actor.tenant_id;
    if (!inOrg) {
      return { success: false, error: 'Target school is outside your organization.' };
    }
    if (!ORG_ADMIN_ASSIGNABLE_ROLES.has(input.role)) {
      return { success: false, error: 'You cannot provision an account with this role.' };
    }
  } else if (actor.role === 'school_admin') {
    if (tenant.id !== actor.tenant_id) {
      return { success: false, error: 'You can only provision accounts inside your own school.' };
    }
    if (!SCHOOL_ADMIN_MANAGEABLE_ROLES.has(input.role)) {
      return {
        success: false,
        error: 'School admins can only create teacher, student, parent, or exam officer accounts.',
      };
    }
  } else {
    return { success: false, error: 'You do not have permission to provision user accounts.' };
  }

  const fullName = input.fullName.trim();
  if (!fullName) {
    return { success: false, error: 'Full name is required.' };
  }

  const email = input.email?.trim() || '';
  const phone = input.phone?.trim() || '';
  const identifier = input.identifier?.trim() || '';

  if (input.method === 'invite') {
    if (!isValidEmailFormat(email)) {
      return { success: false, error: 'A valid email address is required to send an invitation.' };
    }

    const invResult = await createAuthoritativeInvitation(
      { email: email.toLowerCase(), tenantId: tenant.id, role: input.role, fullName },
      { id: actor.id, role: actor.role, tenant_id: actor.tenant_id },
      () => supabaseAdmin
    );
    if (!invResult.success) {
      return { success: false, error: invResult.error || 'Invitation authorization failed.' };
    }

    const redirectTo = buildTenantAuthCallbackUrl(tenantSlug, '/set-password');
    const { error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(email.toLowerCase(), {
      data: { full_name: fullName },
      redirectTo,
    });
    if (inviteErr) {
      return { success: false, error: inviteErr.message };
    }

    if (input.officialSignature) {
      const cleanSig = sanitizeSignatureDataUrl(input.officialSignature.signatureDataUrl);
      if (cleanSig) {
        const pool = getPgPool();
        if (pool) {
          await upsertOfficerSignatureDirect(pool, {
            tenantId: tenant.id,
            actorId: actor.id,
            roleDesignation: input.officialSignature.roleDesignation,
            officerName: fullName,
            customTitle: input.officialSignature.customTitle ?? (input.jobTitle?.trim() || null),
            signatureDataUrl: cleanSig,
            captureMethod: input.officialSignature.captureMethod || 'drawn',
          }).catch(() => undefined);
        }
      }
    }

    revalidatePath(`/${tenantSlug}/admin/users-roles`);
    revalidatePath(`/${tenantSlug}/admin/settings`);
    return { success: true, method: 'invite', email: email.toLowerCase() };
  }

  if (input.role === 'super_admin') {
    return { success: false, error: 'Super admin accounts cannot be provisioned via school portal.' };
  }

  try {
    let recordTable: 'students' | 'parents' | 'teachers' | undefined;
    let recordId: string | null = null;
    let existingProfileId: string | null = null;

    if (input.role === 'student') {
      if (identifier) {
        const { data: existingStu } = await supabaseAdmin
          .from('students')
          .select('id, profile_id')
          .eq('tenant_id', tenant.id)
          .ilike('admission_number', identifier)
          .maybeSingle();
        if (existingStu) {
          recordTable = 'students';
          recordId = String(existingStu.id);
          existingProfileId = existingStu.profile_id ? String(existingStu.profile_id) : null;
        }
      }
      if (!recordId) {
        const [firstName, ...rest] = fullName.split(/\s+/);
        const lastName = rest.join(' ') || 'Student';
        const admissionNumber = identifier || `ADM-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const { data: createdStu, error: stuErr } = await supabaseAdmin
          .from('students')
          .insert({
            tenant_id: tenant.id,
            first_name: firstName || 'Student',
            last_name: lastName,
            email: isValidEmailFormat(email) ? email.toLowerCase() : null,
            phone: phone || null,
            admission_number: admissionNumber,
            is_active: true,
            admitted_at: new Date().toISOString(),
          })
          .select('id')
          .single();
        if (!stuErr && createdStu?.id) {
          recordTable = 'students';
          recordId = String(createdStu.id);
        }
      }
    } else if (input.role === 'teacher') {
      if (isValidEmailFormat(email)) {
        const { data: existingTeacher } = await supabaseAdmin
          .from('teachers')
          .select('id, profile_id')
          .eq('tenant_id', tenant.id)
          .ilike('email', email)
          .maybeSingle();
        if (existingTeacher) {
          recordTable = 'teachers';
          recordId = String(existingTeacher.id);
          existingProfileId = existingTeacher.profile_id ? String(existingTeacher.profile_id) : null;
        }
      }
      if (!recordId) {
        const [firstName, ...rest] = fullName.split(/\s+/);
        const lastName = rest.join(' ') || 'Staff';
        const { data: createdTeacher, error: tErr } = await supabaseAdmin
          .from('teachers')
          .insert({
            tenant_id: tenant.id,
            first_name: firstName || 'Teacher',
            last_name: lastName,
            email: isValidEmailFormat(email) ? email.toLowerCase() : null,
            phone: phone || null,
            employee_id: identifier || null,
            is_active: true,
            date_of_joining: new Date().toISOString().split('T')[0],
          })
          .select('id')
          .single();
        if (!tErr && createdTeacher?.id) {
          recordTable = 'teachers';
          recordId = String(createdTeacher.id);
        }
      }
    } else if (input.role === 'parent') {
      if (isValidEmailFormat(email)) {
        const { data: existingParent } = await supabaseAdmin
          .from('parents')
          .select('id, profile_id')
          .eq('tenant_id', tenant.id)
          .ilike('email', email)
          .maybeSingle();
        if (existingParent) {
          recordTable = 'parents';
          recordId = String(existingParent.id);
          existingProfileId = existingParent.profile_id ? String(existingParent.profile_id) : null;
        }
      }
      if (!recordId && phone) {
        const [firstName, ...rest] = fullName.split(/\s+/);
        const lastName = rest.join(' ') || 'Guardian';
        const { data: createdParent, error: pErr } = await supabaseAdmin
          .from('parents')
          .insert({
            tenant_id: tenant.id,
            first_name: firstName || 'Parent',
            last_name: lastName,
            email: isValidEmailFormat(email) ? email.toLowerCase() : null,
            phone,
            is_active: true,
          })
          .select('id')
          .single();
        if (!pErr && createdParent?.id) {
          recordTable = 'parents';
          recordId = String(createdParent.id);
        }
      }
    }

    const credential = await provisionPortalAccountWithPassword({
      adminSupabase: supabaseAdmin,
      tenantId: tenant.id,
      role: input.role,
      fullName,
      email: email || null,
      phone: phone || null,
      identifier: identifier || null,
      jobTitle: input.jobTitle || null,
      recordTable,
      recordId,
      existingProfileId,
      customPassword: input.password || null,
    });

    if (input.officialSignature) {
      const cleanSig = sanitizeSignatureDataUrl(input.officialSignature.signatureDataUrl);
      if (cleanSig) {
        const pool = getPgPool();
        if (pool) {
          await upsertOfficerSignatureDirect(pool, {
            tenantId: tenant.id,
            actorId: actor.id,
            roleDesignation: input.officialSignature.roleDesignation,
            officerName: fullName,
            customTitle: input.officialSignature.customTitle ?? (input.jobTitle?.trim() || null),
            signatureDataUrl: cleanSig,
            captureMethod: input.officialSignature.captureMethod || 'drawn',
            profileId: credential.userId,
            teacherId: recordTable === 'teachers' ? recordId : null,
          }).catch(() => undefined);
        }
      }
    }

    revalidatePath(`/${tenantSlug}/admin/users-roles`);
    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/teachers`);
    revalidatePath(`/${tenantSlug}/admin/parents`);
    revalidatePath(`/${tenantSlug}/admin/settings`);

    return {
      success: true,
      method: 'password',
      email: credential.authEmail,
      credential,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to provision user account.',
    };
  }
}

export async function updateMyProfile(input: {
  fullName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  tenantSlug?: string;
}): Promise<{ success: boolean; error?: string; avatarUrl?: string | null }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, error: 'You must be signed in to update your profile.' };
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (input.fullName !== undefined) {
      const cleanName = input.fullName.trim().slice(0, 160);
      if (cleanName) updates.full_name = cleanName;
    }

    if (input.phone !== undefined) {
      updates.phone = input.phone ? input.phone.trim().slice(0, 40) : null;
    }

    let safeAvatar: string | null | undefined = undefined;
    if (input.avatarUrl !== undefined) {
      if (!input.avatarUrl) {
        safeAvatar = null;
      } else {
        const validated = sanitizeProfileAvatarUrl(input.avatarUrl);
        if (!validated) {
          return {
            success: false,
            error: 'Invalid profile image. Please upload a PNG, JPEG, WebP, or GIF photo.',
          };
        }
        safeAvatar = validated;
      }
      updates.avatar_url = safeAvatar;
    }

    const admin = createAdminClient();
    const { error: updateError } = await admin
      .from('profiles')
      .update(updates)
      .eq('id', user.id);

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    // Only sync lightweight name into auth metadata (never base64 avatar data URLs).
    if (typeof updates.full_name === 'string') {
      await admin.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...(user.user_metadata || {}),
          full_name: updates.full_name,
        },
      });
    }

    if (input.tenantSlug) {
      revalidatePath(`/${input.tenantSlug}/admin/settings`);
      revalidatePath(`/${input.tenantSlug}/admin/org-staff`);
      revalidatePath(`/${input.tenantSlug}/admin/staff/id-cards`);
    }

    return { success: true, avatarUrl: safeAvatar };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update your profile.',
    };
  }
}
