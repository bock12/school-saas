/**
 * Action Center Client Component
 * Handles leave approvals and expiring contracts with server action integration
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Clock, ClipboardList, Check, ArrowRight, Calendar, TrendingUp,
  CheckCircle2, AlertCircle
} from 'lucide-react';
import { approveLeaveRequest, rejectLeaveRequest, reviewContract } from '@/lib/actions/staff';
import type { PendingLeaveRequest, ExpiringContract } from '@/lib/types/staff';

interface ActionCenterClientProps {
  tenant: string;
  pendingLeaveRequests: PendingLeaveRequest[];
  expiringContracts: ExpiringContract[];
}

export function ActionCenterClient({
  tenant,
  pendingLeaveRequests,
  expiringContracts,
}: ActionCenterClientProps) {
  const [approvedLeaves, setApprovedLeaves] = useState<string[]>([]);
  const [rejectedLeaves, setRejectedLeaves] = useState<string[]>([]);
  const [processedContracts, setProcessedContracts] = useState<string[]>([]);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleApproveLeave = async (id: string, name: string) => {
    setActionInProgress(id);
    setFeedback(null);
    const result = await approveLeaveRequest(id, tenant, undefined, `Approved for ${name}`);
    if (result.success) {
      setApprovedLeaves(prev => [...prev, id]);
      setFeedback({ type: 'success', message: `Approved leave request for ${name}.` });
    } else {
      setFeedback({ type: 'error', message: result.error || 'Failed to approve leave request.' });
    }
    setActionInProgress(null);
  };

  const handleRejectLeave = async (id: string, reason?: string) => {
    setActionInProgress(id);
    setFeedback(null);
    const result = await rejectLeaveRequest(id, tenant, reason);
    if (result.success) {
      setRejectedLeaves(prev => [...prev, id]);
      setFeedback({ type: 'success', message: 'Leave request rejected.' });
    } else {
      setFeedback({ type: 'error', message: result.error || 'Failed to reject leave request.' });
    }
    setActionInProgress(null);
  };

  const handleContractAction = async (teacherId: string, action: 'renew' | 'extend' | 'terminate') => {
    setActionInProgress(teacherId);
    setFeedback(null);
    const result = await reviewContract(teacherId, tenant, action);
    if (result.success) {
      setProcessedContracts(prev => [...prev, teacherId]);
      const label = action === 'renew' ? 'Renewal' : action === 'extend' ? 'Extension' : 'Termination';
      setFeedback({ type: 'success', message: `${label} review request logged.` });
    } else {
      setFeedback({ type: 'error', message: result.error || `Failed to submit ${action} request.` });
    }
    setActionInProgress(null);
  };

  // Filter out already processed leaves
  const activeLeaveRequests = pendingLeaveRequests.filter(
    req => !approvedLeaves.includes(req.id) && !rejectedLeaves.includes(req.id)
  );

  // Filter out already processed contracts
  const activeContracts = expiringContracts.filter(
    contract => !processedContracts.includes(contract.id)
  );

  return (
    <section className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Leave Requests Approval Section */}
      <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-400" />
            Leave & Absence Desk
          </h3>
          <Link
            href={`/${tenant}/admin/staff/leave`}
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
                      onClick={() => handleRejectLeave(request.id, request.reason)}
                      disabled={actionInProgress === request.id}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        rejectedLeaves.includes(request.id)
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                      }`}
                    >
                      {actionInProgress === request.id ? '...' : 'Reject'}
                    </button>
                    <button
                      onClick={() => handleApproveLeave(request.id, request.name)}
                      disabled={actionInProgress === request.id}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        approvedLeaves.includes(request.id)
                          ? 'bg-emerald-100 text-emerald-400 cursor-not-allowed'
                          : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                    >
                      {actionInProgress === request.id ? '...' : 'Approve'}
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
            href={`/${tenant}/admin/staff/contracts`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--accent))] hover:underline"
          >
            Review All
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        {activeContracts.length === 0 ? (
          <div className="text-center py-8 text-[hsl(var(--text-tertiary))]">
            <p className="mb-2">All contracts current</p>
            <TrendingUp className="w-8 h-8 mx-auto opacity-50" />
          </div>
        ) : (
          <div className="space-y-3">
            {activeContracts.map(contract => (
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
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => handleContractAction(contract.id, 'renew')}
                      disabled={actionInProgress === contract.id}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {actionInProgress === contract.id ? '...' : 'Renew'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleContractAction(contract.id, 'extend')}
                      disabled={actionInProgress === contract.id}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      Extend
                    </button>
                    <button
                      type="button"
                      onClick={() => handleContractAction(contract.id, 'terminate')}
                      disabled={actionInProgress === contract.id}
                      className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-all cursor-pointer disabled:opacity-50"
                    >
                      Termination
                    </button>
                  </div>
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