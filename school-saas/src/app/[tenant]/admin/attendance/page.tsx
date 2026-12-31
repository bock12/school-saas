'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileCheck2,
  History,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  getStudentAttendanceWorkspace,
  saveSectionAttendance,
  type AttendanceStatus,
  type StudentAttendanceWorkspaceData,
} from '@/app/actions/attendance';
import { csvEscapeCell } from '@/lib/discipline/engine';

type ActiveTab = 'register' | 'history';

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  shortLabel: string;
  icon: typeof Check;
  activeClass: string;
  badgeClass: string;
}> = [
  {
    value: 'present',
    label: 'Present',
    shortLabel: 'P',
    icon: Check,
    activeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40',
    badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  },
  {
    value: 'absent',
    label: 'Absent',
    shortLabel: 'A',
    icon: X,
    activeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/40',
    badgeClass: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  },
  {
    value: 'late',
    label: 'Late',
    shortLabel: 'L',
    icon: Clock,
    activeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
    badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
  },
  {
    value: 'excused',
    label: 'Excused',
    shortLabel: 'E',
    icon: FileCheck2,
    activeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/40',
    badgeClass: 'bg-sky-500/10 text-sky-400 border-sky-500/25',
  },
];

function getTodayIso(): string {
  return new Date().toISOString().split('T')[0];
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T00:00:00Z`)
    : new Date();
  if (Number.isNaN(base.getTime())) return getTodayIso();
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

export default function AttendancePage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [selectedDate, setSelectedDate] = useState<string>(getTodayIso);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('register');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [workspace, setWorkspace] = useState<StudentAttendanceWorkspaceData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [draftStatus, setDraftStatus] = useState<Record<string, AttendanceStatus | null>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());

  const loadWorkspace = useCallback(
    async (opts?: { date?: string; sectionId?: string; academicYearId?: string }) => {
      if (!tenant) return;
      setLoading(true);
      setErrorMsg(null);
      const res = await getStudentAttendanceWorkspace(tenant, {
        date: opts?.date ?? selectedDate,
        sectionId: opts?.sectionId !== undefined ? opts.sectionId : selectedSectionId || undefined,
        academicYearId:
          opts?.academicYearId !== undefined ? opts.academicYearId : selectedYearId || undefined,
      });

      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Unable to load student attendance register.');
        setLoading(false);
        return;
      }

      const data = res.data;
      setWorkspace(data);
      setSelectedDate(data.date);
      setSelectedYearId(data.selectedAcademicYearId);
      setSelectedSectionId(data.selectedSectionId);

      const initialStatus: Record<string, AttendanceStatus | null> = {};
      const initialRemarks: Record<string, string> = {};
      for (const stu of data.students) {
        initialStatus[stu.student_id] = stu.status;
        initialRemarks[stu.student_id] = stu.remarks;
      }
      setDraftStatus(initialStatus);
      setDraftRemarks(initialRemarks);
      setDirtyIds(new Set());
      setLoading(false);
    },
    [tenant, selectedDate, selectedSectionId, selectedYearId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
    // Initial load when tenant mounts; filter changes call loadWorkspace explicitly.
  }, [tenant]);

  const students = useMemo(() => workspace?.students ?? [], [workspace]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.admission_number || '').toLowerCase().includes(q) ||
        (s.guardian_name || '').toLowerCase().includes(q),
    );
  }, [students, searchQuery]);

  const sectionCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    let unmarked = 0;

    for (const s of students) {
      const st = draftStatus[s.student_id] ?? null;
      if (st === 'present') present++;
      else if (st === 'absent') absent++;
      else if (st === 'late') late++;
      else if (st === 'excused') excused++;
      else unmarked++;
    }

    const marked = present + absent + late + excused;
    const rate = marked > 0 ? Math.round(((present + late) / marked) * 100) : 0;
    return { present, absent, late, excused, unmarked, marked, rate };
  }, [students, draftStatus]);

  const selectedSection = useMemo(
    () => workspace?.sections.find((sec) => sec.id === selectedSectionId) ?? null,
    [workspace, selectedSectionId],
  );

  const canMark = workspace?.permissions.canMark ?? false;

  const setStudentStatus = (studentId: string, status: AttendanceStatus) => {
    if (!canMark) return;
    setDraftStatus((prev) => ({ ...prev, [studentId]: status }));
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
    setBanner(null);
  };

  const setStudentRemarks = (studentId: string, remarks: string) => {
    if (!canMark) return;
    setDraftRemarks((prev) => ({ ...prev, [studentId]: remarks }));
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
  };

  const handleBulkMarkPresent = (onlyUnmarked: boolean) => {
    if (!canMark || students.length === 0) return;
    const nextStatus = { ...draftStatus };
    const nextDirty = new Set(dirtyIds);
    let updated = 0;

    for (const s of students) {
      if (!onlyUnmarked || !nextStatus[s.student_id]) {
        if (nextStatus[s.student_id] !== 'present') {
          nextStatus[s.student_id] = 'present';
          nextDirty.add(s.student_id);
          updated++;
        }
      }
    }

    if (updated === 0) {
      setBanner({
        tone: 'success',
        text: onlyUnmarked
          ? 'All students already have an attendance mark for this date.'
          : 'All students are already marked Present.',
      });
      return;
    }

    setDraftStatus(nextStatus);
    setDirtyIds(nextDirty);
    setBanner({
      tone: 'success',
      text: `Marked ${updated} student${updated === 1 ? '' : 's'} as Present. Click Save Attendance to commit.`,
    });
  };

  const handleSave = async () => {
    if (!canMark || !selectedSectionId) return;
    const recordsToSave = students
      .filter((s) => draftStatus[s.student_id] !== null && draftStatus[s.student_id] !== undefined)
      .map((s) => ({
        studentId: s.student_id,
        status: draftStatus[s.student_id] as AttendanceStatus,
        remarks: draftRemarks[s.student_id] ?? '',
      }));

    if (recordsToSave.length === 0) {
      setBanner({
        tone: 'error',
        text: 'Mark at least one student before saving the register.',
      });
      return;
    }

    setSaving(true);
    setBanner(null);
    const res = await saveSectionAttendance(tenant, {
      date: selectedDate,
      sectionId: selectedSectionId,
      records: recordsToSave,
    });
    setSaving(false);

    if (!res.success) {
      setBanner({
        tone: 'error',
        text: res.error || 'Failed to save attendance records.',
      });
      return;
    }

    setBanner({
      tone: 'success',
      text: `Saved attendance for ${res.savedCount ?? recordsToSave.length} student${
        (res.savedCount ?? recordsToSave.length) === 1 ? '' : 's'
      } (${selectedSection?.display_name ?? 'Section'} · ${selectedDate}).`,
    });
    await loadWorkspace({
      date: selectedDate,
      sectionId: selectedSectionId,
      academicYearId: selectedYearId,
    });
  };

  const handleExportCsv = () => {
    if (students.length === 0) return;
    const header = [
      'Date',
      'Section',
      'Roll No',
      'Admission No',
      'Student Name',
      'Status',
      'Remarks',
      'Marked By',
    ];
    const rows = students.map((s) => [
      csvEscapeCell(selectedDate),
      csvEscapeCell(selectedSection?.display_name || ''),
      csvEscapeCell(s.roll_number ?? ''),
      csvEscapeCell(s.admission_number ?? ''),
      csvEscapeCell(s.full_name),
      csvEscapeCell(draftStatus[s.student_id] ?? 'unmarked'),
      csvEscapeCell(draftRemarks[s.student_id] ?? ''),
      csvEscapeCell(s.marked_by_name ?? ''),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${selectedDate}-${(selectedSection?.display_name || 'section')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    void loadWorkspace({ date: nextDate, sectionId: selectedSectionId, academicYearId: selectedYearId });
  };

  const handleYearChange = (nextYearId: string) => {
    setSelectedYearId(nextYearId);
    void loadWorkspace({ date: selectedDate, sectionId: selectedSectionId, academicYearId: nextYearId });
  };

  const handleSectionChange = (nextSectionId: string) => {
    setSelectedSectionId(nextSectionId);
    void loadWorkspace({ date: selectedDate, sectionId: nextSectionId, academicYearId: selectedYearId });
  };

  return (
    <div className="space-y-6 max-w-[1440px] pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            Student Attendance
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Daily class roll-call, remarks, and persisted section attendance history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={students.length === 0 || loading}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>

          {canMark && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading || students.length === 0}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>
                {saving
                  ? 'Saving...'
                  : dirtyIds.size > 0
                    ? `Save Attendance (${dirtyIds.size})`
                    : 'Save Attendance'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback / Error Banners */}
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

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Date Stepper */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1.5">
              Date
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleDateChange(shiftIsoDate(selectedDate, -1))}
                className="min-h-[44px] sm:min-h-[40px] w-10 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors cursor-pointer shrink-0"
                title="Previous day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
              <button
                type="button"
                onClick={() => handleDateChange(shiftIsoDate(selectedDate, 1))}
                className="min-h-[44px] sm:min-h-[40px] w-10 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors cursor-pointer shrink-0"
                title="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {selectedDate !== getTodayIso() && (
                <button
                  type="button"
                  onClick={() => handleDateChange(getTodayIso())}
                  className="min-h-[44px] sm:min-h-[40px] px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--accent))] hover:bg-[hsl(var(--bg-primary))] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Today
                </button>
              )}
            </div>
          </div>

          {/* Academic Year */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1.5">
              Academic Year
            </label>
            <select
              value={selectedYearId}
              onChange={(e) => handleYearChange(e.target.value)}
              disabled={loading || (workspace?.academicYears.length ?? 0) === 0}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {(workspace?.academicYears ?? []).length === 0 ? (
                <option value="">All Academic Years</option>
              ) : (
                workspace?.academicYears.map((yr) => (
                  <option key={yr.id} value={yr.id}>
                    {yr.name}
                    {yr.is_current ? ' (Current)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Class & Section */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1.5">
              Class &amp; Section
            </label>
            <select
              value={selectedSectionId}
              onChange={(e) => handleSectionChange(e.target.value)}
              disabled={loading || (workspace?.sections.length ?? 0) === 0}
              className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {(workspace?.sections ?? []).length === 0 ? (
                <option value="">No sections configured</option>
              ) : (
                workspace?.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.display_name} ({sec.enrolled_count})
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Student Search */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1.5">
              Search Roster
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, admission #, guardian..."
                className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
          </div>
        </div>

        {/* Sub-bar: Context Meta & Bulk Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-[hsl(var(--border))]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[hsl(var(--text-secondary))]">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
              <strong className="text-[hsl(var(--text-primary))]">{students.length}</strong> enrolled
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarCheck className="w-3.5 h-3.5 text-emerald-400" />
              Section rate:{' '}
              <strong className="text-[hsl(var(--text-primary))]">{sectionCounts.rate}%</strong>
            </span>
            {selectedSection?.class_teacher_name && (
              <span>
                Form teacher:{' '}
                <strong className="text-[hsl(var(--text-primary))]">
                  {selectedSection.class_teacher_name}
                </strong>
              </span>
            )}
            <span className="tabular-nums text-[hsl(var(--text-tertiary))]">
              School-wide marked on {selectedDate}: {workspace?.schoolTodayTotals.total_marked ?? 0}
            </span>
          </div>

          {canMark && students.length > 0 && activeTab === 'register' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBulkMarkPresent(true)}
                className="min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] hover:border-emerald-500/40 text-xs font-medium text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mark Unmarked Present
              </button>
              <button
                type="button"
                onClick={() => handleBulkMarkPresent(false)}
                className="min-h-[40px] px-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-xs font-medium text-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mark All Present
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4 Single-Elevation Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Present',
            count: sectionCounts.present,
            sub: `${sectionCounts.unmarked} unmarked in section`,
            icon: Check,
            tone: 'text-emerald-400',
          },
          {
            label: 'Absent',
            count: sectionCounts.absent,
            sub: 'Section roll call',
            icon: X,
            tone: 'text-rose-400',
          },
          {
            label: 'Late',
            count: sectionCounts.late,
            sub: 'Arrived after roll call',
            icon: Clock,
            tone: 'text-amber-400',
          },
          {
            label: 'Excused',
            count: sectionCounts.excused,
            sub: 'Approved absence',
            icon: FileCheck2,
            tone: 'text-sky-400',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  {card.label}
                </p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${card.tone}`}>{card.count}</p>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                  {card.sub}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0">
                <Icon className={`w-5 h-5 ${card.tone}`} />
              </div>
            </div>
          );
        })}
      </div>

      {/* View Switch Tabs */}
      <div className="flex items-center gap-2 border-b border-[hsl(var(--border))]">
        <button
          type="button"
          onClick={() => setActiveTab('register')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'register'
              ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
              : 'border-transparent text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          Daily Register
          <span className="text-xs tabular-nums text-[hsl(var(--text-tertiary))]">
            ({students.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'history'
              ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
              : 'border-transparent text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
          }`}
        >
          <History className="w-4 h-4" />
          Attendance History
          <span className="text-xs tabular-nums text-[hsl(var(--text-tertiary))]">
            ({workspace?.recentHistory.length ?? 0})
          </span>
        </button>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 flex flex-col items-center justify-center gap-3 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <span>Loading live attendance register...</span>
        </div>
      ) : activeTab === 'register' ? (
        workspace && workspace.sections.length === 0 ? (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center space-y-3">
            <Users className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              No class sections configured yet
            </h2>
            <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Create classes and sections first, then enroll students before marking daily attendance.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Link
                href={`/${tenant}/admin/academics/classes`}
                className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Configure Classes &amp; Sections
              </Link>
              <Link
                href={`/${tenant}/admin/students/allocation`}
                className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] text-xs font-medium whitespace-nowrap shrink-0"
              >
                Allocate Students
              </Link>
            </div>
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center space-y-3">
            <Users className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              No active students enrolled in {selectedSection?.display_name ?? 'this section'}
            </h2>
            <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Assign students to this class section for the selected academic year so they appear in the daily attendance register.
            </p>
            <div className="pt-2">
              <Link
                href={`/${tenant}/admin/students/allocation`}
                className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Enroll Students in Section
              </Link>
            </div>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center text-sm text-[hsl(var(--text-secondary))]">
            No students match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      <th className="py-3 px-4 w-14">Roll</th>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Admission #</th>
                      <th className="py-3 px-4">Mark Status</th>
                      <th className="py-3 px-4">Remarks</th>
                      <th className="py-3 px-4 text-right">Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                    {filteredStudents.map((student, index) => {
                      const current = draftStatus[student.student_id] ?? null;
                      const isDirty = dirtyIds.has(student.student_id);
                      return (
                        <tr
                          key={student.student_id}
                          className="hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors"
                        >
                          <td className="py-3 px-4 text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                            {student.roll_number ?? index + 1}
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                              {student.full_name}
                            </p>
                            {student.guardian_name && (
                              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                                {student.guardian_name}
                                {student.guardian_phone ? ` · ${student.guardian_phone}` : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-xs font-mono text-[hsl(var(--text-secondary))] tabular-nums">
                              {student.admission_number || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="inline-flex items-center gap-1.5">
                              {STATUS_OPTIONS.map((opt) => {
                                const Icon = opt.icon;
                                const isActive = current === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    disabled={!canMark}
                                    onClick={() => setStudentStatus(student.student_id, opt.value)}
                                    className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                                      isActive
                                        ? opt.activeClass
                                        : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                                    }`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="text"
                              disabled={!canMark}
                              value={draftRemarks[student.student_id] ?? ''}
                              onChange={(e) => setStudentRemarks(student.student_id, e.target.value)}
                              placeholder="Optional note..."
                              maxLength={200}
                              className="w-full min-w-[160px] min-h-[36px] px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                            />
                          </td>
                          <td className="py-3 px-4 text-right text-xs whitespace-nowrap">
                            {isDirty ? (
                              <span className="text-amber-400 font-medium">Unsaved</span>
                            ) : student.marked_at ? (
                              <span className="text-[hsl(var(--text-tertiary))]">
                                {student.marked_by_name ? student.marked_by_name : 'Saved'}
                              </span>
                            ) : (
                              <span className="text-[hsl(var(--text-tertiary))]">Unmarked</span>
                            )}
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
              {filteredStudents.map((student, index) => {
                const current = draftStatus[student.student_id] ?? null;
                const isDirty = dirtyIds.has(student.student_id);
                return (
                  <div
                    key={student.student_id}
                    className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                          <span className="text-xs font-mono text-[hsl(var(--text-tertiary))] mr-1.5 tabular-nums">
                            #{student.roll_number ?? index + 1}
                          </span>
                          {student.full_name}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                          {student.admission_number || 'No admission #'}
                          {student.guardian_name ? ` · ${student.guardian_name}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] whitespace-nowrap shrink-0">
                        {isDirty ? (
                          <span className="text-amber-400">Unsaved</span>
                        ) : current ? (
                          'Saved'
                        ) : (
                          'Unmarked'
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {STATUS_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const isActive = current === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={!canMark}
                            onClick={() => setStudentStatus(student.student_id, opt.value)}
                            className={`min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              isActive
                                ? opt.activeClass
                                : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      disabled={!canMark}
                      value={draftRemarks[student.student_id] ?? ''}
                      onChange={(e) => setStudentRemarks(student.student_id, e.target.value)}
                      placeholder="Remarks (optional)..."
                      maxLength={200}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                );
              })}
            </div>
          </>
        )
      ) : (
        /* Attendance History Tab */
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
          {workspace && workspace.recentHistory.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <History className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No recorded attendance sessions yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Saved daily registers for this section will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Section</th>
                    <th className="py-3 px-4 text-right">Marked</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Late</th>
                    <th className="py-3 px-4 text-right">Excused</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                    <th className="py-3 px-4 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)] text-sm">
                  {(workspace?.recentHistory ?? []).map((row) => (
                    <tr
                      key={`${row.date}-${row.section_id}`}
                      className="hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-[hsl(var(--text-primary))] tabular-nums">
                        {row.date}
                      </td>
                      <td className="py-3 px-4 text-xs text-[hsl(var(--text-secondary))]">
                        {row.section_label}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-[hsl(var(--text-primary))]">
                        {row.total_marked}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-emerald-400 font-medium">
                        {row.present_count}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-rose-400 font-medium">
                        {row.absent_count}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-amber-400 font-medium">
                        {row.late_count}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-sky-400 font-medium">
                        {row.excused_count}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs font-semibold text-[hsl(var(--text-primary))]">
                        {row.attendance_rate}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('register');
                            setSelectedDate(row.date);
                            setSelectedSectionId(row.section_id);
                            void loadWorkspace({
                              date: row.date,
                              sectionId: row.section_id,
                              academicYearId: selectedYearId,
                            });
                          }}
                          className="text-xs font-medium text-[hsl(var(--accent))] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          View Register
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
