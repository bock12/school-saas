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
} from 'lucide-react';
import {
  getDepartments,
  getDepartmentDetail,
  createDepartment,
  updateDepartment,
  toggleDepartmentStatus,
  assignTeacherToDepartment,
  assignSubjectToDepartment,
  deleteDepartment,
  getDepartmentTeachers,
  getParentDepartments,
  type DepartmentRecord,
  type DepartmentPayload,
  type DepartmentDetailData,
} from '@/app/actions/departments';
import {
  buildDepartmentTree,
  departmentsToCsv,
  type DepartmentTreeNode,
} from '@/lib/academics/department-utils';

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

function formatDateSafe(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString();
}

// ─────────────────────────────────────────────────────────────
// Department Create / Edit Modal
// ─────────────────────────────────────────────────────────────

function DepartmentFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  teachers,
  parentDepartments,
  saving,
  errorMsg,
  mode = 'create',
  excludeId,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: DepartmentPayload) => Promise<void>;
  initialData?: Partial<DepartmentPayload> & { id?: string };
  teachers: { id: string; name: string }[];
  parentDepartments: { id: string; name: string }[];
  saving: boolean;
  errorMsg: string | null;
  mode?: 'create' | 'edit';
  excludeId?: string;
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="department-modal-title"
    >
      <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.12)] shrink-0">
              <Building2 className="w-5 h-5 text-[hsl(var(--accent))]" />
            </div>
            <div className="min-w-0">
              <h2 id="department-modal-title" className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                {mode === 'create' ? 'Create Academic Department' : 'Edit Department'}
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                Configure faculty hierarchy, leadership, and active availability
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-10 min-w-10 flex items-center justify-center rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit(form);
          }}
          className="p-5 sm:p-6 space-y-5"
        >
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
                placeholder="e.g. Science & Mathematics"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Head of Department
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
                Parent Faculty
              </label>
              <select
                value={form.parent_id || ''}
                onChange={(e) =>
                  setForm((p) => ({ ...p, parent_id: e.target.value || null }))
                }
                className="w-full h-11 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">Top-level Faculty</option>
                {parentDepartments
                  .filter((d) => d.id !== excludeId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
              Description
            </label>
            <textarea
              value={form.description || ''}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              rows={3}
              placeholder="Outline academic scope, grade coverage, or departmental responsibilities..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-2 border-t border-[hsl(var(--border))]">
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

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || form.name.trim().length < 2}
              className="flex-1 h-11 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50 transition-opacity"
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
// Department Detail & Assignments Drawer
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
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [activeTab, setActiveTab] = useState<'teachers' | 'subjects' | 'subdepartments'>('teachers');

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
      setSelectedTeacherId('');
      setSelectedSubjectId('');
      setActiveTab('teachers');
      void fetchDetail();
    });
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  if (!departmentId) return null;

  const handleAssignTeacher = async () => {
    if (!selectedTeacherId || !departmentId) return;
    setBusyAction('assign-teacher');
    const res = await assignTeacherToDepartment(tenantSlug, selectedTeacherId, departmentId);
    setBusyAction(null);
    if (res.success) {
      setSelectedTeacherId('');
      notify('success', 'Teacher assigned to department.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not assign teacher.');
    }
  };

  const handleRemoveTeacher = async (teacherId: string) => {
    setBusyAction(`remove-teacher-${teacherId}`);
    const res = await assignTeacherToDepartment(tenantSlug, teacherId, null);
    setBusyAction(null);
    if (res.success) {
      notify('success', 'Teacher removed from department.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not remove teacher.');
    }
  };

  const handleAssignSubject = async () => {
    if (!selectedSubjectId || !departmentId) return;
    setBusyAction('assign-subject');
    const res = await assignSubjectToDepartment(tenantSlug, selectedSubjectId, departmentId);
    setBusyAction(null);
    if (res.success) {
      setSelectedSubjectId('');
      notify('success', 'Subject linked to department.');
      await Promise.all([fetchDetail(), onRefresh()]);
    } else {
      notify('error', res.error || 'Could not link subject.');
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Department details"
    >
      <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border-l border-[hsl(var(--border))] h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[hsl(var(--border))]">
          <div className="min-w-0">
            <p className="text-xs font-mono text-[hsl(var(--text-tertiary))]">
              {detail?.department.code || 'Department'}
            </p>
            <h2 className="text-lg font-bold text-[hsl(var(--text-primary))] truncate">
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
                className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="min-h-10 min-w-10 flex items-center justify-center rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {loading || !detail ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-16 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
              <div className="h-10 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
              <div className="h-40 rounded-xl bg-[hsl(var(--bg-tertiary))]" />
            </div>
          ) : (
            <>
              {/* Overview metadata */}
              <div className="space-y-3 pb-5 border-b border-[hsl(var(--border))]">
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
                    <span aria-hidden="true">·</span>
                    <span>
                      Parent:{' '}
                      <strong className="text-[hsl(var(--text-primary))]">
                        {detail.department.parent_name || 'Top-level Faculty'}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'toggle-status'}
                    onClick={handleToggleStatus}
                    className="h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50"
                  >
                    {detail.department.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>

                {detail.department.description && (
                  <p className="text-sm text-[hsl(var(--text-secondary))] leading-relaxed">
                    {detail.department.description}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Teachers</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {detail.teachers.length}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Subjects</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {detail.subjects.length}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Sub-depts</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[hsl(var(--text-primary))]">
                      {detail.children.length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Section Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))]">
                <button
                  type="button"
                  onClick={() => setActiveTab('teachers')}
                  className={`flex-1 h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'teachers'
                      ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  Teachers ({detail.teachers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('subjects')}
                  className={`flex-1 h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'subjects'
                      ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  Subjects ({detail.subjects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('subdepartments')}
                  className={`flex-1 h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'subdepartments'
                      ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  Sub-depts ({detail.children.length})
                </button>
              </div>

              {/* Teachers Tab */}
              {activeTab === 'teachers' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedTeacherId}
                      onChange={(e) => setSelectedTeacherId(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">Select teacher to assign…</option>
                      {detail.availableTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                          {t.email ? ` (${t.email})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedTeacherId || busyAction === 'assign-teacher'}
                      onClick={handleAssignTeacher}
                      className="h-10 px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Assign
                    </button>
                  </div>

                  {detail.teachers.length === 0 ? (
                    <p className="text-sm text-[hsl(var(--text-tertiary))] py-6 text-center">
                      No active teachers are currently assigned to this department.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[hsl(var(--border))]">
                      {detail.teachers.map((teacher) => {
                        const isHod = teacher.id === detail.department.head_teacher_id;
                        return (
                          <li
                            key={teacher.id}
                            className="py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                                {teacher.name}
                                {isHod ? ' · Head of Department' : ''}
                              </p>
                              <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                                {[teacher.email, teacher.specialization]
                                  .filter(Boolean)
                                  .join(' · ') || 'Active Staff'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction === `remove-teacher-${teacher.id}`}
                              onClick={() => handleRemoveTeacher(teacher.id)}
                              className="h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-red-400 hover:border-red-500/30 transition-colors inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                            >
                              <UserMinus className="w-3.5 h-3.5" /> Unassign
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {/* Subjects Tab */}
              {activeTab === 'subjects' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedSubjectId}
                      onChange={(e) => setSelectedSubjectId(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">Select subject to link…</option>
                      {detail.availableSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.code ? ` (${s.code})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedSubjectId || busyAction === 'assign-subject'}
                      onClick={handleAssignSubject}
                      className="h-10 px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Link2 className="w-3.5 h-3.5" /> Link
                    </button>
                  </div>

                  {detail.subjects.length === 0 ? (
                    <p className="text-sm text-[hsl(var(--text-tertiary))] py-6 text-center">
                      No subjects are linked to this department yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[hsl(var(--border))]">
                      {detail.subjects.map((subject) => (
                        <li
                          key={subject.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                              {subject.name}
                            </p>
                            <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                              {[subject.code, subject.category].filter(Boolean).join(' · ') ||
                                'Academic Subject'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction === `unlink-subject-${subject.id}`}
                            onClick={() => handleUnlinkSubject(subject.id)}
                            className="h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-red-400 hover:border-red-500/30 transition-colors inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                          >
                            <Unlink className="w-3.5 h-3.5" /> Unlink
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Sub-departments Tab */}
              {activeTab === 'subdepartments' && (
                <div>
                  {detail.children.length === 0 ? (
                    <p className="text-sm text-[hsl(var(--text-tertiary))] py-6 text-center">
                      This department has no nested sub-departments.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[hsl(var(--border))]">
                      {detail.children.map((child) => (
                        <li
                          key={child.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                              {child.name}
                            </p>
                            <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                              {[
                                child.code || null,
                                child.head_teacher_name ? `HOD: ${child.head_teacher_name}` : 'No HOD',
                                `${child.teacher_count ?? 0} teachers`,
                                `${child.subject_count ?? 0} subjects`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onEdit(child)}
                            className="h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                          >
                            Edit
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm delete department"
    >
      <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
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
          Departments with active teachers, subjects, or sub-departments cannot be deleted until reassigned.
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 h-11 rounded-xl bg-red-500/20 border border-red-500/30 text-red-400 text-sm font-semibold hover:bg-red-500/30 transition-colors disabled:opacity-50"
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
  department,
  onInspect,
  onEdit,
  onDelete,
}: {
  department: DepartmentRecord;
  onInspect: (dept: DepartmentRecord) => void;
  onEdit: (dept: DepartmentRecord) => void;
  onDelete: (dept: DepartmentRecord) => void;
}) {
  return (
    <div className="glass-card rounded-2xl p-5 border border-[hsl(var(--border))] flex flex-col justify-between gap-4 hover:border-[hsl(var(--accent)/0.45)] transition-colors">
      <div className="space-y-2.5">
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
            {department.parent_name ? `Under ${department.parent_name}` : 'Top-level Faculty'}
            {' · '}
            {department.head_teacher_name
              ? `HOD: ${department.head_teacher_name}`
              : 'HOD Unassigned'}
          </p>
        </div>

        {department.description && (
          <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">
            {department.description}
          </p>
        )}
      </div>

      <div className="space-y-3 pt-3 border-t border-[hsl(var(--border)/0.6)]">
        <div className="flex items-center gap-4 text-xs text-[hsl(var(--text-secondary))] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
            {department.teacher_count ?? 0} teachers
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
            {department.subject_count ?? 0} subjects
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspect(department)}
            className="flex-1 h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent)/0.12)] text-xs font-semibold text-[hsl(var(--text-primary))] transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" /> Manage
          </button>
          <button
            type="button"
            onClick={() => onEdit(department)}
            aria-label={`Edit ${department.name}`}
            className="h-10 w-10 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(department)}
            aria-label={`Delete ${department.name}`}
            className="h-10 w-10 rounded-xl border border-[hsl(var(--border))] hover:bg-red-500/10 flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Hierarchy Tree Row
// ─────────────────────────────────────────────────────────────

function DepartmentTreeBranch({
  node,
  collapsed,
  onToggleCollapse,
  onInspect,
  onEdit,
  onDelete,
}: {
  node: DepartmentTreeNode<DepartmentRecord>;
  collapsed: Set<string>;
  onToggleCollapse: (id: string) => void;
  onInspect: (dept: DepartmentRecord) => void;
  onEdit: (dept: DepartmentRecord) => void;
  onDelete: (dept: DepartmentRecord) => void;
}) {
  const { department, children, depth } = node;
  const hasChildren = children.length > 0;
  const isCollapsed = collapsed.has(department.id);

  return (
    <>
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 px-4 hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors border-b border-[hsl(var(--border)/0.6)]"
        style={{ paddingLeft: `${16 + depth * 24}px` }}
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleCollapse(department.id)}
              aria-label={isCollapsed ? 'Expand sub-departments' : 'Collapse sub-departments'}
              className="h-8 w-8 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0 text-[hsl(var(--text-tertiary))]"
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          ) : (
            <span className="h-8 w-8 flex items-center justify-center shrink-0 text-[hsl(var(--text-tertiary))]">
              {depth > 0 ? '↳' : '•'}
            </span>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="text-xs font-mono font-semibold text-[hsl(var(--accent))]">
                {department.code || 'DEPT'}
              </span>
              <button
                type="button"
                onClick={() => onInspect(department)}
                className="text-sm font-bold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] text-left truncate"
              >
                {department.name}
              </button>
              {!department.is_active && (
                <span className="text-xs text-amber-400 font-medium">Inactive</span>
              )}
            </div>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
              {department.head_teacher_name
                ? `HOD: ${department.head_teacher_name}`
                : 'No HOD assigned'}
              {' · '}
              <span className="font-mono tabular-nums">{department.teacher_count ?? 0}</span> teachers
              {' · '}
              <span className="font-mono tabular-nums">{department.subject_count ?? 0}</span> subjects
              {hasChildren && ` · ${children.length} sub-dept${children.length === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 pl-10 sm:pl-0 shrink-0">
          <button
            type="button"
            onClick={() => onInspect(department)}
            className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent)/0.12)] text-xs font-semibold text-[hsl(var(--text-primary))] transition-colors"
          >
            Manage
          </button>
          <button
            type="button"
            onClick={() => onEdit(department)}
            aria-label={`Edit ${department.name}`}
            className="h-9 w-9 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(department)}
            aria-label={`Delete ${department.name}`}
            className="h-9 w-9 rounded-lg border border-[hsl(var(--border))] hover:bg-red-500/10 flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {hasChildren &&
        !isCollapsed &&
        children.map((childNode) => (
          <DepartmentTreeBranch
            key={childNode.department.id}
            node={childNode}
            collapsed={collapsed}
            onToggleCollapse={onToggleCollapse}
            onInspect={onInspect}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
    </>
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
  const [parentDepts, setParentDepts] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters & View Mode
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [parentFilter, setParentFilter] = useState<string>('all');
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
    const [deptsRes, teachersRes, parentDeptsRes] = await Promise.all([
      getDepartments(tenant, { limit: 500 }),
      getDepartmentTeachers(tenant),
      getParentDepartments(tenant),
    ]);

    if (deptsRes.success) {
      setDepartments(deptsRes.data);
    } else if (deptsRes.error) {
      showNotification('error', deptsRes.error);
    }
    if (teachersRes.success) setTeachers(teachersRes.data);
    if (parentDeptsRes.success) setParentDepts(parentDeptsRes.data);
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

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((dept) => {
      if (statusFilter === 'active' && !dept.is_active) return false;
      if (statusFilter === 'inactive' && dept.is_active) return false;
      if (parentFilter === 'root' && dept.parent_id !== null) return false;
      if (parentFilter !== 'all' && parentFilter !== 'root' && dept.parent_id !== parentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.code.toLowerCase().includes(q) ||
        (dept.head_teacher_name || '').toLowerCase().includes(q) ||
        (dept.description || '').toLowerCase().includes(q)
      );
    });
  }, [departments, search, statusFilter, parentFilter]);

  const treeNodes = useMemo(
    () => buildDepartmentTree(filteredDepartments),
    [filteredDepartments]
  );

  const stats = useMemo(() => {
    const active = departments.filter((d) => d.is_active).length;
    const withHod = departments.filter((d) => Boolean(d.head_teacher_id)).length;
    const totalTeachers = departments.reduce((acc, d) => acc + (d.teacher_count ?? 0), 0);
    const totalSubjects = departments.reduce((acc, d) => acc + (d.subject_count ?? 0), 0);
    return {
      total: departments.length,
      active,
      withHod,
      vacantHod: departments.length - withHod,
      totalTeachers,
      totalSubjects,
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
    <div className="space-y-6 max-w-[1440px] mx-auto animate-fade-in w-full pb-12">
      {/* Toast Notification */}
      {notification && (
        <div
          role="status"
          className={`fixed top-4 right-4 z-[60] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold ${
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
        <div className="space-y-1.5">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Academic Departments &amp; Faculties
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Organize faculties, appoint heads of department, and allocate teaching staff and subjects.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredDepartments.length === 0}
            className="h-11 px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setIsAddOpen(true);
            }}
            className="flex-1 sm:flex-initial h-11 px-5 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs sm:text-sm font-semibold shadow-sm transition-opacity inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" /> Create Department
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Total Departments</p>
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
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Assigned Teachers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.totalTeachers}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            Active faculty members
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Linked Subjects</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[hsl(var(--text-primary))] mt-1">
            {stats.totalSubjects}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
            Mapped to departments
          </p>
        </div>
      </div>

      {/* Filters & View Toolbar */}
      <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-col sm:flex-row flex-1 gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search departments by name, code, or HOD..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>

          <select
            aria-label="Filter by parent faculty"
            value={parentFilter}
            onChange={(e) => setParentFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          >
            <option value="all">All Levels</option>
            <option value="root">Top-level Faculties Only</option>
            {parentDepts.map((p) => (
              <option key={p.id} value={p.id}>
                Under: {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          {/* Status segmented filter */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))]">
            {(['all', 'active', 'inactive'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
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
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'hierarchy'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tree</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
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
              className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card rounded-2xl p-5 animate-pulse border border-[hsl(var(--border))]">
              <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/3 mb-3" />
              <div className="h-5 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4 mb-2" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredDepartments.length === 0 ? (
        <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-12 sm:p-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-7 h-7 text-[hsl(var(--accent))]" />
          </div>
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-1.5">
            No departments match your filters
          </h3>
          <p className="text-sm text-[hsl(var(--text-secondary))] mb-6">
            {departments.length > 0
              ? 'Try clearing your search or status filter.'
              : 'Start building your school faculty structure by creating your first department.'}
          </p>
          {departments.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsAddOpen(true);
              }}
              className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Add First Department
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setParentFilter('all');
              }}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'hierarchy' ? (
        <div className="glass-card rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
          {treeNodes.map((node) => (
            <DepartmentTreeBranch
              key={node.department.id}
              node={node}
              collapsed={collapsedNodes}
              onToggleCollapse={toggleNodeCollapse}
              onInspect={(dept) => setInspectingDeptId(dept.id)}
              onEdit={(dept) => {
                setModalError(null);
                setEditingDepartment(dept);
              }}
              onDelete={setDeletingDepartment}
            />
          ))}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDepartments.map((dept) => (
            <DepartmentCard
              key={dept.id}
              department={dept}
              onInspect={(d) => setInspectingDeptId(d.id)}
              onEdit={(d) => {
                setModalError(null);
                setEditingDepartment(d);
              }}
              onDelete={setDeletingDepartment}
            />
          ))}
        </div>
      ) : (
        <div className="glass-card rounded-2xl border border-[hsl(var(--border))] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-tertiary))]">
                <th className="py-3.5 px-4">Code</th>
                <th className="py-3.5 px-4">Department</th>
                <th className="py-3.5 px-4">Parent Faculty</th>
                <th className="py-3.5 px-4">Head of Department</th>
                <th className="py-3.5 px-4 text-right">Teachers</th>
                <th className="py-3.5 px-4 text-right">Subjects</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Created</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border)/0.6)] text-sm">
              {filteredDepartments.map((dept) => (
                <tr key={dept.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-[hsl(var(--accent))]">
                    {dept.code || '—'}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[hsl(var(--text-primary))]">
                    <button
                      type="button"
                      onClick={() => setInspectingDeptId(dept.id)}
                      className="hover:text-[hsl(var(--accent))] text-left"
                    >
                      {dept.name}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs text-[hsl(var(--text-secondary))]">
                    {dept.parent_name || 'Top-level'}
                  </td>
                  <td className="py-3 px-4 text-xs text-[hsl(var(--text-secondary))]">
                    {dept.head_teacher_name || 'Unassigned'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {dept.teacher_count ?? 0}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                    {dept.subject_count ?? 0}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    <span className={dept.is_active ? 'text-emerald-400' : 'text-amber-400'}>
                      {dept.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                    {formatDateSafe(dept.created_at)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectingDeptId(dept.id)}
                        className="h-8 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))]"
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
                        className="h-8 w-8 rounded-lg border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--text-secondary))]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingDepartment(dept)}
                        aria-label={`Delete ${dept.name}`}
                        className="h-8 w-8 rounded-lg border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--text-secondary))] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      <DepartmentFormModal
        isOpen={isAddOpen}
        onClose={() => {
          setModalError(null);
          setIsAddOpen(false);
        }}
        onSubmit={handleCreate}
        teachers={teachers}
        parentDepartments={parentDepts}
        saving={saving}
        errorMsg={modalError}
        mode="create"
      />

      {/* Edit Modal */}
      {editingDepartment && (
        <DepartmentFormModal
          isOpen={true}
          onClose={() => {
            setModalError(null);
            setEditingDepartment(null);
          }}
          onSubmit={handleUpdate}
          initialData={{
            name: editingDepartment.name,
            code: editingDepartment.code,
            head_teacher_id: editingDepartment.head_teacher_id,
            parent_id: editingDepartment.parent_id,
            description: editingDepartment.description,
            is_active: editingDepartment.is_active,
          }}
          teachers={teachers}
          parentDepartments={parentDepts}
          saving={saving}
          errorMsg={modalError}
          mode="edit"
          excludeId={editingDepartment.id}
        />
      )}

      {/* Detail & Assignments Drawer */}
      <DepartmentDetailDrawer
        tenantSlug={tenant}
        departmentId={inspectingDeptId}
        onClose={() => setInspectingDeptId(null)}
        onEdit={(dept) => {
          setModalError(null);
          setEditingDepartment(dept);
        }}
        onRefresh={loadData}
        notify={showNotification}
      />

      {/* Delete Confirm Modal */}
      <DeleteConfirmModal
        isOpen={!!deletingDepartment}
        onClose={() => setDeletingDepartment(null)}
        onConfirm={handleDelete}
        department={deletingDepartment}
        loading={saving}
      />
    </div>
  );
}