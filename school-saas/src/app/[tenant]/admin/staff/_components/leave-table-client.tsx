/**
 * Leave Table Client Component
 * Handles search filtering and interactive approve/reject actions
 */

'use client';

import { useState } from 'react';
import {
  Search, CheckCircle2, ArrowLeft, Mail, Phone, Calendar,
  X, ArrowUpRight, AlertCircle, Clock
} from 'lucide-react';
import { approveLeaveRequest, rejectLeaveRequest } from '@/lib/actions/staff';
import type { PendingLeaveRequest } from '@/lib/types/staff';

interface LeaveTableClientProps {
  tenant: string;
  requests: PendingLeaveRequest[];
  pendingCount: number;
}

export function LeaveTableClient({
  tenant,
  requests,
  pendingCount,
}: LeaveTableClientProps) {
  const [search, setSearch] = useState('');
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [updatedRequests, setUpdatedRequests] = useState<PendingLeaveRequest[]>(requests);

  const handleApprove = async (id: string, name: string) => {
    setActionInProgress(id);
    const result = await approveLeaveRequest(id, tenant, undefined, `Approved for ${name}`);
    if (result.success) {
      setUpdatedRequests(prev => prev.map(r =>
        r.id === id ? { ...r, status: 'approved' } : r
      ));
    }
    setActionInProgress(null);
  };

  const handleReject = async (id: string, reason?: string) => {
    setActionInProgress(id);
    const result = await rejectLeaveRequest(id, tenant, reason);
    if (result.success) {
      setUpdatedRequests(prev => prev.map(r =>
        r.id === id ? { ...r, status: 'rejected' } : r
      ));
    }
    setActionInProgress(null);
  };

  const filteredRequests = updatedRequests.filter(req =>
    req.name.toLowerCase().includes(search.toLowerCase()) ||
    req.type.toLowerCase().includes(search.toLowerCase()) ||
    req.dept.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <section className="space-y-6">
      {/* Search */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search leave requests by staff name, department, or leave type..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatPill label="Submitted" count={filteredRequests.filter(r => r.status === 'pending').length} color="blue" />
        <StatPill label="Pending" count={pendingCount - updatedRequests.filter(r => r.status !== 'pending').length} color="amber" />
        <StatPill label="Total" count={pendingCount} color="emerald" />
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        {filteredRequests.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-[hsl(var(--text-tertiary))] mb-2">
              {search ? 'No leave requests match your search' : 'No leave requests found'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Leave Type', 'Duration', 'Reason', 'Status', 'Actions'].map(h => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredRequests.map(req => (
                  <tr key={req.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {req.name}
                      </p>
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{req.role}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]">
                        {req.type}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap text-xs text-[hsl(var(--text-secondary))]">
                      <p className="font-semibold text-[hsl(var(--text-primary))]">{req.dates}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] max-w-[200px] truncate">
                      {req.reason}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                        req.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                          : req.status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                            : 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                      }`}>
                        {req.status === 'approved' ? 'Approved' : req.status === 'rejected' ? 'Rejected' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {req.status === 'pending' ? (
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => handleReject(req.id)}
                            disabled={actionInProgress === req.id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white transition-all text-xs font-bold"
                          >
                            {actionInProgress === req.id ? 'Processing...' : 'Reject'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprove(req.id, req.name)}
                            disabled={actionInProgress === req.id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-all"
                          >
                            {actionInProgress === req.id ? 'Processing...' : 'Approve'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))] italic">
                          Decision Finalized
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function StatPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="glass-card p-3 rounded-xl border border-[hsl(var(--border))] text-center">
      <p className="text-xs text-[hsl(var(--text-tertiary))]">{label}</p>
      <p className="text-lg font-bold text-[hsl(var(--text-primary))]">{count}</p>
    </div>
  );
}
