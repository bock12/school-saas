'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { createAuthoritativeInvitation } from '@/lib/auth/invitations';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import type { CanonicalPermission } from '@/lib/auth/permissions-registry';
import { buildTenantAuthCallbackUrl, getConfiguredAppOrigin } from '@/lib/tenant-url';

export type AdminRole = 'school_admin' | 'org_admin' | 'super_admin';

/**
 * Authorization gate for tenant management actions.
 * Requires tenant admin, org admin, or super admin role with appropriate tenant scope.
 */
async function requireTenantAuthorization(tenantId: string, permission: CanonicalPermission) {
  const authorization = await requireServerActionAuthorization({
    permission,
    requestedTenantSlug: tenantId,
  });
  return authorization;
}

/**
 * Invites a user to be an admin or staff member for a tenant.
 * Records a server-authoritative invitation in `user_invitations` and dispatches via Supabase Auth Admin.
 */
export async function inviteTenantAdmin(
  email: string,
  name: string,
  tenantId: string,
  role: string = 'school_admin',
  tempPassword?: string,
  redirectTo?: string
) {
  // Authorization gate: verify caller has permission to invite to this tenant
  await requireTenantAuthorization(tenantId, 'staff.accounts.manage');

  if (!email) throw new Error('Email is required');
  if (!tenantId) throw new Error('Tenant ID is required');

  const supabaseAdmin = createAdminClient();

  // Resolve calling actor if available for authorization hierarchy enforcement
  let actor: { id: string; role: string; tenant_id: string | null } | undefined;
  try {
    const supabase = await createClient();
    const { data: { user: authUser } } = await supabase.auth.getUser();
    if (authUser) {
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id, role, tenant_id')
        .eq('id', authUser.id)
        .maybeSingle();
      if (profile) {
        actor = { id: profile.id, role: profile.role, tenant_id: profile.tenant_id };
      }
    }
  } catch {
    // In background or non-cookie contexts, proceed without actor check
  }

  // Create authoritative invitation record
  const invResult = await createAuthoritativeInvitation(
    { email, tenantId, role, fullName: name },
    actor,
    () => supabaseAdmin
  );

  if (!invResult.success) {
    throw new Error(`Invitation authorization failed: ${invResult.error}`);
  }

  let userId: string | undefined;

  if (tempPassword) {
    // Direct creation with password
    const { data: user, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: name, role, tenant_id: tenantId, requires_password_change: true },
    });

    if (authErr) {
      if (authErr.message.includes('already registered')) {
        throw new Error(`A user with email "${email}" already exists.`);
      }

      throw new Error(`Failed to create user account: ${authErr.message}`);
    }

    userId = user.user?.id;

    if (userId) {
      const { error: profileError } = await supabaseAdmin.from('profiles').upsert({
        id: userId,
        email,
        full_name: name || 'Staff Member',
        role,
        tenant_id: tenantId,
        is_active: true,
        requires_password_change: true,
      }, { onConflict: 'id', ignoreDuplicates: false });

      if (profileError) {
        console.error("[inviteTenantAdmin] Profile upsert failed:", profileError);
        throw new Error(`Profile creation failed: ${profileError.message}`);
      }

      if (invResult.invitation?.id) {
        await supabaseAdmin.from('user_invitations').update({
          status: 'accepted',
          accepted_at: new Date().toISOString(),
          accepted_by: userId,
        }).eq('id', invResult.invitation.id);
      }

      return { success: true, userId };
    }
  } else {
    // Invite flow
    const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      data: {
        full_name: name,
      },
      redirectTo: redirectTo ?? `${getConfiguredAppOrigin()}/api/auth/callback?next=/set-password`,
    });

    if (error) {
      if (error.message.toLowerCase().includes('already registered') ||
          error.message.toLowerCase().includes('already been invited')) {
        throw new Error(`A user with email "${email}" already exists or has a pending invite.`);
      }

      throw new Error(`Failed to send invite to ${email}: ${error.message}`);
    }

    userId = data.user?.id;
    return { success: true, userId, invitationId: invResult.invitation?.id };
  }

  return { success: true, userId };
}

/**
 * @deprecated Use inviteTenantAdmin instead.
 * Kept for backwards compatibility. Creates a user with a password directly.
 */
export async function createTenantAdmin(email: string, name: string, tempPassword?: string, tenantId?: string) {
  // Authorization gate: verify caller has permission to create admin for this tenant
  if (tenantId) {
    await requireTenantAuthorization(tenantId, 'staff.accounts.manage');
  } else {
    await requireServerActionAuthorization({ permission: 'staff.accounts.manage', requestedTenantSlug: '' });
  }

  if (!email) throw new Error('Email is required');

  const supabaseAdmin = createAdminClient();
  const password = tempPassword || Math.random().toString(36).slice(-10) + 'A1!';

  const { data: user, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });

  if (authErr) {
    if (authErr.message.includes('already registered')) {
      throw new Error('A user with this email already exists.');
    }
    throw new Error(`Failed to create admin user: ${authErr.message}`);
  }

  if (user.user && tenantId) {
    await supabaseAdmin.from('profiles').upsert({
      id: user.user.id,
      email,
      full_name: name || 'Admin',
      role: 'school_admin',
      tenant_id: tenantId,
    }, { onConflict: 'id', ignoreDuplicates: false });
  }

  return { success: true, userId: user.user?.id };
}

/**
 * Completely deletes a tenant (and its child schools) from the system.
 * Crucially, it finds all users associated with these tenants and deletes
 * their actual Supabase Auth accounts before deleting the tenant rows.
 */
export async function deleteTenantCompletely(tenantId: string) {
  // Authorization gate: only org_admin, super_admin, or tenant_admin can delete
  await requireServerActionAuthorization({
    permission: 'platform.tenants.manage',
    requestedTenantSlug: tenantId,
  });

  if (!tenantId) throw new Error('Tenant ID is required');

  const supabaseAdmin = createAdminClient();

  // 1. Get all child tenants (if any)
  const { data: children } = await supabaseAdmin
    .from('tenants')
    .select('id')
    .eq('parent_id', tenantId);
  
  const tenantIds = [tenantId, ...(children?.map(c => c.id) || [])];

  // 2. Find all profiles belonging to these tenants
  const { data: profiles } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .in('tenant_id', tenantIds);

  // 3. Delete all auth users using Supabase Auth Admin API
  // We do this BEFORE deleting the tenant so that we have the profile records to loop through.
  // Deleting the auth user automatically cascades and deletes the profile row anyway.
  if (profiles && profiles.length > 0) {
    for (const profile of profiles) {
      const { error: deleteAuthErr } = await supabaseAdmin.auth.admin.deleteUser(profile.id);
      if (deleteAuthErr) {
        console.error(`Failed to delete auth user ${profile.id}:`, deleteAuthErr.message);
      }
    }
  }

  // 4. Delete the child tenants
  if (children && children.length > 0) {
    const { error: childError } = await supabaseAdmin
      .from('tenants')
      .delete()
      .eq('parent_id', tenantId);
    
    if (childError) throw new Error(`Failed to delete children: ${childError.message}`);
  }

  // 5. Delete the parent tenant
  const { error } = await supabaseAdmin
    .from('tenants')
    .delete()
    .eq('id', tenantId);

  if (error) throw new Error(`Failed to delete tenant: ${error.message}`);

  return { success: true };
}

export async function addSchoolToOrg(
  orgId: string,
  opts: {
    name: string;
    slug: string;
    schoolType: string;
    schoolLevels?: string[];
    schoolShifts?: string[];
    adminEmail?: string;
    adminName?: string;
    adminPassword?: string;
  }
) {
  // Authorization gate: verify caller is an org_admin or super_admin for this organization
  const authorization = await requireTenantAuthorization(orgId, 'staff.accounts.manage');
  if (
    authorization.authContext.baseRole !== 'org_admin' &&
    authorization.authContext.baseRole !== 'super_admin' &&
    !authorization.authContext.isSuperAdmin
  ) {
    return { success: false, error: 'Organization administrator authority required.' };
  }

  const { hierarchyApi } = await import('@/features/tenant-management/api/hierarchy.api');
  try {
    const result = await hierarchyApi.addSchoolToOrganization(orgId, opts);

    // Optionally create a school admin for the new school
    if (opts.adminEmail) {
      const redirectTo = buildTenantAuthCallbackUrl(opts.slug, '/set-password');
      await inviteTenantAdmin(
        opts.adminEmail,
        opts.adminName ?? 'School Admin',
        result.id,
        'school_admin',
        opts.adminPassword,
        redirectTo
      );
    }

    return { success: true, schoolId: result.id, schoolSlug: result.slug };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to add school.';
    return { success: false, error: message };
  }
}

/**
 * Assigns an admin to a school.
 * Can re-assign an existing profile (by profileId) or create/invite a new user (by email).
 */
export async function assignSchoolAdmin(
  schoolId: string,
  schoolSlug: string,
  opts: {
    profileId?: string;        // existing user — just re-assign their tenant
    email?: string;            // new user
    name?: string;
    tempPassword?: string;     // if provided, use password mode; otherwise invite
  }
) {
  // Authorization gate: verify caller has permission to assign admin to this school
  await requireTenantAuthorization(schoolId, 'staff.accounts.manage');

  if (!schoolId) return { success: false, error: 'School ID is required.' };
  if (!opts.profileId && !opts.email) return { success: false, error: 'Either a staff profile or email is required.' };

  const supabaseAdmin = createAdminClient();

  try {
    if (opts.profileId) {
      // Re-assign existing profile to this school
      const { error } = await supabaseAdmin
        .from('profiles')
        .update({ tenant_id: schoolId, role: 'school_admin' })
        .eq('id', opts.profileId);
      if (error) throw new Error(error.message);
    } else if (opts.email) {
      const redirectTo = buildTenantAuthCallbackUrl(schoolSlug, '/set-password');
      await inviteTenantAdmin(opts.email, opts.name ?? 'School Admin', schoolId, 'school_admin', opts.tempPassword, redirectTo);
    }
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to assign admin.';
    return { success: false, error: message };
  }
}

/**
 * Adds a new staff member to an org or one of its schools.
 */
export async function addStaffMember(
  orgId: string,
  opts: {
    email: string;
    name: string;
    role: string;
    tenantId: string;   // could be orgId or a school's id
    tenantSlug: string;
    department?: string;
    office?: string;
    jobTitle?: string;
    staffId?: string;
    phone?: string;
    tempPassword?: string;
    avatarUrl?: string;
  }
) {
  // Authorization gate: verify caller has permission to add staff to this tenant
  await requireTenantAuthorization(opts.tenantId, 'staff.accounts.manage');

  if (!opts.email) return { success: false, error: 'Email is required.' };

  const redirectTo = buildTenantAuthCallbackUrl(opts.tenantSlug, '/set-password');

  try {
    const result = await inviteTenantAdmin(
      opts.email,
      opts.name,
      opts.tenantId,
      opts.role as AdminRole,
      opts.tempPassword,
      redirectTo
    );

    // Patch extra profile fields
    if (result.userId) {
      const supabaseAdmin = createAdminClient();
      const { error: patchErr } = await supabaseAdmin.from('profiles').update({
        department: opts.department ?? null,
        office: opts.office ?? null,
        job_title: opts.jobTitle ?? null,
        staff_id: opts.staffId ?? null,
        phone: opts.phone ?? null,
        avatar_url: opts.avatarUrl ?? null,
      }).eq('id', result.userId);

      if (patchErr) {
        console.error("[addStaffMemberDirectly] Profile fields update failed:", patchErr);
      }
    }

    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to add staff member.';
    return { success: false, error: message };
  }
}

/**
 * Updates an existing staff member's profile
 */
export async function updateStaffProfile(
  userId: string,
  opts: {
    name?: string;
    role?: string;
    tenantId?: string;
    department?: string;
    office?: string;
    jobTitle?: string;
    staffId?: string;
    phone?: string;
    avatarUrl?: string;
  }
) {
  // Authorization gate: verify caller has permission to update this profile
  if (opts.tenantId) {
    await requireTenantAuthorization(opts.tenantId, 'staff.accounts.manage');
  } else {
    await requireServerActionAuthorization({ permission: 'staff.accounts.manage', requestedTenantSlug: '' });
  }

  if (!userId) return { success: false, error: 'User ID is required.' };

  const supabaseAdmin = createAdminClient();
  try {
    const updateData: Record<string, unknown> = {};
    if (opts.name !== undefined) updateData.full_name = opts.name;
    if (opts.role !== undefined) updateData.role = opts.role;
    if (opts.tenantId !== undefined) updateData.tenant_id = opts.tenantId;
    if (opts.department !== undefined) updateData.department = opts.department;
    if (opts.office !== undefined) updateData.office = opts.office;
    if (opts.jobTitle !== undefined) updateData.job_title = opts.jobTitle;
    if (opts.staffId !== undefined) updateData.staff_id = opts.staffId;
    if (opts.phone !== undefined) updateData.phone = opts.phone;
    if (opts.avatarUrl !== undefined) updateData.avatar_url = opts.avatarUrl;

    const { error } = await supabaseAdmin
      .from('profiles')
      .update(updateData)
      .eq('id', userId);

    if (error) throw new Error(error.message);

    // Sync auth metadata if role or name changed
    if (opts.name !== undefined || opts.role !== undefined || opts.tenantId !== undefined) {
      const { data: user } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (user?.user?.user_metadata) {
        await supabaseAdmin.auth.admin.updateUserById(userId, {
          user_metadata: {
            ...user.user.user_metadata,
            ...(opts.name && { full_name: opts.name }),
            ...(opts.role && { role: opts.role }),
            ...(opts.tenantId && { tenant_id: opts.tenantId }),
          }
        });
      }
    }

    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update staff member.';
    return { success: false, error: message };
  }
}

/**
 * Bulk-imports staff members from a CSV-parsed array.
 * Returns a per-row result array for error reporting.
 */
export async function bulkImportStaff(
  rows: {
    email: string;
    name: string;
    role: string;
    tenantId: string;
    tenantSlug: string;
    department?: string;
  }[]
) {
  // Authorization gate: verify caller has permission on the tenant
  if (rows.length > 0) {
    await requireTenantAuthorization(rows[0].tenantId, 'staff.accounts.manage');
  } else {
    await requireServerActionAuthorization({ permission: 'staff.accounts.manage', requestedTenantSlug: '' });
  }

  const results: { email: string; success: boolean; error?: string }[] = [];

  for (const row of rows) {
    const res = await addStaffMember(row.tenantId, {
      email: row.email,
      name: row.name,
      role: row.role,
      tenantId: row.tenantId,
      tenantSlug: row.tenantSlug,
      department: row.department,
    });
    results.push({ email: row.email, ...res });
  }

  return results;
}

/**
 * Saves branding settings for a tenant.
 */
export async function saveBrandingSettings(
  tenantId: string,
  data: {
    name?: string;
    primary_color?: string;
    secondary_color?: string;
    logo_url?: string;
    favicon_url?: string;
    custom_font?: string;
    custom_domain?: string;
    email_sender_name?: string;
    email_reply_to?: string;
    hide_platform_branding?: boolean;
    login_bg_url?: string;
  }
) {
  // Authorization gate: verify caller has permission to modify branding
  await requireTenantAuthorization(tenantId, 'staff.accounts.manage');

  if (!tenantId) return { success: false, error: 'Tenant ID required.' };
  const supabaseAdmin = createAdminClient();

  let resolvedTenantId = tenantId;
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId);
  if (!isUUID) {
    const { data: tRecord } = await supabaseAdmin
      .from('tenants')
      .select('id')
      .eq('slug', tenantId)
      .maybeSingle();
    if (tRecord?.id) {
      resolvedTenantId = tRecord.id;
    }
  }

  const { error } = await supabaseAdmin
    .from('tenants')
    .update(data)
    .eq('id', resolvedTenantId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

/**
 * Saves org-level general/security settings.
 */
export async function saveOrgSettings(
  tenantId: string,
  data: Record<string, unknown>
) {
  // Authorization gate: verify caller has tenant admin permission for this school/organization
  await requireTenantAuthorization(tenantId, 'staff.accounts.manage');

  if (!tenantId) return { success: false, error: 'Tenant ID required.' };
  const supabaseAdmin = createAdminClient();

  let resolvedTenantId = tenantId;
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId);
  if (!isUUID) {
    const { data: tRecord } = await supabaseAdmin
      .from('tenants')
      .select('id')
      .eq('slug', tenantId)
      .maybeSingle();
    if (tRecord?.id) {
      resolvedTenantId = tRecord.id;
    }
  }

  // 1. Update tenants table with basic tenant fields
  const tenantFields: Record<string, unknown> = {};
  if (data.name !== undefined) tenantFields.name = data.name;
  if (data.contact_email !== undefined) tenantFields.contact_email = data.contact_email;
  if (data.contact_phone !== undefined) tenantFields.contact_phone = data.contact_phone;
  if (data.address !== undefined) tenantFields.address = data.address;
  if (data.primary_color !== undefined) tenantFields.primary_color = data.primary_color;
  if (data.secondary_color !== undefined) tenantFields.secondary_color = data.secondary_color;
  if (data.custom_domain !== undefined) tenantFields.custom_domain = data.custom_domain;
  if (data.logo_url !== undefined) tenantFields.logo_url = data.logo_url;
  if (Array.isArray(data.school_levels)) tenantFields.school_levels = data.school_levels;

  if (Object.keys(tenantFields).length > 0) {
    const { error: tenantError } = await supabaseAdmin
      .from('tenants')
      .update(tenantFields)
      .eq('id', resolvedTenantId);
    if (tenantError) {
      return { success: false, error: tenantError.message };
    }
  }

  // 2. Filter only valid columns for org_settings table
  const validOrgCols = [
    'contact_email',
    'contact_phone',
    'address',
    'timezone',
    'language',
    'min_password_length',
    'password_expiry_days',
    'lockout_attempts',
    'session_timeout_mins',
    'require_mfa',
    'staff_approval_required',
  ];

  const orgSettingsPayload: Record<string, unknown> = {
    tenant_id: resolvedTenantId,
    updated_at: new Date().toISOString(),
  };

  let hasOrgFields = false;
  for (const key of validOrgCols) {
    if (data[key] !== undefined) {
      orgSettingsPayload[key] = data[key];
      hasOrgFields = true;
    }
  }

  if (hasOrgFields) {
    const { error } = await supabaseAdmin
      .from('org_settings')
      .upsert(orgSettingsPayload, { onConflict: 'tenant_id' });
    if (error) {
      console.warn('[saveOrgSettings] org_settings table update note:', error.message);
    }
  }

  return { success: true };
}


