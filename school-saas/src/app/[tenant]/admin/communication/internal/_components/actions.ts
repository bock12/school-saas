'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DM_ROLE_RULES: Record<string, string[]> = {
  super_admin: ['*'],
  org_admin: ['*'],
  school_admin: ['*'],
  teacher: ['school_admin', 'teacher', 'student', 'parent', 'org_admin', 'super_admin'],
  student: ['teacher', 'school_admin'],
  parent: ['teacher', 'school_admin'],
};

const GROUP_CREATOR_ROLES = new Set(['super_admin', 'org_admin', 'school_admin', 'teacher']);

const LAST_SEEN_VALUES = new Set(['everyone', 'contacts', 'nobody']);
const ONLINE_VALUES = new Set(['everyone', 'same_as_last_seen', 'nobody']);

function canRoleDm(myRole: string, targetRole: string): boolean {
  const allowed = DM_ROLE_RULES[myRole];
  if (!allowed) return false;
  return allowed.includes('*') || allowed.includes(targetRole);
}

function isSafeAttachmentUrl(url: unknown): boolean {
  if (typeof url !== 'string' || url.length === 0) return true;
  if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('blob:')) return true;
  if (url.startsWith('data:image/') || url.startsWith('data:audio/') || url.startsWith('data:application/pdf')) {
    return true;
  }
  return false;
}

interface PresenceRow {
  user_id: string;
  is_online: boolean;
  last_seen_at: string;
  status_message?: string | null;
  last_seen_visibility?: 'everyone' | 'contacts' | 'nobody';
  online_visibility?: 'everyone' | 'same_as_last_seen' | 'nobody';
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface ChatUser {
  id: string;
  full_name: string;
  role: string;
  avatar_url: string | null;
  online?: boolean;
  last_seen?: string | null;
  status_message?: string | null;
  online_visibility?: 'everyone' | 'same_as_last_seen' | 'nobody';
  last_seen_visibility?: 'everyone' | 'contacts' | 'nobody';
  starred?: boolean;
}

export interface ChatChannel {
  id: string;
  tenant_id: string;
  type: 'direct' | 'group';
  name: string | null;
  description?: string | null;
  avatar_url: string | null;
  admin_ids: string[];
  only_admins_can_post: boolean;
  last_message: { content: string; sender_name: string; created_at: string } | null;
  updated_at: string;
  created_at: string;
  created_by: string | null;
  // joined from chat_members for current user
  unread_count?: number;
  is_pinned?: boolean;
  is_muted?: boolean;
  // participants enriched client-side
  participants?: ChatUser[];
}

export interface ChatMessage {
  id: string;
  channel_id: string;
  sender_id: string;
  content: string | null;
  attachment: {
    type: string;
    name: string;
    url?: string;
    size?: number;
    duration?: string;
    options?: string[];
    date?: string;
    venue?: string;
    sub?: string;
    call_type?: string;
    caller_id?: string;
  } | null;
  reply_to_id: string | null;
  reply_to_snapshot: { content: string; sender_name: string } | null;
  reactions: Record<string, string[]>;
  is_edited: boolean;
  is_deleted: boolean;
  delivered?: boolean;
  read_by: string[];
  created_at: string;
  // enriched
  sender?: ChatUser;
}

async function getCallerProfile(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('id, full_name, role, tenant_id')
    .eq('id', userId)
    .single();
  return data as { id: string; full_name: string | null; role: string; tenant_id: string | null } | null;
}

function canAccessTenant(
  profile: { role: string; tenant_id: string | null } | null,
  tenantId: string,
): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin') return true;
  return profile.tenant_id === tenantId;
}

async function isChannelMember(
  supabase: Awaited<ReturnType<typeof createClient>>,
  channelId: string,
  userId: string,
): Promise<{ isMember: boolean; role: string | null }> {
  const { data } = await supabase
    .from('chat_members')
    .select('role')
    .eq('channel_id', channelId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) return { isMember: false, role: null };
  return { isMember: true, role: (data as { role?: string }).role ?? 'member' };
}

// ── Load initial data ──────────────────────────────────────────────────────

export async function loadMessagingData(tenantSlug: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { channels: [], users: [], currentUserId: null, tenantId: null };

  // Resolve tenant
  const { data: tenant } = await supabase
    .from('tenants').select('id').eq('slug', tenantSlug).single();
  if (!tenant) return { channels: [], users: [], currentUserId: null, tenantId: null };

  const callerProfile = await getCallerProfile(supabase, user.id);
  if (!canAccessTenant(callerProfile, tenant.id)) {
    return { channels: [], users: [], currentUserId: null, tenantId: null };
  }

  // Load channels the user is a member of, with their member metadata
  const { data: memberships } = await supabase
    .from('chat_members')
    .select('channel_id, unread_count, is_pinned, is_muted, role')
    .eq('user_id', user.id);

  const channelIds = (memberships || []).map(m => m.channel_id);

  let channels: ChatChannel[] = [];
  if (channelIds.length > 0) {
    const { data: rawChannels } = await supabase
      .from('chat_channels')
      .select('*')
      .in('id', channelIds)
      .eq('tenant_id', tenant.id)
      .order('updated_at', { ascending: false });

    // Merge membership metadata
    channels = (rawChannels || []).map(ch => {
      const membership = memberships?.find(m => m.channel_id === ch.id);
      return {
        ...ch,
        unread_count: membership?.unread_count || 0,
        is_pinned: membership?.is_pinned || false,
        is_muted: membership?.is_muted || false,
      };
    });
  }

  // Load users belonging to the same tenant (plus super_admins for support)
  const { data: profilesRaw } = await supabase
    .from('profiles')
    .select('id, full_name, role, avatar_url')
    .or(`tenant_id.eq.${tenant.id},role.eq.super_admin`)
    .neq('id', user.id);

  const profileIds = (profilesRaw || []).map(p => p.id);
  const presenceMap: Record<string, PresenceRow> = {};
  if (profileIds.length > 0) {
    const { data: presenceRows } = await supabase
      .from('chat_presence')
      .select('user_id, is_online, last_seen_at, status_message, online_visibility, last_seen_visibility')
      .in('user_id', profileIds);
    ((presenceRows || []) as PresenceRow[]).forEach(p => {
      presenceMap[p.user_id] = p;
    });
  }

  const now = Date.now();
  const users: ChatUser[] = (profilesRaw || []).map(p => {
    const presence = presenceMap[p.id];
    const isRecent = presence?.last_seen_at ? (now - new Date(presence.last_seen_at).getTime() < 90000) : false;
    return {
      id: p.id,
      full_name: p.full_name || 'Unknown User',
      role: p.role,
      avatar_url: p.avatar_url || null,
      online: Boolean(presence?.is_online && isRecent),
      last_seen: presence?.last_seen_at ?? null,
      status_message: presence?.status_message ?? null,
      online_visibility: presence?.online_visibility ?? 'everyone',
      last_seen_visibility: presence?.last_seen_visibility ?? 'everyone',
    };
  });

  return { channels, users, currentUserId: user.id, tenantId: tenant.id };
}

// ── Load messages for a channel ────────────────────────────────────────────

export async function loadChannelMessages(channelId: string): Promise<ChatMessage[]> {
  if (!UUID_RE.test(channelId)) return [];
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return [];

  const { data: messages } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('channel_id', channelId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true })
    .limit(100);

  if (!messages || messages.length === 0) return [];

  // Enrich with sender profiles
  const senderIds = [...new Set(messages.map(m => m.sender_id))];
  const { data: senderProfiles } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, role')
    .in('id', senderIds);

  const profileMap: Record<string, ChatUser> = {};
  (senderProfiles || []).forEach(p => {
    profileMap[p.id] = { id: p.id, full_name: p.full_name || 'User', avatar_url: p.avatar_url, role: p.role };
  });

  return messages.map(m => ({
    ...m,
    reactions: m.reactions || {},
    read_by: m.read_by || [],
    sender: profileMap[m.sender_id],
  }));
}

// ── Load channel members ───────────────────────────────────────────────────

export async function loadChannelMembers(channelId: string): Promise<ChatUser[]> {
  if (!UUID_RE.test(channelId)) return [];
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return [];

  const { data: members } = await supabase
    .from('chat_members')
    .select('user_id')
    .eq('channel_id', channelId);

  if (!members || members.length === 0) return [];

  const userIds = members.map(m => m.user_id);
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, role')
    .in('id', userIds);

  const { data: presenceData } = await supabase
    .from('chat_presence')
    .select('user_id, is_online, last_seen_at, status_message, online_visibility, last_seen_visibility')
    .in('user_id', userIds);
  const presMap: Record<string, PresenceRow> = {};
  ((presenceData || []) as PresenceRow[]).forEach(p => {
    presMap[p.user_id] = p;
  });

  const now = Date.now();
  return (profiles || []).map(p => {
    const pres = presMap[p.id];
    const isRecent = pres?.last_seen_at ? (now - new Date(pres.last_seen_at).getTime() < 90000) : false;
    return {
      id: p.id,
      full_name: p.full_name || 'User',
      avatar_url: p.avatar_url || null,
      role: p.role,
      online: Boolean(pres?.is_online && isRecent),
      last_seen: pres?.last_seen_at ?? null,
      online_visibility: pres?.online_visibility ?? 'everyone',
      last_seen_visibility: pres?.last_seen_visibility ?? 'everyone',
    };
  });
}

// ── Send a message ─────────────────────────────────────────────────────────

export async function sendMessage(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const channelId = String(formData.get('channel_id') ?? '');
  if (!UUID_RE.test(channelId)) return { success: false, error: 'Invalid channel ID' };

  const contentRaw = formData.get('content');
  const content = typeof contentRaw === 'string' ? contentRaw.trim().slice(0, 4000) : '';
  const replyToIdRaw = formData.get('reply_to_id');
  const replyToId = typeof replyToIdRaw === 'string' && UUID_RE.test(replyToIdRaw) ? replyToIdRaw : null;
  const replyToSnapshotRaw = formData.get('reply_to_snapshot') as string | null;
  const attachmentRaw = formData.get('attachment') as string | null;

  if (!content && !attachmentRaw) {
    return { success: false, error: 'Message content or attachment is required' };
  }

  const membership = await isChannelMember(supabase, channelId, user.id);
  if (!membership.isMember) {
    return { success: false, error: 'You are not a member of this channel' };
  }

  const { data: channelMeta } = await supabase
    .from('chat_channels')
    .select('id, type, only_admins_can_post, admin_ids')
    .eq('id', channelId)
    .single();
  if (!channelMeta) return { success: false, error: 'Channel not found' };

  if (
    channelMeta.type === 'group' &&
    channelMeta.only_admins_can_post &&
    membership.role !== 'admin' &&
    !(Array.isArray(channelMeta.admin_ids) && channelMeta.admin_ids.includes(user.id))
  ) {
    return { success: false, error: 'Only group admins can post in this channel' };
  }

  const { data: profile } = await supabase
    .from('profiles').select('full_name').eq('id', user.id).single();

  const messageData: Record<string, unknown> = {
    channel_id: channelId,
    sender_id: user.id,
    content: content || null,
    is_edited: false,
    is_deleted: false,
    read_by: [],
    delivered: false,
    reactions: {},
  };

  if (replyToId) messageData.reply_to_id = replyToId;
  if (replyToSnapshotRaw) {
    try {
      const parsed = JSON.parse(replyToSnapshotRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        messageData.reply_to_snapshot = parsed;
      }
    } catch {
      // Ignore malformed reply snapshot
    }
  }
  if (attachmentRaw) {
    try {
      const parsed = JSON.parse(attachmentRaw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { success: false, error: 'Invalid attachment format' };
      }
      if (!isSafeAttachmentUrl(parsed.url)) {
        return { success: false, error: 'Unsupported attachment URL scheme' };
      }
      messageData.attachment = parsed;
    } catch {
      return { success: false, error: 'Invalid attachment payload' };
    }
  }

  const { data: insertedMsg, error: msgError } = await supabase
    .from('chat_messages')
    .insert(messageData)
    .select('*')
    .single();

  if (msgError) return { success: false, error: msgError.message };

  const adminSupabase = createAdminClient();

  // Update channel's last_message + updated_at using admin client (after verifying membership)
  const lastMessagePreview = attachmentRaw
    ? '📎 Attachment'
    : content.substring(0, 120);

  const lastMsgObj = {
    content: lastMessagePreview,
    sender_name: profile?.full_name || 'User',
    created_at: new Date().toISOString(),
  };

  await adminSupabase.from('chat_channels').update({
    last_message: lastMsgObj,
    updated_at: new Date().toISOString(),
  }).eq('id', channelId);

  // Increment unread_count for all OTHER members using admin client
  const { data: otherMembers } = await adminSupabase
    .from('chat_members')
    .select('id, unread_count')
    .eq('channel_id', channelId)
    .neq('user_id', user.id);

  for (const member of otherMembers || []) {
    await adminSupabase.from('chat_members')
      .update({ unread_count: (member.unread_count || 0) + 1 })
      .eq('id', member.id);
  }

  return { success: true, message: insertedMsg };
}

// ── Create DM channel ──────────────────────────────────────────────────────

export async function createDirectMessageChannel(tenantId: string, targetUserId: string) {
  if (!UUID_RE.test(tenantId) || !UUID_RE.test(targetUserId)) {
    return { success: false, error: 'Invalid tenant or recipient ID' };
  }

  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };
  if (user.id === targetUserId) return { success: false, error: 'Cannot start a direct message with yourself' };

  const callerProfile = await getCallerProfile(supabase, user.id);
  if (!canAccessTenant(callerProfile, tenantId)) {
    return { success: false, error: 'Access denied for this school' };
  }

  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('id, role, tenant_id')
    .eq('id', targetUserId)
    .single();
  if (!targetProfile || !canAccessTenant(targetProfile as { role: string; tenant_id: string | null }, tenantId)) {
    return { success: false, error: 'Recipient not found in this school' };
  }

  if (!canRoleDm(callerProfile!.role, (targetProfile as { role: string }).role)) {
    return { success: false, error: 'Your role is not permitted to message this user' };
  }

  // Check if DM already exists between these two users
  const { data: existingMemberships } = await supabase
    .from('chat_members')
    .select('channel_id')
    .eq('user_id', user.id);

  const myChannelIds = (existingMemberships || []).map(m => m.channel_id);

  if (myChannelIds.length > 0) {
    const { data: existingDms } = await supabase
      .from('chat_channels')
      .select('id')
      .eq('type', 'direct')
      .eq('tenant_id', tenantId)
      .in('id', myChannelIds);

    for (const dm of existingDms || []) {
      const { data: otherMember } = await supabase
        .from('chat_members')
        .select('id')
        .eq('channel_id', dm.id)
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (otherMember) return { success: true, channelId: dm.id, existing: true };
    }
  }

  // Create new DM channel
  const { data: channel, error } = await supabase
    .from('chat_channels')
    .insert({ tenant_id: tenantId, type: 'direct', created_by: user.id })
    .select('id').single();

  if (error || !channel) return { success: false, error: error?.message || 'Failed to create channel' };

  // Add both participants as members using admin client
  await adminSupabase.from('chat_members').insert([
    { channel_id: channel.id, user_id: user.id, role: 'admin' },
    { channel_id: channel.id, user_id: targetUserId, role: 'member' },
  ]);

  return { success: true, channelId: channel.id, existing: false };
}

// ── Create Group channel ───────────────────────────────────────────────────

export async function createGroupChannel(formData: FormData) {
  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const tenantId = String(formData.get('tenant_id') ?? '');
  const name = String(formData.get('name') ?? '').trim().slice(0, 80);
  const descriptionRaw = formData.get('description');
  const description = typeof descriptionRaw === 'string' && descriptionRaw.trim()
    ? descriptionRaw.trim().slice(0, 200)
    : null;
  const onlyAdminsCanPost = formData.get('only_admins_can_post') === 'true';
  const avatarUrlRaw = formData.get('avatar_url');
  const avatarUrl = typeof avatarUrlRaw === 'string' && avatarUrlRaw.trim() ? avatarUrlRaw.trim() : null;
  const memberIdsRaw = String(formData.get('member_ids') ?? '[]');

  if (!UUID_RE.test(tenantId)) return { success: false, error: 'Invalid tenant ID' };
  if (!name) return { success: false, error: 'Group name is required' };
  if (avatarUrl && !isSafeAttachmentUrl(avatarUrl)) {
    return { success: false, error: 'Invalid group avatar URL' };
  }

  const callerProfile = await getCallerProfile(supabase, user.id);
  if (!canAccessTenant(callerProfile, tenantId)) {
    return { success: false, error: 'Access denied for this school' };
  }
  if (!GROUP_CREATOR_ROLES.has(callerProfile!.role)) {
    return { success: false, error: 'Your role is not permitted to create group chats' };
  }

  let parsedMemberIds: unknown;
  try {
    parsedMemberIds = JSON.parse(memberIdsRaw);
  } catch {
    return { success: false, error: 'Invalid member list' };
  }
  const requestedIds = Array.isArray(parsedMemberIds)
    ? [...new Set(parsedMemberIds.map(String).filter(id => UUID_RE.test(id)))]
    : [];
  if (requestedIds.length === 0) {
    return { success: false, error: 'Select at least one valid participant' };
  }

  // Filter member IDs strictly to profiles belonging to this tenant (or super_admin)
  const { data: validProfiles } = await supabase
    .from('profiles')
    .select('id')
    .in('id', requestedIds.slice(0, 200))
    .or(`tenant_id.eq.${tenantId},role.eq.super_admin`);

  const validMemberIds = (validProfiles || []).map(p => p.id);
  if (validMemberIds.length === 0) {
    return { success: false, error: 'No valid school members selected' };
  }

  const { data: channel, error } = await supabase
    .from('chat_channels')
    .insert({
      tenant_id: tenantId,
      type: 'group',
      name,
      description,
      only_admins_can_post: onlyAdminsCanPost,
      avatar_url: avatarUrl,
      created_by: user.id,
      admin_ids: [user.id],
    })
    .select('id').single();

  if (error || !channel) return { success: false, error: error?.message || 'Failed to create group' };

  // Add creator + all verified tenant members using admin client
  const allMemberIds = [...new Set([user.id, ...validMemberIds])];
  await adminSupabase.from('chat_members').insert(
    allMemberIds.map(uid => ({
      channel_id: channel.id,
      user_id: uid,
      role: uid === user.id ? 'admin' : 'member',
    }))
  );

  return { success: true, channelId: channel.id, description, onlyAdminsCanPost };
}

// ── Mark channel as read ───────────────────────────────────────────────────

export async function markChannelRead(channelId: string) {
  if (!UUID_RE.test(channelId)) return;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return;

  await supabase.from('chat_members').update({
    unread_count: 0,
    last_read_at: new Date().toISOString(),
  }).eq('channel_id', channelId).eq('user_id', user.id);

  // Fetch messages in this channel not sent by current user
  const { data: msgs } = await supabase
    .from('chat_messages')
    .select('id, read_by')
    .eq('channel_id', channelId)
    .neq('sender_id', user.id);

  for (const m of msgs || []) {
    const readBy: string[] = m.read_by || [];
    if (!readBy.includes(user.id)) {
      await supabase.from('chat_messages').update({
        read_by: [...readBy, user.id],
        delivered: true,
      }).eq('id', m.id);
    }
  }
}

export async function markMessagesDelivered(channelId: string) {
  if (!UUID_RE.test(channelId)) return;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return;

  await supabase.from('chat_messages').update({
    delivered: true,
  }).eq('channel_id', channelId).neq('sender_id', user.id).eq('delivered', false);
}

// ── Update message reaction ────────────────────────────────────────────────

export async function toggleReaction(messageId: string, emoji: string) {
  if (!UUID_RE.test(messageId) || !emoji || emoji.length > 16) return { success: false };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  const { data: msg } = await supabase
    .from('chat_messages').select('channel_id, reactions').eq('id', messageId).single();
  if (!msg) return { success: false };

  const { isMember } = await isChannelMember(supabase, msg.channel_id, user.id);
  if (!isMember) return { success: false };

  const reactions: Record<string, string[]> = msg.reactions || {};
  const currentUsers = reactions[emoji] || [];
  if (currentUsers.includes(user.id)) {
    reactions[emoji] = currentUsers.filter(id => id !== user.id);
    if (reactions[emoji].length === 0) delete reactions[emoji];
  } else {
    reactions[emoji] = [...currentUsers, user.id];
  }

  await supabase.from('chat_messages').update({ reactions }).eq('id', messageId);
  return { success: true };
}

// ── Edit message ───────────────────────────────────────────────────────────

export async function editMessage(messageId: string, newContent: string) {
  const trimmed = newContent.trim().slice(0, 4000);
  if (!UUID_RE.test(messageId) || !trimmed) return { success: false };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  await supabase.from('chat_messages').update({
    content: trimmed,
    is_edited: true,
    edited_at: new Date().toISOString(),
  }).eq('id', messageId).eq('sender_id', user.id);

  return { success: true };
}

// ── Delete message (soft delete) ───────────────────────────────────────────

export async function deleteMessage(messageId: string) {
  if (!UUID_RE.test(messageId)) return { success: false };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  await supabase.from('chat_messages').update({
    is_deleted: true,
    content: null,
  }).eq('id', messageId).eq('sender_id', user.id);

  return { success: true };
}

// ── Pin / Unpin channel ────────────────────────────────────────────────────

export async function togglePinChannel(channelId: string, pinned: boolean) {
  if (!UUID_RE.test(channelId)) return;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from('chat_members').update({ is_pinned: Boolean(pinned) })
    .eq('channel_id', channelId).eq('user_id', user.id);
}

// ── Mute / Unmute channel ──────────────────────────────────────────────────

export async function toggleMuteChannel(channelId: string, muted: boolean) {
  if (!UUID_RE.test(channelId)) return { success: false, error: 'Invalid channel ID' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return { success: false, error: 'Not a member of this channel' };

  const { error } = await supabase
    .from('chat_members')
    .update({ is_muted: Boolean(muted) })
    .eq('channel_id', channelId)
    .eq('user_id', user.id);

  if (error) return { success: false, error: error.message };
  return { success: true, isMuted: Boolean(muted) };
}

// ── Update Group settings (admin only) ─────────────────────────────────────

export async function updateGroupSettings(
  channelId: string,
  settings: { name?: string; description?: string | null; onlyAdminsCanPost?: boolean }
) {
  if (!UUID_RE.test(channelId)) return { success: false, error: 'Invalid channel ID' };
  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const membership = await isChannelMember(supabase, channelId, user.id);
  if (!membership.isMember) return { success: false, error: 'Not a member of this channel' };

  const { data: channelMeta } = await supabase
    .from('chat_channels')
    .select('id, type, admin_ids')
    .eq('id', channelId)
    .single();
  if (!channelMeta || channelMeta.type !== 'group') {
    return { success: false, error: 'Group not found' };
  }

  const isAdmin =
    membership.role === 'admin' ||
    (Array.isArray(channelMeta.admin_ids) && channelMeta.admin_ids.includes(user.id));
  if (!isAdmin) return { success: false, error: 'Only group admins can update group settings' };

  const updates: Record<string, unknown> = {};
  if (typeof settings.name === 'string') {
    const cleanName = settings.name.trim().slice(0, 80);
    if (!cleanName) return { success: false, error: 'Group name cannot be empty' };
    updates.name = cleanName;
  }
  if (settings.description !== undefined) {
    updates.description = typeof settings.description === 'string' && settings.description.trim()
      ? settings.description.trim().slice(0, 200)
      : null;
  }
  if (typeof settings.onlyAdminsCanPost === 'boolean') {
    updates.only_admins_can_post = settings.onlyAdminsCanPost;
  }

  if (Object.keys(updates).length === 0) return { success: true };

  const { error } = await adminSupabase
    .from('chat_channels')
    .update(updates)
    .eq('id', channelId);

  if (error) return { success: false, error: error.message };
  return { success: true, updates };
}

// ── Leave Group channel ────────────────────────────────────────────────────

export async function leaveGroupChannel(channelId: string) {
  if (!UUID_RE.test(channelId)) return { success: false, error: 'Invalid channel ID' };
  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const membership = await isChannelMember(supabase, channelId, user.id);
  if (!membership.isMember) return { success: false, error: 'Not a member of this group' };

  const { data: channelMeta } = await supabase
    .from('chat_channels')
    .select('id, type, admin_ids')
    .eq('id', channelId)
    .single();
  if (!channelMeta || channelMeta.type !== 'group') {
    return { success: false, error: 'You can only leave group chats' };
  }

  const { error: deleteErr } = await adminSupabase
    .from('chat_members')
    .delete()
    .eq('channel_id', channelId)
    .eq('user_id', user.id);
  if (deleteErr) return { success: false, error: deleteErr.message };

  const currentAdmins = Array.isArray(channelMeta.admin_ids) ? (channelMeta.admin_ids as string[]) : [];
  if (currentAdmins.includes(user.id)) {
    let nextAdmins = currentAdmins.filter(id => id !== user.id);
    if (nextAdmins.length === 0) {
      const { data: remaining } = await adminSupabase
        .from('chat_members')
        .select('user_id')
        .eq('channel_id', channelId)
        .order('joined_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (remaining?.user_id) {
        nextAdmins = [remaining.user_id as string];
        await adminSupabase
          .from('chat_members')
          .update({ role: 'admin' })
          .eq('channel_id', channelId)
          .eq('user_id', remaining.user_id);
      }
    }
    await adminSupabase
      .from('chat_channels')
      .update({ admin_ids: nextAdmins })
      .eq('id', channelId);
  }

  return { success: true };
}

// ── Forward messages to another channel ────────────────────────────────────

export async function forwardMessagesToChannel(targetChannelId: string, messageIds: string[]) {
  if (!UUID_RE.test(targetChannelId)) return { success: false, error: 'Invalid destination channel' };
  const validMsgIds = [...new Set(messageIds.filter(id => UUID_RE.test(id)))].slice(0, 20);
  if (validMsgIds.length === 0) return { success: false, error: 'No valid messages selected to forward' };

  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const targetMembership = await isChannelMember(supabase, targetChannelId, user.id);
  if (!targetMembership.isMember) {
    return { success: false, error: 'You are not a member of the destination chat' };
  }

  const { data: targetChannel } = await supabase
    .from('chat_channels')
    .select('id, type, only_admins_can_post, admin_ids')
    .eq('id', targetChannelId)
    .single();
  if (!targetChannel) return { success: false, error: 'Destination chat not found' };

  if (
    targetChannel.type === 'group' &&
    targetChannel.only_admins_can_post &&
    targetMembership.role !== 'admin' &&
    !(Array.isArray(targetChannel.admin_ids) && targetChannel.admin_ids.includes(user.id))
  ) {
    return { success: false, error: 'Only group admins can post in the selected group' };
  }

  // Only allow forwarding messages from channels the caller is a member of
  const { data: myMemberships } = await supabase
    .from('chat_members')
    .select('channel_id')
    .eq('user_id', user.id);
  const myChannelIds = (myMemberships || []).map(m => m.channel_id);
  if (myChannelIds.length === 0) return { success: false, error: 'No accessible source channels' };

  const { data: sourceMsgs } = await supabase
    .from('chat_messages')
    .select('id, content, attachment, channel_id, created_at')
    .in('id', validMsgIds)
    .in('channel_id', myChannelIds)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true });

  if (!sourceMsgs || sourceMsgs.length === 0) {
    return { success: false, error: 'No eligible messages found to forward' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .single();

  const forwardedMsgs: ChatMessage[] = [];
  for (const src of sourceMsgs) {
    const rawContent = typeof src.content === 'string' ? src.content.trim() : '';
    const forwardedContent = rawContent ? `↪ Forwarded:\n${rawContent}`.slice(0, 4000) : null;
    let safeAttachment: Record<string, unknown> | null = null;
    if (src.attachment && typeof src.attachment === 'object' && !Array.isArray(src.attachment)) {
      const att = src.attachment as Record<string, unknown>;
      if (isSafeAttachmentUrl(att.url)) safeAttachment = att;
    }
    if (!forwardedContent && !safeAttachment) continue;

    const { data: inserted } = await supabase
      .from('chat_messages')
      .insert({
        channel_id: targetChannelId,
        sender_id: user.id,
        content: forwardedContent,
        attachment: safeAttachment,
        is_edited: false,
        is_deleted: false,
        read_by: [],
        delivered: false,
        reactions: {},
      })
      .select('*')
      .single();

    if (inserted) forwardedMsgs.push(inserted as ChatMessage);
  }

  if (forwardedMsgs.length === 0) {
    return { success: false, error: 'Failed to forward selected messages' };
  }

  const last = forwardedMsgs[forwardedMsgs.length - 1];
  const lastPreview = last.attachment ? '↪ Forwarded attachment' : (last.content || '').substring(0, 120);
  await adminSupabase.from('chat_channels').update({
    last_message: {
      content: lastPreview,
      sender_name: profile?.full_name || 'User',
      created_at: new Date().toISOString(),
    },
    updated_at: new Date().toISOString(),
  }).eq('id', targetChannelId);

  const { data: otherMembers } = await adminSupabase
    .from('chat_members')
    .select('id, unread_count')
    .eq('channel_id', targetChannelId)
    .neq('user_id', user.id);
  for (const member of otherMembers || []) {
    await adminSupabase
      .from('chat_members')
      .update({ unread_count: (member.unread_count || 0) + forwardedMsgs.length })
      .eq('id', member.id);
  }

  return { success: true, count: forwardedMsgs.length, messages: forwardedMsgs };
}

// ── Block / Report conversation ────────────────────────────────────────────

export async function reportConversation(
  channelId: string,
  reason: string,
  alsoMute: boolean
) {
  if (!UUID_RE.test(channelId)) return { success: false, error: 'Invalid channel ID' };
  const cleanReason = reason.trim().slice(0, 500);
  if (!cleanReason) return { success: false, error: 'Please provide a reason for the report' };

  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return { success: false, error: 'Not a member of this conversation' };

  const { data: channelMeta } = await supabase
    .from('chat_channels')
    .select('id, tenant_id, type')
    .eq('id', channelId)
    .single();
  if (!channelMeta) return { success: false, error: 'Conversation not found' };

  if (alsoMute) {
    await supabase
      .from('chat_members')
      .update({ is_muted: true })
      .eq('channel_id', channelId)
      .eq('user_id', user.id);
  }

  const { error: auditErr } = await adminSupabase.from('audit_logs').insert({
    tenant_id: channelMeta.tenant_id,
    actor_id: user.id,
    action: 'chat_conversation_reported',
    entity_type: 'chat_channel',
    entity_id: channelId,
    metadata: {
      reason: cleanReason,
      also_muted: Boolean(alsoMute),
      channel_type: channelMeta.type,
    },
  });

  if (auditErr) return { success: false, error: 'Could not submit report right now' };
  return { success: true, isMuted: Boolean(alsoMute) };
}

// ── Update presence ────────────────────────────────────────────────────────

export async function updatePresence(isOnline: boolean) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from('chat_presence').upsert({
    user_id: user.id,
    is_online: Boolean(isOnline),
    last_seen_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
}

// ── Update privacy settings ────────────────────────────────────────────────

export async function updateChatPrivacySettings(settings: {
  lastSeenVisibility: 'everyone' | 'contacts' | 'nobody';
  onlineVisibility: 'everyone' | 'same_as_last_seen' | 'nobody';
  statusMessage: string;
}) {
  if (
    !LAST_SEEN_VALUES.has(settings.lastSeenVisibility) ||
    !ONLINE_VALUES.has(settings.onlineVisibility)
  ) {
    return { success: false };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  await supabase.from('chat_presence').upsert({
    user_id: user.id,
    last_seen_visibility: settings.lastSeenVisibility,
    online_visibility: settings.onlineVisibility,
    status_message: settings.statusMessage.trim().slice(0, 120),
  }, { onConflict: 'user_id' });

  return { success: true };
}

// ── Load presence for multiple users ──────────────────────────────────────

export async function loadPresence(userIds: string[]) {
  const validIds = [...new Set(userIds.filter(id => UUID_RE.test(id)))].slice(0, 200);
  if (validIds.length === 0) return {};

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return {};

  const { data } = await supabase
    .from('chat_presence')
    .select('user_id, is_online, last_seen_at, status_message, last_seen_visibility, online_visibility')
    .in('user_id', validIds);

  const map: Record<string, PresenceRow> = {};
  ((data || []) as PresenceRow[]).forEach(p => { map[p.user_id] = p; });
  return map;
}

// ── Log Call Message (Missed / Completed Call) ─────────────────────────────

export async function logCallMessage(
  channelId: string,
  callType: 'voice' | 'video',
  callStatus: 'missed' | 'completed' | 'declined' | 'unanswered',
  duration?: string
) {
  if (!UUID_RE.test(channelId)) return { success: false };
  if (callType !== 'voice' && callType !== 'video') return { success: false };
  if (!['missed', 'completed', 'declined', 'unanswered'].includes(callStatus)) return { success: false };

  const supabase = await createClient();
  const adminSupabase = createAdminClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };

  const { isMember } = await isChannelMember(supabase, channelId, user.id);
  if (!isMember) return { success: false };

  const isCompleted = callStatus === 'completed';
  const isVideo = callType === 'video';
  const baseTitle = isVideo ? 'Video Call' : 'Voice Call';
  const safeDuration = typeof duration === 'string' ? duration.trim().slice(0, 16) : '';

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .single();

  const senderName = profile?.full_name || 'User';

  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      channel_id: channelId,
      sender_id: user.id,
      content: baseTitle,
      attachment: {
        type: 'call',
        call_type: callType,
        name: baseTitle,
        duration: safeDuration,
        sub: callStatus,
        caller_id: user.id,
      },
    })
    .select()
    .single();

  if (error) return { success: false, error: error.message };

  await adminSupabase
    .from('chat_channels')
    .update({
      last_message: {
        content: `📞 ${baseTitle}${safeDuration ? ` (${safeDuration})` : isCompleted ? '' : ' (Unanswered)'}`,
        sender_name: senderName,
        created_at: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', channelId);

  return { success: true, message: data };
}

