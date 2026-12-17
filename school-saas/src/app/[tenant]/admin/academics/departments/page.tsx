'use client';

import React, { useState, useEffect, useTransition, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Building2, Search, Plus, X, ArrowLeft, FolderOpen, CheckCircle2, AlertCircle,
  Users, Trash2, Edit, AlertTriangle, ShieldX
} from 'lucide-react';
import {
  getDepartments, createDepartment, updateDepartment, deleteDepartment,
  getDepartmentTeachers, getParentDepartments,
  DepartmentRecord, DepartmentPayload
} from '@/app/actions/departments';

// ─────────────────────────────────────────────────────────────
// Empty Form Template
// ─────────────────────────────────────────────────────────────

const EMPTY_FORM: DepartmentPayload = {
  name: '',
  code: '',
  head_teacher_id: null,
  parent_id: null,
  description: null,
  is_active: true,
};

// ─────────────────────────────────────────────────────────────
// Department Form Modal Component
// ─────────────────────────────────────────────────────────────

function DepartmentFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  teachers,
  parentDepartments,
  saving,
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
  mode?: 'create' | 'edit';
  excludeId?: string;
}) {
  const [form, setForm] = useState<DepartmentPayload>({ ...EMPTY_FORM, ...initialData });

  useEffect(() => {
    setForm({ ...EMPTY_FORM, ...initialData });
  }, [initialData, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.15)]">
              <Building2 className="w-5 h-5 text-[hsl(var(--accent))]" />
            </div>
            <div>
              <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                {mode === 'create' ? 'Create Academic Department' : 'Edit Department'}
              </h2>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Add new faculty structure or modify existing department details</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors">
            <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </button>
        </div>

        <form
          onSubmit={async e => { e.preventDefault(); await onSubmit(form); }}
          className="p-6 space-y-5"
        >
          {/* Name + Code */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Department Name *</label>
              <input
                required
                type="text"
                value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Science & Mathematics Faculty"
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Department Code</label>
              <input
                type="text"
                value={form.code || ''}
                onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="e.g. SCIMAT (auto-generated if blank)"
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
          </div>

          {/* Head of Department + Parent Department */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Head of Department</label>
              <select
                value={form.head_teacher_id || ''}
                onChange={e => setForm(p => ({ ...p, head_teacher_id: e.target.value || undefined }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">No Head of Department</option>
                {teachers.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Parent Faculty</label>
              <select
                value={form.parent_id || ''}
                onChange={e => setForm(p => ({ ...p, parent_id: e.target.value || undefined }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">Top-level Faculty</option>
                {parentDepartments.filter(d => d.id !== excludeId).map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Description</label>
            <textarea
              value={form.description || ''}
              onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
              rows={2}
              placeholder="Brief description of this department's purpose and scope..."
              className="w-full px-4 py-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold disabled:opacity-50 transition-opacity hover:opacity-90"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-red-500/10">
            <ShieldX className="w-5 h-5 text-red-400" />
          </div>
          <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Department</h3>
        </div>
        <p className="text-sm text-[hsl(var(--text-secondary))]">
          Are you sure you want to delete <strong className="text-[hsl(var(--text-primary))]">{department.name}</strong>?
        </p>
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 text-xs text-amber-700">
          <strong>Warning:</strong> This action is permanent. The department cannot be restored if deleted.
        </div>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 h-11 rounded-2xl bg-red-500/20 border border-red-500/30 text-red-400 text-sm font-bold hover:bg-red-500/30 transition-colors disabled:opacity-50"
          >
            {loading ? 'Deleting…' : 'Delete Department'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Department Card Component
// ─────────────────────────────────────────────────────────────

function DepartmentCard({
  department,
  tenant,
  onEdit,
  onDelete,
}: {
  department: DepartmentRecord;
  tenant: string;
  onEdit: (dept: DepartmentRecord) => void;
  onDelete: (dept: DepartmentRecord) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="glass-card rounded-3xl p-5 space-y-3.5 hover:shadow-lg transition-all group">
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap mb-1">
            {department.code && (
              <span className="text-[10px] font-black font-mono text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.08)] px-2 py-0.5 rounded-lg">
                {department.code}
              </span>
            )}
            {department.head_teacher_name && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center gap-1">
                <Users className="w-2.5 h-2.5" />
                HOD
              </span>
            )}
          </div>
          <h3 className="text-sm font-black text-[hsl(var(--text-primary))] leading-tight line-clamp-2">
            {department.name}
          </h3>
          {department.parent_name && (
            <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
              ↳ {department.parent_name}
            </p>
          )}
        </div>

        {/* Menu */}
        <div className="relative flex-shrink-0">
          <button
            onClick={() => setMenuOpen(p => !p)}
            className="p-1.5 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors opacity-0 group-hover:opacity-100"
          >
            <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-20 w-40 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-xl py-1.5 overflow-hidden">
              <button
                onClick={() => { setMenuOpen(false); onEdit(department); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors text-left"
              >
                <Edit className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => { setMenuOpen(false); onDelete(department); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-red-400 hover:bg-red-500/10 transition-colors text-left"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-3 text-xs text-[hsl(var(--text-secondary))]">
        {department.head_teacher_name && (
          <span className="font-bold text-[hsl(var(--text-primary))]">
            HOD: {department.head_teacher_name}
          </span>
        )}
        <span className="flex items-center gap-1">
          <Users className="w-3 h-3" /> {department.teacher_count || 0} teachers
        </span>
      </div>

      {/* Footer */}
      <div className="pt-2 border-t border-[hsl(var(--border)/0.5)] text-xs">
        <span className="text-[hsl(var(--text-tertiary))]">
          Created: {new Date(department.created_at).toLocaleDateString()}
        </span>
      </div>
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
  const [total, setTotal] = useState(0);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [parentDepts, setParentDepts] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);

  // Filters
  const [search, setSearch] = useState('');

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<DepartmentRecord | null>(null);
  const [deletingDepartment, setDeletingDepartment] = useState<DepartmentRecord | null>(null);

  // Notification state
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    const [deptsRes, teachersRes, parentDeptsRes] = await Promise.all([
      getDepartments(tenant, { search: search || undefined }),
      getDepartmentTeachers(tenant),
      getParentDepartments(tenant),
    ]);

    if (deptsRes.success) {
      setDepartments(deptsRes.data);
      setTotal(deptsRes.total);
    }
    if (teachersRes.success) setTeachers(teachersRes.data);
    if (parentDeptsRes.success) setParentDepts(parentDeptsRes.data);
    setLoading(false);
  }, [tenant, search]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleCreate = async (payload: DepartmentPayload) => {
    setSaving(true);
    const res = await createDepartment(tenant, payload);
    setSaving(false);
    if (res.success) {
      setIsAddOpen(false);
      showNotification('success', `Department "${payload.name}" created successfully.`);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to create department.');
    }
  };

  const handleUpdate = async (payload: DepartmentPayload) => {
    if (!editingDepartment) return;
    setSaving(true);
    const res = await updateDepartment(tenant, editingDepartment.id, payload);
    setSaving(false);
    if (res.success) {
      setEditingDepartment(null);
      showNotification('success', 'Department updated.');
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to update department.');
    }
  };

  const handleDelete = async () => {
    if (!deletingDepartment) return;
    const res = await deleteDepartment(tenant, deletingDepartment.id);
    setDeletingDepartment(null);
    if (res.success) {
      showNotification('success', 'Department deleted.');
      loadData();
    } else if (res.blocked) {
      showNotification('error', res.reason || 'Cannot delete this department.');
    } else {
      showNotification('error', res.error || 'Failed to delete department.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1680px] mx-auto animate-fade-in w-full pb-10">

      {/* Notification */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-bold transition-all ${
          notification.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            : 'bg-red-500/10 border-red-500/30 text-red-400'
        }`}>
          {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notification.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[hsl(var(--border))]">
        <div className="space-y-1">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <Building2 className="w-7 h-7 text-[hsl(var(--accent))]" />
            Academic Departments & Faculties
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            {total} department{total !== 1 ? 's' : ''} · Manage organizational structure and teaching allocations
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity w-full sm:w-auto self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Create Department
        </button>
      </div>

      {/* Search Filter */}
      <div className="glass-card p-4 rounded-3xl">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search departments by name, code, or HOD..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card rounded-3xl p-5 animate-pulse">
              <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4 mb-3" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2 mb-2" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-2/3" />
            </div>
          ))}
        </div>
      ) : departments.length === 0 ? (
        <div className="glass-card rounded-3xl p-16 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-8 h-8 text-[hsl(var(--accent))]" />
          </div>
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-2">No departments found</h3>
          <p className="text-sm text-[hsl(var(--text-secondary))] mb-6">
            {search
              ? 'Try adjusting your search terms'
              : 'Start building your academic structure by creating departments'}
          </p>
          {!search && (
            <button
              onClick={() => setIsAddOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Add Your First Department
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {departments.map(dept => (
            <DepartmentCard
              key={dept.id}
              department={dept}
              tenant={tenant}
              onEdit={setEditingDepartment}
              onDelete={setDeletingDepartment}
            />
          ))}
        </div>
      )}

      {/* Create Modal */}
      <DepartmentFormModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSubmit={handleCreate}
        teachers={teachers}
        parentDepartments={parentDepts}
        saving={saving}
        mode="create"
      />

      {/* Edit Modal */}
      {editingDepartment && (
        <DepartmentFormModal
          isOpen={true}
          onClose={() => setEditingDepartment(null)}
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
          mode="edit"
          excludeId={editingDepartment.id}
        />
      )}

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