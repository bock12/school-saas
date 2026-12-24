'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Calendar, Clock, Layers, BookMarked, GraduationCap, Users, UsersRound,
  ClipboardList, Award, TrendingUp, ChevronRight, Plus, CalendarCheck, BarChart3,
  Search, BookOpen, Sliders, Building2, CheckCircle2,
  FileCheck, ShieldCheck, Sparkles, Activity, X
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import SubjectAnalyticsSummary from '@/components/academics/SubjectAnalyticsSummary';
import { getSubjects, SubjectRecord } from '@/app/actions/subjects';
import { getUnassignedSubjects } from '@/app/actions/offerings';
import { getSimpleAcademicYears } from '@/app/actions/academic-sessions';
import { getAcademicHubStats, type AcademicHubStats } from '@/app/actions/academics-hub';

interface ModuleAction {
  id: string;
  label: string;
  desc: string;
  href: string;
  icon: LucideIcon;
  category: 'curriculum' | 'allocation' | 'grading' | 'calendar';
  badge?: string;
  primary?: boolean;
}

type CategoryTab = 'all' | 'curriculum' | 'allocation' | 'grading' | 'calendar';

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatAuditTitle(action: string, entity: string): string {
  const cleanAction = action.replace(/[._-]+/g, ' ').trim();
  const cleanEntity = entity.replace(/[._-]+/g, ' ').trim();
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  if (!cleanEntity) return cap(cleanAction);
  return `${cap(cleanAction)} · ${cap(cleanEntity)}`;
}

export default function AcademicsDashboardPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeTab, setActiveTab] = useState<CategoryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('Term 1');

  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [hubStats, setHubStats] = useState<AcademicHubStats | null>(null);
  const [academicYears, setAcademicYears] = useState<{ id: string; name: string; is_current: boolean }[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const years = await getSimpleAcademicYears(tenant);
      let currentYearId = '';
      if (years && years.length > 0) {
        setAcademicYears(years);
        const current = years.find((y: { id: string; name: string; is_current: boolean }) => y.is_current) || years[0];
        currentYearId = current.id;
        setSelectedYear(current.id);
      }

      const [subjectsRes, unassignedRes, statsRes] = await Promise.all([
        getSubjects(tenant, { limit: 500 }),
        currentYearId ? getUnassignedSubjects(tenant, currentYearId) : Promise.resolve({ success: false, data: [] }),
        getAcademicHubStats(tenant, currentYearId || undefined),
      ]);

      if (subjectsRes.success) setSubjects(subjectsRes.data);
      if (unassignedRes.success) setUnassignedCount(unassignedRes.data.length);
      if (statsRes.success && statsRes.data) setHubStats(statsRes.data);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [tenant]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  // Keep unassigned count and hub stats synced when user changes academic session
  const handleYearChange = async (yearId: string) => {
    setSelectedYear(yearId);
    try {
      const [unassignedRes, statsRes] = await Promise.all([
        yearId ? getUnassignedSubjects(tenant, yearId) : Promise.resolve({ success: false, data: [] }),
        getAcademicHubStats(tenant, yearId || undefined),
      ]);
      if (unassignedRes.success) setUnassignedCount(unassignedRes.data.length);
      else if (!yearId) setUnassignedCount(0);
      if (statsRes.success && statsRes.data) setHubStats(statsRes.data);
    } catch (err) {
      console.error('Failed to refresh academic session metrics:', err);
    }
  };

  const selectedYearName = useMemo(() => {
    if (academicYears.length === 0) return isLoading ? 'Loading…' : 'Not Configured';
    const match = academicYears.find(y => y.id === selectedYear);
    return match ? match.name : academicYears[0].name;
  }, [academicYears, selectedYear, isLoading]);

  const activeSubjectCount = subjects.filter(s => s.is_active).length;
  const totalOfferings = hubStats?.total_offerings_count ?? 0;
  const assignedOfferings = hubStats?.assigned_offerings_count ?? 0;
  const allocationRatePct = totalOfferings > 0 ? Math.round((assignedOfferings / totalOfferings) * 100) : 0;

  const totalCapacity = hubStats?.total_capacity ?? 0;
  const classEnrollmentsCount = hubStats?.class_enrollments_count ?? 0;
  const capacityPct = totalCapacity > 0 ? Math.min(100, Math.round((classEnrollmentsCount / totalCapacity) * 100)) : null;

  const teacherStudentRatio = useMemo(() => {
    if (!hubStats || hubStats.active_teachers_count <= 0) return '—';
    return `1:${(hubStats.active_students_count / hubStats.active_teachers_count).toFixed(1)}`;
  }, [hubStats]);

  const activeRule = hubStats?.active_assessment_rule ?? null;
  const ruleCaTotal = activeRule
    ? Number(activeRule.assignments_weight || 0) +
      Number(activeRule.project_weight || 0) +
      Number(activeRule.ca_weight || 0)
    : 0;
  const activeScheme = hubStats?.active_grading_scheme ?? null;
  const schemeRange = activeScheme?.top_band && activeScheme?.bottom_band
    ? `${activeScheme.top_band}–${activeScheme.bottom_band}`
    : null;

  const departmentProgress = hubStats?.department_progress ?? [];
  const hasCoverageData = departmentProgress.some(d => d.coverage_pct > 0);
  const avgCoveragePct = hasCoverageData
    ? Math.round(
        departmentProgress
          .filter(d => d.coverage_pct > 0)
          .reduce((sum, d) => sum + d.coverage_pct, 0) /
          Math.max(1, departmentProgress.filter(d => d.coverage_pct > 0).length)
      )
    : 0;

  const allModules: ModuleAction[] = [
    {
      id: 'subjects',
      label: 'Subject Directory',
      desc: 'Define subjects, core/elective tags & credit weightings',
      href: `/${tenant}/admin/academics/subjects`,
      icon: BookMarked,
      category: 'curriculum',
      primary: true,
      badge: `${activeSubjectCount} Active`
    },
    {
      id: 'departments',
      label: 'Departments & Faculties',
      desc: 'Manage academic faculties & department heads',
      href: `/${tenant}/admin/academics/departments`,
      icon: Building2,
      category: 'curriculum',
      badge: hubStats
        ? hubStats.departments_count > 0
          ? `${hubStats.departments_count} ${hubStats.departments_count === 1 ? 'Faculty' : 'Faculties'}`
          : 'Setup'
        : undefined
    },
    {
      id: 'classes',
      label: 'Classes & Grade Levels',
      desc: 'Define grade levels, section capacities & arm cohorts',
      href: `/${tenant}/admin/academics/classes`,
      icon: GraduationCap,
      category: 'curriculum',
      badge: hubStats
        ? hubStats.classes_count > 0
          ? `${hubStats.classes_count} ${hubStats.classes_count === 1 ? 'Grade' : 'Grades'}`
          : 'Setup'
        : undefined
    },
    {
      id: 'streams',
      label: 'Class Streams & Arms',
      desc: 'Configure arm streams (Science, Arts, Commercial, Technical)',
      href: `/${tenant}/admin/academics/streams`,
      icon: Users,
      category: 'curriculum',
      badge: hubStats
        ? hubStats.sections_count > 0
          ? `${hubStats.sections_count} ${hubStats.sections_count === 1 ? 'Arm' : 'Arms'}`
          : hubStats.active_streams_count > 0
            ? `${hubStats.active_streams_count} Streams`
            : 'Setup'
        : undefined
    },
    {
      id: 'subject-groups',
      label: 'Subject Groups',
      desc: 'Group compulsory & optional subject tracks',
      href: `/${tenant}/admin/academics/subject-groups`,
      icon: Layers,
      category: 'curriculum'
    },
    {
      id: 'curriculum-versions',
      label: 'Curriculum & Syllabi Builder',
      desc: 'Multi-version syllabi, competency trees & learning outcomes',
      href: `/${tenant}/admin/academics/curriculum`,
      icon: BookOpen,
      category: 'curriculum',
      primary: true,
      badge: hubStats
        ? hubStats.published_curricula_count > 0
          ? `${hubStats.published_curricula_count} Published`
          : hubStats.total_curricula_count > 0
            ? `${hubStats.total_curricula_count} Draft`
            : 'Setup'
        : undefined
    },
    {
      id: 'curriculum-coverage',
      label: 'Curriculum Coverage & Pacing',
      desc: 'Track syllabus completion percentages, pacing deficits & lesson logs',
      href: `/${tenant}/admin/academics/coverage`,
      icon: BarChart3,
      category: 'curriculum',
      primary: true,
      badge: hasCoverageData ? `${avgCoveragePct}% Avg` : 'Live Pacing'
    },
    {
      id: 'teacher-allocation',
      label: 'Teacher Allocation',
      desc: 'Assign subject teachers to classes & compute workload hours',
      href: `/${tenant}/admin/academics/teacher-allocation`,
      icon: UsersRound,
      category: 'allocation',
      primary: true,
      badge: hubStats
        ? totalOfferings > 0
          ? `${assignedOfferings}/${totalOfferings} Assigned`
          : 'No Offerings'
        : undefined
    },
    {
      id: 'course-allocation',
      label: 'Subject Offerings & Operations',
      desc: 'Annual course contracts & operational per-term execution bridge',
      href: `/${tenant}/admin/academics/offerings`,
      icon: BookOpen,
      category: 'allocation',
      primary: true,
      badge: hubStats && totalOfferings > 0 ? `${totalOfferings} Offerings` : 'Hybrid Model'
    },
    {
      id: 'stream-assignments',
      label: 'Student Stream Assignments',
      desc: 'Assign secondary cohorts to streams & auto-enroll core subjects',
      href: `/${tenant}/admin/academics/stream-assignments`,
      icon: GraduationCap,
      category: 'allocation',
      primary: true,
      badge: 'Auto-Enroll'
    },
    {
      id: 'elective-approvals',
      label: 'Elective Selections & Approvals',
      desc: 'Review secondary elective choices, check credit rules & waitlists',
      href: `/${tenant}/admin/academics/electives`,
      icon: BookMarked,
      category: 'allocation',
      primary: true,
      badge: 'Tier 2'
    },
    {
      id: 'timetable',
      label: 'Master Timetable',
      desc: 'Generate & publish automated weekly class schedules',
      href: `/${tenant}/admin/academics/timetable`,
      icon: Clock,
      category: 'allocation',
      primary: true,
      badge: hubStats
        ? hubStats.published_timetables_count > 0
          ? `${hubStats.published_timetables_count} Published`
          : 'Setup'
        : undefined
    },
    {
      id: 'assessment-rules',
      label: 'Assessment Rules',
      desc: 'Configure CA weightings (Tests, Quizzes, Projects, Exams)',
      href: `/${tenant}/admin/academics/assessment-rules`,
      icon: ClipboardList,
      category: 'grading',
      badge: activeRule ? `${ruleCaTotal}% CA / ${activeRule.final_exam_weight}% Exam` : 'Not Configured'
    },
    {
      id: 'grading',
      label: 'Grading Schema & GPA',
      desc: 'Set percentage grade boundaries & WAEC 9-point scales',
      href: `/${tenant}/admin/academics/grading`,
      icon: BarChart3,
      category: 'grading',
      badge: activeScheme ? activeScheme.name : 'Not Configured'
    },
    {
      id: 'examinations',
      label: 'Examinations Office',
      desc: 'Manage mid-term, mock & terminal exam timetables',
      href: `/${tenant}/admin/academics/examinations`,
      icon: FileCheck,
      category: 'grading'
    },
    {
      id: 'promotion-rules',
      label: 'Promotion Rules',
      desc: 'Define pass thresholds & grade transition criteria',
      href: `/${tenant}/admin/academics/promotion-rules`,
      icon: Award,
      category: 'grading'
    },
    {
      id: 'calendar',
      label: 'Academic Calendar',
      desc: 'Term start/end dates, holidays & deadline events',
      href: `/${tenant}/admin/academics/calendar`,
      icon: CalendarCheck,
      category: 'calendar',
      badge: selectedYearName !== 'Not Configured' && selectedYearName !== 'Loading…' ? selectedYearName : undefined
    },
    {
      id: 'terms',
      label: 'Terms & Semesters',
      desc: 'Configure term boundaries & lock mark entry deadlines',
      href: `/${tenant}/admin/academics/terms`,
      icon: Calendar,
      category: 'calendar'
    },
    {
      id: 'years',
      label: 'Academic Sessions',
      desc: 'Archive prior sessions & rollover to new academic year',
      href: `/${tenant}/admin/academics/years`,
      icon: Sliders,
      category: 'calendar'
    },
    {
      id: 'reports',
      label: 'Academic Broadsheets & Reports',
      desc: 'Generate broadsheets, performance analytics & transcripts',
      href: `/${tenant}/admin/academics/reports`,
      icon: TrendingUp,
      category: 'grading'
    }
  ];

  const filteredModules = allModules.filter(mod => {
    const matchesTab = activeTab === 'all' || mod.category === activeTab;
    const matchesSearch =
      mod.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      mod.desc.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  const categoryTabs: { id: CategoryTab; label: string; count: number }[] = [
    { id: 'all', label: 'All Modules', count: allModules.length },
    { id: 'curriculum', label: 'Curriculum', count: allModules.filter(m => m.category === 'curriculum').length },
    { id: 'allocation', label: 'Allocations', count: allModules.filter(m => m.category === 'allocation').length },
    { id: 'grading', label: 'Grading & Exams', count: allModules.filter(m => m.category === 'grading').length },
    { id: 'calendar', label: 'Calendar', count: allModules.filter(m => m.category === 'calendar').length },
  ];

  const categoryLabels: Record<ModuleAction['category'], string> = {
    curriculum: 'Curriculum',
    allocation: 'Allocation',
    grading: 'Grading',
    calendar: 'Calendar',
  };

  const recentActivities = hubStats?.recent_activities ?? [];

  const deptBarColors = ['bg-blue-500', 'bg-violet-500', 'bg-emerald-500', 'bg-amber-500', 'bg-cyan-500', 'bg-rose-500'];

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1600px] mx-auto animate-fade-in pb-10 w-full min-w-0">
      {/* ── 1. Top Header Banner (Responsive across Mobile, Tablet, Laptop, Desktop) ── */}
      <header className="rounded-2xl border border-[hsl(var(--border))] bg-gradient-to-br from-[hsl(var(--bg-secondary))] via-[hsl(var(--bg-secondary))] to-[hsl(var(--accent)/0.06)] p-4 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-5">
          <div className="space-y-1.5 min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-[hsl(var(--accent))] tracking-wide uppercase">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Academic Control Hub</span>
              <span className="hidden sm:inline text-[hsl(var(--text-tertiary))]" aria-hidden="true">•</span>
              <span className="hidden sm:inline text-[11px] font-semibold normal-case tracking-normal text-[hsl(var(--text-secondary))]">
                Sierra Leone 6-3-3-4 Standard
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black tracking-tight text-[hsl(var(--text-primary))] leading-tight">
              Academic Administration
            </h1>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] leading-relaxed">
              Manage curriculum structures, teacher allocations, WAEC assessment schemas, and weekly timetables across all grade cohorts.
            </p>
          </div>

          {/* Context Selectors & Primary Action (single horizontal row on mobile, tablet, and desktop) */}
          <div className="flex flex-row items-center gap-1.5 sm:gap-2.5 w-full xl:w-auto shrink-0 min-w-0">
            <label className="flex-1 min-w-0 flex items-center justify-between gap-1 sm:gap-2 min-h-[44px] sm:min-h-[40px] px-2 sm:px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs">
              <span className="hidden sm:inline font-semibold text-[hsl(var(--text-tertiary))] whitespace-nowrap shrink-0">Session</span>
              <select
                value={selectedYear}
                onChange={e => handleYearChange(e.target.value)}
                aria-label="Academic Session"
                className="bg-transparent font-bold text-[hsl(var(--text-primary))] focus:outline-none cursor-pointer text-left sm:text-right w-full sm:w-auto min-w-0 sm:max-w-[180px] truncate text-xs"
              >
                {academicYears.length > 0 ? (
                  academicYears.map(y => (
                    <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Active)' : ''}</option>
                  ))
                ) : (
                  <option value="">{isLoading ? 'Loading…' : 'No years'}</option>
                )}
              </select>
            </label>

            <label className="flex-1 min-w-0 flex items-center justify-between gap-1 sm:gap-2 min-h-[44px] sm:min-h-[40px] px-2 sm:px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs">
              <span className="hidden sm:inline font-semibold text-[hsl(var(--text-tertiary))] whitespace-nowrap shrink-0">Term</span>
              <select
                value={selectedTerm}
                onChange={e => setSelectedTerm(e.target.value)}
                aria-label="Academic Term"
                className="bg-transparent font-bold text-[hsl(var(--text-primary))] focus:outline-none cursor-pointer text-left sm:text-right w-full sm:w-auto min-w-0 truncate text-xs"
              >
                <option value="Term 1">First Term</option>
                <option value="Term 2">Second Term</option>
                <option value="Term 3">Third Term</option>
              </select>
            </label>

            <Link
              href={`/${tenant}/admin/academics/subjects`}
              aria-label="Add Subject"
              className="flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 sm:px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white font-bold text-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--accent))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--bg-secondary))]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>
                Add<span className="hidden sm:inline"> Subject</span>
              </span>
            </Link>
          </div>
        </div>
      </header>

      {/* ── 2. Live Subject Analytics Summary (2-col mobile & tablet, 4-col desktop) ── */}
      <SubjectAnalyticsSummary
        subjects={subjects}
        activeEnrollmentsCount={hubStats?.subject_enrollments_count ?? 0}
        unassignedOfferingsCount={hubStats ? hubStats.unassigned_offerings_count : unassignedCount}
      />

      {/* ── 3. Academic Modules Directory (Primary Hub, immediately scannable on all screens) ── */}
      <section aria-labelledby="modules-heading" className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 pb-4 border-b border-[hsl(var(--border))]">
          <div className="space-y-0.5 min-w-0">
            <h2 id="modules-heading" className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
              <span>Academic Modules</span>
              <span className="text-xs font-bold text-[hsl(var(--text-tertiary))] tabular-nums">
                ({filteredModules.length})
              </span>
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              {selectedYearName} • {selectedTerm} — Jump straight into any academic workflow
            </p>
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-80 shrink-0">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))] pointer-events-none" />
            <input
              type="search"
              placeholder="Search modules (e.g. timetable, grading)..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              aria-label="Search academic modules"
              className="w-full min-h-[44px] sm:min-h-[40px] pl-10 pr-9 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs: Scrollable row on mobile, clean wrap on md+ */}
        <div
          role="tablist"
          aria-label="Filter academic modules by category"
          className="flex items-center gap-2 overflow-x-auto md:flex-wrap pb-1 md:pb-0 -mx-1 px-1 no-scrollbar"
        >
          {categoryTabs.map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--accent))] ${
                  isActive
                    ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                    : 'bg-[hsl(var(--bg-tertiary)/0.6)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent)/0.4)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Responsive Module Cards Grid (1-col mobile, 2-col tablet/laptop, 3-col desktop, 4-col wide) */}
        {filteredModules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.3)] py-12 px-4 text-center space-y-2.5">
            <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No matching academic modules</p>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Try a different keyword or clear the active category filter.
            </p>
            <button
              type="button"
              onClick={() => { setSearchQuery(''); setActiveTab('all'); }}
              className="mt-1 inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:bg-[hsl(var(--accent-hover))] transition-colors"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-3.5">
            {filteredModules.map(mod => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.id}
                  href={mod.href}
                  className={`group flex flex-col justify-between gap-3 p-4 rounded-xl border transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--accent))] ${
                    mod.primary
                      ? 'bg-[hsl(var(--accent)/0.04)] border-[hsl(var(--accent)/0.28)] hover:border-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.08)]'
                      : 'bg-[hsl(var(--bg-tertiary)/0.35)] border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] hover:bg-[hsl(var(--bg-tertiary)/0.7)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        mod.primary
                          ? 'bg-[hsl(var(--accent))] text-white'
                          : 'bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {mod.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] whitespace-nowrap tabular-nums max-w-[140px] truncate">
                          {mod.badge}
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--accent))] group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] group-hover:text-[hsl(var(--accent))] transition-colors leading-snug">
                        {mod.label}
                      </h3>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed line-clamp-2">
                      {mod.desc}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[hsl(var(--border)/0.5)] flex items-center justify-between text-[11px] font-semibold text-[hsl(var(--text-tertiary))]">
                    <span>{categoryLabels[mod.category]}</span>
                    <span className="text-[hsl(var(--accent))] opacity-80 group-hover:opacity-100">Open →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 4. Operational Snapshot KPIs (2-col mobile & tablet, 4-col desktop) ── */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          {
            label: 'Active Session',
            value: selectedYearName,
            sub: `${selectedTerm} intake`,
            status: academicYears.length > 0 ? 'Active Term' : 'Setup Needed',
            icon: Calendar,
            iconClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
            statusClass: 'text-blue-700 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
          },
          {
            label: 'Departments & Subjects',
            value: `${hubStats?.subjects_count ?? activeSubjectCount} Subjects`,
            sub: `${hubStats?.departments_count ?? 0} Active Faculties`,
            status: (hubStats?.departments_count ?? 0) > 0 ? 'Configured' : 'Needs Setup',
            icon: BookMarked,
            iconClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-400',
            statusClass: 'text-violet-700 dark:text-violet-400 bg-violet-500/10 border-violet-500/20'
          },
          {
            label: 'Classes & Streams',
            value: `${hubStats?.classes_count ?? 0} Grades`,
            sub: `${hubStats?.sections_count ?? 0} Active Section Arms`,
            status: capacityPct !== null ? `${capacityPct}% Capacity` : 'No Capacity Set',
            icon: GraduationCap,
            iconClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
            statusClass: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
          },
          {
            label: 'Offering Allocation Rate',
            value: `${allocationRatePct}%`,
            sub: `${assignedOfferings} of ${totalOfferings} Allocated`,
            status:
              totalOfferings === 0
                ? 'No Offerings'
                : allocationRatePct === 100
                  ? 'Fully Staffed'
                  : `${totalOfferings - assignedOfferings} Unassigned`,
            icon: Award,
            iconClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
            statusClass: 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
          }
        ].map(kpi => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 sm:p-5 flex flex-col justify-between gap-2 sm:gap-3 min-w-0"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] leading-tight">
                  {kpi.label}
                </span>
                <div className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl shrink-0 ${kpi.iconClass}`}>
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
              </div>
              <div className="space-y-2 min-w-0">
                <p className="text-base sm:text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums truncate" title={kpi.value}>
                  {kpi.value}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  <span className="text-[11px] sm:text-xs text-[hsl(var(--text-secondary))] truncate">{kpi.sub}</span>
                  <span className={`font-bold text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 tabular-nums ${kpi.statusClass}`}>
                    {kpi.status}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── 5. Analytics, Policy & Audit Log (Balanced across Tablet, Laptop, Desktop) ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {/* Department Coverage & Staffing Ratio Card */}
        <section className="xl:col-span-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 flex flex-col gap-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-4 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                  Department Coverage &amp; Staffing Balance
                </h3>
              </div>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                Live syllabus completion and active subject distribution across faculties
              </p>
            </div>
            <span className="text-xs font-bold text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)] px-3 py-1 rounded-lg self-start sm:self-auto whitespace-nowrap shrink-0 tabular-nums">
              Ratio: {teacherStudentRatio}
            </span>
          </div>

          {/* Live Staffing & Coverage Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Active Students</p>
              <p className="text-lg font-black text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {hubStats ? hubStats.active_students_count.toLocaleString() : '—'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Active Teachers</p>
              <p className="text-lg font-black text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {hubStats ? hubStats.active_teachers_count.toLocaleString() : '—'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Published Syllabi</p>
              <p className="text-lg font-black text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {hubStats ? `${hubStats.published_curricula_count}/${hubStats.total_curricula_count}` : '—'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Avg Coverage</p>
              <p className="text-lg font-black text-[hsl(var(--accent))] tabular-nums mt-0.5">
                {hasCoverageData ? `${avgCoveragePct}%` : '—'}
              </p>
            </div>
          </div>

          {/* Real Department Progress Bars */}
          {departmentProgress.length === 0 ? (
            <div className="flex-1 rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.25)] p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-2">
              <Building2 className="w-6 h-6 text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No departments configured yet</p>
              <p className="text-xs text-[hsl(var(--text-secondary))] max-w-sm">
                Create faculties and link subjects to start tracking syllabus completion and department pacing here.
              </p>
              <Link
                href={`/${tenant}/admin/academics/departments`}
                className="mt-1 inline-flex items-center justify-center min-h-[38px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors"
              >
                Set up Departments
              </Link>
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Faculties Breakdown
                </span>
                <Link
                  href={`/${tenant}/admin/academics/coverage`}
                  className="text-[hsl(var(--accent))] font-bold hover:underline"
                >
                  Open Pacing Log →
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {departmentProgress.map((dept, index) => {
                  const barColor = deptBarColors[index % deptBarColors.length];
                  const statusLabel =
                    dept.coverage_pct >= 80
                      ? 'Ahead of schedule'
                      : dept.coverage_pct >= 40
                        ? 'In progress'
                        : dept.coverage_pct > 0
                          ? 'Needs pacing focus'
                          : 'No coverage logged yet';
                  return (
                    <div
                      key={dept.id}
                      className="p-3.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)] space-y-2 min-w-0"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-xs font-bold text-[hsl(var(--text-primary))] truncate" title={dept.name}>
                          {dept.name}
                        </span>
                        <span className="text-xs font-black text-[hsl(var(--text-primary))] tabular-nums shrink-0">
                          {dept.coverage_pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[hsl(var(--bg-secondary))] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(0, dept.coverage_pct))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))] font-medium">
                        <span className="truncate">{statusLabel}</span>
                        <span className="tabular-nums shrink-0">
                          {dept.subject_count} {dept.subject_count === 1 ? 'subj' : 'subjs'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Recent Activity Stream Card */}
        <section className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 flex flex-col gap-4 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
            <h3 className="text-sm font-black uppercase tracking-wider text-[hsl(var(--text-primary))] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
              <span>Recent Audit Log</span>
            </h3>
          </div>
          {recentActivities.length === 0 ? (
            <div className="flex-1 rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.25)] p-6 flex flex-col items-center justify-center text-center gap-1.5">
              <p className="text-xs font-bold text-[hsl(var(--text-primary))]">No recent activity recorded</p>
              <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                Updates to classes, assessment rules, grading scales, and timetables will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {recentActivities.map(act => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.5)] min-w-0"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-[hsl(var(--text-primary))] text-xs leading-snug break-words">
                      {formatAuditTitle(act.action, act.entity)}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                      {act.actor_name}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[hsl(var(--text-tertiary))] whitespace-nowrap shrink-0 tabular-nums">
                    {formatRelativeTime(act.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── 6. Policy & Readiness Summary Cards ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <section className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[hsl(var(--accent))] uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Continuous Assessment Policy</span>
            </div>
            <Link
              href={`/${tenant}/admin/academics/assessment-rules`}
              className="text-xs font-bold text-[hsl(var(--accent))] hover:underline whitespace-nowrap"
            >
              Manage →
            </Link>
          </div>
          {activeRule ? (
            <>
              <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">{activeRule.name}</h4>
              <div className="space-y-2 text-xs text-[hsl(var(--text-secondary))]">
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)]">
                  <span className="min-w-0">Continuous Assessment (CA Total)</span>
                  <span className="font-black text-[hsl(var(--text-primary))] tabular-nums shrink-0">{ruleCaTotal}%</span>
                </div>
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)]">
                  <span className="min-w-0">Terminal Examination</span>
                  <span className="font-black text-[hsl(var(--text-primary))] tabular-nums shrink-0">{activeRule.final_exam_weight}%</span>
                </div>
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)]">
                  <span className="min-w-0">Minimum Pass Mark</span>
                  <span className="font-black text-[hsl(var(--text-primary))] tabular-nums shrink-0">{activeRule.pass_mark}%</span>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.25)] p-4 space-y-2">
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No active assessment rule</p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Configure your CA vs. terminal exam weighting (e.g., MBSSE 40% CA / 60% Exam) to drive report cards and promotion checks.
              </p>
              <Link
                href={`/${tenant}/admin/academics/assessment-rules`}
                className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors"
              >
                Configure Assessment Rule
              </Link>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 space-y-3 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>System Readiness Check</span>
          </div>
          <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Academic Configuration Health</h4>
          <div className="space-y-2 text-xs">
            <Link
              href={`/${tenant}/admin/academics/teacher-allocation`}
              className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                totalOfferings > 0 && allocationRatePct === 100
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-300 hover:border-amber-500/40'
              }`}
            >
              <span>Subject Offerings Assigned to Teachers</span>
              <span className="font-black tabular-nums whitespace-nowrap shrink-0">
                {totalOfferings === 0 ? 'None Created' : `${allocationRatePct}%`}
              </span>
            </Link>
            <Link
              href={`/${tenant}/admin/academics/timetable`}
              className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                (hubStats?.published_timetables_count ?? 0) > 0
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                  : 'bg-[hsl(var(--bg-tertiary)/0.5)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent)/0.4)]'
              }`}
            >
              <span>Published Class Timetables</span>
              <span className="font-black tabular-nums whitespace-nowrap shrink-0">
                {(hubStats?.published_timetables_count ?? 0) > 0
                  ? `${hubStats?.published_timetables_count} Active`
                  : 'Not Published'}
              </span>
            </Link>
            <Link
              href={`/${tenant}/admin/academics/grading`}
              className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                activeScheme
                  ? 'bg-blue-500/10 border-blue-500/20 text-blue-800 dark:text-blue-300'
                  : 'bg-[hsl(var(--bg-tertiary)/0.5)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent)/0.4)]'
              }`}
            >
              <span>Grading Scale Configured</span>
              <span className="font-black whitespace-nowrap shrink-0 truncate max-w-[200px]">
                {activeScheme
                  ? `${activeScheme.name}${schemeRange ? ` (${schemeRange})` : ''}`
                  : 'Not Configured'}
              </span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
