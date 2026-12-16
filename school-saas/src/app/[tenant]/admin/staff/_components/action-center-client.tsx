/**
 * Action Center Client Component
 * Handles leave approvals and expiring contracts with local state
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Clock, ClipboardList, Check, XCircle, ArrowRight, Calendar, TrendingUp, AlertTriangle
} from 'lucide-react';
import type { PendingLeaveRequest, ExpiringContract } from '@/lib/types/staff';

interface ActionCenterClientProps {
  pendingLeaveRequests: PendingLeaveRequest[];
  expiringContracts: ExpiringContract[];
}

export function ActionCenterClient({
  pendingLeaveRequests,
  expiringContracts,
}: ActionCenterClientProps) {
  const [approvedLeaves, setApprovedLeaves] = useState<string[]>([]);
  const [rejectedLeaves, setRejectedLeaves] = useState<string[]>([]);

  const handleApproveLeave = (id: string) => {
    setApprovedLeaves(prev => [...prev, id]);
  };

  const handleRejectLeave = (id: string) => {
    setRejectedLeaves(prev => [...prev, id]);
  };

  // Filter out already processed leaves
  const activeLeaveRequests = pendingLeaveRequests.filter(
    req => !approvedLeaves.includes(req.id) && !rejectedLeaves.includes(req.id)
  );

  return (
    <section className="space-y-6">
      {/* Leave Requests Approval Section */}
      <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-400" />
            Leave & Absence Desk
          </h3>
          <Link
            href="/admin/staff/leave"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--accent))] hover:underline"
          >
            View All Requests
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        {activeLeaveRequests.length === 0 ? (
          <div className="text-center py-8 text-[hsl(var(--text-tertiary))]">
            <p className="mb-2">No pending leave requests</p>
            <Check className="w-8 h-8 mx-auto opacity-50" />
          </div>
        ) : (
          <div className="space-y-3">
            {activeLeaveRequests.map(request => (
              <div
                key={request.id}
                className="glass-card p-4 rounded-xl border border-[hsl(var(--border))] hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <h4 className="font-semibold text-[hsl(var(--text-primary))]">{request.name}</h4>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      {request.role} • {request.dept}
                    </p>
                    <p className="text-xs line-clamp-2 text-[hsl(var(--text-tertiary))]">
                      {request.reason}
                    </p>
                    {request.dates && request.dates !== 'Pending' && (
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">
                        <Calendar className="w-3 h-3 inline mr-1" />
                        {request.dates}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      onClick={() => handleRejectLeave(request.id)}
                      disabled={rejectedLeaves.includes(request.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        rejectedLeaves.includes(request.id)
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                      }`}
                    >
                      Reject
                    </button>
                    <button
                      onClick={() => handleApproveLeave(request.id)}
                      disabled={approvedLeaves.includes(request.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        approvedLeaves.includes(request.id)
                          ? 'bg-emerald-100 text-emerald-400 cursor-not-allowed'
                          : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Expiring Contracts Section */}
      <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-rose-400" />
            Contracts & Compliance
          </h3>
          <Link
            href="/admin/staff/contracts"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--accent))] hover:underline"
          >
            Review All
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        {expiringContracts.length === 0 ? (
          <div className="text-center py-8 text-[hsl(var(--text-tertiary))]">
            <p className="mb-2">All contracts current</p>
            <TrendingUp className="w-8 h-8 mx-auto opacity-50" />
          </div>
        ) : (
          <div className="space-y-3">
            {expiringContracts.map(contract => (
              <div
                key={contract.id}
                className="glass-card p-4 rounded-xl border border-[hsl(var(--border))] hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <h4 className="font-semibold text-[hsl(var(--text-primary))]">{contract.name}</h4>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      {contract.role} • {contract.dept}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                      <Badge color="rose">{contract.daysLeft} days remaining</Badge>
                      <span>Expires: {contract.expiry}</span>
                    </div>
                  </div>
                  <Link
                    href={`/admin/staff/contracts/${contract.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[hsl(var(--accent))] text-white hover:opacity-90 transition-all"
                  >
                    Review
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Badge({ color, children }: { color?: string; children: React.ReactNode }) {
  const colors = {
    rose: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
    amber: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
  };

  const colorClass = color ? colors[color as keyof typeof colors] : colors.emerald;

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${colorClass}`}>
      {children}
    </span>
  );
}