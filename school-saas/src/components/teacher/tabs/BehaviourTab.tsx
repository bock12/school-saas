'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TeacherData } from '../TeacherDashboardContent';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  addDisciplineFollowUpNote,
  createDisciplineRecord,
  getTeacherBehaviourWorkspace,
  updateDisciplineCase,
  type DisciplineIncidentItem,
  type TeacherBehaviourWorkspaceData,
} from '@/lib/actions/discipline';
import {
  POSITIVE_RECORD_TYPES,
  requiresFormalSanctionManage,
  type DisciplineRecordType,
  type DisciplineSanctionType,
  type DisciplineSeverity,
} from '@/lib/discipline/engine';

const TYPE_CONFIG: Record<
  DisciplineRecordType,
  { label: string; color: string; bg: string; icon: React.ElementType }
> = {
  misconduct: { label: 'Misconduct', color: 'text-rose-500', bg: 'bg-rose-500/10', icon: AlertTriangle },
  warning: { label: 'Warning', color: 'text-amber-500', bg: 'bg-amber-500/10', icon: AlertTriangle },
  commendation: { label: 'Commendation', color: 'text-emerald-500', bg: 'bg-emerald-500/10', icon: Award },
  achievement: { label: 'Achievement', color: 'text-blue-500', bg: 'bg-blue-500/10', icon: Award },
  counselling: { label: 'Counselling', color: 'text-indigo-400', bg: 'bg-indigo-500/10', icon: MessageSquare },
  incident: { label: 'Incident', color: 'text-orange-500', bg: 'bg-orange-500/10', icon: AlertTriangle },
};

const TEACHER_SANCTION_OPTIONS: Array<{ value: DisciplineSanctionType; label: string }> = [
  { value: 'none', label: 'No Formal Sanction' },
  { value: 'verbal_warning', label: 'Verbal Warning' },
  { value: 'written_warning', label: 'Written Warning' },
  { value: 'detention', label: 'Detention' },
  { value: 'parent_conference', label: 'Parent Conference' },
  { value: 'counseling', label: 'Counselling Referral' },
  { value: 'commendation', label: 'Official Commendation' },
];

export function BehaviourTab({ teacher }: { teacher: TeacherData }) {
  const [workspace, setWorkspace] = useState<TeacherBehaviourWorkspaceData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [showForm, setShowForm] = useState<boolean>(false);
  const [filter, setFilter] = useState<'all' | DisciplineRecordType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [studentQuery, setStudentQuery] = useState<string>('');
  const [studentId, setStudentId] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<DisciplineRecordType>('misconduct');
  const [severity, setSeverity] = useState<DisciplineSeverity>('medium');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [incidentDate, setIncidentDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [sanctionType, setSanctionType] = useState<DisciplineSanctionType>('verbal_warning');
  const [actionTaken, setActionTaken] = useState<string>('');
  const [points, setPoints] = useState<number>(5);
  const [notifyGuardian, setNotifyGuardian] = useState<boolean>(true);

  const [expandedCaseId, setExpandedCaseId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');

  const loadWorkspace = useCallback(async () => {
    if (!teacher.tenantSlug) return;
    setLoading(true);
    try {
      const res = await getTeacherBehaviourWorkspace(teacher.tenantSlug);
      if (res.success && res.data) {
        setWorkspace(res.data);
        if (!studentId && res.data.students.length > 0) {
          setStudentId(res.data.students[0].id);
        }
      } else if (res.error) {
        setFeedback({ tone: 'error', text: res.error });
      }
    } catch (err: unknown) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to load conduct records.',
      });
    } finally {
      setLoading(false);
    }
  }, [teacher.tenantSlug, studentId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const records = workspace?.incidents ?? [];
  const students = workspace?.students ?? [];
  const categories = workspace?.categories ?? [];
  const canLogWelfare = Boolean(workspace?.canLogWelfare);

  const filtered = records.filter((r) => {
    if (filter !== 'all' && r.record_type !== filter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${r.case_number} ${r.student_name} ${r.class_label || ''} ${r.title} ${r.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const matchingStudents = students.filter((s) => {
    if (!studentQuery.trim()) return true;
    const q = studentQuery.trim().toLowerCase();
    return `${s.full_name} ${s.admission_number || ''} ${s.class_label || ''}`.toLowerCase().includes(q);
  });

  function handleSelectType(nextType: DisciplineRecordType) {
    setSelectedType(nextType);
    if (POSITIVE_RECORD_TYPES.has(nextType)) {
      setSeverity('positive');
      setSanctionType('commendation');
      setPoints(10);
    } else if (nextType === 'counselling') {
      setSeverity('low');
      setSanctionType('counseling');
      setPoints(0);
    } else if (nextType === 'warning') {
      setSeverity('low');
      setSanctionType('verbal_warning');
      setPoints(5);
    } else {
      setSeverity('medium');
      setSanctionType('written_warning');
      setPoints(10);
    }
  }

  function handlePresetCategory(catId: string) {
    setCategoryId(catId);
    const cat = categories.find((c) => c.id === catId);
    if (!cat) return;
    setSelectedType(cat.record_type);
    setSeverity(cat.default_severity);
    setPoints(Math.abs(cat.default_points));
    setNotifyGuardian(cat.requires_parent_notice);
    if (!title.trim()) setTitle(cat.name);
  }

  async function handleSubmitRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!studentId) {
      setFeedback({ tone: 'error', text: 'Please select a student.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const isPositive = POSITIVE_RECORD_TYPES.has(selectedType);
    const res = await createDisciplineRecord(teacher.tenantSlug, {
      studentId,
      categoryId: categoryId || null,
      recordType: selectedType,
      severity,
      title,
      description,
      incidentDate,
      meritPoints: isPositive ? points : 0,
      demeritPoints: isPositive || selectedType === 'counselling' ? 0 : points,
      actionTaken: actionTaken || null,
      sanctionType: requiresFormalSanctionManage(sanctionType) ? 'written_warning' : sanctionType,
      releaseToGuardian: true,
      notifyGuardian,
    });
    setBusy(false);

    if (!res.success) {
      setFeedback({ tone: 'error', text: res.error || 'Could not save conduct record.' });
      return;
    }

    setShowForm(false);
    setTitle('');
    setDescription('');
    setActionTaken('');
    setCategoryId('');
    setFeedback({ tone: 'success', text: `Conduct case ${res.caseNumber || ''} saved.` });
    await loadWorkspace();
  }

  async function handleQuickResolve(record: DisciplineIncidentItem) {
    setBusy(true);
    const res = await updateDisciplineCase(teacher.tenantSlug, record.id, {
      status: 'resolved',
      resolutionNotes: record.resolution_notes || 'Resolved after teacher review.',
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ tone: 'error', text: res.error || 'Could not update case status.' });
      return;
    }
    setFeedback({ tone: 'success', text: `${record.case_number} marked resolved.` });
    await loadWorkspace();
  }

  async function handleAddNote(incidentId: string) {
    if (!noteDraft.trim()) return;
    setBusy(true);
    const res = await addDisciplineFollowUpNote(teacher.tenantSlug, incidentId, {
      noteType: 'comment',
      body: noteDraft,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ tone: 'error', text: res.error || 'Could not add follow-up note.' });
      return;
    }
    setNoteDraft('');
    setFeedback({ tone: 'success', text: 'Follow-up note saved.' });
    await loadWorkspace();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[hsl(var(--text-primary))]">Behaviour &amp; Discipline</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Record misconduct, warnings, counselling referrals, and student commendations.
          </p>
        </div>
        {canLogWelfare && (
          <button
            type="button"
            onClick={() => setShowForm(!showForm)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90 transition-opacity"
            style={{ background: teacher.primaryColor }}
          >
            <Plus className="w-4 h-4" /> {showForm ? 'Close Form' : 'New Record'}
          </button>
        )}
      </div>

      {workspace?.migrationNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-500">
          {workspace.migrationNotice}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-medium flex items-center justify-between border ${
            feedback.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        {(Object.entries(TYPE_CONFIG) as [DisciplineRecordType, (typeof TYPE_CONFIG)[DisciplineRecordType]][]).map(
          ([type, cfg]) => {
            const count = records.filter((r) => r.record_type === type).length;
            const Icon = cfg.icon;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setFilter(filter === type ? 'all' : type)}
                className={`${cfg.bg} rounded-xl p-3 text-center transition-all ${
                  filter === type ? 'ring-1 ring-current' : ''
                } ${cfg.color}`}
              >
                <Icon className="w-4 h-4 mx-auto mb-1" />
                <p className="text-base font-bold tabular-nums">{count}</p>
                <p className="text-[10px] font-semibold">{cfg.label}</p>
              </button>
            );
          },
        )}
      </div>

      {showForm && canLogWelfare && (
        <form
          onSubmit={handleSubmitRecord}
          className="glass-card rounded-2xl p-4 sm:p-5 border border-[hsl(var(--accent)/0.25)] space-y-4 text-sm sm:text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[hsl(var(--text-primary))]">Record Behaviour Incident</h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Close form"
              className="w-9 h-9 -mr-1 rounded-lg flex items-center justify-center text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-2">Type of Record</label>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              {(Object.entries(TYPE_CONFIG) as [DisciplineRecordType, (typeof TYPE_CONFIG)[DisciplineRecordType]][]).map(
                ([type, cfg]) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleSelectType(type)}
                    className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      selectedType === type
                        ? `${cfg.bg} ${cfg.color} ring-1 ring-current`
                        : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]'
                    }`}
                  >
                    {cfg.label}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))]">Student</label>
              <input
                type="text"
                placeholder="Filter students..."
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              />
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              >
                <option value="">Select student...</option>
                {matchingStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} {st.class_label ? `(${st.class_label})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Category Preset (Optional)
              </label>
              <select
                value={categoryId}
                onChange={(e) => handlePresetCategory(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              >
                <option value="">Custom entry</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.default_points >= 0 ? `+${cat.default_points}` : cat.default_points} pts)
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                Optional preset auto-populates severity, points, and guardian notice.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Summary Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief summary..."
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Sanction / Action</label>
              <select
                value={sanctionType}
                onChange={(e) => setSanctionType(e.target.value as DisciplineSanctionType)}
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              >
                {TEACHER_SANCTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Points</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Date</label>
                <input
                  type="date"
                  required
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-2.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Description</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the incident or commendation objectively..."
              className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-end">
            <div>
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">Action Taken</label>
              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder="e.g. Verbal warning issued, parents contacted"
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]"
              />
            </div>
            <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
              <input
                type="checkbox"
                checked={notifyGuardian}
                onChange={(e) => setNotifyGuardian(e.target.checked)}
                className="h-4 w-4 rounded accent-[hsl(var(--accent))] shrink-0"
              />
              Notify Student &amp; Parent in Portal
            </label>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 rounded-xl text-xs font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 rounded-xl text-white text-xs font-semibold disabled:opacity-50"
              style={{ background: teacher.primaryColor }}
            >
              {busy ? 'Saving...' : 'Submit Record'}
            </button>
          </div>
        </form>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
        <input
          type="text"
          placeholder="Search student, class, case number, or description..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-9 pl-9 pr-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        />
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="glass-card rounded-2xl p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
            Loading conduct records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
            No behaviour records match your current filter.
          </div>
        ) : (
          filtered.map((record) => {
            const cfg = TYPE_CONFIG[record.record_type];
            const Icon = cfg.icon;
            const isResolved = record.status === 'resolved' || record.status === 'dismissed';
            const isExpanded = expandedCaseId === record.id;

            return (
              <div key={record.id} className="glass-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-xl ${cfg.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon className={`w-4 h-4 ${cfg.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${cfg.bg} ${cfg.color}`}>
                        {cfg.label}
                      </span>
                      <span className="text-xs font-bold text-[hsl(var(--text-primary))]">{record.student_name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] font-medium">
                        {record.class_label || 'Unassigned'}
                      </span>
                      <span className="text-[10px] font-mono text-[hsl(var(--text-tertiary))] tabular-nums">
                        {record.case_number}
                      </span>
                      {!isResolved && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-500 font-semibold capitalize">
                          {record.status.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">{record.title}</p>
                    <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed mt-0.5">
                      {record.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[hsl(var(--text-tertiary))] mt-2 tabular-nums">
                      <span>{record.incident_date}</span>
                      {record.action_taken && <span>Action: {record.action_taken}</span>}
                      {record.merit_points > 0 && <span className="text-emerald-500 font-semibold">+{record.merit_points} merits</span>}
                      {record.demerit_points > 0 && <span className="text-rose-500 font-semibold">-{record.demerit_points} demerits</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {canLogWelfare &&
                      !isResolved &&
                      !requiresFormalSanctionManage(record.sanction_type) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickResolve(record)}
                          title="Mark resolved"
                          className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-emerald-500"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => setExpandedCaseId(isExpanded ? null : record.id)}
                      title="Follow-up notes"
                      className="p-1.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] inline-flex items-center gap-1 text-[11px]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{record.notes.length}</span>
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pl-12 space-y-2 pt-2 border-t border-[hsl(var(--border)/0.6)] text-xs">
                    {record.notes.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)]">
                        <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">
                          {n.created_by_name || 'Staff'} · {n.created_at.slice(0, 16).replace('T', ' ')}
                        </span>
                        <p className="text-[hsl(var(--text-primary))] mt-0.5">{n.body}</p>
                      </div>
                    ))}
                    {canLogWelfare && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Add follow-up observation..."
                          className="flex-1 h-8 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                        />
                        <button
                          type="button"
                          disabled={busy || !noteDraft.trim()}
                          onClick={() => void handleAddNote(record.id)}
                          className="h-8 px-3 rounded-lg bg-[hsl(var(--accent))] text-white font-semibold disabled:opacity-50"
                        >
                          Post Note
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
