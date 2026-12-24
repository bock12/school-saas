'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen,
  Video,
  FileText,
  TrendingUp,
  Users,
  Play,
  Plus,
  Search,
  RefreshCw,
  ExternalLink,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Link2,
  FolderOpen,
  ArrowRight,
  Layers,
} from 'lucide-react';
import {
  getLmsWorkspace,
  getLmsCourseDetails,
  createLmsResource,
  deleteLmsResource,
  type LmsWorkspaceData,
  type LmsCourseItem,
  type LmsCourseDetails,
  type LmsMaterialItem,
  type LmsResourceType,
} from '@/lib/actions/lms';
import { logTopicProgress } from '@/app/actions/curriculum';

const RESOURCE_TYPE_LABELS: Record<LmsResourceType, string> = {
  document: 'Document',
  pdf: 'PDF',
  video: 'Video Lesson',
  textbook: 'Textbook',
  teacher_guide: 'Teacher Guide',
  syllabus: 'Syllabus',
  handout: 'Handout',
  learning_material: 'Learning Material',
  url: 'External Link',
  other: 'Other',
};

function getMaterialIcon(type: LmsResourceType) {
  if (type === 'video') return Video;
  if (type === 'url') return Link2;
  if (type === 'textbook' || type === 'syllabus' || type === 'teacher_guide') return BookOpen;
  return FileText;
}

function isSafeExternalUrl(url: string | null): url is string {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function LMSPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [workspace, setWorkspace] = useState<LmsWorkspaceData | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [courseSearch, setCourseSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [materialTypeFilter, setMaterialTypeFilter] = useState<'all' | LmsResourceType>('all');
  const [showAllMaterials, setShowAllMaterials] = useState(false);

  // Course workspace / analytics modal state
  const [activeModalMode, setActiveModalMode] = useState<'open' | 'analytics' | null>(null);
  const [courseDetails, setCourseDetails] = useState<LmsCourseDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [topicUpdatingId, setTopicUpdatingId] = useState<string | null>(null);

  // Add material modal state
  const [addMaterialOpen, setAddMaterialOpen] = useState(false);
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<LmsResourceType>('document');
  const [matSubjectId, setMatSubjectId] = useState('');
  const [matVersionId, setMatVersionId] = useState('');
  const [matUrl, setMatUrl] = useState('');
  const [matAuthor, setMatAuthor] = useState('');
  const [matDescription, setMatDescription] = useState('');
  const [matPrimary, setMatPrimary] = useState(false);
  const [savingMaterial, setSavingMaterial] = useState(false);
  const [materialFormError, setMaterialFormError] = useState('');

  // Delete material confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<LmsMaterialItem | null>(null);
  const [deletingMaterial, setDeletingMaterial] = useState(false);

  const loadWorkspace = useCallback(
    async (yearId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError('');
      const res = await getLmsWorkspace(tenant, yearId || undefined);
      if (res.success) {
        setWorkspace(res.data);
        if (!yearId && res.data.selectedAcademicYearId) {
          setSelectedYearId(res.data.selectedAcademicYearId);
        }
      } else {
        setError(res.error || 'Failed to load learning management workspace.');
      }
      setLoading(false);
    },
    [tenant],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace(selectedYearId || undefined);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace, selectedYearId]);

  const courses = useMemo(() => workspace?.courses ?? [], [workspace]);
  const materials = useMemo(() => workspace?.materials ?? [], [workspace]);
  const subjects = useMemo(() => workspace?.subjects ?? [], [workspace]);
  const canManageMaterials = workspace?.permissions.canManageMaterials ?? false;
  const canManageCourses = workspace?.permissions.canManageCourses ?? false;

  const classOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const c of courses) {
      if (c.className) unique.add(c.className);
    }
    return Array.from(unique);
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (classFilter !== 'all' && c.className !== classFilter) return false;
      if (!q) return true;
      return (
        c.subjectName.toLowerCase().includes(q) ||
        (c.subjectCode && c.subjectCode.toLowerCase().includes(q)) ||
        c.className.toLowerCase().includes(q) ||
        c.teacherName.toLowerCase().includes(q)
      );
    });
  }, [courses, courseSearch, classFilter]);

  const filteredMaterials = useMemo(() => {
    const base =
      materialTypeFilter === 'all'
        ? materials
        : materials.filter((m) => m.resourceType === materialTypeFilter);
    return showAllMaterials ? base : base.slice(0, 8);
  }, [materials, materialTypeFilter, showAllMaterials]);

  const totalFilteredMaterials = useMemo(() => {
    return materialTypeFilter === 'all'
      ? materials.length
      : materials.filter((m) => m.resourceType === materialTypeFilter).length;
  }, [materials, materialTypeFilter]);

  const kpis = useMemo(() => {
    const totalStudents = courses.reduce((sum, c) => sum + c.enrolledCount, 0);
    const totalMaterials = materials.length;
    const avgCompletion =
      courses.length > 0
        ? Math.round(courses.reduce((sum, c) => sum + c.completionPct, 0) / courses.length)
        : 0;
    return {
      activeCourses: courses.length,
      totalStudents,
      totalMaterials,
      avgCompletion,
    };
  }, [courses, materials]);

  const openCourseModal = async (course: LmsCourseItem, mode: 'open' | 'analytics') => {
    setActiveModalMode(mode);
    setDetailsLoading(true);
    setCourseDetails(null);
    const res = await getLmsCourseDetails(tenant, course.offeringId);
    setDetailsLoading(false);
    if (res.success && res.data) {
      setCourseDetails(res.data);
    } else {
      setActiveModalMode(null);
      setFeedback({
        type: 'error',
        message: res.error || 'Could not load course details.',
      });
    }
  };

  const handleTopicStatusChange = async (topicId: string, nextStatus: string) => {
    if (!courseDetails) return;
    setTopicUpdatingId(topicId);
    const res = await logTopicProgress(
      tenant,
      courseDetails.course.offeringId,
      topicId,
      nextStatus,
    );
    if (res.success) {
      const refreshed = await getLmsCourseDetails(tenant, courseDetails.course.offeringId);
      if (refreshed.success && refreshed.data) {
        setCourseDetails(refreshed.data);
      }
      await loadWorkspace(selectedYearId || undefined);
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Failed to update topic progress.',
      });
    }
    setTopicUpdatingId(null);
  };

  const openAddMaterialModal = (presetCourse?: LmsCourseItem) => {
    setMatTitle('');
    setMatType('document');
    setMatSubjectId(presetCourse?.subjectId || subjects[0]?.id || '');
    setMatVersionId(presetCourse?.curriculumVersionId || '');
    setMatUrl('');
    setMatAuthor('');
    setMatDescription('');
    setMatPrimary(false);
    setMaterialFormError('');
    setAddMaterialOpen(true);
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matTitle.trim()) {
      setMaterialFormError('Material title is required.');
      return;
    }

    setSavingMaterial(true);
    setMaterialFormError('');
    const res = await createLmsResource(tenant, {
      title: matTitle.trim(),
      resourceType: matType,
      subjectId: matSubjectId || null,
      curriculumVersionId: matVersionId || null,
      url: matUrl.trim() || null,
      author: matAuthor.trim() || null,
      description: matDescription.trim() || null,
      isPrimary: matPrimary,
    });
    setSavingMaterial(false);

    if (res.success) {
      setAddMaterialOpen(false);
      setFeedback({
        type: 'success',
        message: `Learning material "${matTitle.trim()}" published.`,
      });
      if (courseDetails && activeModalMode === 'open') {
        const refreshed = await getLmsCourseDetails(tenant, courseDetails.course.offeringId);
        if (refreshed.success && refreshed.data) setCourseDetails(refreshed.data);
      }
      await loadWorkspace(selectedYearId || undefined);
    } else {
      setMaterialFormError(res.error || 'Failed to publish material.');
    }
  };

  const handleDeleteMaterial = async () => {
    if (!deleteTarget) return;
    setDeletingMaterial(true);
    const res = await deleteLmsResource(tenant, deleteTarget.id);
    setDeletingMaterial(false);

    if (res.success) {
      const removedTitle = deleteTarget.title;
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        message: `"${removedTitle}" removed from learning materials.`,
      });
      if (courseDetails && activeModalMode === 'open') {
        const refreshed = await getLmsCourseDetails(tenant, courseDetails.course.offeringId);
        if (refreshed.success && refreshed.data) setCourseDetails(refreshed.data);
      }
      await loadWorkspace(selectedYearId || undefined);
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Failed to remove learning material.',
      });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-12">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Learning Management System
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Active subject courses, syllabus progress, instructional materials, and cohort analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {workspace?.academicYears && workspace.academicYears.length > 0 && (
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              aria-label="Academic Year"
              className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {workspace.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.is_current ? '(Current)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void loadWorkspace(selectedYearId || undefined)}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {canManageCourses && (
            <Link
              href={`/${tenant}/admin/academics/offerings`}
              className="h-10 px-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              Manage Offerings
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}

          {canManageMaterials && (
            <button
              type="button"
              onClick={() => openAddMaterialModal()}
              className="h-10 px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Material
            </button>
          )}
        </div>
      </div>

      {/* Feedback & Errors */}
      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs font-medium text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              : 'bg-red-500/10 border-red-500/20 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="p-1 rounded hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Active Courses</p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
              {kpis.activeCourses}
            </p>
          </div>
          <BookOpen className="w-5 h-5 text-[hsl(var(--text-tertiary))] shrink-0" />
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Course Enrollments</p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
              {kpis.totalStudents}
            </p>
          </div>
          <Users className="w-5 h-5 text-[hsl(var(--text-tertiary))] shrink-0" />
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Published Materials</p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
              {kpis.totalMaterials}
            </p>
          </div>
          <FolderOpen className="w-5 h-5 text-[hsl(var(--text-tertiary))] shrink-0" />
        </div>

        <div className="glass-card p-4 border border-[hsl(var(--border))] flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Avg. Syllabus Progress</p>
            <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
              {kpis.avgCompletion}%
            </p>
          </div>
          <TrendingUp className="w-5 h-5 text-[hsl(var(--text-tertiary))] shrink-0" />
        </div>
      </div>

      {/* Course Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={courseSearch}
              onChange={(e) => setCourseSearch(e.target.value)}
              placeholder="Search course, code, or teacher..."
              className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          {classOptions.length > 0 && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter by class"
              className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              <option value="all">All Classes</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          )}
        </div>

        <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
          Showing {filteredCourses.length} of {courses.length} courses
        </p>
      </div>

      {/* Active Courses Grid */}
      {loading && courses.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="glass-card p-5 border border-[hsl(var(--border))] h-52 animate-pulse space-y-4"
            >
              <div className="h-4 w-40 bg-[hsl(var(--bg-tertiary))] rounded" />
              <div className="h-3 w-28 bg-[hsl(var(--bg-tertiary))] rounded" />
              <div className="h-10 w-full bg-[hsl(var(--bg-tertiary))] rounded mt-4" />
            </div>
          ))}
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="glass-card p-10 border border-[hsl(var(--border))] text-center space-y-3">
          <Layers className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            {courses.length === 0 ? 'No active courses for this academic year' : 'No matching courses'}
          </h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {courses.length === 0
              ? 'Subject offerings configured in Course Offerings appear here automatically with linked curricula and materials.'
              : 'Adjust your search term or class filter to see other active courses.'}
          </p>
          {courses.length === 0 && canManageCourses && (
            <Link
              href={`/${tenant}/admin/academics/offerings`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Configure Course Offerings
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCourses.map((course) => (
            <div
              key={course.offeringId}
              className="glass-card p-5 border border-[hsl(var(--border))] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] truncate">
                      {course.subjectName}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--text-tertiary))] mt-0.5 flex-wrap">
                      <span>
                        {course.className}
                        {course.sectionName ? ` · ${course.sectionName}` : ''}
                      </span>
                      {course.subjectCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{course.subjectCode}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-[hsl(var(--text-secondary))] font-medium whitespace-nowrap shrink-0 tabular-nums">
                    {course.periodsPerWeek}p/wk
                  </span>
                </div>

                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Instructor: <span className="font-medium text-[hsl(var(--text-primary))]">{course.teacherName}</span>
                </p>

                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] p-2.5">
                    <p className="text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums">
                      {course.enrolledCount}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Students</p>
                  </div>
                  <div className="rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] p-2.5">
                    <p className="text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums">
                      {course.totalTopics}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Topics</p>
                  </div>
                  <div className="rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] p-2.5">
                    <p className="text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums">
                      {course.resourceCount}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Materials</p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 text-xs">
                    <span className="text-[hsl(var(--text-tertiary))]">
                      {course.curriculumLabel ? `Syllabus (${course.curriculumLabel})` : 'Syllabus Coverage'}
                    </span>
                    <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                      {course.completionPct}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[hsl(var(--accent))] rounded-full transition-all"
                      style={{ width: `${course.completionPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => void openCourseModal(course, 'open')}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => void openCourseModal(course, 'analytics')}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  Analytics
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Learning Materials Section */}
      <div className="glass-card border border-[hsl(var(--border))] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-[hsl(var(--border))]">
          <div>
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Learning Materials &amp; Resources
            </h2>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
              {totalFilteredMaterials} resource{totalFilteredMaterials === 1 ? '' : 's'} linked across school subjects
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={materialTypeFilter}
              onChange={(e) => setMaterialTypeFilter(e.target.value as 'all' | LmsResourceType)}
              aria-label="Filter materials by type"
              className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              <option value="all">All Types</option>
              {Object.entries(RESOURCE_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            {totalFilteredMaterials > 8 && (
              <button
                type="button"
                onClick={() => setShowAllMaterials((prev) => !prev)}
                className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline whitespace-nowrap"
              >
                {showAllMaterials ? 'Show recent' : `View all (${totalFilteredMaterials})`}
              </button>
            )}
          </div>
        </div>

        {filteredMaterials.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FolderOpen className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No learning materials published yet
            </p>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Add textbooks, lecture handouts, videos, or reference links for teachers and cohorts.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[hsl(var(--border)/0.6)]">
            {filteredMaterials.map((material) => {
              const Icon = getMaterialIcon(material.resourceType);
              return (
                <div
                  key={material.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-lg bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0 text-[hsl(var(--text-secondary))]">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                          {material.title}
                        </p>
                        {material.isPrimary && (
                          <span className="text-[11px] font-semibold text-[hsl(var(--accent))] shrink-0">
                            Core
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--text-tertiary))] flex-wrap mt-0.5">
                        <span>{material.subjectName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{RESOURCE_TYPE_LABELS[material.resourceType]}</span>
                        {material.topicTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[220px]">{material.topicTitle}</span>
                          </>
                        )}
                        {material.author && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{material.author}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden md:inline text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                      {formatShortDate(material.createdAt)}
                    </span>

                    {isSafeExternalUrl(material.url) && (
                      <a
                        href={material.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
                      >
                        Open Link
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    {canManageMaterials && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(material)}
                        title={`Delete ${material.title}`}
                        aria-label={`Delete ${material.title}`}
                        className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Course Workspace / Analytics Modal */}
      {activeModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="course-modal-title"
        >
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
              <div className="min-w-0">
                <h2 id="course-modal-title" className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                  {courseDetails
                    ? `${courseDetails.course.subjectName} — ${
                        activeModalMode === 'analytics' ? 'Course Analytics' : 'Course Workspace'
                      }`
                    : 'Loading Course...'}
                </h2>
                {courseDetails && (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                    {courseDetails.course.className}
                    {courseDetails.course.sectionName ? ` · ${courseDetails.course.sectionName}` : ''} · Instructor:{' '}
                    {courseDetails.course.teacherName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveModalMode(null);
                  setCourseDetails(null);
                }}
                aria-label="Close course modal"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailsLoading || !courseDetails ? (
                <div className="py-12 text-center text-xs text-[hsl(var(--text-secondary))]">
                  Loading live syllabus topics and resources...
                </div>
              ) : activeModalMode === 'analytics' ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-[hsl(var(--border))] p-4">
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Enrolled Students</p>
                      <p className="text-xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
                        {courseDetails.course.enrolledCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[hsl(var(--border))] p-4">
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Completion Rate</p>
                      <p className="text-xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
                        {courseDetails.course.completionPct}%
                      </p>
                    </div>
                    <div className="rounded-xl border border-[hsl(var(--border))] p-4">
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Completed Topics</p>
                      <p className="text-xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
                        {courseDetails.course.completedTopics} / {courseDetails.course.totalTopics}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[hsl(var(--border))] p-4">
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Course Materials</p>
                      <p className="text-xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
                        {courseDetails.materials.length}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[hsl(var(--border))] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                      Topic Delivery Breakdown
                    </h3>
                    {[
                      {
                        label: 'Completed',
                        count: courseDetails.course.completedTopics,
                        color: 'bg-emerald-500',
                      },
                      {
                        label: 'In Progress',
                        count: courseDetails.course.startedTopics,
                        color: 'bg-blue-500',
                      },
                      {
                        label: 'Deferred',
                        count: courseDetails.course.deferredTopics,
                        color: 'bg-amber-500',
                      },
                      {
                        label: 'Planned / Remaining',
                        count: Math.max(
                          0,
                          courseDetails.course.totalTopics -
                            courseDetails.course.completedTopics -
                            courseDetails.course.startedTopics -
                            courseDetails.course.deferredTopics,
                        ),
                        color: 'bg-slate-500',
                      },
                    ].map((row) => {
                      const pct =
                        courseDetails.course.totalTopics > 0
                          ? Math.round((row.count / courseDetails.course.totalTopics) * 100)
                          : 0;
                      return (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[hsl(var(--text-secondary))]">{row.label}</span>
                            <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                              {row.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                            <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  {/* Syllabus Modules */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        Syllabus Topics ({courseDetails.topics.length})
                      </h3>
                      <Link
                        href={`/${tenant}/admin/academics/coverage`}
                        className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                      >
                        Full Coverage Tracker
                      </Link>
                    </div>

                    {courseDetails.topics.length === 0 ? (
                      <div className="p-6 rounded-xl border border-[hsl(var(--border))] text-center text-xs text-[hsl(var(--text-secondary))]">
                        No syllabus topics linked to this course offering yet. Link a published curriculum in Course Offerings or Curriculum Builder.
                      </div>
                    ) : (
                      <div className="divide-y divide-[hsl(var(--border)/0.6)] rounded-xl border border-[hsl(var(--border))] overflow-hidden">
                        {courseDetails.topics.map((topic, idx) => (
                          <div
                            key={topic.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-[hsl(var(--bg-primary)/0.3)]"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                                {String(idx + 1).padStart(2, '0')}. {topic.title}
                              </p>
                              <div className="flex items-center gap-1.5 text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                                <span>{topic.term ? `Term ${topic.term}` : 'Unscheduled'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{topic.estimatedPeriods} period{topic.estimatedPeriods === 1 ? '' : 's'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{topic.outcomeCount} outcome{topic.outcomeCount === 1 ? '' : 's'}</span>
                              </div>
                            </div>

                            {canManageMaterials ? (
                              <select
                                value={topic.status}
                                disabled={topicUpdatingId === topic.id}
                                onChange={(e) => void handleTopicStatusChange(topic.id, e.target.value)}
                                aria-label={`Status for ${topic.title}`}
                                className="h-8 px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                              >
                                <option value="planned">Planned</option>
                                <option value="started">In Progress</option>
                                <option value="completed">Completed</option>
                                <option value="deferred">Deferred</option>
                                <option value="skipped">Skipped</option>
                                <option value="revised">Revised</option>
                              </select>
                            ) : (
                              <span className="text-xs font-medium text-[hsl(var(--text-secondary))] capitalize">
                                {topic.status}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Course Materials */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        Course Materials ({courseDetails.materials.length})
                      </h3>
                      {canManageMaterials && (
                        <button
                          type="button"
                          onClick={() => openAddMaterialModal(courseDetails.course)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add to Course
                        </button>
                      )}
                    </div>

                    {courseDetails.materials.length === 0 ? (
                      <div className="p-6 rounded-xl border border-[hsl(var(--border))] text-center text-xs text-[hsl(var(--text-secondary))]">
                        No instructional materials attached to {courseDetails.course.subjectName} yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[hsl(var(--border)/0.6)] rounded-xl border border-[hsl(var(--border))]">
                        {courseDetails.materials.map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                                {m.title}
                              </p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                {RESOURCE_TYPE_LABELS[m.resourceType]}
                                {m.author ? ` · ${m.author}` : ''}
                              </p>
                            </div>
                            {isSafeExternalUrl(m.url) && (
                              <a
                                href={m.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--accent))] hover:underline shrink-0"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[hsl(var(--border))] flex items-center justify-between bg-[hsl(var(--bg-primary)/0.4)]">
              <div className="flex items-center gap-2">
                {courseDetails && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveModalMode((prev) => (prev === 'open' ? 'analytics' : 'open'))
                    }
                    className="px-3.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                  >
                    {activeModalMode === 'open' ? 'View Analytics' : 'View Syllabus & Materials'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveModalMode(null);
                  setCourseDetails(null);
                }}
                className="px-3.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Material Modal */}
      {addMaterialOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-material-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="add-material-title" className="text-lg font-bold text-[hsl(var(--text-primary))]">
                Add Learning Material
              </h2>
              <button
                type="button"
                onClick={() => setAddMaterialOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {materialFormError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                {materialFormError}
              </div>
            )}

            <form onSubmit={handleCreateMaterial} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  placeholder="e.g., Quadratic Equations Problem Set"
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Resource Type
                  </label>
                  <select
                    value={matType}
                    onChange={(e) => setMatType(e.target.value as LmsResourceType)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    {Object.entries(RESOURCE_TYPE_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Subject
                  </label>
                  <select
                    value={matSubjectId}
                    onChange={(e) => {
                      setMatSubjectId(e.target.value);
                      setMatVersionId('');
                    }}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    <option value="">General / Cross-Subject</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} {sub.code ? `(${sub.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Resource URL (Optional, https://)
                </label>
                <input
                  type="url"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Author / Publisher (Optional)
                </label>
                <input
                  type="text"
                  value={matAuthor}
                  onChange={(e) => setMatAuthor(e.target.value)}
                  placeholder="e.g., Department of Mathematics"
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Description / Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={matDescription}
                  onChange={(e) => setMatDescription(e.target.value)}
                  placeholder="Summary or instructions for teachers and students..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={matPrimary}
                  onChange={(e) => setMatPrimary(e.target.checked)}
                  className="rounded border-[hsl(var(--border))]"
                />
                Mark as core syllabus resource
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAddMaterialOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMaterial}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingMaterial ? 'Publishing...' : 'Publish Material'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Material Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-material-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <h2 id="delete-material-title" className="text-base font-bold text-[hsl(var(--text-primary))]">
              Remove Learning Material?
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-[hsl(var(--text-primary))]">{deleteTarget.title}</span>? This cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingMaterial}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteMaterial}
                disabled={deletingMaterial}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deletingMaterial ? 'Removing...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
