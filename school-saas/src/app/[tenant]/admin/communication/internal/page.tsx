import Link from 'next/link';
import { ArrowLeft, Lock, MessageSquare } from 'lucide-react';
import { requireTenantUser } from '@/lib/auth/guards';
import { loadMessagingData, loadPresence } from './_components/actions';
import MessagingClient from './_components/messaging-client';
import type { ChatUser } from './_components/actions';

export const metadata = {
  title: 'Internal Messaging',
  description: 'WhatsApp-style secure direct messaging and group chats for all school users.',
};

export default async function InternalMessagingPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const { user, profile } = await requireTenantUser(tenant);

  // Load initial channels + available users from Supabase
  const { channels, users, tenantId } = await loadMessagingData(tenant);

  // Load current user's presence/privacy settings
  const presenceMap = await loadPresence([user.id]);
  const myPresence = presenceMap[user.id] || {};

  const currentUser: ChatUser = {
    id: user.id,
    full_name: profile.full_name || user.email?.split('@')[0] || 'Me',
    role: profile.role,
    avatar_url: 'avatar_url' in profile && typeof profile.avatar_url === 'string' ? profile.avatar_url : null,
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-4rem)] -m-4 sm:-m-6 p-0">
      {/* Compact responsive header */}
      <div className="px-3 sm:px-6 py-2.5 sm:pt-3.5 sm:pb-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shrink-0">
        <div className="flex items-center justify-between gap-3 max-w-[1600px] mx-auto">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={`/${tenant}/admin/communication`}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Hub</span>
            </Link>
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-base sm:text-xl font-bold text-[hsl(var(--text-primary))] tracking-tight truncate">
                <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 text-[hsl(var(--accent))] shrink-0" />
                <span className="truncate">Internal Messaging</span>
              </h1>
              <p className="hidden sm:block text-xs text-[hsl(var(--text-secondary))] mt-0.5 truncate">
                Secure direct messages and group chats across your school community
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-500 shrink-0 whitespace-nowrap">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">End-to-end encrypted</span>
            <span className="sm:hidden">Encrypted</span>
          </div>
        </div>
      </div>

      {/* Chat interface */}
      <div className="flex-1 min-h-0 px-0 sm:px-6 sm:py-4">
        <MessagingClient
          tenantSlug={tenant}
          tenantId={tenantId || ''}
          currentUserId={user.id}
          currentUser={currentUser}
          currentUserRole={profile.role}
          initialChannels={channels}
          initialUsers={users}
          initialStatusMessage={myPresence.status_message || 'Available'}
          initialLastSeen={myPresence.last_seen_visibility || 'everyone'}
          initialOnline={myPresence.online_visibility || 'everyone'}
        />
      </div>
    </div>
  );
}
