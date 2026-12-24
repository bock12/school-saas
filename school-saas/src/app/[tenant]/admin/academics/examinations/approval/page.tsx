'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { ShieldCheck, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import {
  getExamApprovals,
  approveExamResult,
  getExamSessions,
  type ExamApprovalRecord,
} from '@/app/actions/examinations';

interface ExamSession {
  id: string;
  name: string;
}

export default function ApprovalWorkflowPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [approvals, setApprovals] = useState<ExamApprovalRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [approving, setApproving] = useState<string | null>(null);

  const fetchSessions = async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
      if (result.data.length > 0) {
        setSelectedSession((prev) => prev || result.data[0].id);
      } else {
        setLoading(false);
      }
    } else {
      setError(result.error || 'Failed to load sessions');
      setLoading(false);
    }
  };

  const fetchApprovals = async () => {
    if (!tenant || !selectedSession) return;
    setLoading(true);
    setError(null);
    const result = await getExamApprovals(tenant, selectedSession);
    if (result.success) {
      setApprovals(result.data);
    } else {
      setError(result.error || 'Failed to load approvals');
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchSessions();
    });
    return () => {
      active = false;
    };
  }, [tenant]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchApprovals();
    });
    return () => {
      active = false;
    };
  }, [selectedSession, tenant]);

  const handleApprove = async (id: string, role: 'hod' | 'principal') => {
    setApproving(id);
    const result = await approveExamResult(tenant, id, role);
    if (result.success) {
      fetchApprovals();
    } else {
      setError(result.error || 'Failed to approve');
    }
    setApproving(null);
  };

  const getStatus = (approval: ExamApprovalRecord) => {
    if (approval.principal_approved) return { label: 'Approved & Signed', color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20', next: 'Published' };
    if (approval.hod_approved) return { label: 'HOD Moderated', color: 'bg-blue-500/15 text-blue-400 border-blue-500/20', next: 'Principal sign-off' };
    return { label: 'Pending HOD Review', color: 'bg-amber-500/15 text-amber-400 border-amber-500/20', next: 'HOD Review' };
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1600px] animate-fade-in">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Results Approval Workflows</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Audit result verification stages from initial marks entry through departmental checks to final sign-off.</p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
        </div>
      )}

      <div className="glass-card p-4 mb-6">
        <label className="text-sm text-[hsl(var(--text-secondary))] mr-2">Exam Session:</label>
        <select
          value={selectedSession}
          onChange={(e) => setSelectedSession(e.target.value)}
          className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        >
          {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Subject Course', 'Class Level', 'Verification Stage', 'Next Required Role', 'Status', 'Action'].map(h => (
                  <th key={h} className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {approvals.map(row => {
                const status = getStatus(row);
                return (
                  <tr key={row.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))]" /> {row.subject_name}</td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.class_name}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-bold">{status.label}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">{status.next}</td>
                    <td className="px-5 py-3.5">
                      <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${status.color}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {!row.principal_approved && (
                        <button
                          onClick={() => handleApprove(row.id, row.hod_approved ? 'principal' : 'hod')}
                          disabled={approving === row.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all text-xs font-semibold disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> {row.hod_approved ? 'Principal Approve' : 'HOD Approve'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
