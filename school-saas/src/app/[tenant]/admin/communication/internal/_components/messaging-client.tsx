'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle, PhoneCall, Settings, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import ChatSidebar from './chat-sidebar';
import ChatWindow from './chat-window';
import NewDmModal from './new-dm-modal';
import NewGroupModal from './new-group-modal';
import ChatPrivacyModal from './chat-privacy-modal';
import CallModal from './call-modal';
import {
  loadChannelMessages, loadChannelMembers,
  createDirectMessageChannel, createGroupChannel,
  updatePresence, markMessagesDelivered, markChannelRead,
} from './actions';
import type { ChatChannel, ChatMessage, ChatUser } from './actions';

// ── Role-based messaging rules ────────────────────────────────────────────
export const MESSAGING_RULES: Record<string, {
  canDmRoles: string[];
  canCreateGroup: boolean;
  canAddToGroup: string[];
  label: string;
}> = {
  super_admin:  { canDmRoles: ['*'], canCreateGroup: true,  canAddToGroup: ['*'],                                  label: 'Super Admin'  },
  org_admin:    { canDmRoles: ['*'], canCreateGroup: true,  canAddToGroup: ['*'],                                  label: 'Org Admin'    },
  school_admin: { canDmRoles: ['*'], canCreateGroup: true,  canAddToGroup: ['*'],                                  label: 'Admin'        },
  teacher:      { canDmRoles: ['school_admin','teacher','student','parent','org_admin','super_admin'],
                                      canCreateGroup: true,  canAddToGroup: ['teacher','student','parent'],         label: 'Teacher'      },
  student:      { canDmRoles: ['teacher','school_admin'],   canCreateGroup: false, canAddToGroup: [],              label: 'Student'      },
  parent:       { canDmRoles: ['teacher','school_admin'],   canCreateGroup: false, canAddToGroup: [],              label: 'Parent'       },
};

export function canUserDm(myRole: string, targetRole: string): boolean {
  const rule = MESSAGING_RULES[myRole];
  if (!rule) return false;
  if (rule.canDmRoles.includes('*')) return true;
  return rule.canDmRoles.includes(targetRole);
}

export type CallState = {
  channelId: string;
  peerId: string;           // primary peer (first non-self for groups)
  peerIds: string[];        // all peers: 1 for DM, N for group
  peerName: string;
  peerAvatar: string | null;
  type: 'voice' | 'video';
  direction: 'incoming' | 'outgoing';
  isGroup: boolean;
};

interface MessagingClientProps {
  tenantSlug: string;
  tenantId: string;
  currentUserId: string;
  currentUser: ChatUser;
  currentUserRole: string;
  initialChannels: ChatChannel[];
  initialUsers: ChatUser[];
  initialStatusMessage: string;
  initialLastSeen: 'everyone' | 'contacts' | 'nobody';
  initialOnline: 'everyone' | 'same_as_last_seen' | 'nobody';
}

export default function MessagingClient({
  tenantSlug,
  tenantId,
  currentUserId,
  currentUser,
  currentUserRole,
  initialChannels,
  initialUsers,
  initialStatusMessage,
  initialLastSeen,
  initialOnline,
}: MessagingClientProps) {
  const [channels, setChannels] = useState<ChatChannel[]>(initialChannels);
  const [users, setUsers] = useState<ChatUser[]>(initialUsers);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [showDmModal, setShowDmModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState(initialStatusMessage);
  const [lastSeen, setLastSeen] = useState(initialLastSeen);
  const [online, setOnline] = useState(initialOnline);
  const [callState, setCallState] = useState<CallState | null>(null);
  const [dmError, setDmError] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [callingToast, setCallingToast] = useState<string | null>(null);
  const [supabase] = useState(() => createClient());
  const callStateRef = useRef<CallState | null>(null);
  const myRule = MESSAGING_RULES[currentUserRole] || MESSAGING_RULES.student;

  // ── Realtime: active channel messages ─────────────────────────────────────
  useEffect(() => {
    let active = true;
    if (!activeChannelId) {
      void Promise.resolve().then(() => {
        if (active) setMessages([]);
      });
      return () => {
        active = false;
      };
    }

    void Promise.resolve().then(() => {
      if (!active) return;
      setMessagesLoading(true);
      loadChannelMessages(activeChannelId).then(msgs => {
        if (!active) return;
        setMessages(msgs);
        setMessagesLoading(false);
        markMessagesDelivered(activeChannelId);
        markChannelRead(activeChannelId);
      });
    });

    const handleIncomingMessage = (newMsg: ChatMessage) => {
      if (newMsg.sender_id !== currentUserId) {
        markChannelRead(activeChannelId);
      }
      setMessages(prev => {
        const isDuplicate = prev.some(m => m.id === newMsg.id || (m.id.startsWith('temp-') && m.content === newMsg.content && m.sender_id === newMsg.sender_id));
        if (isDuplicate) {
          return prev.map(m => m.id.startsWith('temp-') && m.content === newMsg.content && m.sender_id === newMsg.sender_id ? { ...newMsg, sender: m.sender || newMsg.sender } : m);
        }
        return [...prev, { ...newMsg, reactions: newMsg.reactions || {}, read_by: newMsg.read_by || [] }];
      });
    };

    const msgSub = supabase
      .channel(`msgs:${activeChannelId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'chat_messages',
        filter: `channel_id=eq.${activeChannelId}`,
      }, payload => handleIncomingMessage(payload.new as ChatMessage))
      .on('broadcast', { event: 'new_msg' }, ({ payload }) => {
        if (payload?.channel_id === activeChannelId) {
          handleIncomingMessage(payload as ChatMessage);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'chat_messages',
        filter: `channel_id=eq.${activeChannelId}`,
      }, payload => {
        const updated = payload.new as ChatMessage;
        setMessages(prev => prev.map(m => m.id === updated.id ? { ...m, ...updated, sender: m.sender || prev.find(x => x.id === m.id)?.sender } : m));
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(msgSub);
    };
  }, [activeChannelId, currentUserId, supabase]);

  // ── Realtime: tenant-wide message stream & channel list ──────────────────
  useEffect(() => {
    if (!tenantId) return;

    // 1. Instant WebSocket broadcast across all channels in tenant
    const streamSub = supabase
      .channel(`tenant_msg_stream:${tenantId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'incoming_msg' }, ({ payload }) => {
        const msg = payload as ChatMessage;
        if (!msg || !msg.channel_id) return;

        // If currently open, add to message list
        if (msg.channel_id === activeChannelId) {
          setMessages(prev => {
            if (prev.some(m => m.id === msg.id || (m.id.startsWith('temp-') && m.content === msg.content && m.sender_id === msg.sender_id))) return prev;
            return [...prev, { ...msg, reactions: msg.reactions || {}, read_by: msg.read_by || [] }];
          });
        }

        // Update sidebar channel preview & unread counter
        setChannels(prev => prev.map(ch => {
          if (ch.id !== msg.channel_id) return ch;
          const isCurrent = ch.id === activeChannelId;
          const senderName = msg.sender?.full_name || (ch.participants || []).find(p => p.id === msg.sender_id)?.full_name || 'User';
          const contentPreview = msg.attachment ? '📎 Attachment' : (msg.content || '');
          return {
            ...ch,
            last_message: {
              content: contentPreview,
              sender_name: senderName,
              created_at: msg.created_at,
            },
            updated_at: msg.created_at,
            unread_count: isCurrent || msg.sender_id === currentUserId ? ch.unread_count : (ch.unread_count || 0) + 1,
          };
        }));
      })
      .subscribe();

    // 2. Postgres CDC backup
    const channelSub = supabase
      .channel(`chlist:${currentUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_channels', filter: `tenant_id=eq.${tenantId}` }, () => {
        import('./actions').then(({ loadMessagingData }) => {
          loadMessagingData(tenantSlug).then(data => {
            setChannels(prev => data.channels.map(ch => ({ ...ch, participants: prev.find(p => p.id === ch.id)?.participants || ch.participants })));
          });
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members' }, () => {
        import('./actions').then(({ loadMessagingData }) => {
          loadMessagingData(tenantSlug).then(data => {
            setChannels(prev => data.channels.map(ch => ({ ...ch, participants: prev.find(p => p.id === ch.id)?.participants || ch.participants })));
          });
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(streamSub);
      supabase.removeChannel(channelSub);
    };
  }, [currentUserId, tenantId, tenantSlug, activeChannelId, supabase]);

  // Keep callStateRef in sync so the incoming call listener is always current
  // without needing to re-subscribe to the Supabase channel.
  useEffect(() => { callStateRef.current = callState; }, [callState]);

  // ── Realtime: incoming call signals ───────────────────────────────────────
  // Subscribe ONCE (no callState in deps). Use callStateRef inside the handler
  // to read the latest value without triggering re-subscription churn.
  useEffect(() => {
    const callSub = supabase
      .channel(`call-signal:${currentUserId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'call-invite' }, ({ payload }) => {
        if (payload.to === currentUserId && !callStateRef.current) {
          setCallState({
            channelId: payload.channelId,
            peerId: payload.from,
            peerIds: [payload.from],
            peerName: payload.fromName,
            peerAvatar: payload.fromAvatar,
            type: payload.callType,
            direction: 'incoming',
            isGroup: payload.isGroup ?? false,
          });
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(callSub); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId]);

  // ── Enrich channels with participant profiles ──────────────────────────────
  const attemptedEnrichRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const pending = channels.filter(
      ch => (!ch.participants || ch.participants.length === 0) && !attemptedEnrichRef.current.has(ch.id)
    );
    if (pending.length === 0) return;
    pending.forEach(ch => attemptedEnrichRef.current.add(ch.id));
    let active = true;
    const enrichChannels = async () => {
      const updates = new Map<string, ChatUser[]>();
      await Promise.all(pending.map(async ch => {
        try {
          const members = await loadChannelMembers(ch.id);
          updates.set(ch.id, members);
        } catch {
          // Leave marked as attempted to avoid retry loops
        }
      }));
      if (active && updates.size > 0) {
        setChannels(prev => prev.map(ch => updates.has(ch.id) ? { ...ch, participants: updates.get(ch.id) } : ch));
      }
    };
    void enrichChannels();
    return () => { active = false; };
  }, [channels]);

  // ── Realtime presence sync via Supabase Realtime Presence ──────────────────
  useEffect(() => {
    if (!tenantId || !currentUserId) return;
    const presenceCh = supabase.channel(`tenant_presence:${tenantId}`, {
      config: { presence: { key: currentUserId } },
    });

    presenceCh
      .on('presence', { event: 'sync' }, () => {
        const state = presenceCh.presenceState();
        const onlineUserIds = new Set(Object.keys(state));
        setUsers(prev => prev.map(u => ({
          ...u,
          online: onlineUserIds.has(u.id),
        })));
        setChannels(prev => prev.map(ch => ({
          ...ch,
          participants: ch.participants?.map(p => ({
            ...p,
            online: onlineUserIds.has(p.id),
          })),
        })));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceCh.track({
            user_id: currentUserId,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      presenceCh.untrack();
      supabase.removeChannel(presenceCh);
    };
  }, [tenantId, currentUserId, supabase]);

  // ── Presence heartbeat in database ─────────────────────────────────────────
  useEffect(() => {
    updatePresence(true);
    const interval = setInterval(() => { if (document.visibilityState === 'visible') updatePresence(true); }, 30000);
    const onVisibility = () => updatePresence(document.visibilityState === 'visible');
    const onUnload = () => updatePresence(false);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('beforeunload', onUnload); updatePresence(false); };
  }, []);


  // ── Channel selection ──────────────────────────────────────────────────────
  const handleSelectChannel = useCallback((id: string) => {
    setActiveChannelId(id);
    setChannels(prev => prev.map(ch => ch.id === id ? { ...ch, unread_count: 0 } : ch));
  }, []);

  // ── Create DM ──────────────────────────────────────────────────────────────
  const handleStartDm = useCallback(async (user: ChatUser) => {
    if (!canUserDm(currentUserRole, user.role)) {
      setDmError(`As a ${myRule.label}, you cannot send direct messages to ${user.role}s.`);
      return;
    }
    setShowDmModal(false);
    setDmError(null);
    if (!tenantId) { setDmError('Cannot create chat: tenant not found.'); return; }

    const res = await createDirectMessageChannel(tenantId, user.id);
    if (res.success && res.channelId) {
      if (!res.existing) {
        const newCh: ChatChannel = {
          id: res.channelId, tenant_id: tenantId, type: 'direct', name: null,
          avatar_url: null, admin_ids: [currentUserId], only_admins_can_post: false,
          last_message: null, updated_at: new Date().toISOString(), created_at: new Date().toISOString(),
          created_by: currentUserId, unread_count: 0, is_pinned: false, is_muted: false,
          participants: [currentUser, user],
        };
        setChannels(prev => [newCh, ...prev]);
      }
      setActiveChannelId(res.channelId!);
    } else {
      setDmError(res.error || 'Failed to open chat. Please check that the database migration has been run.');
    }
  }, [tenantId, currentUserId, currentUser, currentUserRole, myRule.label]);

  // ── Create Group ───────────────────────────────────────────────────────────
  const handleCreateGroup = useCallback(async (
    name: string,
    memberIds: string[],
    avatarUrl?: string,
    options?: { description?: string; onlyAdminsPost?: boolean }
  ) => {
    if (!myRule.canCreateGroup) {
      setGroupError('Your role does not have permission to create group chats.');
      return;
    }
    if (!tenantId) { setGroupError('Cannot create group: tenant not found.'); return; }

    setShowGroupModal(false);
    setGroupError(null);

    const fd = new FormData();
    fd.append('tenant_id', tenantId);
    fd.append('name', name);
    fd.append('member_ids', JSON.stringify(memberIds));
    if (avatarUrl) fd.append('avatar_url', avatarUrl);
    if (options?.description) fd.append('description', options.description);
    fd.append('only_admins_can_post', options?.onlyAdminsPost ? 'true' : 'false');

    const res = await createGroupChannel(fd);
    if (res.success && res.channelId) {
      const members = initialUsers.filter(u => memberIds.includes(u.id));
      const newCh: ChatChannel = {
        id: res.channelId, tenant_id: tenantId, type: 'group', name,
        description: res.description ?? options?.description ?? null,
        avatar_url: avatarUrl || null,
        admin_ids: [currentUserId],
        only_admins_can_post: res.onlyAdminsCanPost ?? Boolean(options?.onlyAdminsPost),
        last_message: null,
        updated_at: new Date().toISOString(), created_at: new Date().toISOString(),
        created_by: currentUserId, unread_count: 0, is_pinned: false, is_muted: false,
        participants: [currentUser, ...members],
      };
      setChannels(prev => [newCh, ...prev]);
      setActiveChannelId(res.channelId!);
    } else {
      setGroupError(res.error || 'Failed to create group. Please check that the database migration has been run.');
    }
  }, [tenantId, currentUserId, currentUser, initialUsers, myRule.canCreateGroup]);

  const handleChannelUpdated = useCallback((channelId: string, patch: Partial<ChatChannel>) => {
    setChannels(prev => prev.map(ch => ch.id === channelId ? { ...ch, ...patch } : ch));
  }, []);

  const handleChannelLeft = useCallback((channelId: string) => {
    setChannels(prev => prev.filter(ch => ch.id !== channelId));
    setActiveChannelId(prev => (prev === channelId ? null : prev));
  }, []);

  const handleMessagesForwarded = useCallback((targetChannelId: string, forwardedMsgs: ChatMessage[]) => {
    if (forwardedMsgs.length === 0) return;
    const last = forwardedMsgs[forwardedMsgs.length - 1];
    const preview = last.attachment ? '↪ Forwarded attachment' : (last.content || '').substring(0, 120);
    setChannels(prev => prev.map(ch => ch.id === targetChannelId ? {
      ...ch,
      last_message: {
        content: preview,
        sender_name: currentUser.full_name,
        created_at: last.created_at,
      },
      updated_at: last.created_at,
    } : ch));
    if (targetChannelId === activeChannelId) {
      setMessages(prev => [...prev, ...forwardedMsgs.map(m => ({ ...m, sender: currentUser }))]);
    }
  }, [activeChannelId, currentUser]);

  // ── Start a call ───────────────────────────────────────────────────────────
  const handleStartCall = useCallback(async (channelId: string, type: 'voice' | 'video') => {
    if (callStateRef.current) return; // already in a call
    const channel = channels.find(c => c.id === channelId);
    if (!channel) return;

    const isGroup = channel.type === 'group';
    const peers = (channel.participants || []).filter(p => p.id !== currentUserId);
    if (peers.length === 0) return;

    const primaryPeer = peers[0];
    setCallingToast(`${type === 'video' ? 'Video calling' : 'Calling'} ${isGroup ? channel.name || 'Group' : primaryPeer.full_name}...`);

    // Send invite to each peer
    await Promise.all(peers.map(async (peer) => {
      const peerSigCh = supabase.channel(`call-signal:${peer.id}`, {
        config: { broadcast: { self: false } },
      });
      await new Promise<void>((resolve) => {
        peerSigCh.subscribe((status) => { if (status === 'SUBSCRIBED') resolve(); });
        setTimeout(resolve, 2000);
      });
      await peerSigCh.send({
        type: 'broadcast',
        event: 'call-invite',
        payload: {
          from: currentUserId,
          fromName: currentUser.full_name,
          fromAvatar: currentUser.avatar_url,
          to: peer.id,
          channelId,
          callType: type,
          isGroup,
        },
      });
    }));

    setCallingToast(null);
    setCallState({
      channelId,
      peerId: primaryPeer.id,
      peerIds: peers.map(p => p.id),
      peerName: isGroup ? (channel.name || 'Group Call') : primaryPeer.full_name,
      peerAvatar: isGroup ? (channel.avatar_url || null) : primaryPeer.avatar_url,
      type,
      direction: 'outgoing',
      isGroup,
    });
  }, [channels, currentUserId, currentUser, supabase]);


  const activeChannel = channels.find(c => c.id === activeChannelId) || null;

  // Filter users for DM modal based on role rules
  const dmableUsers = myRule.canDmRoles.includes('*')
    ? users
    : users.filter(u => myRule.canDmRoles.includes(u.role));

  // Filter users for group modal based on role rules
  const groupableUsers = myRule.canAddToGroup.includes('*')
    ? users
    : users.filter(u => myRule.canAddToGroup.includes(u.role));


  return (
    <div className="flex h-full min-h-0 sm:rounded-xl border-y sm:border border-[hsl(var(--border))] overflow-hidden shadow-xl bg-[hsl(var(--bg-primary))] relative">

      {/* Error toasts */}
      {(dmError || groupError) && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 bg-rose-600 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl shadow-lg flex items-center gap-2 w-[calc(100%-1.5rem)] sm:w-auto max-w-sm animate-fade-in">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-0">{dmError || groupError}</span>
          <button
            type="button"
            onClick={() => { setDmError(null); setGroupError(null); }}
            className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded opacity-80 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Calling toast */}
      {callingToast && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl shadow-lg flex items-center gap-2 w-[calc(100%-1.5rem)] sm:w-auto max-w-sm animate-fade-in">
          <PhoneCall className="w-4 h-4 shrink-0" />
          <span className="truncate">{callingToast}</span>
        </div>
      )}

      {/* DB migration notice when tenantId is empty */}
      {!tenantId && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[hsl(var(--bg-primary)/0.95)] p-6">
          <div className="bg-[hsl(var(--bg-secondary))] border border-amber-500/30 rounded-2xl p-6 max-w-md text-center shadow-xl">
            <Settings className="w-7 h-7 text-amber-500 mx-auto mb-3" />
            <h3 className="text-sm font-black text-[hsl(var(--text-primary))] mb-2">Database Setup Required</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] mb-4">Run the chat tables migration in your Supabase SQL Editor to enable messaging.</p>
            <code className="block bg-[hsl(var(--bg-tertiary))] text-xs p-3 rounded-lg text-left font-mono text-amber-500 mb-3 overflow-x-auto">
              supabase/migrations/026_chat_tables.sql
            </code>
            <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Then enable Realtime on: chat_messages, chat_channels, chat_members</p>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <div className={`w-full md:w-80 lg:w-96 shrink-0 flex flex-col ${activeChannelId ? 'hidden md:flex' : 'flex'} h-full`}>
        <ChatSidebar
          channels={channels}
          activeChannelId={activeChannelId}
          currentUserId={currentUserId}
          currentUser={currentUser}
          statusMessage={statusMessage}
          canCreateGroup={myRule.canCreateGroup}
          onSelectChannel={handleSelectChannel}
          onNewDm={() => { setDmError(null); setShowDmModal(true); }}
          onNewGroup={myRule.canCreateGroup ? () => { setGroupError(null); setShowGroupModal(true); } : undefined}
          onOpenPrivacy={() => setShowPrivacyModal(true)}
          onStatusChange={s => setStatusMessage(s)}
        />
      </div>

      {/* Chat window */}
      <div className={`flex-1 flex flex-col min-w-0 h-full ${!activeChannelId ? 'hidden md:flex' : 'flex'}`}>
        {messagesLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="flex flex-col items-center gap-3 text-[hsl(var(--text-tertiary))]">
              <span className="w-8 h-8 border-2 border-[hsl(var(--accent)/0.3)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
              <p className="text-xs">Loading messages...</p>
            </div>
          </div>
        ) : (
          <ChatWindow
            channel={activeChannel}
            channels={channels}
            messages={messages}
            currentUserId={currentUserId}
            currentUser={currentUser}
            onBack={() => setActiveChannelId(null)}
            onMessagesChange={setMessages}
            onStartCall={handleStartCall}
            onChannelUpdated={handleChannelUpdated}
            onChannelLeft={handleChannelLeft}
            onMessagesForwarded={handleMessagesForwarded}
          />
        )}
      </div>

      {/* Modals */}
      {showDmModal && (
        <NewDmModal
          users={dmableUsers}
          currentUserRole={currentUserRole}
          onSelectUser={handleStartDm}
          onClose={() => setShowDmModal(false)}
        />
      )}
      {showGroupModal && myRule.canCreateGroup && (
        <NewGroupModal
          users={groupableUsers}
          onCreate={handleCreateGroup}
          onClose={() => setShowGroupModal(false)}
        />
      )}
      <ChatPrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        initialStatus={statusMessage}
        initialLastSeen={lastSeen}
        initialOnline={online}
        onSettingsSaved={s => { setStatusMessage(s.statusMessage); setLastSeen(s.lastSeenVisibility); setOnline(s.onlineVisibility); }}
      />
      {callState && (
        <CallModal
          callState={callState}
          currentUser={currentUser}
          supabase={supabase}
          onClose={() => setCallState(null)}
        />
      )}
    </div>
  );
}
