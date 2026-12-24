'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Plus,
  Search,
  Building2,
  Users,
  BookOpen,
  GitBranch,
  ArrowUpRight,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getDepartments,
  getDepartmentTeachers,
  getParentDepartments,
  createDepartment,
  type DepartmentRecord,
  type DepartmentPayload,
} from '@/app/actions/departments';

export default function StaffDepartmentsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [parentDepts, setParentDepts] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Quick Create Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [form, setForm] = useState<DepartmentPayload>({
    name: '',
    code: '',
    head_teacher_id: null,
    parent_id: null,
    description: null,
    is_active: true,
  });

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const [deptRes, teacherRes, parentRes] = await Promise.all([
      getDepartments(tenant, { limit: 500 }),
      getDepartmentTeachers(tenant),
      getParentDepartments(tenant),
    ]);

    if (deptRes.success) {
      setDepartments(deptRes.data);
    } else {
      setErrorMsg(deptRes.error || 'Failed to load departments.');
    }
    if (teacherRes.success) setTeachers(teacherRes.data);
    if (parentRes.success) setParentDepts(parentRes.data);
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadData();
      }
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((d) => {
      if (statusFilter === 'active' && !d.is_active) return false;
      if (statusFilter === 'inactive' && d.is_active) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.head_teacher_name || '').toLowerCase().includes(q)
      );
    });
  }, [departments, search, statusFilter]);

  const activeCount = useMemo(
    () => departments.filter((d) => d.is_active).length,
    [departments]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    const res = await createDepartment(tenant, form);
    setSaving(false);
    if (res.success) {
      setIsModalOpen(false);
      setForm({
        name: '',
        code: '',
        head_teacher_id: null,
        parent_id: null,
        description: null,
        is_active: true,
      });
      setToast(`Department "${form.name.trim()}" created.`);
      setTimeout(() => setToast(null), 4000);
      await loadData();
    } else {
      setModalError(res.error || 'Could not create department.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Departmental Org Structure"
        subtitle="Real-time view of school departments, appointed heads of department, teaching staff counts, and linked subjects."
        badge={`${activeCount} Active Department${activeCount === 1 ? '' : 's'}`}
        actionButton={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Link
              href={`/${tenant}/admin/academics/departments`}
              className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5"
            >
              <span>Manage Structure</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsModalOpen(true);
              }}
              className="flex-1 sm:flex-initial h-10 inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Create Department</span>
            </button>
          </div>
        }
      />

      {toast && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-semibold text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter toolbar */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search departments by name, code, or head of department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] self-start sm:self-auto">
          {(['active', 'all', 'inactive'] as const).map((st) => (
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
      </div>

      {/* Department Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))] animate-pulse space-y-4"
            >
              <div className="h-5 w-1/2 bg-[hsl(var(--bg-tertiary))] rounded-lg" />
              <div className="h-4 w-1/3 bg-[hsl(var(--bg-tertiary))] rounded-lg" />
              <div className="h-16 bg-[hsl(var(--bg-tertiary))] rounded-xl" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6 text-[hsl(var(--accent))]" />
          </div>
          <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
            No departments found
          </h3>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            {departments.length === 0
              ? 'Create your school departments to organize faculty and assign Heads of Department.'
              : 'No departments matched your current search or filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {filtered.map((dept) => (
            <div
              key={dept.id}
              className="glass-card p-5 sm:p-6 rounded-2xl border border-[hsl(var(--border))] space-y-4 hover:border-[hsl(var(--accent)/0.45)] transition-colors flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                      <span className="font-mono font-semibold text-[hsl(var(--accent))]">
                        {dept.code || 'DEPT'}
                      </span>
                      {dept.parent_name && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{dept.parent_name}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))] mt-1">
                      {dept.name}
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                      Head of Department:{' '}
                      <strong className="text-[hsl(var(--text-primary))]">
                        {dept.head_teacher_name || 'Unassigned'}
                      </strong>
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      dept.is_active ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {dept.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {/* Live Rollups */}
                <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">
                      Faculty Staff
                    </span>
                    <p className="font-bold font-mono tabular-nums text-sm text-[hsl(var(--text-primary))] mt-0.5 flex items-center justify-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                      {dept.teacher_count ?? 0}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">
                      Subjects
                    </span>
                    <p className="font-bold font-mono tabular-nums text-sm text-[hsl(var(--text-primary))] mt-0.5 flex items-center justify-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                      {dept.subject_count ?? 0}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)]">
                    <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">
                      Sub-depts
                    </span>
                    <p className="font-bold font-mono tabular-nums text-sm text-[hsl(var(--text-primary))] mt-0.5 flex items-center justify-center gap-1">
                      <GitBranch className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                      {dept.child_count ?? 0}
                    </p>
                  </div>
                </div>

                {/* Subject List Preview (unboxed clean prose) */}
                <div className="pt-1">
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Linked subjects:{' '}
                    <span className="text-[hsl(var(--text-secondary))]">
                      {dept.subject_names && dept.subject_names.length > 0
                        ? dept.subject_names.join(', ')
                        : 'No subjects linked yet'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[hsl(var(--border)/0.6)] flex items-center justify-between text-xs">
                <span className="text-[hsl(var(--text-tertiary))] truncate">
                  {dept.description || 'Academic / operational department'}
                </span>
                <Link
                  href={`/${tenant}/admin/academics/departments`}
                  className="font-semibold text-[hsl(var(--accent))] hover:underline shrink-0 ml-3"
                >
                  Open in Academics →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Department Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create department"
        >
          <div className="w-full max-w-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Create Department
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close modal"
                className="h-9 w-9 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center"
              >
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-4">
              {modalError && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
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
                    placeholder="e.g. Science Faculty"
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    Code
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={form.code}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                    }
                    placeholder="Auto if blank"
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    Head of Department
                  </label>
                  <select
                    value={form.head_teacher_id || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, head_teacher_id: e.target.value || null }))
                    }
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Unassigned</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    Parent Faculty
                  </label>
                  <select
                    value={form.parent_id || ''}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, parent_id: e.target.value || null }))
                    }
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Top-level Faculty</option>
                    {parentDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description || ''}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional department overview..."
                  className="w-full px-3 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 h-10 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || form.name.trim().length < 2}
                  className="flex-1 h-10 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
