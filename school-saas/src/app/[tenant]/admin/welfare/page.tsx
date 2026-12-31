'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Scale,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  addDisciplineFollowUpNote,
  createDisciplineRecord,
  getDisciplineWorkspace,
  updateDisciplineCase,
  type DisciplineIncidentItem,
  type DisciplineWorkspaceData,
} from '@/lib/actions/discipline';
import {
  DISCIPLINE_NOTE_TYPES,
  DISCIPLINE_RECORD_TYPES,
  DISCIPLINE_SANCTIONS,
  DISCIPLINE_SEVERITIES,
  DISCIPLINE_STATUSES,
  POSITIVE_RECORD_TYPES,
  requiresFormalSanctionManage,
  type DisciplineNoteType,
  type DisciplineRecordType,
  type DisciplineSanctionType,
  type DisciplineSeverity,
  type DisciplineStatus,
} from '@/lib/discipline/engine';

type WelfareTab = 'incidents' | 'counseling' | 'commendations';

const RECORD_TYPE_LABELS: Record<DisciplineRecordType, string> = {
  misconduct: 'Misconduct',
  warning: 'Warning',
  incident: 'Incident',
  commendation: 'Commendation',
  achievement: 'Achievement',
  counselling: 'Counselling',
};

const SANCTION_LABELS: Record<DisciplineSanctionType, string> = {
  none: 'No Formal Sanction',
  verbal_warning: 'Verbal Warning',
  written_warning: 'Written Warning',
  detention: 'Detention',
  parent_conference: 'Parent Conference',
  counseling: 'Guidance Counselling',
  suspension: 'Formal Suspension',
  expulsion: 'Expulsion',
  commendation: 'Official Commendation',
};

const STATUS_STYLE: Record<DisciplineStatus, string> = {
  open: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  under_review: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
  action_taken: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/25',
  appealed: 'bg-purple-500/10 text-purple-400 border-purple-500/25',
  resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  dismissed: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/25',
};

const SEVERITY_STYLE: Record<DisciplineSeverity, string> = {
  low: 'bg-sky-500/10 text-sky-400 border-sky-500/25',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/25',
  critical: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  positive: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function WelfarePage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [workspace, setWorkspace] = useState<DisciplineWorkspaceData | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WelfareTab>('incidents');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Create Record Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [recordType, setRecordType] = useState<DisciplineRecordType>('misconduct');
  const [severity, setSeverity] = useState<DisciplineSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [incidentDate, setIncidentDate] = useState(todayIso);
  const [location, setLocation] = useState('');
  const [sanctionType, setSanctionType] = useState<DisciplineSanctionType>('none');
  const [meritPoints, setMeritPoints] = useState('0');
  const [demeritPoints, setDemeritPoints] = useState('10');
  const [suspensionStart, setSuspensionStart] = useState('');
  const [suspensionEnd, setSuspensionEnd] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);
  const [notifyGuardian, setNotifyGuardian] = useState(false);

  // Case Inspector & Follow-up Drawer
  const [activeCase, setActiveCase] = useState<DisciplineIncidentItem | null>(null);
  const [noteType, setNoteType] = useState<DisciplineNoteType>('counseling');
  const [noteBody, setNoteBody] = useState('');
  const [noteConfidential, setNoteConfidential] = useState(false);
  const [nextStatus, setNextStatus] = useState<DisciplineStatus>('under_review');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [savingCaseUpdate, setSavingCaseUpdate] = useState(false);

  const loadWorkspace = useCallback(
    async (yearId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setErrorMsg(null);
      const res = await getDisciplineWorkspace(tenant, yearId ?? (selectedYearId || undefined));
      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Failed to load Welfare & Discipline workspace.');
        setLoading(false);
        return;
      }

      setWorkspace(res.data);
      setSelectedYearId(res.data.selectedAcademicYearId);
      setActiveCase((prev) =>
        prev ? res.data?.incidents.find((item) => item.id === prev.id) ?? null : null,
      );
      setLoading(false);
    },
    [tenant, selectedYearId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [tenant]);

  const incidents = useMemo(() => workspace?.incidents ?? [], [workspace]);

  const misconductList = useMemo(
    () =>
      incidents.filter(
        (i) =>
          i.record_type === 'misconduct' ||
          i.record_type === 'warning' ||
          i.record_type === 'incident',
      ),
    [incidents],
  );

  const counselingList = useMemo(
    () =>
      incidents.filter(
        (i) =>
          i.record_type === 'counselling' ||
          i.sanction_type === 'counseling' ||
          i.notes.some((n) => n.note_type === 'counseling'),
      ),
    [incidents],
  );

  const commendationsList = useMemo(
    () =>
      incidents.filter(
        (i) => i.record_type === 'commendation' || i.record_type === 'achievement',
      ),
    [incidents],
  );

  const openIncidentCount = useMemo(
    () =>
      misconductList.filter(
        (i) => i.status === 'open' || i.status === 'under_review' || i.status === 'appealed',
      ).length,
    [misconductList],
  );

  const watchlistStudentCount = useMemo(
    () =>
      (workspace?.students ?? []).filter(
        (s) => s.standing.tier === 'Watchlist' || s.standing.tier === 'Sanctioned',
      ).length,
    [workspace],
  );

  const visibleRecords = useMemo(() => {
    const base =
      activeTab === 'incidents'
        ? misconductList
        : activeTab === 'counseling'
          ? counselingList
          : commendationsList;

    const q = searchQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.student_name.toLowerCase().includes(q) ||
        item.case_number.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.class_label || '').toLowerCase().includes(q)
      );
    });
  }, [activeTab, misconductList, counselingList, commendationsList, searchQuery, statusFilter]);

  const canLogWelfare = workspace?.permissions.canLogWelfare ?? false;
  const canManageSanctions = workspace?.permissions.canManageSanctions ?? false;

  const openCreateModal = (presetType: DisciplineRecordType) => {
    setStudentId(workspace?.students[0]?.id || '');
    setCategoryId('');
    setRecordType(presetType);
    if (POSITIVE_RECORD_TYPES.has(presetType)) {
      setSeverity('positive');
      setSanctionType('commendation');
      setMeritPoints('10');
      setDemeritPoints('0');
    } else if (presetType === 'counselling') {
      setSeverity('low');
      setSanctionType('counseling');
      setMeritPoints('0');
      setDemeritPoints('0');
    } else {
      setSeverity('medium');
      setSanctionType('none');
      setMeritPoints('0');
      setDemeritPoints('10');
    }
    setTitle('');
    setDescription('');
    setIncidentDate(todayIso());
    setLocation('');
    setActionTaken('');
    setSuspensionStart('');
    setSuspensionEnd('');
    setIsConfidential(presetType === 'counselling');
    setNotifyGuardian(false);
    setIsCreateOpen(true);
  };

  const handleCategoryChange = (catId: string) => {
    setCategoryId(catId);
    const cat = workspace?.categories.find((c) => c.id === catId);
    if (!cat) return;
    setRecordType(cat.record_type);
    setSeverity(cat.default_severity);
    if (cat.default_points >= 0) {
      setMeritPoints(String(cat.default_points));
      setDemeritPoints('0');
    } else {
      setMeritPoints('0');
      setDemeritPoints(String(Math.abs(cat.default_points)));
    }
    if (cat.record_type === 'counselling') {
      setSanctionType('counseling');
    } else if (POSITIVE_RECORD_TYPES.has(cat.record_type)) {
      setSanctionType('commendation');
    }
    setNotifyGuardian(cat.requires_parent_notice);
  };

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      setBanner({ tone: 'error', text: 'Select a student before saving.' });
      return;
    }

    setSavingRecord(true);
    setBanner(null);
    const res = await createDisciplineRecord(tenant, {
      studentId,
      academicYearId: selectedYearId || null,
      categoryId: categoryId || null,
      recordType,
      severity,
      title,
      description,
      incidentDate,
      location: location || null,
      meritPoints: Number(meritPoints) || 0,
      demeritPoints: Number(demeritPoints) || 0,
      actionTaken: actionTaken || null,
      sanctionType,
      suspensionStart: sanctionType === 'suspension' ? suspensionStart || null : null,
      suspensionEnd: sanctionType === 'suspension' ? suspensionEnd || null : null,
      isConfidential,
      releaseToGuardian: !isConfidential,
      notifyGuardian,
    });
    setSavingRecord(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Unable to log welfare record.' });
      return;
    }

    setIsCreateOpen(false);
    setBanner({
      tone: 'success',
      text: `Logged case ${res.caseNumber || ''} successfully.`,
    });
    await loadWorkspace(selectedYearId);
  };

  const handleAddFollowUpNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setSavingCaseUpdate(true);
    setBanner(null);
    const res = await addDisciplineFollowUpNote(tenant, activeCase.id, {
      noteType,
      body: noteBody,
      isConfidential: noteConfidential,
    });
    setSavingCaseUpdate(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to add follow-up note.' });
      return;
    }

    setNoteBody('');
    setBanner({ tone: 'success', text: `Follow-up note added to ${activeCase.case_number}.` });
    await loadWorkspace(selectedYearId);
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setSavingCaseUpdate(true);
    setBanner(null);
    const res = await updateDisciplineCase(tenant, activeCase.id, {
      status: nextStatus,
      resolutionNotes: resolutionNotes || undefined,
    });
    setSavingCaseUpdate(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to update case status.' });
      return;
    }

    setResolutionNotes('');
    setBanner({
      tone: 'success',
      text: `Updated ${activeCase.case_number} status to ${nextStatus.replace(/_/g, ' ')}.`,
    });
    await loadWorkspace(selectedYearId);
  };

  return (
    <div className="space-y-6 max-w-[1440px] pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            Welfare &amp; Discipline
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Conduct cases, guidance counselling follow-ups, and student commendation awards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${tenant}/admin/students/discipline`}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shrink-0"
          >
            <span>Conduct Ledger</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
          </Link>
          <Link
            href={`/${tenant}/admin/health`}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shrink-0"
          >
            <span>Health &amp; Sickbay</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
          </Link>

          {canLogWelfare && (
            <button
              type="button"
              disabled={(workspace?.students.length ?? 0) === 0}
              onClick={() =>
                openCreateModal(
                  activeTab === 'commendations'
                    ? 'commendation'
                    : activeTab === 'counseling'
                      ? 'counselling'
                      : 'misconduct',
                )
              }
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Log Welfare Record
            </button>
          )}
        </div>
      </div>

      {/* Notices */}
      {workspace?.migrationNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>{workspace.migrationNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs font-medium ${
            banner.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 text-current/70 hover:text-current cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Single-Elevation KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Open Conduct Cases',
            value: openIncidentCount,
            sub: `${misconductList.length} total incidents`,
            icon: ShieldAlert,
            tone: openIncidentCount > 0 ? 'text-rose-400' : 'text-emerald-400',
          },
          {
            label: 'Counselling Cases',
            value: counselingList.length,
            sub: 'Guidance & pastoral care',
            icon: HeartHandshake,
            tone: 'text-sky-400',
          },
          {
            label: 'Commendations',
            value: commendationsList.length,
            sub: 'Merit & positive awards',
            icon: Award,
            tone: 'text-emerald-400',
          },
          {
            label: 'Students on Watchlist',
            value: watchlistStudentCount,
            sub: `${workspace?.students.length ?? 0} active students`,
            icon: Scale,
            tone: watchlistStudentCount > 0 ? 'text-amber-400' : 'text-[hsl(var(--text-primary))]',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  {kpi.label}
                </p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${kpi.tone}`}>{kpi.value}</p>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                  {kpi.sub}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0">
                <Icon className={`w-5 h-5 ${kpi.tone}`} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('incidents')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'incidents'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            Incidents &amp; Misconduct
            <span className="tabular-nums opacity-80">({misconductList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('counseling')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'counseling'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <HeartHandshake className="w-4 h-4" />
            Counselling &amp; Follow-ups
            <span className="tabular-nums opacity-80">({counselingList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('commendations')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'commendations'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Award className="w-4 h-4" />
            Commendations &amp; Awards
            <span className="tabular-nums opacity-80">({commendationsList.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYearId}
            onChange={(e) => {
              const yr = e.target.value;
              setSelectedYearId(yr);
              void loadWorkspace(yr);
            }}
            disabled={(workspace?.academicYears.length ?? 0) === 0}
            className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))]"
          >
            {(workspace?.academicYears ?? []).length === 0 ? (
              <option value="">All Academic Years</option>
            ) : (
              workspace?.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                  {y.is_current ? ' (Current)' : ''}
                </option>
              ))
            )}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Statuses</option>
            {DISCIPLINE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, case #, title..."
              className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
        </div>
      </div>

      {/* Main List */}
      {loading ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 flex flex-col items-center justify-center gap-3 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <span>Loading live student welfare &amp; conduct records...</span>
        </div>
      ) : visibleRecords.length === 0 ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center space-y-3">
          <Scale className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            No records in this view
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {activeTab === 'incidents'
              ? 'No misconduct, warning, or incident records match the current filters.'
              : activeTab === 'counseling'
                ? 'No guidance counselling cases or follow-ups recorded for this period.'
                : 'No student commendations or merit awards logged yet.'}
          </p>
          {canLogWelfare && (workspace?.students.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() =>
                openCreateModal(
                  activeTab === 'commendations'
                    ? 'commendation'
                    : activeTab === 'counseling'
                      ? 'counselling'
                      : 'misconduct',
                )
              }
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Log {activeTab === 'commendations' ? 'Commendation' : activeTab === 'counseling' ? 'Counselling Case' : 'Conduct Case'}
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] divide-y divide-[hsl(var(--border)/0.6)]">
          {visibleRecords.map((item) => {
            const isPositive = POSITIVE_RECORD_TYPES.has(item.record_type);
            return (
              <div
                key={item.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[hsl(var(--text-tertiary))] tabular-nums">
                      {item.case_number}
                    </span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                      {item.student_name}
                    </p>
                    {item.class_label && (
                      <span className="text-xs text-[hsl(var(--text-tertiary))]">
                        {item.class_label}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wide ${SEVERITY_STYLE[item.severity]}`}
                    >
                      {item.severity}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wide ${STATUS_STYLE[item.status]}`}
                    >
                      {item.status.replace(/_/g, ' ')}
                    </span>
                    {item.is_confidential && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-medium">
                        <Lock className="w-3 h-3" />
                        Confidential
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                    {RECORD_TYPE_LABELS[item.record_type]}: {item.title}
                  </p>
                  <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">
                    {item.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                    <span>Date: {item.incident_date}</span>
                    {item.sanction_type !== 'none' && (
                      <span>Action: {SANCTION_LABELS[item.sanction_type]}</span>
                    )}
                    {isPositive && item.merit_points > 0 && (
                      <span className="text-emerald-400 font-medium">
                        +{item.merit_points} merit pts
                      </span>
                    )}
                    {!isPositive && item.demerit_points > 0 && (
                      <span className="text-rose-400 font-medium">
                        -{item.demerit_points} demerit pts
                      </span>
                    )}
                    <span>
                      Notes: <strong className="text-[hsl(var(--text-secondary))]">{item.notes.length}</strong>
                    </span>
                    {item.reported_by_name && <span>By {item.reported_by_name}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCase(item);
                      setNextStatus(item.status);
                      setNoteType(activeTab === 'counseling' ? 'counseling' : 'comment');
                      setNoteBody('');
                      setResolutionNotes('');
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] hover:border-[hsl(var(--accent)/0.5)] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Case Details &amp; Notes
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Welfare / Discipline Record Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Log Student Welfare / Conduct Record
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRecord} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Student
                  </label>
                  <select
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Select student...</option>
                    {workspace?.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name}
                        {s.class_label ? ` (${s.class_label})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Rubric Category (Optional)
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Custom entry</option>
                    {workspace?.categories
                      .filter((c) => c.is_active)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Record Type
                  </label>
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value as DisciplineRecordType)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_RECORD_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {RECORD_TYPE_LABELS[rt]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Severity
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as DisciplineSeverity)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_SEVERITIES.map((sev) => (
                      <option key={sev} value={sev}>
                        {sev.charAt(0).toUpperCase() + sev.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Summary title (min 3 characters)"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Details &amp; Context
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe observations, context, or pastoral notes..."
                  className="w-full p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Action / Sanction
                  </label>
                  <select
                    value={sanctionType}
                    onChange={(e) => setSanctionType(e.target.value as DisciplineSanctionType)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_SANCTIONS.filter(
                      (s) => canManageSanctions || !requiresFormalSanctionManage(s),
                    ).map((s) => (
                      <option key={s} value={s}>
                        {SANCTION_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Merit Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={meritPoints}
                    onChange={(e) => setMeritPoints(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Demerit Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={demeritPoints}
                    onChange={(e) => setDemeritPoints(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>
              </div>

              {sanctionType === 'suspension' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                      Suspension Start Date
                    </label>
                    <input
                      type="date"
                      required
                      value={suspensionStart}
                      onChange={(e) => setSuspensionStart(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                      Suspension End Date
                    </label>
                    <input
                      type="date"
                      required
                      value={suspensionEnd}
                      onChange={(e) => setSuspensionEnd(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Location (Optional)
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Science Lab, Assembly Hall"
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Immediate Action Taken (Optional)
                  </label>
                  <input
                    type="text"
                    value={actionTaken}
                    onChange={(e) => setActionTaken(e.target.value)}
                    placeholder="e.g. Scheduled parent meeting"
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-[hsl(var(--text-secondary))]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isConfidential}
                    onChange={(e) => setIsConfidential(e.target.checked)}
                    className="rounded border-[hsl(var(--border))]"
                  />
                  <span>Confidential welfare note (restrict from portal)</span>
                </label>

                {!isConfidential && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyGuardian}
                      onChange={(e) => setNotifyGuardian(e.target.checked)}
                      className="rounded border-[hsl(var(--border))]"
                    />
                    <span>Send notification to student/guardian</span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecord}
                  className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingRecord && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Case Inspector & Follow-Up Modal */}
      {activeCase && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
              <div>
                <p className="font-mono text-xs text-[hsl(var(--text-tertiary))]">
                  {activeCase.case_number} · {activeCase.incident_date}
                </p>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {activeCase.student_name} — {activeCase.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveCase(null)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                aria-label="Close case details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[hsl(var(--text-secondary))] space-y-1.5">
              <p>{activeCase.description}</p>
              <p className="text-[hsl(var(--text-tertiary))]">
                Sanction: <strong className="text-[hsl(var(--text-primary))]">{SANCTION_LABELS[activeCase.sanction_type]}</strong>
                {activeCase.location ? ` · Location: ${activeCase.location}` : ''}
              </p>
            </div>

            {/* Follow-up Notes Timeline */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                Case &amp; Counselling Notes ({activeCase.notes.length})
              </h3>
              {activeCase.notes.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  No follow-up notes recorded yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {activeCase.notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))]">
                        <span className="font-semibold uppercase text-[hsl(var(--text-secondary))]">
                          {n.note_type.replace(/_/g, ' ')}
                        </span>
                        <span>
                          {n.created_by_name || 'Staff'} · {n.created_at.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-[hsl(var(--text-primary))]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canLogWelfare && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[hsl(var(--border))]">
                {/* Add Follow-up Note */}
                <form onSubmit={handleAddFollowUpNote} className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                    Add Follow-up / Counselling Note
                  </h3>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as DisciplineNoteType)}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_NOTE_TYPES.map((nt) => (
                      <option key={nt} value={nt}>
                        {nt.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    required
                    minLength={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Record counseling session outcome or parent contact..."
                    className="w-full p-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))]"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={noteConfidential}
                      onChange={(e) => setNoteConfidential(e.target.checked)}
                    />
                    <span>Confidential note</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingCaseUpdate}
                    className="w-full min-h-[40px] rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Add Note
                  </button>
                </form>

                {/* Update Status */}
                <form onSubmit={handleUpdateStatus} className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                    Update Case Status
                  </h3>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as DisciplineStatus)}
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    value={resolutionNotes}
                    onChange={(e) => setResolutionNotes(e.target.value)}
                    placeholder="Resolution summary (optional)..."
                    className="w-full p-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))]"
                  />
                  <button
                    type="submit"
                    disabled={savingCaseUpdate}
                    className="w-full min-h-[40px] rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] hover:border-[hsl(var(--accent)/0.5)] text-xs font-semibold text-[hsl(var(--text-primary))] disabled:opacity-50 cursor-pointer"
                  >
                    Update Status
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
