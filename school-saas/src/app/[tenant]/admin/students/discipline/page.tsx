'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  addDisciplineFollowUpNote,
  createDisciplineRecord,
  deleteDisciplineCategory,
  getDisciplineWorkspace,
  seedDefaultDisciplineCategories,
  updateDisciplineCase,
  upsertDisciplineCategory,
  type DisciplineCategoryItem,
  type DisciplineIncidentItem,
  type DisciplineStudentOption,
  type DisciplineWorkspaceData,
} from '@/lib/actions/discipline';
import {
  csvEscapeCell,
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

type ConsoleTab = 'ledger' | 'standings' | 'categories';

const RECORD_TYPE_META: Record<DisciplineRecordType, { label: string; className: string }> = {
  misconduct: { label: 'Misconduct', className: 'bg-rose-500/10 text-rose-500 border border-rose-500/20' },
  warning: { label: 'Warning', className: 'bg-amber-500/10 text-amber-500 border border-amber-500/20' },
  incident: { label: 'Incident', className: 'bg-orange-500/10 text-orange-500 border border-orange-500/20' },
  commendation: { label: 'Commendation', className: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' },
  achievement: { label: 'Achievement', className: 'bg-blue-500/10 text-blue-500 border border-blue-500/20' },
  counselling: { label: 'Counselling', className: 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20' },
};

const SEVERITY_META: Record<DisciplineSeverity, { label: string; className: string }> = {
  low: { label: 'Low', className: 'text-sky-500 bg-sky-500/10' },
  medium: { label: 'Medium', className: 'text-amber-500 bg-amber-500/10' },
  high: { label: 'High', className: 'text-orange-500 bg-orange-500/10' },
  critical: { label: 'Critical', className: 'text-rose-500 bg-rose-500/10' },
  positive: { label: 'Positive', className: 'text-emerald-500 bg-emerald-500/10' },
};

const STATUS_META: Record<DisciplineStatus, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-rose-500/10 text-rose-500 border border-rose-500/20' },
  under_review: { label: 'Under Review', className: 'bg-amber-500/10 text-amber-500 border border-amber-500/20' },
  action_taken: { label: 'Action Taken', className: 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20' },
  appealed: { label: 'Appealed', className: 'bg-purple-500/10 text-purple-400 border border-purple-500/20' },
  resolved: { label: 'Resolved', className: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' },
  dismissed: { label: 'Dismissed', className: 'bg-slate-500/10 text-slate-400 border border-slate-500/20' },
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

const TIER_META: Record<DisciplineStudentOption['standing']['tier'], string> = {
  Exemplary: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20',
  'Good Standing': 'bg-blue-500/10 text-blue-500 border border-blue-500/20',
  Watchlist: 'bg-amber-500/10 text-amber-500 border border-amber-500/20',
  Sanctioned: 'bg-rose-500/10 text-rose-500 border border-rose-500/20',
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function DisciplinePage() {
  const params = useParams();
  const tenantSlug = (params?.tenant as string) || '';

  const [workspace, setWorkspace] = useState<DisciplineWorkspaceData | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<ConsoleTab>('ledger');
  const [search, setSearch] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [studentStandingSearch, setStudentStandingSearch] = useState<string>('');

  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [studentPickerQuery, setStudentPickerQuery] = useState<string>('');
  const [formStudentId, setFormStudentId] = useState<string>('');
  const [formCategoryId, setFormCategoryId] = useState<string>('');
  const [formRecordType, setFormRecordType] = useState<DisciplineRecordType>('misconduct');
  const [formSeverity, setFormSeverity] = useState<DisciplineSeverity>('medium');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formIncidentDate, setFormIncidentDate] = useState<string>(todayIso());
  const [formLocation, setFormLocation] = useState<string>('');
  const [formWitnesses, setFormWitnesses] = useState<string>('');
  const [formMeritPoints, setFormMeritPoints] = useState<number>(0);
  const [formDemeritPoints, setFormDemeritPoints] = useState<number>(0);
  const [formSanctionType, setFormSanctionType] = useState<DisciplineSanctionType>('verbal_warning');
  const [formActionTaken, setFormActionTaken] = useState<string>('');
  const [formSuspensionStart, setFormSuspensionStart] = useState<string>(todayIso());
  const [formSuspensionEnd, setFormSuspensionEnd] = useState<string>(todayIso());
  const [formIsConfidential, setFormIsConfidential] = useState<boolean>(false);
  const [formReleaseToGuardian, setFormReleaseToGuardian] = useState<boolean>(true);
  const [formNotifyGuardian, setFormNotifyGuardian] = useState<boolean>(true);

  const [activeIncident, setActiveIncident] = useState<DisciplineIncidentItem | null>(null);
  const [caseStatusDraft, setCaseStatusDraft] = useState<DisciplineStatus>('open');
  const [caseSanctionDraft, setCaseSanctionDraft] = useState<DisciplineSanctionType>('none');
  const [caseActionDraft, setCaseActionDraft] = useState<string>('');
  const [caseResolutionDraft, setCaseResolutionDraft] = useState<string>('');
  const [caseAppealDraft, setCaseAppealDraft] = useState<string>('');
  const [caseReleaseDraft, setCaseReleaseDraft] = useState<boolean>(true);
  const [followUpType, setFollowUpType] = useState<DisciplineNoteType>('comment');
  const [followUpBody, setFollowUpBody] = useState<string>('');
  const [followUpConfidential, setFollowUpConfidential] = useState<boolean>(false);

  const [printIncident, setPrintIncident] = useState<DisciplineIncidentItem | null>(null);

  const [showCategoryModal, setShowCategoryModal] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<DisciplineCategoryItem | null>(null);
  const [catName, setCatName] = useState<string>('');
  const [catType, setCatType] = useState<DisciplineRecordType>('misconduct');
  const [catSeverity, setCatSeverity] = useState<DisciplineSeverity>('medium');
  const [catPoints, setCatPoints] = useState<number>(-10);
  const [catNotify, setCatNotify] = useState<boolean>(true);

  const loadWorkspace = useCallback(
    async (yearIdOverride?: string) => {
      if (!tenantSlug) return;
      setLoading(true);
      try {
        const res = await getDisciplineWorkspace(tenantSlug, yearIdOverride || selectedYearId || undefined);
        if (res.success && res.data) {
          setWorkspace(res.data);
          if (!yearIdOverride && res.data.selectedAcademicYearId && !selectedYearId) {
            setSelectedYearId(res.data.selectedAcademicYearId);
          }
        } else if (res.error) {
          setBanner({ tone: 'error', text: res.error });
        }
      } catch (err: unknown) {
        setBanner({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Unable to load discipline workspace.',
        });
      } finally {
        setLoading(false);
      }
    },
    [tenantSlug, selectedYearId],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadWorkspace();
    });
    return () => { active = false; };
  }, [loadWorkspace]);

  const incidents = workspace?.incidents ?? [];
  const students = workspace?.students ?? [];
  const categories = workspace?.categories ?? [];
  const academicYears = workspace?.academicYears ?? [];
  const canLogWelfare = Boolean(workspace?.permissions.canLogWelfare);
  const canManageSanctions = Boolean(workspace?.permissions.canManageSanctions);

  const filteredIncidents = incidents.filter((inc) => {
    if (typeFilter !== 'all' && inc.record_type !== typeFilter) return false;
    if (severityFilter !== 'all' && inc.severity !== severityFilter) return false;
    if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${inc.case_number} ${inc.student_name} ${inc.admission_number || ''} ${inc.title} ${inc.category_name || ''} ${inc.action_taken || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredStandings = students.filter((st) => {
    if (!studentStandingSearch.trim()) return true;
    const q = studentStandingSearch.trim().toLowerCase();
    return `${st.full_name} ${st.admission_number || ''} ${st.class_label || ''} ${st.standing.tier}`
      .toLowerCase()
      .includes(q);
  });

  const filteredStudentPicker = students.filter((st) => {
    if (!studentPickerQuery.trim()) return true;
    const q = studentPickerQuery.trim().toLowerCase();
    return `${st.full_name} ${st.admission_number || ''} ${st.class_label || ''}`.toLowerCase().includes(q);
  });

  const openCasesCount = incidents.filter((i) =>
    i.status === 'open' || i.status === 'under_review' || i.status === 'appealed',
  ).length;
  const activeSuspensionsCount = incidents.filter(
    (i) => i.sanction_type === 'suspension' && i.status !== 'resolved' && i.status !== 'dismissed',
  ).length;
  const commendationsCount = incidents.filter(
    (i) => i.record_type === 'commendation' || i.record_type === 'achievement',
  ).length;
  const watchlistStudentsCount = students.filter(
    (s) => s.standing.tier === 'Watchlist' || s.standing.tier === 'Sanctioned',
  ).length;

  function openCreateModalForStudent(presetStudentId?: string) {
    setFormStudentId(presetStudentId || students[0]?.id || '');
    setStudentPickerQuery('');
    setFormCategoryId('');
    setFormRecordType('misconduct');
    setFormSeverity('medium');
    setFormTitle('');
    setFormDescription('');
    setFormIncidentDate(todayIso());
    setFormLocation('');
    setFormWitnesses('');
    setFormMeritPoints(0);
    setFormDemeritPoints(10);
    setFormSanctionType('verbal_warning');
    setFormActionTaken('');
    setFormSuspensionStart(todayIso());
    setFormSuspensionEnd(todayIso());
    setFormIsConfidential(false);
    setFormReleaseToGuardian(true);
    setFormNotifyGuardian(true);
    setShowCreateModal(true);
  }

  function handleCategorySelect(categoryId: string) {
    setFormCategoryId(categoryId);
    const cat = categories.find((c) => c.id === categoryId);
    if (!cat) return;
    setFormRecordType(cat.record_type);
    setFormSeverity(cat.default_severity);
    if (cat.default_points >= 0) {
      setFormMeritPoints(cat.default_points);
      setFormDemeritPoints(0);
    } else {
      setFormMeritPoints(0);
      setFormDemeritPoints(Math.abs(cat.default_points));
    }
    if (POSITIVE_RECORD_TYPES.has(cat.record_type)) {
      setFormSanctionType('commendation');
    } else if (cat.record_type === 'counselling') {
      setFormSanctionType('counseling');
    } else if (cat.default_severity === 'low') {
      setFormSanctionType('verbal_warning');
    } else {
      setFormSanctionType('written_warning');
    }
    setFormNotifyGuardian(cat.requires_parent_notice);
    if (!formTitle.trim()) {
      setFormTitle(cat.name);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    const res = await createDisciplineRecord(tenantSlug, {
      studentId: formStudentId,
      academicYearId: selectedYearId || null,
      categoryId: formCategoryId || null,
      recordType: formRecordType,
      severity: formSeverity,
      title: formTitle,
      description: formDescription,
      incidentDate: formIncidentDate,
      location: formLocation || null,
      witnesses: formWitnesses || null,
      meritPoints: formMeritPoints,
      demeritPoints: formDemeritPoints,
      actionTaken: formActionTaken || null,
      sanctionType: formSanctionType,
      suspensionStart: formSanctionType === 'suspension' ? formSuspensionStart : null,
      suspensionEnd: formSanctionType === 'suspension' ? formSuspensionEnd : null,
      isConfidential: formIsConfidential,
      releaseToGuardian: formReleaseToGuardian,
      notifyGuardian: formNotifyGuardian,
    });
    setBusy(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Could not log conduct record.' });
      return;
    }

    setShowCreateModal(false);
    setBanner({ tone: 'success', text: `Conduct case ${res.caseNumber || ''} recorded.` });
    await loadWorkspace(selectedYearId);
  }

  function openCaseDrawer(inc: DisciplineIncidentItem) {
    setActiveIncident(inc);
    setCaseStatusDraft(inc.status);
    setCaseSanctionDraft(inc.sanction_type);
    setCaseActionDraft(inc.action_taken || '');
    setCaseResolutionDraft(inc.resolution_notes || '');
    setCaseAppealDraft(inc.appeal_notes || '');
    setCaseReleaseDraft(inc.release_to_guardian);
    setFollowUpType('comment');
    setFollowUpBody('');
    setFollowUpConfidential(inc.is_confidential);
  }

  async function handleUpdateCase(opts?: { markGuardianAcknowledged?: boolean; liftSuspension?: boolean }) {
    if (!activeIncident) return;
    setBusy(true);
    setBanner(null);
    const res = await updateDisciplineCase(tenantSlug, activeIncident.id, {
      status: caseStatusDraft,
      sanctionType: caseSanctionDraft,
      actionTaken: caseActionDraft,
      resolutionNotes: caseResolutionDraft,
      appealNotes: caseAppealDraft,
      releaseToGuardian: caseReleaseDraft,
      markGuardianAcknowledged: opts?.markGuardianAcknowledged,
      liftSuspension: opts?.liftSuspension,
    });
    setBusy(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to update case.' });
      return;
    }

    setBanner({
      tone: 'success',
      text: opts?.liftSuspension
        ? `Suspension lifted and student reinstated for ${activeIncident.case_number}.`
        : `Case ${activeIncident.case_number} updated.`,
    });
    setActiveIncident(null);
    await loadWorkspace(selectedYearId);
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!activeIncident || !followUpBody.trim()) return;
    setBusy(true);
    const res = await addDisciplineFollowUpNote(tenantSlug, activeIncident.id, {
      noteType: followUpType,
      body: followUpBody,
      isConfidential: followUpConfidential,
    });
    setBusy(false);
    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to add note.' });
      return;
    }
    setFollowUpBody('');
    setBanner({ tone: 'success', text: 'Follow-up note added to case timeline.' });
    await loadWorkspace(selectedYearId);
    setActiveIncident((prev) => {
      if (!prev) return null;
      return prev;
    });
  }

  useEffect(() => {
    if (!activeIncident || !workspace) return;
    const refreshed = workspace.incidents.find((i) => i.id === activeIncident.id);
    if (!refreshed || refreshed === activeIncident) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setActiveIncident(refreshed);
    });
    return () => { active = false; };
  }, [workspace, activeIncident]);

  function handleExportCsv() {
    const headers = [
      'Case Number',
      'Date',
      'Student',
      'Admission No',
      'Class',
      'Type',
      'Severity',
      'Category',
      'Title',
      'Merit Points',
      'Demerit Points',
      'Sanction',
      'Status',
      'Action Taken',
      'Reported By',
    ];
    const rows = filteredIncidents.map((inc) =>
      [
        inc.case_number,
        inc.incident_date,
        inc.student_name,
        inc.admission_number || '',
        inc.class_label || '',
        inc.record_type,
        inc.severity,
        inc.category_name || '',
        inc.title,
        inc.merit_points,
        inc.demerit_points,
        inc.sanction_type,
        inc.status,
        inc.action_taken || '',
        inc.reported_by_name || '',
      ]
        .map(csvEscapeCell)
        .join(','),
    );
    const csvContent = [headers.map(csvEscapeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `discipline-ledger-${todayIso()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function handleSeedDefaultRubric() {
    setBusy(true);
    setBanner(null);
    const res = await seedDefaultDisciplineCategories(tenantSlug);
    setBusy(false);
    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Could not seed default conduct categories.' });
      return;
    }
    setBanner({
      tone: 'success',
      text: `Loaded starter conduct rubric (${res.inserted || 0} categories added).`,
    });
    await loadWorkspace(selectedYearId);
  }

  function openCategoryModal(cat?: DisciplineCategoryItem) {
    if (cat) {
      setEditingCategory(cat);
      setCatName(cat.name);
      setCatType(cat.record_type);
      setCatSeverity(cat.default_severity);
      setCatPoints(cat.default_points);
      setCatNotify(cat.requires_parent_notice);
    } else {
      setEditingCategory(null);
      setCatName('');
      setCatType('misconduct');
      setCatSeverity('medium');
      setCatPoints(-10);
      setCatNotify(true);
    }
    setShowCategoryModal(true);
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await upsertDisciplineCategory(tenantSlug, {
      id: editingCategory?.id,
      name: catName,
      recordType: catType,
      defaultSeverity: catSeverity,
      defaultPoints: catPoints,
      requiresParentNotice: catNotify,
    });
    setBusy(false);
    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Could not save category.' });
      return;
    }
    setShowCategoryModal(false);
    setBanner({ tone: 'success', text: 'Conduct category saved.' });
    await loadWorkspace(selectedYearId);
  }

  async function handleDeleteCategory(catId: string) {
    setBusy(true);
    const res = await deleteDisciplineCategory(tenantSlug, catId);
    setBusy(false);
    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Could not delete category.' });
      return;
    }
    setBanner({ tone: 'success', text: 'Category removed.' });
    await loadWorkspace(selectedYearId);
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-[hsl(var(--accent))]" />
            Behavior &amp; Discipline Console
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Track conduct cases, merit and demerit standings, guardian notices, suspensions, and counseling follow-ups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {academicYears.length > 0 && (
            <select
              aria-label="Academic year filter"
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                void loadWorkspace(e.target.value);
              }}
              className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))]"
            >
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.name} {ay.is_current ? '(Current)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredIncidents.length === 0}
            className="h-9 px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>

          {canLogWelfare && (
            <button
              type="button"
              onClick={() => openCreateModalForStudent()}
              className="h-9 px-4 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Log Conduct Record
            </button>
          )}
        </div>
      </div>

      {workspace?.migrationNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-sm text-amber-500">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Database Migration Required</p>
            <p className="text-xs opacity-90 mt-0.5">{workspace.migrationNotice}</p>
          </div>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border ${
            banner.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss notification">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Open &amp; Active Cases
            </p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-1">
              {openCasesCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Active Suspensions
            </p>
            <p className="text-2xl font-bold text-rose-500 tabular-nums mt-1">
              {activeSuspensionsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Commendations Logged
            </p>
            <p className="text-2xl font-bold text-emerald-500 tabular-nums mt-1">
              {commendationsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Watchlist / Sanctioned
            </p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-1">
              {watchlistStudentsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[hsl(var(--border))] pb-2">
        {[
          { id: 'ledger', label: `Incident & Conduct Ledger (${incidents.length})` },
          { id: 'standings', label: `Student Conduct Standings (${students.length})` },
          { id: 'categories', label: `Categories & Point Rubric (${categories.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as ConsoleTab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="glass-card p-4 flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                placeholder="Search by case number, student, admission number, or title..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by record type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
              >
                <option value="all">All Types</option>
                {DISCIPLINE_RECORD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RECORD_TYPE_META[t].label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
              >
                <option value="all">All Severities</option>
                {DISCIPLINE_SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {SEVERITY_META[sev].label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
              >
                <option value="all">All Statuses</option>
                {DISCIPLINE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="glass-card overflow-hidden border border-[hsl(var(--border))]">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">
                    <th className="px-4 py-3">Case &amp; Date</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Record &amp; Severity</th>
                    <th className="px-4 py-3">Summary &amp; Sanction</th>
                    <th className="px-4 py-3 text-right">Points</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[hsl(var(--text-tertiary))]">
                        Loading conduct ledger...
                      </td>
                    </tr>
                  ) : filteredIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-xs text-[hsl(var(--text-tertiary))]">
                        No discipline or commendation records match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredIncidents.map((inc) => {
                      const typeMeta = RECORD_TYPE_META[inc.record_type];
                      const sevMeta = SEVERITY_META[inc.severity];
                      const statusMeta = STATUS_META[inc.status];
                      return (
                        <tr key={inc.id} className="table-row-hover transition-colors text-xs">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-mono font-semibold text-[hsl(var(--text-primary))] tabular-nums block">
                              {inc.case_number}
                            </span>
                            <span className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                              {inc.incident_date}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              href={`/${tenantSlug}/admin/students/${inc.student_id}`}
                              className="font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors inline-flex items-center gap-1"
                            >
                              {inc.student_name}
                            </Link>
                            <span className="block text-[11px] text-[hsl(var(--text-tertiary))]">
                              {inc.class_label || 'Unassigned'}{' '}
                              {inc.admission_number ? `· ${inc.admission_number}` : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${typeMeta.className}`}>
                                {typeMeta.label}
                              </span>
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${sevMeta.className}`}>
                                {sevMeta.label}
                              </span>
                              {inc.is_confidential && (
                                <span
                                  title="Confidential record"
                                  className="inline-flex items-center text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-400"
                                >
                                  <Lock className="w-3 h-3" />
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <p className="font-semibold text-[hsl(var(--text-primary))] truncate" title={inc.title}>
                              {inc.title}
                            </p>
                            <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">
                              {SANCTION_LABELS[inc.sanction_type]}
                              {inc.action_taken ? ` · ${inc.action_taken}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums font-semibold">
                            {inc.merit_points > 0 && (
                              <span className="text-emerald-500">+{inc.merit_points}</span>
                            )}
                            {inc.demerit_points > 0 && (
                              <span className="text-rose-500">-{inc.demerit_points}</span>
                            )}
                            {inc.merit_points === 0 && inc.demerit_points === 0 && (
                              <span className="text-[hsl(var(--text-tertiary))]">0</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${statusMeta.className}`}>
                              {statusMeta.label}
                            </span>
                            {inc.guardian_acknowledged_at && (
                              <span className="block text-[10px] text-emerald-500 mt-0.5">
                                Guardian Ack
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openCaseDrawer(inc)}
                                className="px-2.5 py-1 rounded-md border border-[hsl(var(--border))] text-[11px] font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                              >
                                Review ({inc.notes.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setPrintIncident(inc)}
                                aria-label={`Print notice for ${inc.case_number}`}
                                className="p-1.5 rounded-md border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

      {activeTab === 'standings' && (
        <div className="space-y-4">
          <div className="glass-card p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                placeholder="Search student by name, class, admission number, or standing tier..."
                value={studentStandingSearch}
                onChange={(e) => setStudentStandingSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
          </div>

          <div className="glass-card overflow-hidden border border-[hsl(var(--border))]">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Lifecycle</th>
                    <th className="px-4 py-3 text-right">Merits</th>
                    <th className="px-4 py-3 text-right">Demerits</th>
                    <th className="px-4 py-3 text-right">Net Score</th>
                    <th className="px-4 py-3 text-right">Open Cases</th>
                    <th className="px-4 py-3">Standing Tier</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)] text-xs">
                  {filteredStandings.map((st) => (
                    <tr key={st.id} className="table-row-hover transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[hsl(var(--text-primary))] block">
                          {st.full_name}
                        </span>
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          {st.admission_number || 'No Admission No.'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[hsl(var(--text-secondary))]">
                        {st.class_label || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded capitalize ${
                            st.lifecycle_status === 'suspended' || st.lifecycle_status === 'expelled'
                              ? 'bg-rose-500/10 text-rose-500'
                              : 'bg-emerald-500/10 text-emerald-500'
                          }`}
                        >
                          {st.lifecycle_status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-500 font-semibold">
                        +{st.standing.meritPoints}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-500 font-semibold">
                        -{st.standing.demeritPoints}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[hsl(var(--text-primary))]">
                        {st.standing.netScore >= 0 ? `+${st.standing.netScore}` : st.standing.netScore}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {st.standing.openCases}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${TIER_META[st.standing.tier]}`}>
                          {st.standing.tier}
                        </span>
                        {st.standing.repeatWarning && (
                          <span className="ml-1.5 text-[10px] text-amber-500 font-semibold">
                            Repeat Flag
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canLogWelfare && (
                            <button
                              type="button"
                              onClick={() => openCreateModalForStudent(st.id)}
                              className="px-2.5 py-1 rounded-md border border-[hsl(var(--border))] text-[11px] font-medium hover:bg-[hsl(var(--bg-tertiary))]"
                            >
                              Log Case
                            </button>
                          )}
                          <Link
                            href={`/${tenantSlug}/admin/students/${st.id}`}
                            className="p-1.5 rounded-md border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                            aria-label={`Open ${st.full_name} profile`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 glass-card p-4">
            <div>
              <h2 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Conduct Categories &amp; Point Rubric
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Standardize default merit awards, demerit weights, and guardian notification rules across staff.
              </p>
            </div>
            {canManageSanctions && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSeedDefaultRubric()}
                  className="h-9 px-3.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Load Starter Rubric
                </button>
                <button
                  type="button"
                  onClick={() => openCategoryModal()}
                  className="h-9 px-3.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Category
                </button>
              </div>
            )}
          </div>

          <div className="glass-card overflow-hidden border border-[hsl(var(--border))]">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">
                  <th className="px-4 py-3">Category Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Default Severity</th>
                  <th className="px-4 py-3 text-right">Default Points</th>
                  <th className="px-4 py-3">Parent Notice</th>
                  {canManageSanctions && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border)/0.6)] text-xs">
                {categories.length === 0 ? (
                  <tr>
                    <td colSpan={canManageSanctions ? 6 : 5} className="px-4 py-10 text-center text-[hsl(var(--text-tertiary))]">
                      No conduct categories configured yet. Click Load Starter Rubric or Add Category.
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="table-row-hover transition-colors">
                      <td className="px-4 py-3 font-semibold text-[hsl(var(--text-primary))]">{cat.name}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${RECORD_TYPE_META[cat.record_type].className}`}>
                          {RECORD_TYPE_META[cat.record_type].label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${SEVERITY_META[cat.default_severity].className}`}>
                          {SEVERITY_META[cat.default_severity].label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        <span className={cat.default_points >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                          {cat.default_points >= 0 ? `+${cat.default_points}` : cat.default_points}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[hsl(var(--text-secondary))]">
                        {cat.requires_parent_notice ? 'Auto-Recommended' : 'Optional'}
                      </td>
                      {canManageSanctions && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openCategoryModal(cat)}
                              className="text-xs font-medium text-[hsl(var(--accent))] hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCategory(cat.id)}
                              aria-label={`Delete ${cat.name}`}
                              className="text-rose-500 hover:opacity-80"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-conduct-modal-title"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl w-full max-w-2xl lg:max-w-3xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex items-center justify-between gap-3 shrink-0 bg-[hsl(var(--bg-secondary))]">
              <div className="min-w-0">
                <h2
                  id="log-conduct-modal-title"
                  className="text-base sm:text-lg font-bold text-[hsl(var(--text-primary))] truncate"
                >
                  Log Conduct / Discipline Record
                </h2>
                <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] hidden sm:block mt-0.5">
                  Record an incident, warning, counselling note, or student commendation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 sm:space-y-5 text-sm sm:text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="conduct-student-filter"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))]"
                    >
                      Filter &amp; Select Student
                    </label>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="conduct-student-filter"
                        type="text"
                        placeholder="Search by name, class, or admission no..."
                        value={studentPickerQuery}
                        onChange={(e) => setStudentPickerQuery(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[38px] pl-8 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <select
                      aria-label="Select student"
                      required
                      value={formStudentId}
                      onChange={(e) => setFormStudentId(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">Select student...</option>
                      {filteredStudentPicker.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} {s.class_label ? `(${s.class_label})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="conduct-rubric-preset"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))]"
                    >
                      Rubric Preset (Optional)
                    </label>
                    <select
                      id="conduct-rubric-preset"
                      value={formCategoryId}
                      onChange={(e) => handleCategorySelect(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">Custom entry</option>
                      {categories
                        .filter((c) => c.is_active)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.default_points >= 0 ? `+${c.default_points}` : c.default_points} pts)
                          </option>
                        ))}
                    </select>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] leading-snug">
                      Selecting a preset auto-fills type, severity, points, and parent notice preferences.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  <div>
                    <label
                      htmlFor="conduct-record-type"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Record Type
                    </label>
                    <select
                      id="conduct-record-type"
                      value={formRecordType}
                      onChange={(e) => setFormRecordType(e.target.value as DisciplineRecordType)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      {DISCIPLINE_RECORD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {RECORD_TYPE_META[t].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="conduct-severity"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Severity
                    </label>
                    <select
                      id="conduct-severity"
                      value={formSeverity}
                      onChange={(e) => setFormSeverity(e.target.value as DisciplineSeverity)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      {DISCIPLINE_SEVERITIES.map((s) => (
                        <option key={s} value={s}>
                          {SEVERITY_META[s].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2 md:col-span-1">
                    <label
                      htmlFor="conduct-incident-date"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Incident Date
                    </label>
                    <input
                      id="conduct-incident-date"
                      type="date"
                      required
                      value={formIncidentDate}
                      onChange={(e) => setFormIncidentDate(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="conduct-title"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Title / Summary
                  </label>
                  <input
                    id="conduct-title"
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Lab safety violation or Science Fair peer leadership"
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="conduct-description"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Detailed Description
                  </label>
                  <textarea
                    id="conduct-description"
                    rows={3}
                    required
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Describe objective facts, context, and student response..."
                    className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="conduct-location"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Location
                    </label>
                    <input
                      id="conduct-location"
                      type="text"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="e.g. Chemistry Lab 2, Assembly Hall"
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="conduct-witnesses"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Witnesses
                    </label>
                    <input
                      id="conduct-witnesses"
                      type="text"
                      value={formWitnesses}
                      onChange={(e) => setFormWitnesses(e.target.value)}
                      placeholder="Optional staff or student witnesses"
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label
                      htmlFor="conduct-merit-points"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Merit Points (+)
                    </label>
                    <input
                      id="conduct-merit-points"
                      type="number"
                      min={0}
                      max={500}
                      value={formMeritPoints}
                      onChange={(e) => setFormMeritPoints(Number(e.target.value) || 0)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="conduct-demerit-points"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Demerit Points (-)
                    </label>
                    <input
                      id="conduct-demerit-points"
                      type="number"
                      min={0}
                      max={500}
                      value={formDemeritPoints}
                      onChange={(e) => setFormDemeritPoints(Number(e.target.value) || 0)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label
                      htmlFor="conduct-sanction"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Sanction
                    </label>
                    <select
                      id="conduct-sanction"
                      value={formSanctionType}
                      onChange={(e) => setFormSanctionType(e.target.value as DisciplineSanctionType)}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      {DISCIPLINE_SANCTIONS.map((s) => (
                        <option
                          key={s}
                          value={s}
                          disabled={requiresFormalSanctionManage(s) && !canManageSanctions}
                        >
                          {SANCTION_LABELS[s]}
                          {requiresFormalSanctionManage(s) && !canManageSanctions ? ' (Admin only)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {formSanctionType === 'suspension' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <div>
                      <label
                        htmlFor="conduct-suspension-start"
                        className="block text-xs font-semibold text-rose-500 mb-1.5"
                      >
                        Suspension Start Date
                      </label>
                      <input
                        id="conduct-suspension-start"
                        type="date"
                        required
                        value={formSuspensionStart}
                        onChange={(e) => setFormSuspensionStart(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="conduct-suspension-end"
                        className="block text-xs font-semibold text-rose-500 mb-1.5"
                      >
                        Suspension End Date
                      </label>
                      <input
                        id="conduct-suspension-end"
                        type="date"
                        required
                        value={formSuspensionEnd}
                        onChange={(e) => setFormSuspensionEnd(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="conduct-action-taken"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Action Taken / Follow-Up Plan
                  </label>
                  <input
                    id="conduct-action-taken"
                    type="text"
                    value={formActionTaken}
                    onChange={(e) => setFormActionTaken(e.target.value)}
                    placeholder="e.g. Form master conference held; reflection essay assigned"
                    className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-[hsl(var(--border))]">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer text-xs text-[hsl(var(--text-secondary))] select-none">
                    <input
                      type="checkbox"
                      checked={formIsConfidential}
                      onChange={(e) => {
                        setFormIsConfidential(e.target.checked);
                        if (e.target.checked) {
                          setFormReleaseToGuardian(false);
                          setFormNotifyGuardian(false);
                        }
                      }}
                      className="mt-0.5 h-4 w-4 rounded accent-[hsl(var(--accent))] shrink-0"
                    />
                    <span className="leading-snug">
                      <strong className="block text-[hsl(var(--text-primary))]">Confidential</strong>
                      Restrict to Admins &amp; Reporter
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer text-xs text-[hsl(var(--text-secondary))] select-none">
                    <input
                      type="checkbox"
                      disabled={formIsConfidential}
                      checked={formReleaseToGuardian}
                      onChange={(e) => setFormReleaseToGuardian(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[hsl(var(--accent))] shrink-0 disabled:opacity-40"
                    />
                    <span className="leading-snug">
                      <strong className="block text-[hsl(var(--text-primary))]">Portal Visibility</strong>
                      Show on Student &amp; Parent Portals
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer text-xs text-[hsl(var(--text-secondary))] select-none">
                    <input
                      type="checkbox"
                      disabled={formIsConfidential || !formReleaseToGuardian}
                      checked={formNotifyGuardian}
                      onChange={(e) => setFormNotifyGuardian(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[hsl(var(--accent))] shrink-0 disabled:opacity-40"
                    />
                    <span className="leading-snug">
                      <strong className="block text-[hsl(var(--text-primary))]">Notify Guardian</strong>
                      Send in-app notice to family
                    </span>
                  </label>
                </div>
              </div>

              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Conduct Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeIncident && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
              <div>
                <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))]">{activeIncident.case_number}</p>
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">{activeIncident.title}</h2>
              </div>
              <button type="button" onClick={() => setActiveIncident(null)} aria-label="Close case drawer">
                <X className="w-5 h-5 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                <div>
                  <span className="text-[10px] uppercase text-[hsl(var(--text-tertiary))] block">Student</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))]">{activeIncident.student_name}</span>
                  <span className="block text-[11px] text-[hsl(var(--text-secondary))]">
                    {activeIncident.class_label || 'Unassigned'} · Lifecycle: {activeIncident.student_lifecycle_status}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[hsl(var(--text-tertiary))] block">Incident Date &amp; Location</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">{activeIncident.incident_date}</span>
                  <span className="block text-[11px] text-[hsl(var(--text-secondary))]">
                    {activeIncident.location || 'Campus'} · By {activeIncident.reported_by_name || 'Staff'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[hsl(var(--text-tertiary))] block">Points Impact</span>
                  <span className="font-mono font-bold text-sm tabular-nums text-[hsl(var(--text-primary))]">
                    +{activeIncident.merit_points} Merits / -{activeIncident.demerit_points} Demerits
                  </span>
                  {activeIncident.suspension_start && (
                    <span className="block text-[11px] text-rose-500 tabular-nums">
                      Suspension: {activeIncident.suspension_start} to {activeIncident.suspension_end}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold text-[hsl(var(--text-secondary))]">Incident Statement</p>
                <p className="text-[hsl(var(--text-primary))] leading-relaxed bg-[hsl(var(--bg-tertiary)/0.35)] p-3 rounded-lg border border-[hsl(var(--border))]">
                  {activeIncident.description}
                </p>
              </div>

              {canLogWelfare && (
                <div className="p-4 rounded-xl border border-[hsl(var(--border))] space-y-3">
                  <h3 className="font-bold text-[hsl(var(--text-primary))]">Case Resolution &amp; Sanction Controls</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Status</label>
                      <select
                        value={caseStatusDraft}
                        onChange={(e) => setCaseStatusDraft(e.target.value as DisciplineStatus)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                      >
                        {DISCIPLINE_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_META[s].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Sanction</label>
                      <select
                        value={caseSanctionDraft}
                        onChange={(e) => setCaseSanctionDraft(e.target.value as DisciplineSanctionType)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                      >
                        {DISCIPLINE_SANCTIONS.map((s) => (
                          <option
                            key={s}
                            value={s}
                            disabled={requiresFormalSanctionManage(s) && !canManageSanctions}
                          >
                            {SANCTION_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Action Taken</label>
                    <input
                      type="text"
                      value={caseActionDraft}
                      onChange={(e) => setCaseActionDraft(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Resolution Notes</label>
                      <textarea
                        rows={2}
                        value={caseResolutionDraft}
                        onChange={(e) => setCaseResolutionDraft(e.target.value)}
                        className="w-full p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Appeal Notes</label>
                      <textarea
                        rows={2}
                        value={caseAppealDraft}
                        onChange={(e) => setCaseAppealDraft(e.target.value)}
                        className="w-full p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <label className="inline-flex items-center gap-2 text-[hsl(var(--text-secondary))]">
                      <input
                        type="checkbox"
                        disabled={activeIncident.is_confidential}
                        checked={caseReleaseDraft}
                        onChange={(e) => setCaseReleaseDraft(e.target.checked)}
                      />
                      Visible to Student &amp; Guardian
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {!activeIncident.guardian_acknowledged_at && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateCase({ markGuardianAcknowledged: true })}
                          className="h-8 px-3 rounded-lg border border-emerald-500/30 text-emerald-500 font-semibold inline-flex items-center gap-1"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> Record Guardian Ack
                        </button>
                      )}
                      {canManageSanctions &&
                        activeIncident.sanction_type === 'suspension' &&
                        activeIncident.status !== 'resolved' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateCase({ liftSuspension: true })}
                            className="h-8 px-3 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Lift Suspension &amp; Reinstate
                          </button>
                        )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUpdateCase()}
                        className="h-8 px-4 rounded-lg bg-[hsl(var(--accent))] text-white font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Save Case Changes
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Follow-Up &amp; Counselling Timeline ({activeIncident.notes.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {activeIncident.notes.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))]"
                    >
                      <div className="flex items-center justify-between text-[10px] text-[hsl(var(--text-tertiary))] mb-1">
                        <span className="font-semibold uppercase text-[hsl(var(--accent))]">
                          {n.note_type.replace(/_/g, ' ')}
                        </span>
                        <span>
                          {n.created_by_name || 'System'} · {n.created_at.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-[hsl(var(--text-primary))]">{n.body}</p>
                    </div>
                  ))}
                </div>

                {canLogWelfare && (
                  <form onSubmit={handleAddFollowUp} className="flex flex-col sm:flex-row gap-2 pt-2">
                    <select
                      value={followUpType}
                      onChange={(e) => setFollowUpType(e.target.value as DisciplineNoteType)}
                      className="h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                    >
                      {DISCIPLINE_NOTE_TYPES.map((nt) => (
                        <option key={nt} value={nt}>
                          {nt.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={followUpBody}
                      onChange={(e) => setFollowUpBody(e.target.value)}
                      placeholder="Add counseling outcome, parent contact log, or review note..."
                      className="flex-1 h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-9 px-4 rounded-lg bg-[hsl(var(--accent))] text-white font-semibold"
                    >
                      Add Note
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {printIncident && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] inline-flex items-center gap-2">
                <FileText className="w-4 h-4 text-[hsl(var(--accent))]" /> Official Conduct Notice Preview
              </h3>
              <button type="button" onClick={() => setPrintIncident(null)} aria-label="Close print preview">
                <X className="w-5 h-5 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1 bg-[hsl(var(--bg-tertiary)/0.4)]">
              <div className="printable-certificate bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-8 space-y-5">
                <div className="text-center border-b-2 border-slate-800 pb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
                    Office of Student Affairs &amp; Conduct
                  </p>
                  <h4 className="text-xl font-bold text-slate-900 mt-1">
                    {POSITIVE_RECORD_TYPES.has(printIncident.record_type)
                      ? 'Official Student Commendation Citation'
                      : printIncident.sanction_type === 'suspension'
                        ? 'Official Suspension & Conduct Notice'
                        : 'Student Conduct & Disciplinary Notice'}
                  </h4>
                  <p className="text-xs font-mono text-slate-600 mt-1">
                    Case Ref: {printIncident.case_number} · Date: {printIncident.incident_date}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Student Name</span>
                    <strong className="text-slate-900">{printIncident.student_name}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Class / Admission No.</span>
                    <strong className="text-slate-900">
                      {printIncident.class_label || 'Unassigned'} · {printIncident.admission_number || 'N/A'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Category / Classification</span>
                    <strong className="text-slate-900">
                      {printIncident.category_name || RECORD_TYPE_META[printIncident.record_type].label} (
                      {SEVERITY_META[printIncident.severity].label})
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Sanction &amp; Points</span>
                    <strong className="text-slate-900">
                      {SANCTION_LABELS[printIncident.sanction_type]} · +{printIncident.merit_points} / -
                      {printIncident.demerit_points} pts
                    </strong>
                  </div>
                </div>

                {printIncident.suspension_start && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                    <strong>Suspension Period:</strong> {printIncident.suspension_start} through{' '}
                    {printIncident.suspension_end}. Reinstatement requires administrative clearance.
                  </div>
                )}

                <div className="text-xs space-y-2 border-t border-slate-200 pt-4">
                  <p className="font-bold text-slate-900">{printIncident.title}</p>
                  <p className="text-slate-700 leading-relaxed">{printIncident.description}</p>
                  {printIncident.action_taken && (
                    <p className="text-slate-800">
                      <strong>Action Taken:</strong> {printIncident.action_taken}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-6 pt-6 border-t border-slate-200 text-xs text-slate-600">
                  <div>
                    <div className="border-b border-slate-400 h-8" />
                    <p className="mt-1">Dean / Principal Signature</p>
                  </div>
                  <div>
                    <div className="border-b border-slate-400 h-8" />
                    <p className="mt-1">Parent / Guardian Acknowledgement</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[hsl(var(--border))] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintIncident(null)}
                className="h-9 px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-9 px-5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {showCategoryModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl w-full max-w-md shadow-2xl">
            <div className="px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                {editingCategory ? 'Edit Conduct Category' : 'Add Conduct Category'}
              </h3>
              <button type="button" onClick={() => setShowCategoryModal(false)} aria-label="Close category modal">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Record Type</label>
                  <select
                    value={catType}
                    onChange={(e) => setCatType(e.target.value as DisciplineRecordType)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_RECORD_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {RECORD_TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">Default Severity</label>
                  <select
                    value={catSeverity}
                    onChange={(e) => setCatSeverity(e.target.value as DisciplineSeverity)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    {DISCIPLINE_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {SEVERITY_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Default Points (+ for Merit, - for Demerit)
                </label>
                <input
                  type="number"
                  min={-500}
                  max={500}
                  value={catPoints}
                  onChange={(e) => setCatPoints(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-[hsl(var(--text-secondary))]">
                <input
                  type="checkbox"
                  checked={catNotify}
                  onChange={(e) => setCatNotify(e.target.checked)}
                />
                Recommend Guardian Notice by Default
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(false)}
                  className="h-9 px-4 rounded-lg border border-[hsl(var(--border))] font-semibold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 px-4 rounded-lg bg-[hsl(var(--accent))] text-white font-semibold"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
