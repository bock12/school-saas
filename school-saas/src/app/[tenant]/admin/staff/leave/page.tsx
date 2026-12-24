/**
 * Staff Leave Management Page - Server Component
 * Displays leave requests with real data from approval_requests table
 */

import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getPendingLeaveRequests } from '@/lib/actions/staff';
import { getStaffDirectoryWorkspace } from '@/lib/actions/staff-hcm';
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

  // Fetch pending leave requests and staff options from server
  const [{ requests, count: pendingCount }, directoryRes] = await Promise.all([
    getPendingLeaveRequests(school.id, 50),
    getStaffDirectoryWorkspace(tenant),
  ]);

  const staffOptions = directoryRes.success
    ? directoryRes.data.staff.map((s) => ({
        id: s.id,
        name: s.name,
        position: s.position,
        department: s.department,
      }))
    : [];

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title="Staff Leave & Absence Management"
        subtitle="Review leave applications, approve/reject requests, and track annual leave quotas."
        badge={`${pendingCount} Pending Approvals`}
      />

      {/* Leave Table - passes data and action server to client */}
      <LeaveTableClient
        tenant={tenant}
        requests={requests as PendingLeaveRequest[]}
        pendingCount={pendingCount}
        staffOptions={staffOptions}
      />
    </div>
  );
}