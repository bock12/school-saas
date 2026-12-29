'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  ShieldAlert,
  Search,
  UserCheck,
  Ban,
  RefreshCw,
  Mail,
  Phone,
  Users,
  ClipboardList,
  Check,
  X,
  KeyRound,
} from 'lucide-react';
import {
  getParentPortalApprovalsWorkspace,
  updateParentPortalAccess,
  getParentRecordUpdateRequests,
  resolveParentRecordUpdateRequest,
  type ParentPortalApprovalRow,
  type AdminParentUpdateRequestRow,
} from '@/lib/actions/parents';
import { generateParentPortalCredentials } from '../actions';
import {
  CredentialsRevealModal,
  type CredentialCardItem,
} from '@/components/shared/credentials-reveal-modal';

type StatusFilter = 'all' | 'pending_link' | 'approved' | 'suspended';
type WorkspaceTab = 'access' | 'updates';

export default function PortalApprovalsPage() {
  const params = useParams();
  const tenant = String(params.tenant || '');

  const [tab, setTab] = useState<WorkspaceTab>('access');
  const [rows, setRows] = useState<ParentPortalApprovalRow[]>([]);
  const [updateRequests, setUpdateRequests] = useState<AdminParentUpdateRequestRow[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const [accessRes, reqRes] = await Promise.all([
      getParentPortalApprovalsWorkspace(tenant),
      getParentRecordUpdateRequests(tenant),
    ]);
    if (!accessRes.success) {
      setError(accessRes.error || 'Failed to load parent portal accounts.');
      setRows([]);
    } else {
      setRows(accessRes.data.rows);
      setCanManage(accessRes.data.canManage);
    }
    if (reqRes.success) {
      setUpdateRequests(reqRes.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const handleAction = async (parentId: string, mode: 'approve' | 'suspend') => {
    setBusyId(parentId);
    setError(null);
    setFeedback(null);
    const res = await updateParentPortalAccess(tenant, parentId, mode);
    setBusyId(null);
    if (!res.success) {
      setError(res.error || 'Failed to update portal access.');
      return;
    }
    setFeedback(
      mode === 'approve'
        ? 'Parent portal access activated and matching user profile linked where available.'
        : 'Parent portal access has been suspended.',
    );
    await loadWorkspace();
  };

  const handleGenerateLogin = async (parentId: string) => {
    setBusyId(parentId);
    setError(null);
    setFeedback(null);
    const res = await generateParentPortalCredentials(tenant, parentId);
    setBusyId(null);
    if (!res.success || !res.credential) {
      setError(res.error || 'Failed to generate parent login credentials.');
      return;
    }
    setRevealedCredentials([res.credential]);
    setFeedback('Parent portal login credentials generated and linked.');
    await loadWorkspace();
  };

  const handleResolveRequest = async (requestId: string, decision: 'approved' | 'rejected') => {
    setBusyId(requestId);
    setError(null);
    setFeedback(null);
    const res = await resolveParentRecordUpdateRequest(
      tenant,
      requestId,
      decision,
      reviewNotes[requestId] || undefined,
    );
    setBusyId(null);
    if (!res.success) {
      setError(res.error || 'Failed to resolve record update request.');
      return;
    }
    setFeedback(
      decision === 'approved'
        ? 'Record update request marked approved. Ensure official student fields are updated in the registry if needed.'
        : 'Record update request rejected and logged with registrar notes.',
    );
    await loadWorkspace();
  };

  const counts = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let suspended = 0;
    for (const r of rows) {
      if (r.status === 'approved') approved++;
      else if (r.status === 'pending_link') pending++;
      else suspended++;
    }
    const pendingUpdates = updateRequests.filter((u) => u.status === 'pending').length;
    return { total: rows.length, approved, pending, suspended, pendingUpdates };
  }, [rows, updateRequests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.linkedStudentsLabel.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Portal Registrations &amp; Registrar Queue
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Approve or suspend parent login access and review child record modification requests submitted from the Parent Portal.
          </p>
        </div>
        <button
          onClick={() => void loadWorkspace()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors w-full sm:w-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Directory
        </button>
      </div>

      {/* Mode Switch */}
      <div className="glass-card p-1 flex flex-wrap gap-1 w-fit border border-[hsl(var(--border))]">
        <button
          type="button"
          onClick={() => setTab('access')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
            tab === 'access'
              ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
              : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" /> Portal Access Approvals ({counts.total})
        </button>
        <button
          type="button"
          onClick={() => setTab('updates')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
            tab === 'updates'
              ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
              : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" /> Child Record Update Requests ({counts.pendingUpdates} pending)
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'access' ? (
        <>
          {/* Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Total Parent Records</p>
              <p className="text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-1">
                {counts.total}
              </p>
            </div>
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Active Portal Accounts</p>
              <p className="text-2xl font-bold text-emerald-500 tabular-nums mt-1">{counts.approved}</p>
            </div>
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Awaiting Profile Link</p>
              <p className="text-2xl font-bold text-amber-500 tabular-nums mt-1">{counts.pending}</p>
            </div>
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Suspended Access</p>
              <p className="text-2xl font-bold text-rose-500 tabular-nums mt-1">{counts.suspended}</p>
            </div>
          </div>

          {/* Search & Status Filters */}
          <div className="glass-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[hsl(var(--border))]">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by parent name, email, phone, or linked student..."
                className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${counts.total})` },
                  { id: 'pending_link', label: `Awaiting Link (${counts.pending})` },
                  { id: 'approved', label: `Approved (${counts.approved})` },
                  { id: 'suspended', label: `Suspended (${counts.suspended})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setStatusFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    statusFilter === t.id
                      ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
                      : 'text-[hsl(var(--text-secondary))] bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="glass-card overflow-hidden border border-[hsl(var(--border))] rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {[
                      'Parent Contact',
                      'Linked Students',
                      'Relationship',
                      'Account Match',
                      'Portal Status',
                      'Actions',
                    ].map((h) => (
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
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
                        Loading parent portal registrations...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
                        No parent portal records match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((row) => (
                      <tr
                        key={row.parentId}
                        className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/${tenant}/admin/parents/${row.parentId}`}
                            className="text-sm font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors"
                          >
                            {row.fullName}
                          </Link>
                          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-[hsl(var(--text-tertiary))]">
                            {row.phone && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Phone className="w-3 h-3" /> {row.phone}
                              </span>
                            )}
                            {row.email && (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="w-3 h-3" /> {row.email}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                            {row.linkedStudentsLabel}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                          {row.relationshipSummary}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                          {row.profileId ? (
                            <span className="text-emerald-500 font-medium">Profile linked</span>
                          ) : row.matchingProfileId ? (
                            <span className="text-[hsl(var(--accent))] font-medium">
                              User match ready to link
                            </span>
                          ) : row.email ? (
                            <span className="text-[hsl(var(--text-tertiary))]">Awaiting user sign-up</span>
                          ) : (
                            <span className="text-[hsl(var(--text-tertiary))]">No portal email on file</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                              row.status === 'approved'
                                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                : row.status === 'suspended'
                                  ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                                  : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                            }`}
                          >
                            {row.status === 'approved'
                              ? 'Active Portal'
                              : row.status === 'suspended'
                                ? 'Suspended'
                                : 'Pending Link'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {canManage ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => void handleGenerateLogin(row.parentId)}
                                disabled={busyId === row.parentId}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)] hover:bg-[hsl(var(--accent))] hover:text-white transition-all text-xs font-semibold disabled:opacity-50"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                {row.profileId ? 'Reset Login' : 'Generate Login'}
                              </button>
                              {row.status !== 'approved' && (
                                <button
                                  onClick={() => void handleAction(row.parentId, 'approve')}
                                  disabled={busyId === row.parentId}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all text-xs font-semibold disabled:opacity-50"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  {row.status === 'suspended' ? 'Reactivate' : 'Approve & Link'}
                                </button>
                              )}
                              {row.status !== 'suspended' && (
                                <button
                                  onClick={() => void handleAction(row.parentId, 'suspend')}
                                  disabled={busyId === row.parentId}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 hover:bg-rose-500 hover:text-white transition-all text-xs font-semibold disabled:opacity-50"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Suspend
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[hsl(var(--text-tertiary))]">Read-only</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="glass-card border border-[hsl(var(--border))] rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading parent record update requests...
            </div>
          ) : updateRequests.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
              <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                No Record Update Requests Yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Requests lodged by parents from Portal Settings will appear here for registrar review.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[hsl(var(--border)/0.6)]">
              {updateRequests.map((req) => (
                <div key={req.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {req.studentName}
                      </span>
                      <span className="text-xs font-medium text-[hsl(var(--text-secondary))]">
                        · {req.field}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize border ${
                          req.status === 'approved'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : req.status === 'rejected'
                              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                              : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-primary))]">
                      Proposed Value: <strong className="font-semibold">{req.proposedValue}</strong>
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                      Submitted by {req.requesterName} on {new Date(req.createdAt).toLocaleString()}
                      {req.resolvedAt ? ` · Resolved ${new Date(req.resolvedAt).toLocaleDateString()}` : ''}
                    </p>
                    {req.notes && (
                      <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                        Registrar note: {req.notes}
                      </p>
                    )}
                  </div>

                  {canManage && req.status === 'pending' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={reviewNotes[req.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional review note..."
                        className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                      />
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleResolveRequest(req.id, 'approved')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 hover:bg-emerald-500 hover:text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleResolveRequest(req.id, 'rejected')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/25 hover:bg-rose-500 hover:text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenant}
          title="Parent Portal Login Credentials"
          subtitle="Share these one-time credentials with the parent or guardian. They will be prompted to set a new password on first login."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
    </div>
  );
}
