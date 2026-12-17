/**
 * Staff Leave Management Page - Server Component
 * Displays leave requests with real data from approval_requests table
 */

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getPendingLeaveRequests } from '@/lib/actions/staff';
import { HCMHeader } from '../_components/hcm-header';
import { LeaveTableClient } from '../_components/leave-table-client';
import type { PendingLeaveRequest } from '@/lib/types/staff';

export const dynamic = 'force-dynamic';

export default async function LeaveManagementPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  if (!tenant) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch pending leave requests from server
  const { requests, count: pendingCount } = await getPendingLeaveRequests(school.id, 20);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title="Staff Leave & Absence Management"
        subtitle="Review leave applications, approve/reject requests, and track annual leave quotas."
        badge={`${pendingCount} Pending Approvals`}
        actionButton={
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Apply Leave</span>
          </button>
        }
      />

      {/* Leave Table - passes data and action server to client */}
      <LeaveTableClient
        tenant={tenant}
        requests={requests as PendingLeaveRequest[]}
        pendingCount={pendingCount}
      />
    </div>
  );
}