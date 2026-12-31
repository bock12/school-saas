'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  Brain,
  Clock,
  Database,
  Download,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  getAuditLogsWorkspace,
  type AuditLogEntry,
  type AuditLogsWorkspaceData,
  type AuditStream,
} from '@/app/actions/audit-logs';
import { csvEscapeCell } from '@/lib/discipline/engine';

type StreamFilter = 'all' | AuditStream;

const STREAM_LABELS: Record<AuditStream, string> = {
  platform: 'Platform Event',
  academic: 'Academic Audit',
  ai: 'AI Operation',
};

const STATUS_DISPLAY: Record<
  AuditLogEntry['status'],
  { label: string; textClass: string }
> = {
  success: { label: 'Success', textClass: 'text-emerald-400' },
  error: { label: 'Error', textClass: 'text-rose-400' },
  rate_limited: { label: 'Rate Limited', textClass: 'text-amber-400' },
  info: { label: 'Recorded', textClass: 'text-sky-400' },
};

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatJsonBlock(obj: Record<string, unknown> | null): string {
  if (!obj || Object.keys(obj).length === 0) return '—';
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

export default function AuditLogsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [stream, setStream] = useState<StreamFilter>('all');
  const [entityType, setEntityType] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');

  const [workspace, setWorkspace] = useState<AuditLogsWorkspaceData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);

  const loadWorkspace = useCallback(
    async (opts?: {
      stream?: StreamFilter;
      entityType?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    }) => {
      if (!tenant) return;
      setLoading(true);
      setErrorMsg(null);

      const res = await getAuditLogsWorkspace(tenant, {
        stream: opts?.stream ?? stream,
        entityType: opts?.entityType ?? entityType,
        dateFrom: opts?.dateFrom ?? dateFrom,
        dateTo: opts?.dateTo ?? dateTo,
        search: opts?.search ?? appliedSearch,
        limit: 150,
      });

      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Unable to load tenant audit logs.');
        setLoading(false);
        return;
      }

      setWorkspace(res.data);
      setLoading(false);
    },
    [tenant, stream, entityType, dateFrom, dateTo, appliedSearch],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
    // Initial load when tenant mounts; subsequent refreshes trigger explicitly.
  }, [tenant]);

  const logs = useMemo(() => workspace?.logs ?? [], [workspace]);
  const summary = workspace?.summary;

  const hasActiveFilters = Boolean(
    stream !== 'all' || entityType !== 'all' || dateFrom || dateTo || appliedSearch,
  );

  const handleStreamSwitch = (nextStream: StreamFilter) => {
    setStream(nextStream);
    void loadWorkspace({
      stream: nextStream,
      entityType,
      dateFrom,
      dateTo,
      search: appliedSearch,
    });
  };

  const handleApplyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedSearch(trimmed);
    void loadWorkspace({
      stream,
      entityType,
      dateFrom,
      dateTo,
      search: trimmed,
    });
  };

  const handleResetFilters = () => {
    setStream('all');
    setEntityType('all');
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setAppliedSearch('');
    void loadWorkspace({
      stream: 'all',
      entityType: 'all',
      dateFrom: '',
      dateTo: '',
      search: '',
    });
  };

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const header = [
      'Timestamp',
      'Stream',
      'Action',
      'Entity Type',
      'Entity ID',
      'Actor',
      'Role',
      'IP Address',
      'Status',
      'Summary',
    ];
    const rows = logs.map((entry) => [
      csvEscapeCell(entry.created_at),
      csvEscapeCell(STREAM_LABELS[entry.source]),
      csvEscapeCell(entry.action),
      csvEscapeCell(entry.entity_type),
      csvEscapeCell(entry.entity_id ?? ''),
      csvEscapeCell(entry.actor_name),
      csvEscapeCell(entry.actor_role),
      csvEscapeCell(entry.ip_address ?? ''),
      csvEscapeCell(STATUS_DISPLAY[entry.status].label),
      csvEscapeCell(entry.summary),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${tenant}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const streamTabs: Array<{ id: StreamFilter; label: string; count?: number }> = [
    { id: 'all', label: 'All Streams', count: summary?.totalEvents },
    { id: 'platform', label: 'Platform Events', count: summary?.platformEventsCount },
    { id: 'academic', label: 'Academic Audit', count: summary?.academicChangesCount },
    { id: 'ai', label: 'AI Operations', count: summary?.aiOperationsCount },
  ];

  return (
    <div className="space-y-6 max-w-[1440px] pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            Audit Logs
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Tenant platform events, academic change history, and AI usage activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0 || loading}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-start justify-between gap-3 text-sm text-rose-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-200 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* 4 Single-Elevation KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total Logged Events',
            value: summary?.totalEvents ?? 0,
            sub: `${summary?.platformEventsCount ?? 0} platform · ${summary?.uniqueActorsCount ?? 0} actors`,
            icon: Shield,
            tone: 'text-[hsl(var(--text-primary))]',
          },
          {
            label: 'Last 24 Hours',
            value: summary?.last24hCount ?? 0,
            sub: 'Across active audit streams',
            icon: Clock,
            tone: 'text-sky-400',
          },
          {
            label: 'Academic Changes',
            value: summary?.academicChangesCount ?? 0,
            sub: 'Curriculum & grading records',
            icon: Database,
            tone: 'text-emerald-400',
          },
          {
            label: 'AI Operations',
            value: summary?.aiOperationsCount ?? 0,
            sub: 'Tracked model executions',
            icon: Brain,
            tone: 'text-amber-400',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-[hsl(var(--text-tertiary))] truncate">
                  {card.label}
                </p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${card.tone}`}>
                  {card.value.toLocaleString()}
                </p>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums truncate">
                  {card.sub}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-[hsl(var(--text-secondary))]" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Stream Tabs & Filter Bar */}
      <form
        onSubmit={handleApplyFilters}
        className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Audit streams"
            className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-[hsl(var(--bg-tertiary))]"
          >
            {streamTabs.map((tab) => {
              const active = stream === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleStreamSwitch(tab.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className="tabular-nums text-[hsl(var(--text-tertiary))]">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {summary && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
              <Users className="w-3.5 h-3.5" />
              {summary.uniqueActorsCount} distinct actor
              {summary.uniqueActorsCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-[hsl(var(--border))]">
          {/* Search */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[hsl(var(--text-tertiary))] mb-1.5">
              Search Logs
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Action, actor, summary, entity ID, IP..."
                className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
          </div>

          {/* Entity Type */}
          <div>
            <label className="block text-xs font-medium text-[hsl(var(--text-tertiary))] mb-1.5">
              Entity Type
            </label>
            <select
              value={entityType}
              onChange={(e) => {
                const nextEntity = e.target.value;
                setEntityType(nextEntity);
                void loadWorkspace({
                  stream,
                  entityType: nextEntity,
                  dateFrom,
                  dateTo,
                  search: appliedSearch,
                });
              }}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              <option value="all">All Entities</option>
              {(workspace?.availableEntityTypes ?? []).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          {/* Date From */}
          <div>
            <label className="block text-xs font-medium text-[hsl(var(--text-tertiary))] mb-1.5">
              From Date
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          {/* Date To */}
          <div>
            <label className="block text-xs font-medium text-[hsl(var(--text-tertiary))] mb-1.5">
              To Date
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
            Showing {logs.length} matching log entr{logs.length === 1 ? 'y' : 'ies'}
          </span>
          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              Apply Filters
            </button>
          </div>
        </div>
      </form>

      {/* Content Area */}
      {loading ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 flex flex-col items-center justify-center gap-3 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <span>Loading tenant audit logs...</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 text-center space-y-3">
          <Activity className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            {hasActiveFilters ? 'No audit events match your filters' : 'No audit logs recorded yet'}
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {hasActiveFilters
              ? 'Try widening the date range, clearing the search query, or switching streams.'
              : 'Actions across admissions, attendance, academics, finance, and AI generation will appear here as staff use the platform.'}
          </p>
          {hasActiveFilters && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-primary))] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Filters
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-tertiary))]">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Action &amp; Summary</th>
                    <th className="py-3 px-4">IP Address</th>
                    <th className="py-3 px-4">Outcome</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {logs.map((entry) => {
                    const statusMeta = STATUS_DISPLAY[entry.status];
                    return (
                      <tr
                        key={`${entry.source}-${entry.id}`}
                        className="hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors"
                      >
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <p className="font-mono text-xs text-[hsl(var(--text-primary))] tabular-nums">
                            {formatTimestamp(entry.created_at)}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                            {STREAM_LABELS[entry.source]} · {entry.entity_type}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                            {entry.actor_name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                            {entry.actor_role}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-md">
                          <p className="text-xs font-mono font-semibold text-[hsl(var(--text-primary))]">
                            {entry.action}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 line-clamp-2">
                            {entry.summary}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap font-mono text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                          {entry.ip_address || '—'}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span className={`text-xs font-medium ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedEntry(entry)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--bg-primary))] text-xs font-medium text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-3">
            {logs.map((entry) => {
              const statusMeta = STATUS_DISPLAY[entry.status];
              return (
                <div
                  key={`${entry.source}-${entry.id}`}
                  className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-semibold text-[hsl(var(--text-primary))] truncate">
                        {entry.action}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                        {STREAM_LABELS[entry.source]} · {entry.entity_type} · {formatTimestamp(entry.created_at)}
                      </p>
                    </div>
                    <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${statusMeta.textClass}`}>
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                    {entry.summary}
                  </p>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-[hsl(var(--border)/0.6)]">
                    <div className="text-xs text-[hsl(var(--text-tertiary))] min-w-0 truncate">
                      <span>{entry.actor_name}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{entry.actor_role}</span>
                      {entry.ip_address ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{entry.ip_address}</span>
                        </>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEntry(entry)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Payload Inspector Modal / Mobile Bottom Sheet */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-inspector-title"
          onClick={() => setSelectedEntry(null)}
        >
          <div
            className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
              <div className="min-w-0">
                <h2
                  id="audit-inspector-title"
                  className="text-base font-semibold text-[hsl(var(--text-primary))] font-mono truncate"
                >
                  {selectedEntry.action}
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 tabular-nums">
                  {STREAM_LABELS[selectedEntry.source]} · {formatTimestamp(selectedEntry.created_at)} ·{' '}
                  <span className={STATUS_DISPLAY[selectedEntry.status].textClass}>
                    {STATUS_DISPLAY[selectedEntry.status].label}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                aria-label="Close payload inspector"
                className="min-h-[40px] min-w-[40px] rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 space-y-1">
                  <p className="text-[hsl(var(--text-tertiary))] font-medium">Actor</p>
                  <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                    {selectedEntry.actor_name}
                  </p>
                  <p className="text-[hsl(var(--text-tertiary))]">
                    {selectedEntry.actor_role}
                    {selectedEntry.actor_id ? ` · ${selectedEntry.actor_id}` : ''}
                  </p>
                </div>

                <div className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 space-y-1">
                  <p className="text-[hsl(var(--text-tertiary))] font-medium">Entity &amp; Network</p>
                  <p className="text-sm font-medium text-[hsl(var(--text-primary))] font-mono truncate">
                    {selectedEntry.entity_type}
                    {selectedEntry.entity_id ? ` / ${selectedEntry.entity_id}` : ''}
                  </p>
                  <p className="text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                    IP: {selectedEntry.ip_address || 'Not recorded'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Summary</p>
                <p className="text-sm text-[hsl(var(--text-primary))] leading-relaxed">
                  {selectedEntry.summary}
                </p>
              </div>

              {(selectedEntry.old_values || selectedEntry.new_values) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-rose-400">Previous Values</p>
                    <pre className="p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-mono text-[hsl(var(--text-secondary))] overflow-x-auto max-h-56">
                      {formatJsonBlock(selectedEntry.old_values)}
                    </pre>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-emerald-400">Updated Values</p>
                    <pre className="p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-mono text-[hsl(var(--text-primary))] overflow-x-auto max-h-56">
                      {formatJsonBlock(selectedEntry.new_values)}
                    </pre>
                  </div>
                </div>
              )}

              {selectedEntry.metadata && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
                    Event Metadata Payload
                  </p>
                  <pre className="p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-mono text-[hsl(var(--text-secondary))] overflow-x-auto max-h-60">
                    {formatJsonBlock(selectedEntry.metadata)}
                  </pre>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 border-t border-[hsl(var(--border))] flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-primary))] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
