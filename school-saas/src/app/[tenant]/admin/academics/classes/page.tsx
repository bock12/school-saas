'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  GraduationCap, Plus, Search, ArrowLeft, X, Edit3, Trash2,
  Loader2, AlertCircle, CheckCircle2, Layers
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getClassesRegistry,
  saveClassLevel,
  deleteClassLevel,
  addClassSection,
  updateClassSection,
  deleteClassSection,
  type ClassRecord,
  type ClassSectionItem,
  type ClassTeacherOption,
} from '@/app/actions/academics-hub';

const ACADEMIC_TIERS = [
  'Pre-Primary / Nursery',
  'Primary School',
  'Junior Secondary',
  'Senior Secondary',
  'TVET / Technical',
];

export default function ClassesPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [teachers, setTeachers] = useState<ClassTeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  // Class create/edit modal
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [savingClass, setSavingClass] = useState(false);
  const [classForm, setClassForm] = useState({
    id: '',
    name: '',
    short_name: '',
    level: 'Senior Secondary',
    capacity: 40,
    sort_order: 0,
    supervisor_teacher_id: '',
  });

  // Add / edit section arm modal
  const [sectionTarget, setSectionTarget] = useState<ClassRecord | null>(null);
  const [editingSection, setEditingSection] = useState<ClassSectionItem | null>(null);
  const [savingSection, setSavingSection] = useState(false);
  const [sectionForm, setSectionForm] = useState({
    name: '',
    capacity: 40,
    class_teacher_id: '',
  });

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'class' | 'section'; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const res = await getClassesRegistry(tenant);
    if (res.success) {
      setClasses(res.data);
      setTeachers(res.teachers);
      setMigrationNotice(res.migrationNotice || null);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to load classes.' });
    }
    setLoading(false);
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

  const filtered = classes.filter(c => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.level.toLowerCase().includes(q) ||
      (c.supervisor_name || '').toLowerCase().includes(q) ||
      c.sections.some(s => s.name.toLowerCase().includes(q))
    );
  });

  const openCreateClass = () => {
    setClassForm({
      id: '',
      name: '',
      short_name: '',
      level: 'Senior Secondary',
      capacity: 40,
      sort_order: classes.length + 1,
      supervisor_teacher_id: '',
    });
    setIsClassModalOpen(true);
  };

  const openEditClass = (cls: ClassRecord) => {
    setClassForm({
      id: cls.id,
      name: cls.name,
      short_name: cls.short_name || '',
      level: cls.level || 'Senior Secondary',
      capacity: cls.capacity,
      sort_order: cls.sort_order,
      supervisor_teacher_id: cls.supervisor_teacher_id || '',
    });
    setIsClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classForm.name.trim()) return;
    setSavingClass(true);
    setFeedback(null);
    const selectedTeacher = teachers.find(t => t.id === classForm.supervisor_teacher_id);
    const res = await saveClassLevel(tenant, {
      id: classForm.id || undefined,
      name: classForm.name,
      short_name: classForm.short_name || undefined,
      level: classForm.level,
      capacity: classForm.capacity,
      sort_order: classForm.sort_order,
      supervisor_teacher_id: classForm.supervisor_teacher_id || null,
      supervisor_name: selectedTeacher?.full_name || undefined,
    });
    setSavingClass(false);
    if (res.success) {
      setIsClassModalOpen(false);
      setFeedback({ type: 'success', message: classForm.id ? 'Class level updated.' : 'Class level created.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save class level.' });
    }
  };

  const openAddSectionModal = (cls: ClassRecord) => {
    setEditingSection(null);
    setSectionTarget(cls);
    setSectionForm({ name: '', capacity: 40, class_teacher_id: '' });
  };

  const openEditSectionModal = (cls: ClassRecord, sec: ClassSectionItem) => {
    setEditingSection(sec);
    setSectionTarget(cls);
    setSectionForm({
      name: sec.name,
      capacity: sec.capacity,
      class_teacher_id: sec.class_teacher_id || '',
    });
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTarget || !sectionForm.name.trim()) return;
    setSavingSection(true);
    setFeedback(null);
    const res = editingSection
      ? await updateClassSection(tenant, {
          id: editingSection.id,
          name: sectionForm.name,
          capacity: sectionForm.capacity,
          class_teacher_id: sectionForm.class_teacher_id || null,
        })
      : await addClassSection(tenant, {
          class_id: sectionTarget.id,
          name: sectionForm.name,
          capacity: sectionForm.capacity,
          class_teacher_id: sectionForm.class_teacher_id || null,
        });
    setSavingSection(false);
    if (res.success) {
      const wasEdit = Boolean(editingSection);
      setSectionTarget(null);
      setEditingSection(null);
      setSectionForm({ name: '', capacity: 40, class_teacher_id: '' });
      setFeedback({ type: 'success', message: wasEdit ? 'Section arm updated.' : 'Section arm added.' });
      await loadData();
    } else {
      setFeedback({
        type: 'error',
        message: res.error || (editingSection ? 'Could not update section arm.' : 'Could not add section arm.'),
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res =
      deleteTarget.kind === 'class'
        ? await deleteClassLevel(tenant, deleteTarget.id)
        : await deleteClassSection(tenant, deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `${deleteTarget.kind === 'class' ? 'Class' : 'Section'} deleted.` });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Delete failed.' });
    }
  };

  const totalSections = classes.reduce((sum, c) => sum + c.sections.length, 0);
  const totalEnrolled = classes.reduce((sum, c) => sum + c.enrollment_count, 0);
  const totalCapacity = classes.reduce((sum, c) => sum + c.capacity, 0);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1600px] mx-auto animate-fade-in w-full pb-10 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="space-y-1 min-w-0">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <GraduationCap className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
            <span>Classes &amp; Grade Levels</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Manage grade levels, section arms, capacities, and class supervisors stored in your school registry.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateClass}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create Grade Level
        </button>
      </div>

      {migrationNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{migrationNotice}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notification">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: 'Grade Levels', value: classes.length },
          { label: 'Section Arms', value: totalSections },
          { label: 'Enrolled Students', value: totalEnrolled },
          { label: 'Total Capacity', value: totalCapacity },
        ].map(stat => (
          <div key={stat.label} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 sm:p-4">
            <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">{stat.label}</p>
            <p className="text-lg sm:text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums mt-1">{stat.value.toLocaleString()}</p>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] pointer-events-none" />
        <input
          type="search"
          placeholder="Search classes, tiers, section arms, or supervisors..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full min-h-[44px] sm:min-h-[40px] pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-base sm:text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-16 flex items-center justify-center gap-2 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading classes registry…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2.5">
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
            {classes.length === 0 ? 'No grade levels created yet' : 'No matching grade levels'}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            {classes.length === 0
              ? 'Create your first grade level (e.g. JSS 1, SS 1) and then add section arms.'
              : 'Try adjusting your search filter.'}
          </p>
          {classes.length === 0 && (
            <button
              type="button"
              onClick={openCreateClass}
              className="mt-1 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Create Grade Level
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)]">
                    {['Class Level', 'Tier / Division', 'Supervisor', 'Section Arms', 'Enrollment', 'Actions'].map(h => (
                      <th key={h} className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)] text-xs">
                  {filtered.map(c => {
                    const percent = c.capacity > 0 ? Math.min(100, Math.round((c.enrollment_count / c.capacity) * 100)) : 0;
                    return (
                      <tr key={c.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 font-bold text-sm text-[hsl(var(--text-primary))]">
                            <GraduationCap className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                            <span>{c.name}</span>
                            {c.short_name && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]">
                                {c.short_name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-[hsl(var(--text-secondary))] font-medium">{c.level}</td>
                        <td className="px-5 py-4 text-[hsl(var(--text-primary))] font-semibold">
                          {c.supervisor_name || <span className="text-[hsl(var(--text-tertiary))] font-normal">Unassigned</span>}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {c.sections.map(sec => (
                              <span
                                key={sec.id}
                                title={`${sec.name} · ${sec.enrollment_count}/${sec.capacity}${sec.class_teacher_name ? ` · Form Master: ${sec.class_teacher_name}` : ''}`}
                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]"
                              >
                                <span>{sec.name}</span>
                                <span className="text-[10px] text-[hsl(var(--text-tertiary))] tabular-nums">
                                  {sec.enrollment_count}/{sec.capacity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openEditSectionModal(c, sec)}
                                  aria-label={`Edit section ${sec.name}`}
                                  className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))]"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ kind: 'section', id: sec.id, label: `${c.name} ${sec.name}` })}
                                  aria-label={`Remove section ${sec.name}`}
                                  className="text-[hsl(var(--text-tertiary))] hover:text-rose-500"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                            <button
                              type="button"
                              onClick={() => openAddSectionModal(c)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border border-dashed border-[hsl(var(--accent)/0.5)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.1)]"
                            >
                              <Plus className="w-3 h-3" /> Arm
                            </button>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2.5 tabular-nums">
                            <div className="h-1.5 w-20 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                              <div className="h-full bg-[hsl(var(--accent))]" style={{ width: `${percent}%` }} />
                            </div>
                            <span className="font-bold text-[hsl(var(--text-primary))] whitespace-nowrap">
                              {c.enrollment_count}/{c.capacity} ({percent}%)
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditClass(c)}
                              aria-label={`Edit ${c.name}`}
                              className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'class', id: c.id, label: c.name })}
                              aria-label={`Delete ${c.name}`}
                              className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <Trash2 className="w-4 h-4" />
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

          {/* Mobile Card Grid View */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map(c => {
              const percent = c.capacity > 0 ? Math.min(100, Math.round((c.enrollment_count / c.capacity) * 100)) : 0;
              return (
                <div key={c.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-black text-base text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <span className="truncate">{c.name}</span>
                      </h3>
                      <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 truncate">
                        {c.level} · {c.supervisor_name || 'No supervisor'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditClass(c)}
                        aria-label={`Edit ${c.name}`}
                        className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'class', id: c.id, label: c.name })}
                        aria-label={`Delete ${c.name}`}
                        className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {c.sections.map(sec => (
                      <span
                        key={sec.id}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]"
                      >
                        <Layers className="w-3 h-3" /> {sec.name}
                        <span className="text-[10px] text-[hsl(var(--text-tertiary))] tabular-nums">
                          {sec.enrollment_count}/{sec.capacity}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditSectionModal(c, sec)}
                          aria-label={`Edit section ${sec.name}`}
                        >
                          <Edit3 className="w-3 h-3 text-[hsl(var(--text-tertiary))]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'section', id: sec.id, label: `${c.name} ${sec.name}` })}
                          aria-label={`Remove section ${sec.name}`}
                        >
                          <X className="w-3 h-3 text-[hsl(var(--text-tertiary))]" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => openAddSectionModal(c)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border border-dashed border-[hsl(var(--accent)/0.5)] text-[hsl(var(--accent))]"
                    >
                      <Plus className="w-3 h-3" /> Add Arm
                    </button>
                  </div>

                  <div className="pt-2.5 border-t border-[hsl(var(--border)/0.6)] flex items-center justify-between text-xs font-bold tabular-nums">
                    <span className="text-[hsl(var(--text-secondary))]">Enrollment</span>
                    <span className="text-[hsl(var(--text-primary))]">
                      {c.enrollment_count} / {c.capacity} ({percent}%)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Create / Edit Class Level Modal */}
      {isClassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleSaveClass}
            className="w-full sm:max-w-md max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                {classForm.id ? 'Edit Grade Level' : 'Create Grade Level'}
              </h3>
              <button type="button" onClick={() => setIsClassModalOpen(false)} aria-label="Close" className="p-1.5 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Grade Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. SS 1"
                    value={classForm.name}
                    onChange={e => setClassForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Short Code</label>
                  <input
                    type="text"
                    placeholder="SS1"
                    value={classForm.short_name}
                    onChange={e => setClassForm(p => ({ ...p, short_name: e.target.value.toUpperCase() }))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-mono font-bold text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Academic Tier</label>
                <select
                  value={classForm.level}
                  onChange={e => setClassForm(p => ({ ...p, level: e.target.value }))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]"
                >
                  {ACADEMIC_TIERS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Default Capacity</label>
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={classForm.capacity}
                    onChange={e => setClassForm(p => ({ ...p, capacity: Number(e.target.value) || 40 }))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Sort Order</label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={classForm.sort_order}
                    onChange={e => setClassForm(p => ({ ...p, sort_order: Number(e.target.value) || 0 }))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Grade Supervisor</label>
                <select
                  value={classForm.supervisor_teacher_id}
                  onChange={e => setClassForm(p => ({ ...p, supervisor_teacher_id: e.target.value }))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]"
                >
                  <option value="">Unassigned</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setIsClassModalOpen(false)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingClass}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-60"
              >
                {savingClass && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {classForm.id ? 'Update Class' : 'Save Grade Level'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Section Arm Modal */}
      {sectionTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleSaveSection}
            className="w-full sm:max-w-md flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                {editingSection ? `Edit Section Arm — ${sectionTarget.name}` : `Add Section Arm — ${sectionTarget.name}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSectionTarget(null);
                  setEditingSection(null);
                }}
                aria-label="Close"
                className="p-1.5 text-[hsl(var(--text-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Arm Name *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Science, Arts, Arm A"
                  value={sectionForm.name}
                  onChange={e => setSectionForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={sectionForm.capacity}
                  onChange={e => setSectionForm(p => ({ ...p, capacity: Number(e.target.value) || 40 }))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Form Master / Class Teacher</label>
                <select
                  value={sectionForm.class_teacher_id}
                  onChange={e => setSectionForm(p => ({ ...p, class_teacher_id: e.target.value }))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]"
                >
                  <option value="">Unassigned</option>
                  {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => {
                  setSectionTarget(null);
                  setEditingSection(null);
                }}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingSection} className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-60">
                {savingSection && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingSection ? 'Update Section Arm' : 'Add Section Arm'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
              Delete {deleteTarget.kind === 'class' ? 'Grade Level' : 'Section Arm'}?
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Are you sure you want to remove <strong>{deleteTarget.label}</strong>? Records with active student enrollments are protected from deletion.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">
                Cancel
              </button>
              <button type="button" disabled={deleting} onClick={handleConfirmDelete} className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60">
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
