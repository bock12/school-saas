'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, ShieldAlert, TrendingUp } from 'lucide-react';
import { getExamApprovals, type ExamApprovalRecord } from '@/lib/actions/examinations';

export default function ExamPromotionReadinessPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [approvals, setApprovals] = useState<ExamApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    const res = await getExamApprovals(tenantSlug);
    if (res.success) {
      setApprovals(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not load examination approval readiness.');
    }
    setLoading(false);
  }, [tenantSlug]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadApprovals();
    });
    return () => {
      active = false;
    };
  }, [loadApprovals]);

  const approvedCount = approvals.filter((a) => a.status === 'Approved').length;
  const pendingCount = approvals.length - approvedCount;

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Examination Readiness for Promotion
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Read-only check confirming whether subject results are fully approved before running promotions or stage completions. Unapproved marks remain marked incomplete.
          </p>
        </div>
        <Link
          href={`/${tenantSlug}/admin/students/promotions`}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <TrendingUp className="w-4 h-4" /> Open Canonical Promotion Engine{' '}
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Result Sheets Tracked</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{approvals.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Fully Approved</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{approvedCount}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Pending Moderation / Approval</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">{pendingCount}</p>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg border bg-rose-500/10 border-rose-500/25 text-rose-300 text-xs font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      <div className="glass-card overflow-hidden">
        {!loading && approvals.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <AlertCircle className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
              No examination approval sheets found
            </p>
            <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Until examination results are submitted and approved, eligibility checks automatically treat missing marks as incomplete.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  {['Class', 'Subject', 'HOD Approval', 'Principal Approval', 'Readiness'].map((h) => (
                    <th
                      key={h}
                      className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {approvals.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.3)]"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      {row.class_name}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                      {row.subject_name}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {row.hod_approved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                        </span>
                      ) : (
                        <span className="text-amber-400">Pending</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {row.principal_approved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                        </span>
                      ) : (
                        <span className="text-amber-400">Pending</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                          row.status === 'Approved'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                            : 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {row.status === 'Approved' ? 'Ready' : 'Incomplete'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
