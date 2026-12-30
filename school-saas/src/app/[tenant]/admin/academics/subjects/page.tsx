'use client';

import React, { useState, useEffect, useTransition, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  BookMarked, Search, Plus, X, ArrowLeft, Filter,
  Building2, Layers, Archive, RotateCcw, Pencil,
  CheckCircle2, AlertCircle, ChevronRight, BookOpen,
  GraduationCap, Sparkles, MoreHorizontal, Tag, Globe,
  Eye, Trash2, FolderOpen, AlertTriangle, Check, Upload,
  ChevronLeft, LayoutGrid, Download
} from 'lucide-react';
import Link from 'next/link';
import {
  getSubjects, createSubject, updateSubject, archiveSubject, restoreSubject,
  bulkCreateSubjects, getCurriculumStreams, getDepartments,
  SubjectRecord, SubjectPayload, SubjectCategory, SubjectTypeVal, CurriculumStreamRecord
} from '@/app/actions/subjects';
import { getDepartmentTeachers } from '@/app/actions/departments';

// ─────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<SubjectCategory, string> = {
  science: 'Science',
  mathematics: 'Mathematics',
  language: 'Language',
  social_science: 'Social Science',
  business: 'Business',
  technology: 'Technology',
  vocational: 'Vocational',
  creative_arts: 'Creative Arts',
  physical_education: 'Physical Education',
  general: 'General',
  other: 'Other',
};

const CATEGORY_COLORS: Record<SubjectCategory, string> = {
  science: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  mathematics: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  language: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  social_science: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  business: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  technology: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  vocational: 'bg-teal-500/10 text-teal-400 border-teal-500/20',
  creative_arts: 'bg-pink-500/10 text-pink-400 border-pink-500/20',
  physical_education: 'bg-green-500/10 text-green-400 border-green-500/20',
  general: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]',
  other: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border-[hsl(var(--border))]',
};

const EMPTY_FORM: SubjectPayload = {
  name: '',
  short_name: '',
  code: '',
  national_code: '',
  exam_board_code: '',
  description: '',
  category: 'general',
  subject_type: 'academic',
  department_id: '',
  head_teacher_id: null,
  is_elective: false,
  is_examinable: false,
  default_periods_per_week: 4,
  default_period_duration: 40,
  max_class_size: undefined,
  stream_ids: [],
};

// ─────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────

function SubjectFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  departments,
  teachers,
  streams,
  saving,
  mode = 'create',
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: SubjectPayload) => Promise<void>;
  initialData?: Partial<SubjectPayload>;
  departments: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  streams: CurriculumStreamRecord[];
  saving: boolean;
  mode?: 'create' | 'edit';
}) {
  const [form, setForm] = useState<SubjectPayload>({ ...EMPTY_FORM, ...initialData });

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

  const toggleStream = (streamId: string) => {
    setForm(p => ({
      ...p,
      stream_ids: p.stream_ids?.includes(streamId)
        ? p.stream_ids.filter(s => s !== streamId)
        : [...(p.stream_ids || []), streamId],
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.15)]">
              <BookMarked className="w-5 h-5 text-[hsl(var(--accent))]" />
            </div>
            <div>
              <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                {mode === 'create' ? 'Add New Subject' : 'Edit Subject'}
              </h2>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Master curriculum catalog entry and syllabus standards</p>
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
          {/* Name + Short Name */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Subject Name *</label>
              <input
                required
                type="text"
                value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. General Mathematics"
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Short Name</label>
              <input
                type="text"
                value={form.short_name || ''}
                onChange={e => setForm(p => ({ ...p, short_name: e.target.value }))}
                placeholder="e.g. Maths"
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
          </div>

          {/* School Code + Department + Subject Head */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">School Code</label>
              <input
                type="text"
                value={form.code || ''}
                onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="e.g. MTH101"
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Department</label>
              <select
                value={form.department_id || ''}
                onChange={e => setForm(p => ({ ...p, department_id: e.target.value || undefined }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">No Department</option>
                {departments.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Subject Head</label>
              <select
                value={form.head_teacher_id || ''}
                onChange={e => setForm(p => ({ ...p, head_teacher_id: e.target.value || null }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="">Unassigned</option>
                {teachers.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Category + Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Subject Category *</label>
              <select
                value={form.category}
                onChange={e => setForm(p => ({ ...p, category: e.target.value as SubjectCategory }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                {(Object.keys(CATEGORY_LABELS) as SubjectCategory[]).map(c => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Subject Type</label>
              <select
                value={form.subject_type}
                onChange={e => setForm(p => ({ ...p, subject_type: e.target.value as SubjectTypeVal }))}
                className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              >
                <option value="academic">Academic</option>
                <option value="vocational">Vocational</option>
                <option value="co_curricular">Co-curricular</option>
              </select>
            </div>
          </div>

          {/* Examination & National Standards */}
          <div className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black text-[hsl(var(--text-primary))] uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                  Examination &amp; National Standards
                </h4>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Configure alignment with BECE, WASSCE, or National Syllabi.</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <div
                  onClick={() => setForm(p => ({ ...p, is_examinable: !p.is_examinable }))}
                  className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${form.is_examinable ? 'bg-[hsl(var(--accent))]' : 'bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]'}`}
                >
                  <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form.is_examinable ? 'translate-x-4' : ''}`} />
                </div>
                <span className="text-xs font-bold text-[hsl(var(--text-primary))]">Public Examinable</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">WAEC / BECE Syllabus Code</label>
                <input
                  type="text"
                  value={form.exam_board_code || ''}
                  onChange={e => setForm(p => ({ ...p, exam_board_code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. WASSCE-MTH-401"
                  className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-mono font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">MBSSE / National Code</label>
                <input
                  type="text"
                  value={form.national_code || ''}
                  onChange={e => setForm(p => ({ ...p, national_code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. SL-MTH-JSS"
                  className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-mono font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Timetable Standards & Class Size */}
          <div className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-3">
            <h4 className="text-xs font-black text-[hsl(var(--text-primary))] uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
              Teaching &amp; Timetable Standards
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">Default Periods / Week</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={form.default_periods_per_week ?? 4}
                  onChange={e => setForm(p => ({ ...p, default_periods_per_week: parseInt(e.target.value) || 1 }))}
                  className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">Period Duration (mins)</label>
                <input
                  type="number"
                  min={20}
                  max={120}
                  value={form.default_period_duration ?? 40}
                  onChange={e => setForm(p => ({ ...p, default_period_duration: parseInt(e.target.value) || 40 }))}
                  className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">Max Class Size (Advisory)</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={form.max_class_size || ''}
                  onChange={e => setForm(p => ({ ...p, max_class_size: e.target.value ? parseInt(e.target.value) : undefined }))}
                  placeholder="e.g. 45"
                  className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Streams */}
          {streams.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Curriculum Streams / Faculty Association</label>
              <div className="flex flex-wrap gap-2">
                {streams.map(s => {
                  const selected = form.stream_ids?.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleStream(s.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                        selected
                          ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] text-white'
                          : 'bg-[hsl(var(--bg-tertiary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent)/0.5)]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 inline mr-1" />}{s.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">Description</label>
            <textarea
              value={form.description || ''}
              onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
              rows={2}
              placeholder="Brief description of the subject and syllabus scope..."
              className="w-full px-4 py-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>

          {/* Is Elective */}
          <label className="flex items-center gap-3 cursor-pointer">
            <div
              onClick={() => setForm(p => ({ ...p, is_elective: !p.is_elective }))}
              className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${form.is_elective ? 'bg-[hsl(var(--accent))]' : 'bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]'}`}
            >
              <div className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.is_elective ? 'translate-x-5' : ''}`} />
            </div>
            <span className="text-sm font-semibold text-[hsl(var(--text-primary))]">This is an elective subject (students choose from stream groups)</span>
          </label>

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
              {saving ? 'Saving…' : mode === 'create' ? 'Create Subject' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────

export default function SubjectsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [streams, setStreams] = useState<CurriculumStreamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [examinableFilter, setExaminableFilter] = useState('');
  const [streamFilter, setStreamFilter] = useState('');
  const [showArchived, setShowArchived] = useState<'active' | 'archived' | 'all'>('active');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 24;

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkCsv, setBulkCsv] = useState('name,code,short_name,category,subject_type,is_examinable,is_elective,default_periods_per_week\n');
  const [bulkResult, setBulkResult] = useState<{ created: number; errors: { row: number; error: string }[] } | null>(null);
  const [editingSubject, setEditingSubject] = useState<SubjectRecord | null>(null);
  const [archivingSubject, setArchivingSubject] = useState<SubjectRecord | null>(null);
  const [archiveError, setArchiveError] = useState('');
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 4000);
  };

  // Reset pagination whenever filters change
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setPage(0);
    });
    return () => {
      active = false;
    };
  }, [search, deptFilter, categoryFilter, examinableFilter, streamFilter, showArchived]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [subjectsRes, deptsRes, teachersRes, streamsRes] = await Promise.all([
      getSubjects(tenant, {
        search: search || undefined,
        department_id: deptFilter || undefined,
        category: categoryFilter || undefined,
        is_active: showArchived === 'all' ? undefined : showArchived === 'active',
        is_examinable: examinableFilter === 'examinable' ? true : examinableFilter === 'non_examinable' ? false : undefined,
        stream_id: streamFilter || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
      getDepartments(tenant),
      getDepartmentTeachers(tenant),
      getCurriculumStreams(tenant),
    ]);

    if (subjectsRes.success) { setSubjects(subjectsRes.data); setTotal(subjectsRes.total); }
    if (deptsRes.success)    setDepartments(deptsRes.data);
    if (teachersRes.success) setTeachers(teachersRes.data);
    if (streamsRes.success)  setStreams(streamsRes.data);
    setLoading(false);
  }, [tenant, search, deptFilter, categoryFilter, examinableFilter, streamFilter, showArchived, page]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const parseBulkCsv = (text: string): SubjectPayload[] => {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const header = lines[0].toLowerCase().split(',').map(h => h.trim());
    const hasHeader = header.includes('name');
    const dataLines = hasHeader ? lines.slice(1) : lines;
    const cols = hasHeader ? header : ['name', 'code', 'short_name', 'category', 'subject_type', 'is_examinable', 'is_elective', 'default_periods_per_week'];

    return dataLines.map(line => {
      const values = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
      const get = (k: string) => {
        const idx = cols.indexOf(k);
        return idx >= 0 ? (values[idx] || '') : '';
      };
      const deptName = get('department');
      const matchedDept = deptName
        ? departments.find(d => d.name.toLowerCase() === deptName.toLowerCase())
        : undefined;
      return {
        name: get('name'),
        code: get('code') || undefined,
        short_name: get('short_name') || undefined,
        category: (get('category') as SubjectCategory) || 'general',
        subject_type: (get('subject_type') as SubjectTypeVal) || 'academic',
        department_id: matchedDept?.id,
        is_examinable: ['true', 'yes', '1'].includes(get('is_examinable').toLowerCase()),
        is_elective: ['true', 'yes', '1'].includes(get('is_elective').toLowerCase()),
        default_periods_per_week: parseInt(get('default_periods_per_week'), 10) || 4,
      };
    }).filter(r => r.name);
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const rows = parseBulkCsv(bulkCsv);
    if (rows.length === 0) {
      showNotification('error', 'No valid subject rows found in CSV.');
      return;
    }
    setSaving(true);
    const res = await bulkCreateSubjects(tenant, rows);
    setSaving(false);
    setBulkResult({ created: res.created, errors: res.errors });
    if (res.created > 0) {
      showNotification('success', `Imported ${res.created} subject(s)${res.errors.length ? ` with ${res.errors.length} error(s)` : ''}.`);
      loadData();
    } else {
      showNotification('error', res.errors[0]?.error || 'Bulk import failed.');
    }
  };

  const handleDownloadTemplate = () => {
    const csv = [
      'name,code,short_name,category,subject_type,department,is_examinable,is_elective,default_periods_per_week',
      'General Mathematics,MTH101,Maths,mathematics,academic,Mathematics,true,false,5',
      'Further Mathematics,FMT101,F. Maths,mathematics,academic,Mathematics,true,true,4',
      'Computer Studies,CSC101,ICT,technology,academic,Technology,true,true,3',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'subjects-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreate = async (payload: SubjectPayload) => {
    setSaving(true);
    const res = await createSubject(tenant, payload);
    setSaving(false);
    if (res.success) {
      setIsAddOpen(false);
      showNotification('success', `Subject "${payload.name}" created successfully.`);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to create subject.');
    }
  };

  const handleUpdate = async (payload: SubjectPayload) => {
    if (!editingSubject) return;
    setSaving(true);
    const res = await updateSubject(tenant, editingSubject.id, payload);
    setSaving(false);
    if (res.success) {
      setEditingSubject(null);
      showNotification('success', 'Subject updated.');
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to update subject.');
    }
  };

  const handleArchive = async () => {
    if (!archivingSubject) return;
    setSaving(true);
    const res = await archiveSubject(tenant, archivingSubject.id);
    setSaving(false);
    if (res.success) {
      setArchivingSubject(null);
      setArchiveError('');
      showNotification('success', `"${archivingSubject.name}" archived.`);
      loadData();
    } else if (res.blocked) {
      setArchiveError(res.reason || 'Cannot archive this subject.');
    } else {
      showNotification('error', res.error || 'Failed to archive.');
    }
  };

  const handleRestore = async (subject: SubjectRecord) => {
    startTransition(async () => {
      const res = await restoreSubject(tenant, subject.id);
      if (res.success) { showNotification('success', `"${subject.name}" restored.`); loadData(); }
      else showNotification('error', res.error || 'Failed to restore.');
    });
  };

  return (
    <div className="space-y-6 max-w-[1680px] mx-auto animate-fade-in w-full pb-10">

      {/* Notification */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-semibold transition-all ${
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
            <BookMarked className="w-7 h-7 text-[hsl(var(--accent))]" />
            Curriculum Subjects Catalogue
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            {total} subject{total !== 1 ? 's' : ''} · Master academic SKUs, national examination codes, and teaching standards
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href={`/${tenant}/admin/academics/subject-groups`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Subject Groups
          </Link>
          <Link
            href={`/${tenant}/admin/academics/streams`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <Layers className="w-3.5 h-3.5" /> Streams &amp; Rules
          </Link>
          <button
            onClick={() => { setBulkResult(null); setIsBulkOpen(true); }}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> Bulk CSV
          </button>
          <button
            onClick={() => setIsAddOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" /> Add Subject
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card p-4 rounded-3xl">
        <div className="flex flex-col sm:flex-row flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, code, or syllabus…"
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>

          <select
            value={deptFilter}
            onChange={e => setDeptFilter(e.target.value)}
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[160px]"
          >
            <option value="">All Departments</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[160px]"
          >
            <option value="">All Categories</option>
            {(Object.entries(CATEGORY_LABELS) as [SubjectCategory, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>

          <select
            value={examinableFilter}
            onChange={e => setExaminableFilter(e.target.value)}
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[150px]"
          >
            <option value="">All Examination Types</option>
            <option value="examinable">Examinable (BECE/WASSCE)</option>
            <option value="non_examinable">Non-Examinable</option>
          </select>

          {streams.length > 0 && (
            <select
              value={streamFilter}
              onChange={e => setStreamFilter(e.target.value)}
              className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[160px]"
            >
              <option value="">All Streams</option>
              {streams.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}

          <select
            value={showArchived}
            onChange={e => setShowArchived(e.target.value as 'active' | 'archived' | 'all')}
            aria-label="Filter by archive status"
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[140px]"
          >
            <option value="active">Active Only</option>
            <option value="archived">Archived Only</option>
            <option value="all">All Subjects</option>
          </select>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="glass-card rounded-3xl p-5 animate-pulse">
              <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4 mb-3" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2 mb-2" />
              <div className="h-3 bg-[hsl(var(--bg-tertiary))] rounded-lg w-2/3" />
            </div>
          ))}
        </div>
      ) : subjects.length === 0 ? (
        <div className="glass-card rounded-3xl p-16 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center mx-auto mb-4">
            <BookMarked className="w-8 h-8 text-[hsl(var(--accent))]" />
          </div>
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-2">No subjects found</h3>
          <p className="text-sm text-[hsl(var(--text-secondary))] mb-6">
            {search || deptFilter || categoryFilter || examinableFilter || streamFilter
              ? 'Try adjusting your filters'
              : 'Start building your subject catalogue'}
          </p>
          {!search && !deptFilter && !categoryFilter && !examinableFilter && !streamFilter && (
            <button
              onClick={() => setIsAddOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Add Your First Subject
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {subjects.map(subject => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                tenant={tenant}
                onEdit={() => setEditingSubject(subject)}
                onArchive={() => { setArchivingSubject(subject); setArchiveError(''); }}
                onRestore={() => handleRestore(subject)}
              />
            ))}
          </div>

          {total > PAGE_SIZE && (
            <div className="glass-card rounded-2xl px-5 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs font-semibold text-[hsl(var(--text-secondary))] tabular-nums">
                Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total} subjects
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-bold text-[hsl(var(--text-primary))] disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>
                <span className="text-xs font-bold text-[hsl(var(--text-tertiary))] px-2 tabular-nums">
                  Page {page + 1} / {Math.ceil(total / PAGE_SIZE)}
                </span>
                <button
                  type="button"
                  disabled={(page + 1) * PAGE_SIZE >= total}
                  onClick={() => setPage(p => p + 1)}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-bold text-[hsl(var(--text-primary))] disabled:opacity-40"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Modal */}
      <SubjectFormModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSubmit={handleCreate}
        departments={departments}
        teachers={teachers}
        streams={streams}
        saving={saving}
        mode="create"
      />

      {/* Edit Modal */}
      {editingSubject && (
        <SubjectFormModal
          isOpen={true}
          onClose={() => setEditingSubject(null)}
          onSubmit={handleUpdate}
          initialData={{
            name: editingSubject.name,
            short_name: editingSubject.short_name,
            code: editingSubject.code,
            national_code: editingSubject.national_code,
            exam_board_code: editingSubject.exam_board_code,
            description: editingSubject.description,
            category: editingSubject.category,
            subject_type: editingSubject.subject_type,
            department_id: editingSubject.department_id,
            head_teacher_id: editingSubject.head_teacher_id ?? null,
            is_elective: editingSubject.is_elective,
            is_examinable: editingSubject.is_examinable,
            default_periods_per_week: editingSubject.default_periods_per_week,
            default_period_duration: editingSubject.default_period_duration,
            max_class_size: editingSubject.max_class_size,
            stream_ids: editingSubject.streams?.map(s => s.stream_id) || [],
          }}
          departments={departments}
          teachers={teachers}
          streams={streams}
          saving={saving}
          mode="edit"
        />
      )}

      {/* Archive Confirm */}
      {archivingSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10">
                <Archive className="w-5 h-5 text-amber-400" />
              </div>
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Archive Subject</h3>
            </div>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              Archive <strong className="text-[hsl(var(--text-primary))]">{archivingSubject.name}</strong>?
              Historical records (grades, attendance) will be preserved.
            </p>
            {archiveError && (
              <div className="flex items-start gap-2 p-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-400">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {archiveError}
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => { setArchivingSubject(null); setArchiveError(''); }}
                className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={handleArchive}
                className="flex-1 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 text-sm font-bold hover:bg-amber-500/30 transition-colors disabled:opacity-50"
              >
                {saving ? 'Archiving…' : 'Archive Subject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[hsl(var(--accent)/0.15)]">
                  <Upload className="w-5 h-5 text-[hsl(var(--accent))]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Bulk Import Subjects (CSV)</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Upload a CSV file or paste rows below to add multiple subjects at once
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                aria-label="Close bulk import modal"
                className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[hsl(var(--text-primary))]">Upload .csv file</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    Supported columns: name, code, short_name, category, subject_type, department, is_examinable, is_elective, default_periods_per_week
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Template
                  </button>
                  <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.25)] text-xs font-bold text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.2)] cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" /> Choose File
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = ev => {
                          if (typeof ev.target?.result === 'string') {
                            setBulkCsv(ev.target.result);
                            setBulkResult(null);
                          }
                        };
                        reader.readAsText(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">CSV Data</label>
                <textarea
                  rows={8}
                  value={bulkCsv}
                  onChange={e => setBulkCsv(e.target.value)}
                  placeholder="name,code,short_name,category,subject_type,department,is_examinable,is_elective,default_periods_per_week"
                  className="w-full px-4 py-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-mono text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              {bulkResult && (
                <div className="space-y-2 p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                  <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                    Import complete: <span className="text-emerald-400">{bulkResult.created} created</span>
                    {bulkResult.errors.length > 0 && (
                      <span className="text-red-400"> · {bulkResult.errors.length} failed</span>
                    )}
                  </p>
                  {bulkResult.errors.length > 0 && (
                    <ul className="space-y-1 max-h-32 overflow-y-auto text-[11px] text-red-400">
                      {bulkResult.errors.map((err, idx) => (
                        <li key={idx}>Row {err.row}: {err.error}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving || !bulkCsv.trim()}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {saving ? 'Importing…' : 'Import Subjects'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Subject Card
// ─────────────────────────────────────────────────────────────

function SubjectCard({
  subject, tenant, onEdit, onArchive, onRestore
}: {
  subject: SubjectRecord;
  tenant: string;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const catColor = CATEGORY_COLORS[subject.category] || CATEGORY_COLORS.general;

  return (
    <div className={`glass-card rounded-3xl p-5 space-y-3.5 hover:shadow-lg transition-all group relative ${!subject.is_active ? 'opacity-60' : ''}`}>
      {/* Archive badge */}
      {!subject.is_active && (
        <div className="absolute top-3 right-3">
          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">Archived</span>
        </div>
      )}

      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap mb-1">
            {subject.code && (
              <span className="text-[10px] font-black font-mono text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.08)] px-2 py-0.5 rounded-lg">
                {subject.code}
              </span>
            )}
            {subject.is_examinable && (
              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                <GraduationCap className="w-2.5 h-2.5" />
                {subject.exam_board_code || 'WAEC / BECE'}
              </span>
            )}
            {subject.is_elective && (
              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/20">
                Elective
              </span>
            )}
          </div>
          <h3 className="text-sm font-black text-[hsl(var(--text-primary))] leading-tight line-clamp-2">{subject.name}</h3>
        </div>

        {/* Menu */}
        <div className="relative flex-shrink-0">
          <button
            onClick={() => setMenuOpen(p => !p)}
            aria-label={`Actions for ${subject.name}`}
            className="p-1.5 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <MoreHorizontal className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-20 w-44 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-xl py-1.5 overflow-hidden" onMouseLeave={() => setMenuOpen(false)}>
              <Link
                href={`/${tenant}/admin/academics/subjects/${subject.id}`}
                className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                onClick={() => setMenuOpen(false)}
              >
                <Eye className="w-3.5 h-3.5" /> View Details
              </Link>
              <button
                onClick={() => { setMenuOpen(false); onEdit(); }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors text-left"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
              <Link
                href={`/${tenant}/admin/academics/curriculum?subject=${subject.id}`}
                className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                onClick={() => setMenuOpen(false)}
              >
                <BookOpen className="w-3.5 h-3.5" /> Curriculum
              </Link>
              <div className="my-1 border-t border-[hsl(var(--border))]" />
              {subject.is_active ? (
                <button
                  onClick={() => { setMenuOpen(false); onArchive(); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-amber-400 hover:bg-amber-500/10 transition-colors text-left"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive
                </button>
              ) : (
                <button
                  onClick={() => { setMenuOpen(false); onRestore(); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 transition-colors text-left"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Category + Department + Subject Head */}
      <div className="flex flex-wrap gap-1.5">
        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-xl border ${catColor}`}>
          {CATEGORY_LABELS[subject.category]}
        </span>
        {subject.department_name && (
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
            <Building2 className="w-2.5 h-2.5 inline mr-1" />{subject.department_name}
          </span>
        )}
      </div>

      {subject.head_teacher_name && (
        <p className="text-xs text-[hsl(var(--text-secondary))] truncate">
          Subject Head:{' '}
          <strong className="text-[hsl(var(--text-primary))]">{subject.head_teacher_name}</strong>
        </p>
      )}

      {/* Standards & Timetable Info */}
      <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold text-[hsl(var(--text-secondary))]">
        <span className="px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
          {subject.default_periods_per_week ?? 4} periods/wk ({subject.default_period_duration ?? 40}m)
        </span>
        {subject.max_class_size && (
          <span className="px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
            Max {subject.max_class_size} students
          </span>
        )}
      </div>

      {/* Streams */}
      {subject.streams && subject.streams.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {subject.streams.slice(0, 3).map(s => (
            <span key={s.stream_id} className="text-[9px] font-bold px-2 py-0.5 rounded-lg bg-[hsl(var(--accent)/0.08)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.15)]">
              {s.stream_code}
              {s.is_core ? ' • Core' : ''}
            </span>
          ))}
          {subject.streams.length > 3 && (
            <span className="text-[9px] font-bold px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))]">
              +{subject.streams.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="pt-2 border-t border-[hsl(var(--border)/0.5)] flex items-center justify-between">
        <Link
          href={`/${tenant}/admin/academics/curriculum?subject=${subject.id}`}
          className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors flex items-center gap-1"
        >
          <BookOpen className="w-3 h-3" /> Curriculum
        </Link>
        <Link
          href={`/${tenant}/admin/academics/subjects/${subject.id}`}
          className="text-[10px] font-bold text-[hsl(var(--accent))] hover:underline flex items-center gap-1"
        >
          View Details <ChevronRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
