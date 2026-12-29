'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CreditCard,
  Search,
  ShieldAlert,
  ShieldCheck,
  Printer,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  Users,
  CheckSquare,
  Square,
  ExternalLink,
} from 'lucide-react';
import Link from 'next/link';
import { HCMHeader } from '../../_components/hcm-header';
import {
  getStaffDirectoryWorkspace,
  type StaffDirectoryEntry,
} from '@/lib/actions/staff-hcm';
import {
  bulkIssueStaffIdCardsAction,
  getStaffCardSecurityWorkspaceAction,
  getStaffIdCardConfigAction,
  getStaffIdCardSummariesAction,
} from '@/lib/actions/staff-id-card';
import {
  buildDefaultStaffIdCardConfig,
  type StaffIdCardConfig,
  type StaffIdCardSchoolInfo,
  type StaffIdCardSummary,
} from '@/lib/types/staff-id-card';
import {
  StaffIdCardModal,
  staffEntryToIdCardData,
} from '../../_components/staff-id-card-modal';
import { downloadBulkStaffCr80Pdf } from '@/components/shared/staff-id-card/staff-cr80-export';

interface StaffIdCardsClientProps {
  tenantSlug: string;
}

export function StaffIdCardsClient({ tenantSlug }: StaffIdCardsClientProps) {
  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [summaries, setSummaries] = useState<Record<string, StaffIdCardSummary>>({});
  const [school, setSchool] = useState<StaffIdCardSchoolInfo>({
    name: tenantSlug.replace(/-/g, ' ').toUpperCase(),
    slug: tenantSlug,
  });
  const [config, setConfig] = useState<StaffIdCardConfig>(() => buildDefaultStaffIdCardConfig());

  const [stats, setStats] = useState({
    openComplaints: 0,
    flaggedAttempts: 0,
    revokedCards: 0,
    totalScansToday: 0,
  });

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters & selection
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'teaching' | 'support'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'unissued' | 'revoked'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Bulk actions
  const [bulkIssuing, setBulkIssuing] = useState(false);
  const [exportingBulk, setExportingBulk] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  // Modal
  const [modalEntry, setModalEntry] = useState<StaffDirectoryEntry | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [dirRes, cfgRes, sumRes, secRes] = await Promise.all([
      getStaffDirectoryWorkspace(tenantSlug),
      getStaffIdCardConfigAction(tenantSlug),
      getStaffIdCardSummariesAction(tenantSlug),
      getStaffCardSecurityWorkspaceAction(tenantSlug),
    ]);

    if (dirRes.success) {
      setStaff(dirRes.data.staff);
    } else {
      setFeedback({ type: 'err', text: dirRes.error || 'Failed to load staff directory.' });
    }
    if (cfgRes.success && cfgRes.config) setConfig(cfgRes.config);
    if (cfgRes.success && cfgRes.school) setSchool(cfgRes.school);
    if (sumRes.success) setSummaries(sumRes.summaries);
    if (secRes.success) setStats(secRes.stats);
    setLoading(false);
  }, [tenantSlug]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAll]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((emp) => {
      const sum = summaries[emp.id];
      const matchCat = categoryFilter === 'all' || emp.category === categoryFilter;
      const eff = sum?.effectiveStatus ?? 'unissued';
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && eff === 'active') ||
        (statusFilter === 'unissued' && !sum) ||
        (statusFilter === 'revoked' && (eff === 'revoked' || eff === 'expired'));
      const matchQ =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.position.toLowerCase().includes(q) ||
        (sum?.cardSerial || '').toLowerCase().includes(q);
      return matchCat && matchStatus && matchQ;
    });
  }, [staff, summaries, search, categoryFilter, statusFilter]);

  const selectedEntries = useMemo(
    () => staff.filter((s) => selectedIds.has(s.id)),
    [staff, selectedIds],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allSelected = filteredStaff.length > 0 && filteredStaff.every((s) => selectedIds.has(s.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredStaff.map((s) => s.id)));
    }
  };

  const handleBulkIssue = async () => {
    if (selectedEntries.length === 0) return;
    setBulkIssuing(true);
    setFeedback(null);
    const res = await bulkIssueStaffIdCardsAction(tenantSlug, {
      staff: selectedEntries.map((s) => ({
        id: s.id,
        source: s.source,
        employeeId: s.employeeId,
      })),
      orientation: config.activeOrientation,
    });
    if (res.success) {
      setSummaries((prev) => ({ ...prev, ...res.cards }));
      setFeedback({
        type: 'ok',
        text: `Issued ${res.issuedCount} new staff ID card(s) (${res.skippedCount} already active / skipped).`,
      });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Bulk issuance failed.' });
    }
    setBulkIssuing(false);
  };

  const handleExportBulkPdf = async () => {
    const targets = selectedEntries.length > 0 ? selectedEntries : filteredStaff;
    if (targets.length === 0) return;
    setExportingBulk(true);
    setExportProgress({ done: 0, total: targets.length });
    setFeedback(null);
    try {
      await downloadBulkStaffCr80Pdf({
        staffList: targets.map((s) => staffEntryToIdCardData(s, summaries[s.id])),
        school,
        config,
        orientation: config.activeOrientation,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      setFeedback({
        type: 'ok',
        text: `Exported A4 CR80 print sheet for ${targets.length} staff member(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'PDF sheet export failed.',
      });
    }
    setExportingBulk(false);
    setExportProgress(null);
  };

  const activeCardsCount = useMemo(
    () => Object.values(summaries).filter((s) => s.effectiveStatus === 'active').length,
    [summaries],
  );
  const openSecurityAlerts = stats.openComplaints + stats.flaggedAttempts;

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-16">
      <HCMHeader
        title="Staff ID Cards & Bulk Print"
        subtitle="Generate official CR80 faculty and support staff badges, bulk export A4 cut-sheets, and track issuance and revocation status."
        badge={`${activeCardsCount} Active Badges`}
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${tenantSlug}/admin/security?scope=staff&tab=scanner`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[hsl(var(--accent)/0.35)] bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.2)] text-xs font-bold transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Security Dashboard
              {openSecurityAlerts > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                  {openSecurityAlerts}
                </span>
              )}
            </Link>
            <Link
              href={`/${tenantSlug}/verify?type=staff`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Public Staff Verify
            </Link>
          </div>
        }
      />

      {/* Notice pointing gate check & missing ID complaints to Security Dashboard */}
      <div className="p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-[hsl(var(--text-secondary))] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
          Gate check-ins, missing/stolen staff ID complaints, flagged scans, and access logs are managed centrally in the Security Dashboard.
        </span>
        <Link
          href={`/${tenantSlug}/admin/security?scope=staff&tab=incidents`}
          className="font-bold text-[hsl(var(--accent))] hover:underline whitespace-nowrap"
        >
          Open Security Alerts →
        </Link>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="glass-card p-16 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading staff ID cards workspace...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Total Staff', value: staff.length, icon: Users, tone: 'text-blue-500 dark:text-blue-400' },
              { label: 'Active Cards', value: activeCardsCount, icon: ShieldCheck, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Unissued Cards', value: Math.max(0, staff.length - Object.keys(summaries).length), icon: CreditCard, tone: 'text-amber-600 dark:text-amber-400' },
              { label: 'Revoked Badges', value: stats.revokedCards, icon: ShieldAlert, tone: 'text-rose-600 dark:text-rose-400' },
            ].map((item) => (
              <div key={item.label} className="glass-card px-5 py-4 rounded-2xl border border-[hsl(var(--border))] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[hsl(var(--text-secondary))]">{item.label}</p>
                  <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">{item.value}</p>
                </div>
                <item.icon className={`w-5 h-5 shrink-0 ${item.tone}`} />
              </div>
            ))}
          </div>

          {/* Filter & Bulk Action Toolbar */}
          <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, staff ID, serial, dept..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | 'teaching' | 'support')}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
              >
                <option value="all">All Categories</option>
                <option value="teaching">Teaching Faculty</option>
                <option value="support">Support Staff</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'unissued' | 'revoked')}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
              >
                <option value="all">All Card Statuses</option>
                <option value="active">Active Issued</option>
                <option value="unissued">Unissued</option>
                <option value="revoked">Revoked / Expired</option>
              </select>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={selectedEntries.length === 0 || bulkIssuing}
                onClick={() => void handleBulkIssue()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {bulkIssuing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span className="tabular-nums">Bulk Issue ({selectedEntries.length})</span>
              </button>
              <button
                type="button"
                disabled={exportingBulk || filteredStaff.length === 0}
                onClick={() => void handleExportBulkPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {exportingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
                <span className="tabular-nums">
                  {exportProgress
                    ? `Rendering ${exportProgress.done}/${exportProgress.total}...`
                    : `Export A4 Sheet (${selectedEntries.length > 0 ? selectedEntries.length : filteredStaff.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                    <th className="px-4 py-3 w-10">
                      <button
                        type="button"
                        onClick={toggleSelectAllFiltered}
                        className="text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                        aria-label="Select all visible staff"
                      >
                        {filteredStaff.length > 0 && filteredStaff.every((s) => selectedIds.has(s.id)) ? (
                          <CheckSquare className="w-4 h-4 text-[hsl(var(--accent))]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    {['Staff Member', 'Category', 'Department / Role', 'Employee ID', 'Card Serial / Status', 'Action'].map((h) => (
                      <th key={h} className="px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]">
                  {filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-xs text-[hsl(var(--text-tertiary))]">
                        No staff members match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((emp) => {
                      const sum = summaries[emp.id];
                      const selected = selectedIds.has(emp.id);
                      return (
                        <tr key={emp.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => toggleSelect(emp.id)}
                              className="cursor-pointer text-[hsl(var(--text-secondary))]"
                              aria-label={`Select ${emp.name}`}
                            >
                              {selected ? (
                                <CheckSquare className="w-4 h-4 text-[hsl(var(--accent))]" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              {emp.avatarUrl ? (
                                <img src={emp.avatarUrl} alt={emp.name} className="w-8 h-8 rounded-lg object-cover object-top shrink-0" />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] flex items-center justify-center font-bold text-xs shrink-0">
                                  {emp.avatarInitials}
                                </div>
                              )}
                              <div>
                                <p className="text-xs font-bold text-[hsl(var(--text-primary))]">{emp.name}</p>
                                <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{emp.status}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            <span
                              className={`font-medium ${
                                emp.category === 'teaching'
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-teal-600 dark:text-teal-400'
                              }`}
                            >
                              {emp.category === 'teaching' ? 'Teaching' : 'Support'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            <p className="font-semibold text-[hsl(var(--text-primary))]">{emp.position}</p>
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{emp.department}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-xs text-[hsl(var(--text-secondary))]">
                            {emp.employeeId}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {sum ? (
                              <div className="space-y-0.5 tabular-nums">
                                <p
                                  className={`font-semibold capitalize ${
                                    sum.effectiveStatus === 'active'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : sum.effectiveStatus === 'revoked'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {sum.effectiveStatus}
                                  <span className="mx-1 text-[hsl(var(--text-tertiary))]" aria-hidden="true">·</span>
                                  v{sum.cardVersion}
                                </p>
                                <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))]">{sum.cardSerial}</p>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Unissued</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setModalEntry(emp)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--accent))] text-[hsl(var(--text-primary))] hover:text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              ID Card
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <StaffIdCardModal
        isOpen={Boolean(modalEntry)}
        onClose={() => setModalEntry(null)}
        tenantSlug={tenantSlug}
        staff={modalEntry ? staffEntryToIdCardData(modalEntry, summaries[modalEntry.id]) : null}
        initialSchool={school}
        initialConfig={config}
        onIssuedOrUpdated={(staffId, summary) => {
          setSummaries((prev) => {
            const next = { ...prev };
            if (summary) next[staffId] = summary;
            else delete next[staffId];
            return next;
          });
        }}
      />
    </div>
  );
}
