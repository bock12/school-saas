/**
 * Leave Table Client Component
 * Handles search filtering and interactive approve/reject actions
 */

'use client';

import { useState } from 'react';
import {
  Search, CheckCircle2, Calendar,
  X, AlertCircle
} from 'lucide-react';
import { approveLeaveRequest, rejectLeaveRequest } from '@/lib/actions/staff';
import { submitLeaveRequest } from '@/lib/actions/staff-hcm';
import type { PendingLeaveRequest } from '@/lib/types/staff';

interface LeaveTableClientProps {
  tenant: string;
  requests: PendingLeaveRequest[];
  pendingCount: number;
  staffOptions?: Array<{ id: string; name: string; position: string; department: string }>;
}

export function LeaveTableClient({
  tenant,
  requests,
  pendingCount,
  staffOptions = [],
}: LeaveTableClientProps) {
  const [search, setSearch] = useState('');
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [updatedRequests, setUpdatedRequests] = useState<PendingLeaveRequest[]>(requests);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [savingLeave, setSavingLeave] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [leaveType, setLeaveType] = useState('Annual Leave');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const handleApprove = async (id: string, name: string) => {
    setActionInProgress(id);
    setFeedback(null);
    const result = await approveLeaveRequest(id, tenant, undefined, `Approved for ${name}`);
    if (!result.success) {
      setFeedback({ type: 'error', message: result.error || 'Failed to approve leave request.' });
    } else {
      setUpdatedRequests(prev => prev.map(r =>
        r.id === id ? { ...r, status: 'approved' } : r
      ));
      setFeedback({ type: 'success', message: `Approved leave request for ${name}.` });
    }
    setActionInProgress(null);
  };

  const handleReject = async (id: string, reasonText?: string) => {
    setActionInProgress(id);
    setFeedback(null);
    const result = await rejectLeaveRequest(id, tenant, reasonText);
    if (!result.success) {
      setFeedback({ type: 'error', message: result.error || 'Failed to reject leave request.' });
    } else {
      setUpdatedRequests(prev => prev.map(r =>
        r.id === id ? { ...r, status: 'rejected' } : r
      ));
      setFeedback({ type: 'success', message: 'Leave request rejected.' });
    }
    setActionInProgress(null);
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLeave(true);
    setLeaveError(null);
    const pickedStaff = staffOptions.find((s) => s.id === selectedStaffId);
    const resolvedName = pickedStaff?.name || staffName.trim();
    const res = await submitLeaveRequest(tenant, {
      staffId: pickedStaff?.id,
      staffName: resolvedName,
      leaveType,
      startDate,
      endDate,
      reason,
    });
    if (!res.success || !res.id) {
      setLeaveError(res.error || 'Failed to submit leave request.');
      setSavingLeave(false);
      return;
    }
    setUpdatedRequests(prev => [
      {
        id: res.id!,
        name: res.requesterName || resolvedName || 'Staff Member',
        role: res.staffRole || pickedStaff?.position || 'Staff Member',
        dept: res.staffDept || pickedStaff?.department || 'General',
        type: leaveType,
        dates: `${startDate} to ${endDate}`,
        reason,
        status: 'pending',
      },
      ...prev,
    ]);
    setIsApplyOpen(false);
    setSelectedStaffId('');
    setStaffName('');
    setStartDate('');
    setEndDate('');
    setReason('');
    setSavingLeave(false);
    setFeedback({ type: 'success', message: `Leave application submitted for ${res.requesterName || resolvedName}.` });
  };

  const filteredRequests = updatedRequests.filter(req =>
    req.name.toLowerCase().includes(search.toLowerCase()) ||
    req.type.toLowerCase().includes(search.toLowerCase()) ||
    req.dept.toLowerCase().includes(search.toLowerCase())
  );

  const pendingShown = updatedRequests.filter(r => r.status === 'pending').length;
  const resolvedShown = updatedRequests.filter(r => r.status !== 'pending').length;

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

      {/* Search & Apply */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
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
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setLeaveError(null);
            if (!selectedStaffId && staffOptions.length > 0) {
              setSelectedStaffId(staffOptions[0].id);
            }
            setIsApplyOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md transition-all cursor-pointer shrink-0"
        >
          <Calendar className="w-4 h-4" />
          <span>Apply Leave</span>
        </button>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatPill label="Pending Review" count={Math.max(pendingShown, 0)} color="amber" />
        <StatPill label="Decided This View" count={resolvedShown} color="emerald" />
        <StatPill label="Initial Pending Queue" count={pendingCount} color="blue" />
      </div>

      {isApplyOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Submit Leave Application</h3>
              <button type="button" onClick={() => setIsApplyOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateLeave} className="p-6 space-y-4">
              {leaveError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold">
                  {leaveError}
                </div>
              )}
              {staffOptions.length > 0 ? (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Staff Member *</label>
                  <select
                    required
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="">Select staff member...</option>
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.department}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Staff Member Name *</label>
                  <input required value={staffName} onChange={(e) => setStaffName(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Leave Type *</label>
                <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  <option value="Annual Leave">Annual Leave</option>
                  <option value="Sick Leave">Sick Leave</option>
                  <option value="Maternity / Paternity Leave">Maternity / Paternity Leave</option>
                  <option value="Emergency Leave">Emergency Leave</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Start Date *</label>
                  <input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">End Date *</label>
                  <input required type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Reason *</label>
                <textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsApplyOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={savingLeave} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
                  {savingLeave ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{req.role} • {req.dept}</p>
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
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white transition-all text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {actionInProgress === req.id ? 'Processing...' : 'Reject'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprove(req.id, req.name)}
                            disabled={actionInProgress === req.id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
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

function StatPill({ label, count, color }: { label: string; count: number; color: 'blue' | 'amber' | 'emerald' }) {
  const accentMap = {
    blue: 'text-blue-400',
    amber: 'text-amber-400',
    emerald: 'text-emerald-400',
  };
  return (
    <div className="glass-card p-3 rounded-xl border border-[hsl(var(--border))] text-center">
      <p className="text-xs text-[hsl(var(--text-tertiary))]">{label}</p>
      <p className={`text-lg font-bold ${accentMap[color]}`}>{count}</p>
    </div>
  );
}
