'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Building2,
  Search,
  Plus,
  X,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Users,
  BookOpen,
  Trash2,
  Edit3,
  ShieldX,
  Download,
  GitBranch,
  LayoutGrid,
  List,
  ChevronRight,
  ChevronDown,
  UserPlus,
  UserMinus,
  Link2,
  Unlink,
  Eye,
  ArrowUpRight,
} from 'lucide-react';
import {
  getDepartments,
  getDepartmentDetail,
  createDepartment,
  updateDepartment,
  toggleDepartmentStatus,
  promoteLegacySubdepartment,
  assignTeacherToDepartment,
  assignSubjectToDepartment,
  createDepartmentSubject,
  setSubjectHead,
  assignTeacherToSubject,
  removeTeacherFromSubject,
  deleteDepartment,
  getDepartmentTeachers,
  type DepartmentRecord,
  type DepartmentPayload,
  type DepartmentSubjectCreatePayload,
  type DepartmentDetailData,
} from '@/app/actions/departments';
import { departmentsToCsv } from '@/lib/academics/department-utils';

type ViewMode = 'hierarchy' | 'grid' | 'table';
type StatusFilter = 'all' | 'active' | 'inactive';

const EMPTY_FORM: DepartmentPayload = {
  name: '',
  code: '',
  head_teacher_id: null,
  parent_id: null,
  description: null,
  is_active: true,
};

const EMPTY_NEW_SUBJECT: DepartmentSubjectCreatePayload = {
  name: '',
  code: '',
  category: 'general',
  head_teacher_id: null,
  is_elective: false,
  is_examinable: false,
};

const SUBJECT_CATEGORIES = [
  { value: 'science', label: 'Science' },
  { value: 'mathematics', label: 'Mathematics' },
  { value: 'language', label: 'Language' },
  { value: 'social_science', label: 'Social Science' },
  { value: 'business', label: 'Business' },
  { value: 'technology', label: 'Technology' },
  { value: 'vocational', label: 'Vocational' },
  { value: 'creative_arts', label: 'Creative Arts' },
  { value: 'physical_education', label: 'Physical Education' },
  { value: 'general', label: 'General' },
  { value: 'other', label: 'Other' },
];

// ─────────────────────────────────────────────────────────────
// Department Create / Edit Modal (Bottom-sheet on mobile)
// ─────────────────────────────────────────────────────────────

function DepartmentFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  teachers,
  saving,
  errorMsg,
  mode = 'create',
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: DepartmentPayload) => Promise<void>;
  initialData?: Partial<DepartmentPayload> & { id?: string };
  teachers: { id: string; name: string }[];
  saving: boolean;
  errorMsg: string | null;
  mode?: 'create' | 'edit';
}) {
  const [form, setForm] = useState<DepartmentPayload>({ ...EMPTY_FORM, ...initialData });

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setForm({ ...EMPTY_FORM, ...initialData });
    });
    return () => {
      active = false;
    };
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="department-modal-title"
    >
      <div className="w-full sm:max-w-xl bg-[hsl(var(--bg-secondary))] border-t sm:border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.12)] shrink-0">
              <Building2 className="w-5 h-5 text-[hsl(var(--accent))]" />
            </div>
            <div className="min-w-0">
              <h2 id="department-modal-title" className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                {mode === 'create' ? 'Create Academic Department' : 'Edit Department'}
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                Department leads sub-departments (subjects) and subject teachers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 flex items-center justify-center rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors shrink-0"
          >
            <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              ...form,
              parent_id: mode === 'create' ? null : (form.parent_id ?? null),
            });
          }}
          className="flex-1 overflow-y-auto flex flex-col"
        >
          <div className="p-4 sm:p-6 space-y-5 flex-1">
            {errorMsg && (
              <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs sm:text-sm font-medium text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  Department Name *
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Sciences & Technologies"
                  className="w-full h-11 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  Department Code
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={form.code || ''}
                  onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  placeholder="Auto-generated if blank"
                  className="w-full h-11 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Head of Department (HOD)
              </label>
              <select
                value={form.head_teacher_id || ''}
                onChange={(e) =>
                  setForm((p) => ({ ...p, head_teacher_id: e.target.value || null }))
                }
                className="w-full h-11 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">No Head of Department</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Description
              </label>
              <textarea
                value={form.description || ''}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
                placeholder="Outline academic scope, subjects overseen, or departmental responsibilities..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>

            <div className="flex items-center justify-between gap-4 py-3 border-t border-[hsl(var(--border))]">
              <div>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Active Department
                </p>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  Inactive departments are preserved for historical records but excluded from new setups.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.is_active !== false}
                onClick={() => setForm((p) => ({ ...p, is_active: !(p.is_active !== false) }))}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  form.is_active !== false
                    ? 'bg-emerald-500'
                    : 'bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    form.is_active !== false ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 px-4 sm:px-6 py-4 border-t border-[hsl(var(--border))] sticky bottom-0 bg-[hsl(var(--bg-secondary))]">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:flex-1 min-h-11 sm:min-h-10 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || form.name.trim().length < 2}
              className="w-full sm:flex-1 min-h-11 sm:min-h-10 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              {saving ? 'Saving…' : mode === 'create' ? 'Create Department' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Department Detail & Sub-departments (Subjects) Drawer
// ─────────────────────────────────────────────────────────────

function DepartmentDetailDrawer({
  tenantSlug,
  departmentId,
  onClose,
  onEdit,
  onRefresh,
  notify,
}: {
  tenantSlug: string;
  departmentId: string | null;
  onClose: () => void;
  onEdit: (dept: DepartmentRecord) => void;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [detail, setDetail] = useState<DepartmentDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Add Subject Controls
  const [addSubjectMode, setAddSubjectMode] = useState<'link' | 'create'>('link');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [newSubject, setNewSubject] = useState<DepartmentSubjectCreatePayload>(EMPTY_NEW_SUBJECT);

  // Per-subject teacher assignment select state
  const [subjectTeacherSelection, setSubjectTeacherSelection] = useState<Record<string, string>>({});

  const fetchDetail = useCallback(async () => {
    if (!departmentId) return;
    setLoading(true);
    const res = await getDepartmentDetail(tenantSlug, departmentId);
    if (res.success && res.data) {
      setDetail(res.data);
    } else {
      notify('error', res.error || 'Failed to load department details.');
    }
    setLoading(false);
  }, [tenantSlug, departmentId, notify]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setSelectedSubjectId('');
      setNewSubject(EMPTY_NEW_SUBJECT);
      setSubjectTeacherSelection({});
      setAddSubjectMode('link');
      void fetchDetail();
    });
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  if (!departmentId) return null;

  const handleLinkSubject = async () => {
    if (!selectedSubjectId || !departmentId) return;
    setBusyAction('link-subject');
    const res = await assignSubjectToDepartment(tenantSlug, selectedSubjectId, departmentId);
    setBusyAction(null);
    if (res.success) {
      setSelectedSubjectId('');
      notify('success', 'Subject added as a sub-department.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not link subject.');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!departmentId || !newSubject.name.trim()) return;
    setBusyAction('create-subject');
    const res = await createDepartmentSubject(tenantSlug, departmentId, newSubject);
    setBusyAction(null);
    if (res.success) {
      setNewSubject(EMPTY_NEW_SUBJECT);
      notify('success', `Subject "${newSubject.name.trim()}" created in department.`);
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not create subject.');
    }
  };

  const handleUnlinkSubject = async (subjectId: string) => {
    setBusyAction(`unlink-subject-${subjectId}`);
    const res = await assignSubjectToDepartment(tenantSlug, subjectId, null);
    setBusyAction(null);
    if (res.success) {
      notify('success', 'Subject unlinked from department.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not unlink subject.');
    }
  };

  const handleSetSubjectHead = async (subjectId: string, headTeacherId: string | null) => {
    setBusyAction(`subject-head-${subjectId}`);
    const res = await setSubjectHead(tenantSlug, subjectId, headTeacherId);
    setBusyAction(null);
    if (res.success) {
      notify('success', headTeacherId ? 'Subject Head updated.' : 'Subject Head cleared.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not update Subject Head.');
    }
  };

  const handleAssignTeacherToSubject = async (subjectId: string) => {
    const teacherId = subjectTeacherSelection[subjectId];
    if (!teacherId) return;
    setBusyAction(`assign-subj-teacher-${subjectId}`);
    const res = await assignTeacherToSubject(tenantSlug, subjectId, teacherId);
    setBusyAction(null);
    if (res.success) {
      setSubjectTeacherSelection((prev) => ({ ...prev, [subjectId]: '' }));
      notify('success', 'Teacher assigned to subject.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not assign teacher to subject.');
    }
  };

  const handleRemoveTeacherFromSubject = async (subjectId: string, teacherId: string) => {
    setBusyAction(`remove-subj-teacher-${subjectId}-${teacherId}`);
    const res = await removeTeacherFromSubject(tenantSlug, subjectId, teacherId);
    setBusyAction(null);
    if (res.success) {
      notify('success', 'Teacher removed from subject.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not remove teacher from subject.');
    }
  };

  const handleUnassignDirectTeacher = async (teacherId: string) => {
    setBusyAction(`unassign-direct-${teacherId}`);
    const res = await assignTeacherToDepartment(tenantSlug, teacherId, null);
    setBusyAction(null);
    if (res.success) {
      notify('success', 'Teacher unassigned from department record.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not unassign teacher.');
    }
  };

  const handlePromoteChild = async (childId: string) => {
    setBusyAction(`promote-${childId}`);
    const res = await promoteLegacySubdepartment(tenantSlug, childId);
    setBusyAction(null);
    if (res.success) {
      notify('success', 'Moved department to top level.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not move department.');
    }
  };

  const handleToggleStatus = async () => {
    if (!detail) return;
    setBusyAction('toggle-status');
    const nextState = !detail.department.is_active;
    const res = await toggleDepartmentStatus(tenantSlug, detail.department.id, nextState);
    setBusyAction(null);
    if (res.success) {
      notify('success', `Department marked ${nextState ? 'active' : 'inactive'}.`);
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not update department status.');
    }
  };

  const subjectTeachersUnionCount = detail
    ? new Set(detail.subjects.flatMap((s) => s.assigned_teachers.map((t) => t.teacher_id))).size
    : 0;
  const totalTeachersDisplay = detail
    ? Math.max(subjectTeachersUnionCount, detail.teachers.length)
    : 0;
  const subjectHeadCount = detail
    ? detail.subjects.filter((s) => Boolean(s.head_teacher_id)).length
    : 0;
  const directOnlyTeachers = detail
    ? detail.teachers.filter((t) => t.department_id === detail.department.id)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Department details"
    >
      <div className="w-full sm:max-w-2xl bg-[hsl(var(--bg-secondary))] sm:border-l border-[hsl(var(--border))] h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
          <div className="min-w-0">
            <p className="text-xs font-mono text-[hsl(var(--text-tertiary))]">
              {detail?.department.code || 'Department'}
            </p>
            <h2 className="text-base sm:text-lg font-bold text-[hsl(var(--text-primary))] truncate">
              {detail?.department.name || 'Loading department…'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {detail && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(detail.department);
                }}
                className="min-h-11 sm:min-h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 flex items-center justify-center rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {loading || !detail ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-16 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
              <div className="h-12 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
              <div className="h-44 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
            </div>
          ) : (
            <>
              {/* Overview & Counts */}
              <div className="space-y-4 pb-5 border-b border-[hsl(var(--border))]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[hsl(var(--text-secondary))]">
                    <span>
                      Status:{' '}
                      <strong
                        className={
                          detail.department.is_active ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {detail.department.is_active ? 'Active' : 'Inactive'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      HOD:{' '}
                      <strong className="text-[hsl(var(--text-primary))]">
                        {detail.department.head_teacher_name || 'Unassigned'}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'toggle-status'}
                    onClick={handleToggleStatus}
                    className="min-h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {detail.department.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>

                {detail.department.description && (
                  <p className="text-sm text-[hsl(var(--text-secondary))] leading-relaxed">
                    {detail.department.description}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1">
                  <div className="py-2.5 px-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.55)]">
                    <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))]">
                      Subjects
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {detail.subjects.length}
                    </p>
                  </div>
                  <div className="py-2.5 px-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.55)]">
                    <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))]">
                      Subject Heads
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {subjectHeadCount}
                    </p>
                  </div>
                  <div className="py-2.5 px-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.55)]">
                    <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))]">
                      Teachers
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {totalTeachersDisplay}
                    </p>
                  </div>
                </div>
              </div>

              {/* Add Sub-department (Subject) Section */}
              <div className="space-y-3 pb-5 border-b border-[hsl(var(--border))]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                      Add Sub-department (Subject)
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">
                      Each subject functions as a sub-department led by a Subject Head
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] self-start sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setAddSubjectMode('link')}
                      className={`min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        addSubjectMode === 'link'
                          ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                          : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                      }`}
                    >
                      Link Existing
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddSubjectMode('create')}
                      className={`min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        addSubjectMode === 'create'
                          ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                          : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                      }`}
                    >
                      Create New
                    </button>
                  </div>
                </div>

                {addSubjectMode === 'link' ? (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Select existing subject to link"
                      value={selectedSubjectId}
                      onChange={(e) => setSelectedSubjectId(e.target.value)}
                      className="flex-1 min-h-11 sm:min-h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">
                        {detail.availableSubjects.length === 0
                          ? 'All subjects are already linked'
                          : 'Select an existing subject…'}
                      </option>
                      {detail.availableSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.code ? ` (${s.code})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedSubjectId || busyAction === 'link-subject'}
                      onClick={handleLinkSubject}
                      className="min-h-11 sm:min-h-10 px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Link2 className="w-4 h-4" />
                      {busyAction === 'link-subject' ? 'Linking…' : 'Link Subject'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleCreateSubject} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        required
                        minLength={2}
                        maxLength={120}
                        type="text"
                        placeholder="Subject name (e.g. Biology)"
                        value={newSubject.name}
                        onChange={(e) =>
                          setNewSubject((prev) => ({ ...prev, name: e.target.value }))
                        }
                        className="h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                      <input
                        type="text"
                        maxLength={16}
                        placeholder="Code (auto if blank)"
                        value={newSubject.code || ''}
                        onChange={(e) =>
                          setNewSubject((prev) => ({
                            ...prev,
                            code: e.target.value.toUpperCase(),
                          }))
                        }
                        className="h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <select
                        aria-label="Subject category"
                        value={newSubject.category || 'general'}
                        onChange={(e) =>
                          setNewSubject((prev) => ({ ...prev, category: e.target.value }))
                        }
                        className="h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      >
                        {SUBJECT_CATEGORIES.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Subject Head"
                        value={newSubject.head_teacher_id || ''}
                        onChange={(e) =>
                          setNewSubject((prev) => ({
                            ...prev,
                            head_teacher_id: e.target.value || null,
                          }))
                        }
                        className="h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      >
                        <option value="">Subject Head (Optional)</option>
                        {detail.allTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={!newSubject.name.trim() || busyAction === 'create-subject'}
                      className="w-full sm:w-auto min-h-11 sm:min-h-10 px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      {busyAction === 'create-subject' ? 'Creating…' : 'Create & Add Subject'}
                    </button>
                  </form>
                )}
              </div>

              {/* Department Subjects (Sub-departments) & Their Teachers */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                    Subjects (Sub-departments) &amp; Subject Teachers
                  </h3>
                  <Link
                    href={`/${tenantSlug}/admin/academics/teacher-allocation`}
                    className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    Class Allocations <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {detail.subjects.length === 0 ? (
                  <p className="text-sm text-[hsl(var(--text-tertiary))] py-8 text-center border-y border-[hsl(var(--border)/0.6)]">
                    No subjects are linked to this department yet. Link or create a subject above to begin assigning a Subject Head and teachers.
                  </p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border))]">
                    {detail.subjects.map((subject) => {
                      const assignedIds = new Set(subject.assigned_teachers.map((t) => t.teacher_id));
                      const candidateTeachers = detail.allTeachers.filter((t) => !assignedIds.has(t.id));
                      const selectedTeacher = subjectTeacherSelection[subject.id] || '';

                      return (
                        <section key={subject.id} className="py-5 space-y-4">
                          {/* Subject Header */}
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[hsl(var(--text-tertiary))]">
                                <span className="font-mono font-semibold text-[hsl(var(--accent))]">
                                  {subject.code || 'SUB'}
                                </span>
                                {subject.category && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="capitalize">
                                      {subject.category.replace('_', ' ')}
                                    </span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {subject.class_count} class{subject.class_count === 1 ? '' : 'es'}
                                </span>
                              </div>
                              <Link
                                href={`/${tenantSlug}/admin/academics/subjects/${subject.id}`}
                                className="text-base font-bold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors inline-flex items-center gap-1 mt-0.5"
                              >
                                {subject.name}
                                <ArrowUpRight className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                              </Link>
                            </div>

                            <button
                              type="button"
                              disabled={busyAction === `unlink-subject-${subject.id}`}
                              onClick={() => handleUnlinkSubject(subject.id)}
                              className="self-start min-h-10 sm:min-h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-red-400 hover:border-red-500/30 transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
                            >
                              <Unlink className="w-3.5 h-3.5" /> Unlink
                            </button>
                          </div>

                          {/* Subject Head Selector */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:items-center">
                            <label
                              htmlFor={`subject-head-${subject.id}`}
                              className="sm:col-span-4 text-xs font-semibold text-[hsl(var(--text-secondary))]"
                            >
                              Subject Head
                            </label>
                            <div className="sm:col-span-8">
                              <select
                                id={`subject-head-${subject.id}`}
                                disabled={busyAction === `subject-head-${subject.id}`}
                                value={subject.head_teacher_id || ''}
                                onChange={(e) =>
                                  void handleSetSubjectHead(subject.id, e.target.value || null)
                                }
                                className="w-full h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                              >
                                <option value="">No Subject Head assigned</option>
                                {detail.allTeachers.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Assign Teacher to Subject */}
                          <div className="space-y-2.5">
                            <div className="flex flex-col sm:flex-row gap-2">
                              <select
                                aria-label={`Assign teacher to ${subject.name}`}
                                value={selectedTeacher}
                                onChange={(e) =>
                                  setSubjectTeacherSelection((prev) => ({
                                    ...prev,
                                    [subject.id]: e.target.value,
                                  }))
                                }
                                className="flex-1 h-11 sm:h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                              >
                                <option value="">
                                  {candidateTeachers.length === 0
                                    ? 'All active teachers assigned'
                                    : `Add teacher to ${subject.name}…`}
                                </option>
                                {candidateTeachers.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={
                                  !selectedTeacher ||
                                  busyAction === `assign-subj-teacher-${subject.id}`
                                }
                                onClick={() => handleAssignTeacherToSubject(subject.id)}
                                className="min-h-11 sm:min-h-10 px-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] hover:border-[hsl(var(--accent))] text-xs font-semibold text-[hsl(var(--text-primary))] inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                              >
                                <UserPlus className="w-3.5 h-3.5" /> Assign Teacher
                              </button>
                            </div>

                            {subject.assigned_teachers.length === 0 ? (
                              <p className="text-xs text-[hsl(var(--text-tertiary))] pl-1">
                                No teachers assigned to teach {subject.name} yet.
                              </p>
                            ) : (
                              <ul className="divide-y divide-[hsl(var(--border)/0.6)] pl-3 sm:pl-4">
                                {subject.assigned_teachers.map((teacher) => {
                                  const roleNotes = [
                                    teacher.is_subject_head ? 'Subject Head' : null,
                                    !teacher.is_subject_head && teacher.is_primary
                                      ? 'Lead Teacher'
                                      : null,
                                    teacher.qualification_level || null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ');
                                  const classSummary =
                                    teacher.class_assignments.length > 0
                                      ? teacher.class_assignments
                                          .map((c) => `${c.class_label} (${c.periods_per_week} p/wk)`)
                                          .join(', ')
                                      : 'No class assigned yet';

                                  return (
                                    <li
                                      key={teacher.teacher_id}
                                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                                          {teacher.name}
                                          {roleNotes && (
                                            <span className="font-normal text-xs text-[hsl(var(--accent))]">
                                              {' · '}
                                              {roleNotes}
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-xs text-[hsl(var(--text-tertiary))]">
                                          {classSummary}
                                        </p>
                                      </div>

                                      <button
                                        type="button"
                                        disabled={
                                          busyAction ===
                                          `remove-subj-teacher-${subject.id}-${teacher.teacher_id}`
                                        }
                                        onClick={() =>
                                          handleRemoveTeacherFromSubject(
                                            subject.id,
                                            teacher.teacher_id
                                          )
                                        }
                                        className="self-start sm:self-center min-h-10 sm:min-h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-red-400 hover:border-red-500/30 transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
                                      >
                                        <UserMinus className="w-3.5 h-3.5" /> Remove
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Direct Legacy Staff Records (only if teachers.department_id points here) */}
              {directOnlyTeachers.length > 0 && (
                <div className="pt-4 border-t border-[hsl(var(--border))] space-y-2">
                  <h4 className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    Department Staff Records ({directOnlyTeachers.length})
                  </h4>
                  <ul className="divide-y divide-[hsl(var(--border)/0.6)]">
                    {directOnlyTeachers.map((teacher) => (
                      <li
                        key={teacher.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                            {teacher.name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                            {[teacher.email, teacher.specialization].filter(Boolean).join(' · ') ||
                              'Assigned via staff directory'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === `unassign-direct-${teacher.id}`}
                          onClick={() => handleUnassignDirectTeacher(teacher.id)}
                          className="min-h-10 sm:min-h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-red-400 whitespace-nowrap shrink-0"
                        >
                          Unassign
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Legacy Nested Sub-departments Cleanup (shown only if legacy parent_id rows exist) */}
              {detail.children.length > 0 && (
                <div className="pt-4 border-t border-[hsl(var(--border))] space-y-2">
                  <h4 className="text-xs font-semibold text-amber-400">
                    Legacy Nested Sub-departments ({detail.children.length})
                  </h4>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Sub-departments should now be subjects under a department. Move these legacy records to top-level departments:
                  </p>
                  <ul className="divide-y divide-[hsl(var(--border)/0.6)]">
                    {detail.children.map((child) => (
                      <li
                        key={child.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                            {child.name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))]">
                            {child.code || 'DEPT'} · {child.subject_count ?? 0} subjects
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === `promote-${child.id}`}
                          onClick={() => handlePromoteChild(child.id)}
                          className="self-start sm:self-center min-h-10 sm:min-h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap"
                        >
                          Move to Top Level
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Delete Confirmation Modal
// ─────────────────────────────────────────────────────────────

function DeleteConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  department,
  loading,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  department: DepartmentRecord | null;
  loading: boolean;
}) {
  if (!isOpen || !department) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm delete department"
    >
      <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border-t sm:border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-red-500/10">
            <ShieldX className="w-5 h-5 text-red-400" />
          </div>
          <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
            Delete Department
          </h3>
        </div>
        <p className="text-sm text-[hsl(var(--text-secondary))]">
          Are you sure you want to delete{' '}
          <strong className="text-[hsl(var(--text-primary))]">{department.name}</strong>?
        </p>
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3.5 text-xs text-amber-400">
          Departments with linked subjects or staff records cannot be deleted until unlinked.
        </div>
        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:flex-1 min-h-11 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="w-full sm:flex-1 min-h-11 rounded-xl bg-red-500/20 border border-red-500/30 text-red-400 text-sm font-semibold hover:bg-red-500/30 transition-colors disabled:opacity-50"
          >
            {loading ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Department Card (Grid View)
// ─────────────────────────────────────────────────────────────

function DepartmentCard({
  tenantSlug,
  department,
  onInspect,
  onEdit,
  onDelete,
}: {
  tenantSlug: string;
  department: DepartmentRecord;
  onInspect: (dept: DepartmentRecord) => void;
  onEdit: (dept: DepartmentRecord) => void;
  onDelete: (dept: DepartmentRecord) => void;
}) {
  const subjects = department.subjects ?? [];
  const previewSubjects = subjects.slice(0, 4);

  return (
    <div className="glass-card rounded-2xl p-4 sm:p-5 border border-[hsl(var(--border))] flex flex-col justify-between gap-4 hover:border-[hsl(var(--accent)/0.45)] transition-colors">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
          <span className="font-mono font-semibold text-[hsl(var(--accent))]">
            {department.code || 'DEPT'}
          </span>
          <span className={department.is_active ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {department.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div>
          <h3 className="text-base font-bold text-[hsl(var(--text-primary))] leading-snug">
            {department.name}
          </h3>
          <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">
            {department.head_teacher_name
              ? `HOD: ${department.head_teacher_name}`
              : 'HOD Unassigned'}
          </p>
        </div>

        {/* Sub-departments (Subjects) Preview */}
        <div className="pt-2 border-t border-[hsl(var(--border)/0.6)]">
          {previewSubjects.length === 0 ? (
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              No subjects linked yet
            </p>
          ) : (
            <ul className="divide-y divide-[hsl(var(--border)/0.45)]">
              {previewSubjects.map((sub) => (
                <li key={sub.id} className="py-2 flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <Link
                      href={`/${tenantSlug}/admin/academics/subjects/${sub.id}`}
                      className="font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] truncate block"
                    >
                      {sub.name}
                    </Link>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                      {sub.head_teacher_name
                        ? `Subject Head: ${sub.head_teacher_name}`
                        : 'Subject Head Unassigned'}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[hsl(var(--text-secondary))] shrink-0 whitespace-nowrap">
                    {sub.assigned_teachers.length} teacher{sub.assigned_teachers.length === 1 ? '' : 's'}
                  </span>
                </li>
              ))}
              {subjects.length > 4 && (
                <li className="pt-2 text-xs text-[hsl(var(--accent))] font-medium">
                  +{subjects.length - 4} more subject{subjects.length - 4 === 1 ? '' : 's'}
                </li>
              )}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-3 pt-3 border-t border-[hsl(var(--border)/0.6)]">
        <div className="flex items-center gap-4 text-xs text-[hsl(var(--text-secondary))] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
            {department.subject_count ?? subjects.length} subjects
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
            {department.teacher_count ?? 0} teachers
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspect(department)}
            className="flex-1 min-h-11 sm:min-h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent)/0.12)] text-xs font-semibold text-[hsl(var(--text-primary))] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" /> Manage
          </button>
          <button
            type="button"
            onClick={() => onEdit(department)}
            aria-label={`Edit ${department.name}`}
            className="min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(department)}
            aria-label={`Delete ${department.name}`}
            className="min-h-11 min-w-11 sm:min-h-10 sm:min-w-10 rounded-xl border border-[hsl(var(--border))] hover:bg-red-500/10 flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400 transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Hierarchy Section: Department -> Subjects (Sub-depts) -> Teachers
// ─────────────────────────────────────────────────────────────

function DepartmentHierarchyRow({
  tenantSlug,
  department,
  isExpanded,
  onToggleExpand,
  onInspect,
  onEdit,
  onDelete,
}: {
  tenantSlug: string;
  department: DepartmentRecord;
  isExpanded: boolean;
  onToggleExpand: (id: string) => void;
  onInspect: (dept: DepartmentRecord) => void;
  onEdit: (dept: DepartmentRecord) => void;
  onDelete: (dept: DepartmentRecord) => void;
}) {
  const subjects = department.subjects ?? [];

  return (
    <div className="divide-y divide-[hsl(var(--border)/0.55)]">
      {/* Department Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 px-4 sm:px-5 hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors">
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onToggleExpand(department.id)}
            aria-label={isExpanded ? `Collapse ${department.name}` : `Expand ${department.name}`}
            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0 text-[hsl(var(--text-tertiary))]"
          >
            {isExpanded ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="text-xs font-mono font-semibold text-[hsl(var(--accent))]">
                {department.code || 'DEPT'}
              </span>
              <button
                type="button"
                onClick={() => onInspect(department)}
                className="text-base font-bold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] text-left"
              >
                {department.name}
              </button>
              {!department.is_active && (
                <span className="text-xs font-medium text-amber-400">Inactive</span>
              )}
            </div>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
              {department.head_teacher_name
                ? `HOD: ${department.head_teacher_name}`
                : 'HOD Unassigned'}
              {' · '}
              <span className="font-mono tabular-nums">{department.subject_count ?? subjects.length}</span>{' '}
              subject{(department.subject_count ?? subjects.length) === 1 ? '' : 's'}
              {' · '}
              <span className="font-mono tabular-nums">{department.teacher_count ?? 0}</span>{' '}
              teacher{(department.teacher_count ?? 0) === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 pl-12 sm:pl-0 shrink-0">
          <button
            type="button"
            onClick={() => onInspect(department)}
            className="flex-1 sm:flex-initial min-h-11 sm:min-h-9 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent)/0.12)] text-xs font-semibold text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap"
          >
            Manage
          </button>
          <button
            type="button"
            onClick={() => onEdit(department)}
            aria-label={`Edit ${department.name}`}
            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(department)}
            aria-label={`Delete ${department.name}`}
            className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-xl border border-[hsl(var(--border))] hover:bg-red-500/10 flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Expanded Subjects (Sub-departments) -> Teachers */}
      {isExpanded && (
        <div className="bg-[hsl(var(--bg-tertiary)/0.18)] pl-4 pr-4 sm:pl-14 sm:pr-5 py-2">
          {subjects.length === 0 ? (
            <div className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
              <span>No subjects (sub-departments) linked to {department.name} yet.</span>
              <button
                type="button"
                onClick={() => onInspect(department)}
                className="font-semibold text-[hsl(var(--accent))] hover:underline whitespace-nowrap"
              >
                + Add Subject
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[hsl(var(--border)/0.45)]">
              {subjects.map((sub) => (
                <div key={sub.id} className="py-3 space-y-2">
                  {/* Subject Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                        <span className="text-xs font-mono font-semibold text-[hsl(var(--accent))]">
                          {sub.code || 'SUB'}
                        </span>
                        <Link
                          href={`/${tenantSlug}/admin/academics/subjects/${sub.id}`}
                          className="font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors"
                        >
                          {sub.name}
                        </Link>
                      </div>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                        {sub.head_teacher_name
                          ? `Subject Head: ${sub.head_teacher_name}`
                          : 'Subject Head Unassigned'}
                        {' · '}
                        <span className="font-mono tabular-nums">{sub.class_count}</span>{' '}
                        class{sub.class_count === 1 ? '' : 'es'}
                        {' · '}
                        <span className="font-mono tabular-nums">{sub.assigned_teachers.length}</span>{' '}
                        teacher{sub.assigned_teachers.length === 1 ? '' : 's'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspect(department)}
                      className="self-start sm:self-center text-xs font-semibold text-[hsl(var(--accent))] hover:underline whitespace-nowrap"
                    >
                      Assign Head &amp; Teachers
                    </button>
                  </div>

                  {/* Teachers under Subject */}
                  {sub.assigned_teachers.length > 0 && (
                    <ul className="pl-3 sm:pl-6 divide-y divide-[hsl(var(--border)/0.3)]">
                      {sub.assigned_teachers.map((t) => {
                        const roleText = [
                          t.is_subject_head ? 'Subject Head' : null,
                          !t.is_subject_head && t.is_primary ? 'Lead Teacher' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        const classText =
                          t.class_assignments.length > 0
                            ? t.class_assignments
                                .map((c) => `${c.class_label} (${c.periods_per_week} p/wk)`)
                                .join(', ')
                            : 'No class assigned yet';

                        return (
                          <li
                            key={t.teacher_id}
                            className="py-1.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs"
                          >
                            <span className="font-medium text-[hsl(var(--text-secondary))]">
                              {t.name}
                              {roleText && (
                                <span className="text-[hsl(var(--accent))] font-semibold">
                                  {' · '}
                                  {roleText}
                                </span>
                              )}
                            </span>
                            <span className="text-[hsl(var(--text-tertiary))] font-mono tabular-nums sm:text-right">
                              {classText}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Page Component
// ─────────────────────────────────────────────────────────────

export default function DepartmentsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters & View Mode
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [viewMode, setViewMode] = useState<ViewMode>('hierarchy');
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  // Modals & Drawer
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<DepartmentRecord | null>(null);
  const [deletingDepartment, setDeletingDepartment] = useState<DepartmentRecord | null>(null);
  const [inspectingDeptId, setInspectingDeptId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Notification state with timer cleanup
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotification = useCallback((type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setNotification(null), 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const [deptsRes, teachersRes] = await Promise.all([
      getDepartments(tenant, { limit: 500 }),
      getDepartmentTeachers(tenant),
    ]);

    if (deptsRes.success) {
      setDepartments(deptsRes.data);
    } else if (deptsRes.error) {
      showNotification('error', deptsRes.error);
    }
    if (teachersRes.success) setTeachers(teachersRes.data);
    setLoading(false);
  }, [tenant, showNotification]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const legacyNestedDepartments = useMemo(
    () => departments.filter((d) => d.parent_id !== null),
    [departments]
  );

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((dept) => {
      if (statusFilter === 'active' && !dept.is_active) return false;
      if (statusFilter === 'inactive' && dept.is_active) return false;
      if (!q) return true;

      if (
        dept.name.toLowerCase().includes(q) ||
        dept.code.toLowerCase().includes(q) ||
        (dept.head_teacher_name || '').toLowerCase().includes(q) ||
        (dept.description || '').toLowerCase().includes(q)
      ) {
        return true;
      }

      const subjects = dept.subjects ?? [];
      return subjects.some(
        (sub) =>
          sub.name.toLowerCase().includes(q) ||
          (sub.code || '').toLowerCase().includes(q) ||
          (sub.head_teacher_name || '').toLowerCase().includes(q) ||
          sub.assigned_teachers.some((t) => t.name.toLowerCase().includes(q))
      );
    });
  }, [departments, search, statusFilter]);

  const stats = useMemo(() => {
    const active = departments.filter((d) => d.is_active).length;
    const withHod = departments.filter((d) => Boolean(d.head_teacher_id)).length;
    let totalSubjects = 0;
    let withSubjectHead = 0;
    const uniqueTeacherIds = new Set<string>();
    let legacyDirectOnly = 0;

    for (const d of departments) {
      const subjects = d.subjects ?? [];
      totalSubjects += d.subject_count ?? subjects.length;
      withSubjectHead +=
        d.subject_head_count ?? subjects.filter((s) => Boolean(s.head_teacher_id)).length;

      const deptSubjectTeachers = new Set<string>();
      for (const s of subjects) {
        for (const t of s.assigned_teachers) {
          uniqueTeacherIds.add(t.teacher_id);
          deptSubjectTeachers.add(t.teacher_id);
        }
      }
      if ((d.teacher_count ?? 0) > deptSubjectTeachers.size) {
        legacyDirectOnly += (d.teacher_count ?? 0) - deptSubjectTeachers.size;
      }
    }

    return {
      total: departments.length,
      active,
      withHod,
      vacantHod: departments.length - withHod,
      totalSubjects,
      withSubjectHead,
      uniqueTeachers: uniqueTeacherIds.size + legacyDirectOnly,
    };
  }, [departments]);

  const toggleNodeCollapse = (id: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    const csv = departmentsToCsv(filteredDepartments);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant || 'school'}-departments.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreate = async (payload: DepartmentPayload) => {
    setModalError(null);
    setSaving(true);
    const res = await createDepartment(tenant, payload);
    setSaving(false);
    if (res.success) {
      setIsAddOpen(false);
      showNotification('success', `Department "${payload.name}" created.`);
      await loadData();
    } else {
      setModalError(res.error || 'Failed to create department.');
    }
  };

  const handleUpdate = async (payload: DepartmentPayload) => {
    if (!editingDepartment) return;
    setModalError(null);
    setSaving(true);
    const res = await updateDepartment(tenant, editingDepartment.id, payload);
    setSaving(false);
    if (res.success) {
      setEditingDepartment(null);
      showNotification('success', 'Department updated.');
      await loadData();
    } else {
      setModalError(res.error || 'Failed to update department.');
    }
  };

  const handlePromoteLegacy = async (departmentId: string, name: string) => {
    setSaving(true);
    const res = await promoteLegacySubdepartment(tenant, departmentId);
    setSaving(false);
    if (res.success) {
      showNotification('success', `"${name}" moved to top level.`);
      await loadData();
    } else {
      showNotification('error', res.error || 'Failed to promote department.');
    }
  };

  const handleDelete = async () => {
    if (!deletingDepartment) return;
    setSaving(true);
    const res = await deleteDepartment(tenant, deletingDepartment.id);
    setSaving(false);
    setDeletingDepartment(null);
    if (res.success) {
      showNotification('success', 'Department deleted.');
      if (inspectingDeptId === deletingDepartment.id) setInspectingDeptId(null);
      await loadData();
    } else if (res.blocked) {
      showNotification('error', res.reason || 'Cannot delete this department.');
    } else {
      showNotification('error', res.error || 'Failed to delete department.');
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1440px] mx-auto animate-fade-in w-full pb-12">
      {/* Toast Notification */}
      {notification && (
        <div
          role="status"
          className={`fixed top-4 right-4 left-4 sm:left-auto z-[60] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold ${
            notification.type === 'success'
              ? 'bg-[hsl(var(--bg-secondary))] border-emerald-500/40 text-emerald-400'
              : 'bg-[hsl(var(--bg-secondary))] border-red-500/40 text-red-400'
          }`}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notification.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="space-y-1.5 min-w-0">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Academic Departments
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Departments (HOD) oversee sub-departments (subjects with Subject Heads) and subject teachers.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredDepartments.length === 0}
            className="min-h-11 sm:min-h-10 px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setIsAddOpen(true);
            }}
            className="flex-1 sm:flex-initial min-h-11 sm:min-h-10 px-5 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs sm:text-sm font-semibold shadow-sm transition-opacity inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Create Department
          </button>
        </div>
      </div>

      {/* Legacy Nested Departments Cleanup Banner */}
      {legacyNestedDepartments.length > 0 && (
        <div className="glass-card rounded-2xl p-4 border border-amber-500/30 bg-amber-500/5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[hsl(var(--text-primary))]">
                Legacy nested departments detected ({legacyNestedDepartments.length})
              </p>
              <p className="text-[hsl(var(--text-secondary))]">
                Subjects are now the sub-departments inside each department. Promote legacy nested departments to top level:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            {legacyNestedDepartments.map((legacy) => (
              <button
                key={legacy.id}
                type="button"
                disabled={saving}
                onClick={() => handlePromoteLegacy(legacy.id, legacy.name)}
                className="min-h-9 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))] transition-colors whitespace-nowrap"
              >
                Move &ldquo;{legacy.name}&rdquo; to Top Level
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Departments</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.total}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            {stats.active} active
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Appointed HODs</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.withHod}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            {stats.vacantHod} vacant chair{stats.vacantHod === 1 ? '' : 's'}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Subjects (Sub-depts)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.totalSubjects}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            {stats.withSubjectHead} with Subject Head
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Assigned Teachers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.uniqueTeachers}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            Active teaching roster
          </p>
        </div>
      </div>

      {/* Search & View Toolbar */}
      <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search departments, HODs, subjects, Subject Heads, or teachers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-11 sm:min-h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          {/* Status segmented filter */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))]">
            {(['active', 'all', 'inactive'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-9 sm:min-h-8 px-3 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {/* View mode switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))]">
            <button
              type="button"
              onClick={() => setViewMode('hierarchy')}
              aria-label="Hierarchy view"
              className={`min-h-9 sm:min-h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'hierarchy'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Hierarchy</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Cards view"
              className={`min-h-9 sm:min-h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`min-h-9 sm:min-h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card rounded-2xl p-5 animate-pulse border border-[hsl(var(--border))]">
              <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/3 mb-3" />
              <div className="h-5 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4 mb-2" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredDepartments.length === 0 ? (
        <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-10 sm:p-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-7 h-7 text-[hsl(var(--accent))]" />
          </div>
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-1.5">
            No departments match your filters
          </h3>
          <p className="text-sm text-[hsl(var(--text-secondary))] mb-6">
            {departments.length > 0
              ? 'Try clearing your search or status filter.'
              : 'Start organizing your school by creating your first department.'}
          </p>
          {departments.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsAddOpen(true);
              }}
              className="inline-flex items-center gap-2 min-h-11 px-6 rounded-xl bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Create First Department
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="inline-flex items-center gap-2 min-h-11 sm:min-h-10 px-5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'hierarchy' ? (
        <div className="glass-card rounded-2xl border border-[hsl(var(--border))] overflow-hidden divide-y divide-[hsl(var(--border))]">
          {filteredDepartments.map((dept) => (
            <DepartmentHierarchyRow
              key={dept.id}
              tenantSlug={tenant}
              department={dept}
              isExpanded={!collapsedNodes.has(dept.id)}
              onToggleExpand={toggleNodeCollapse}
              onInspect={(d) => setInspectingDeptId(d.id)}
              onEdit={(d) => {
                setModalError(null);
                setEditingDepartment(d);
              }}
              onDelete={(d) => setDeletingDepartment(d)}
            />
          ))}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredDepartments.map((dept) => (
            <DepartmentCard
              key={dept.id}
              tenantSlug={tenant}
              department={dept}
              onInspect={(d) => setInspectingDeptId(d.id)}
              onEdit={(d) => {
                setModalError(null);
                setEditingDepartment(d);
              }}
              onDelete={(d) => setDeletingDepartment(d)}
            />
          ))}
        </div>
      ) : (
        <>
          {/* Tablet / Desktop Table */}
          <div className="hidden md:block glass-card rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-xs uppercase text-[hsl(var(--text-tertiary))]">
                    <th className="py-3.5 px-4 font-semibold">Department</th>
                    <th className="py-3.5 px-4 font-semibold">Head of Department</th>
                    <th className="py-3.5 px-4 font-semibold">Subjects (Sub-depts)</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Teachers</th>
                    <th className="py-3.5 px-4 font-semibold">Status</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {filteredDepartments.map((dept) => {
                    const subjects = dept.subjects ?? [];
                    return (
                      <tr key={dept.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.35)] transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="text-xs font-mono font-semibold text-[hsl(var(--accent))] block">
                            {dept.code || 'DEPT'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInspectingDeptId(dept.id)}
                            className="font-bold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] text-left"
                          >
                            {dept.name}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))]">
                          {dept.head_teacher_name || 'Unassigned'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[hsl(var(--text-secondary))]">
                          {subjects.length > 0
                            ? subjects.map((s) => s.name).join(', ')
                            : 'No subjects linked'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[hsl(var(--text-primary))]">
                          {dept.teacher_count ?? 0}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold">
                          <span className={dept.is_active ? 'text-emerald-400' : 'text-amber-400'}>
                            {dept.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectingDeptId(dept.id)}
                              className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap"
                            >
                              Manage
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setEditingDepartment(dept);
                              }}
                              aria-label={`Edit ${dept.name}`}
                              className="h-9 w-9 rounded-lg border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--text-secondary))]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingDepartment(dept)}
                              aria-label={`Delete ${dept.name}`}
                              className="h-9 w-9 rounded-lg border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card Stack Fallback for Table View */}
          <div className="md:hidden space-y-3">
            {filteredDepartments.map((dept) => (
              <DepartmentCard
                key={dept.id}
                tenantSlug={tenant}
                department={dept}
                onInspect={(d) => setInspectingDeptId(d.id)}
                onEdit={(d) => {
                  setModalError(null);
                  setEditingDepartment(d);
                }}
                onDelete={(d) => setDeletingDepartment(d)}
              />
            ))}
          </div>
        </>
      )}

      {/* Create Modal */}
      <DepartmentFormModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSubmit={handleCreate}
        teachers={teachers}
        saving={saving}
        errorMsg={modalError}
        mode="create"
      />

      {/* Edit Modal */}
      {editingDepartment && (
        <DepartmentFormModal
          isOpen={true}
          onClose={() => setEditingDepartment(null)}
          onSubmit={handleUpdate}
          initialData={{
            id: editingDepartment.id,
            name: editingDepartment.name,
            code: editingDepartment.code,
            head_teacher_id: editingDepartment.head_teacher_id,
            parent_id: editingDepartment.parent_id,
            description: editingDepartment.description,
            is_active: editingDepartment.is_active,
          }}
          teachers={teachers}
          saving={saving}
          errorMsg={modalError}
          mode="edit"
        />
      )}

      {/* Delete Modal */}
      <DeleteConfirmModal
        isOpen={Boolean(deletingDepartment)}
        onClose={() => setDeletingDepartment(null)}
        onConfirm={handleDelete}
        department={deletingDepartment}
        loading={saving}
      />

      {/* Department Details & Subject Management Drawer */}
      <DepartmentDetailDrawer
        tenantSlug={tenant}
        departmentId={inspectingDeptId}
        onClose={() => setInspectingDeptId(null)}
        onEdit={(d) => {
          setModalError(null);
          setEditingDepartment(d);
        }}
        onRefresh={loadData}
        notify={showNotification}
      />
    </div>
  );
}