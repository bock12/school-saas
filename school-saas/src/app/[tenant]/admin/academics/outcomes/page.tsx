'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Award,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  BookOpen,
  ArrowLeft,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Lock,
  Layers,
  Target,
} from 'lucide-react';
import {
  getAllLearningOutcomes,
  getCurriculumVersions,
  getCurriculumTopics,
  upsertLearningOutcome,
  deleteLearningOutcome,
  LearningOutcomeWithContext,
  CurriculumVersionRecord,
  CurriculumTopicRecord,
} from '@/app/actions/curriculum';
import { getSubjects, SubjectRecord } from '@/app/actions/subjects';

const BLOOM_LEVELS = [
  { value: 'remember', label: 'Remember', color: 'bg-slate-500/10 text-slate-400 border-slate-500/20' },
  { value: 'understand', label: 'Understand', color: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  { value: 'apply', label: 'Apply', color: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  { value: 'analyze', label: 'Analyze', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { value: 'evaluate', label: 'Evaluate', color: 'bg-orange-500/10 text-orange-400 border-orange-500/20' },
  { value: 'create', label: 'Create', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
];

const bloomMeta = (level?: string) =>
  BLOOM_LEVELS.find((b) => b.value === level) ?? null;

function flattenTopics(topics: CurriculumTopicRecord[], depth = 0): Array<{ id: string; title: string; term?: number; depth: number }> {
  const result: Array<{ id: string; title: string; term?: number; depth: number }> = [];
  for (const t of topics) {
    result.push({ id: t.id, title: t.title, term: t.term, depth });
    if (t.children && t.children.length > 0) {
      result.push(...flattenTopics(t.children, depth + 1));
    }
  }
  return result;
}

export default function LearningOutcomesPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [outcomes, setOutcomes] = useState<LearningOutcomeWithContext[]>([]);
  const [versions, setVersions] = useState<CurriculumVersionRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [bloomFilter, setBloomFilter] = useState('');
  const [versionFilter, setVersionFilter] = useState('');

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOutcome, setEditingOutcome] = useState<LearningOutcomeWithContext | null>(null);
  const [modalTopics, setModalTopics] = useState<Array<{ id: string; title: string; term?: number; depth: number }>>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    version_id: '',
    topic_id: '',
    code: '',
    cognitive_level: '',
    sequence: 1,
    description: '',
  });

  // Delete modal
  const [deletingOutcome, setDeletingOutcome] = useState<LearningOutcomeWithContext | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Notification
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setLoadError(null);
    const [outcomesRes, versionsRes, subjectsRes] = await Promise.all([
      getAllLearningOutcomes(tenant, {
        subject_id: subjectFilter || undefined,
        grade_level: gradeFilter || undefined,
        cognitive_level: bloomFilter || undefined,
        version_id: versionFilter || undefined,
        search: search || undefined,
      }),
      getCurriculumVersions(tenant),
      getSubjects(tenant, { is_active: true, limit: 500 }),
    ]);

    if (outcomesRes.success) {
      setOutcomes(outcomesRes.data);
    } else {
      setLoadError(outcomesRes.error || 'Failed to load learning outcomes.');
    }
    if (versionsRes.success) setVersions(versionsRes.data);
    if (subjectsRes.success) setSubjects(subjectsRes.data);
    setLoading(false);
  }, [tenant, subjectFilter, gradeFilter, bloomFilter, versionFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  const editableVersions = useMemo(
    () => versions.filter((v) => v.status !== 'published' && v.status !== 'archived'),
    [versions]
  );

  const availableGrades = useMemo(
    () => Array.from(new Set(versions.map((v) => v.grade_level).filter(Boolean))).sort(),
    [versions]
  );

  const loadModalTopics = useCallback(async (versionId: string) => {
    if (!tenant || !versionId) {
      setModalTopics([]);
      return;
    }
    setLoadingTopics(true);
    const res = await getCurriculumTopics(tenant, versionId);
    if (res.success) {
      setModalTopics(flattenTopics(res.data));
    } else {
      setModalTopics([]);
    }
    setLoadingTopics(false);
  }, [tenant]);

  const openCreateModal = () => {
    const defaultVersionId =
      editableVersions.find((v) => v.id === versionFilter)?.id ||
      editableVersions[0]?.id ||
      '';
    setEditingOutcome(null);
    setForm({
      version_id: defaultVersionId,
      topic_id: '',
      code: '',
      cognitive_level: '',
      sequence: outcomes.filter((o) => o.curriculum_version_id === defaultVersionId).length + 1,
      description: '',
    });
    setIsModalOpen(true);
    if (defaultVersionId) loadModalTopics(defaultVersionId);
    else setModalTopics([]);
  };

  const openEditModal = (outcome: LearningOutcomeWithContext) => {
    setEditingOutcome(outcome);
    setForm({
      version_id: outcome.curriculum_version_id,
      topic_id: outcome.topic_id || '',
      code: outcome.code || '',
      cognitive_level: outcome.cognitive_level || '',
      sequence: outcome.sequence || 1,
      description: outcome.description,
    });
    setIsModalOpen(true);
    loadModalTopics(outcome.curriculum_version_id);
  };

  const handleVersionChange = (newVersionId: string) => {
    setForm((prev) => ({
      ...prev,
      version_id: newVersionId,
      topic_id: '',
      sequence: outcomes.filter((o) => o.curriculum_version_id === newVersionId).length + 1,
    }));
    loadModalTopics(newVersionId);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.version_id || !form.description.trim()) return;
    setSaving(true);
    const res = await upsertLearningOutcome(tenant, form.version_id, form.topic_id || null, {
      id: editingOutcome?.id,
      code: form.code.trim() || undefined,
      description: form.description.trim(),
      cognitive_level: form.cognitive_level || undefined,
      sequence: Number(form.sequence) || 1,
    });
    setSaving(false);

    if (res.success) {
      setIsModalOpen(false);
      showNotification('success', editingOutcome ? 'Learning outcome updated.' : 'Learning outcome created.');
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to save learning outcome.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingOutcome) return;
    setDeleting(true);
    const res = await deleteLearningOutcome(tenant, deletingOutcome.id);
    setDeleting(false);
    if (res.success) {
      setDeletingOutcome(null);
      showNotification('success', 'Learning outcome deleted.');
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to delete learning outcome.');
    }
  };

  // Group outcomes by curriculum version
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        versionId: string;
        subjectName: string;
        subjectCode?: string;
        gradeLevel: string;
        version: number;
        status: string;
        academicYear: string;
        items: LearningOutcomeWithContext[];
      }
    >();
    for (const o of outcomes) {
      if (!map.has(o.curriculum_version_id)) {
        map.set(o.curriculum_version_id, {
          versionId: o.curriculum_version_id,
          subjectName: o.subject_name,
          subjectCode: o.subject_code,
          gradeLevel: o.grade_level,
          version: o.version,
          status: o.version_status,
          academicYear: o.academic_year_name,
          items: [],
        });
      }
      map.get(o.curriculum_version_id)!.items.push(o);
    }
    return Array.from(map.values());
  }, [outcomes]);

  // KPI calculations
  const subjectsCovered = new Set(outcomes.map((o) => o.subject_id)).size;
  const bloomLevelsCovered = new Set(outcomes.map((o) => o.cognitive_level).filter(Boolean)).size;
  const editableCount = outcomes.filter((o) => o.version_status !== 'published' && o.version_status !== 'archived').length;
  const lockedCount = outcomes.length - editableCount;

  return (
    <div className="space-y-6 max-w-[1680px] mx-auto animate-fade-in w-full pb-12">
      {/* Toast */}
      {notification && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-semibold ${
            notification.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/10 border-red-500/30 text-red-400'
          }`}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertCircle className="w-4 h-4" />
          )}
          {notification.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[hsl(var(--border))]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))] mb-1">
            <Link href={`/${tenant}/admin/academics`} className="hover:text-[hsl(var(--accent))] transition-colors flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Academic Hub
            </Link>
            <span>/</span>
            <Link href={`/${tenant}/admin/academics/curriculum`} className="hover:text-[hsl(var(--accent))] transition-colors">
              Curriculum Library
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <Award className="w-7 h-7 text-[hsl(var(--accent))]" />
            Learning Outcomes &amp; Competencies
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Manage syllabus learning indicators aligned to Bloom&apos;s taxonomy across all curriculum versions.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href={`/${tenant}/admin/academics/curriculum`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" /> Curriculum Builder
          </Link>
          <button
            onClick={openCreateModal}
            disabled={editableVersions.length === 0}
            title={editableVersions.length === 0 ? 'Create a draft curriculum version first' : undefined}
            className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Create Learning Outcome
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))]">
            <Target className="w-4 h-4 text-[hsl(var(--accent))]" /> Total Outcomes
          </div>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))]">{outcomes.length}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Matching active filters</p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))]">
            <BookOpen className="w-4 h-4 text-blue-400" /> Subjects Covered
          </div>
          <p className="text-2xl font-black text-blue-400">{subjectsCovered}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Across {grouped.length} version{grouped.length === 1 ? '' : 's'}</p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))]">
            <Layers className="w-4 h-4 text-violet-400" /> Bloom&apos;s Coverage
          </div>
          <p className="text-2xl font-black text-violet-400">{bloomLevelsCovered} / 6</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Cognitive levels tagged</p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))]">
            <Lock className="w-4 h-4 text-emerald-400" /> Draft / Locked
          </div>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))]">
            <span>{editableCount}</span>
            <span className="text-sm font-bold text-[hsl(var(--text-tertiary))]"> / {lockedCount}</span>
          </p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Editable vs published/archived</p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card p-4 rounded-3xl border border-[hsl(var(--border))] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by code, description, subject, or topic…"
            className="w-full h-10 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="h-10 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        >
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code ? `[${s.code}] ` : ''}{s.name}
            </option>
          ))}
        </select>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="h-10 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        >
          <option value="">All Grades</option>
          {availableGrades.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>

        <select
          value={bloomFilter}
          onChange={(e) => setBloomFilter(e.target.value)}
          className="h-10 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        >
          <option value="">All Bloom&apos;s Levels</option>
          {BLOOM_LEVELS.map((b) => (
            <option key={b.value} value={b.value}>{b.label}</option>
          ))}
        </select>
      </div>

      {/* Optional version filter row when many versions exist */}
      {versions.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap px-1">
          <span className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">Version:</span>
          <select
            value={versionFilter}
            onChange={(e) => setVersionFilter(e.target.value)}
            className="h-8 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          >
            <option value="">All Curriculum Versions ({versions.length})</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.subject_name} · {v.grade_level} · {v.academic_year_name} (v{v.version} - {v.status.replace('_', ' ')})
              </option>
            ))}
          </select>
          {(subjectFilter || gradeFilter || bloomFilter || versionFilter || search) && (
            <button
              onClick={() => {
                setSearch('');
                setSubjectFilter('');
                setGradeFilter('');
                setBloomFilter('');
                setVersionFilter('');
              }}
              className="text-xs font-bold text-[hsl(var(--accent))] hover:underline px-2"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Error banner */}
      {loadError && (
        <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-400">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {loadError}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="glass-card rounded-3xl p-6 animate-pulse h-40" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <div className="glass-card rounded-3xl p-16 text-center border border-[hsl(var(--border))] space-y-3">
          <Award className="w-12 h-12 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))]">
            {versions.length === 0 ? 'No curriculum versions yet' : 'No learning outcomes found'}
          </h3>
          <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {versions.length === 0
              ? 'Create a curriculum version in the Curriculum Library first, then define learning outcomes for each topic.'
              : 'Try adjusting your filters or create a new learning outcome attached to a draft curriculum version.'}
          </p>
          {versions.length === 0 ? (
            <Link
              href={`/${tenant}/admin/academics/curriculum`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold"
            >
              <BookOpen className="w-4 h-4" /> Go to Curriculum Library
            </Link>
          ) : editableVersions.length > 0 ? (
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Create Learning Outcome
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => {
            const isLocked = group.status === 'published' || group.status === 'archived';
            return (
              <div key={group.versionId} className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border)/0.6)]">
                  <div className="space-y-0.5">
                    <h3 className="text-sm sm:text-base font-black text-[hsl(var(--text-primary))] flex items-center gap-2 flex-wrap">
                      <Award className="w-4 h-4 text-[hsl(var(--accent))]" />
                      {group.subjectName}
                      {group.subjectCode && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]">
                          {group.subjectCode}
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] font-medium">
                      {group.gradeLevel} · {group.academicYear} · v{group.version} · {group.items.length} outcome{group.items.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-xl border ${
                        group.status === 'published'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : group.status === 'approved'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                          : group.status === 'pending_review'
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          : group.status === 'changes_requested'
                          ? 'bg-orange-500/10 text-orange-400 border-orange-500/20'
                          : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                      }`}
                    >
                      {isLocked && <Lock className="w-2.5 h-2.5" />}
                      {group.status.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                    </span>
                    <Link
                      href={`/${tenant}/admin/academics/curriculum/${group.versionId}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--accent))] hover:underline px-2 py-1"
                    >
                      Open Builder <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {group.items.map((out) => {
                    const bm = bloomMeta(out.cognitive_level);
                    return (
                      <div
                        key={out.id}
                        className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {out.code && (
                              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.15)]">
                                {out.code}
                              </span>
                            )}
                            {bm && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${bm.color}`}>
                                {bm.label}
                              </span>
                            )}
                            {out.topic_term && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))]">
                                Term {out.topic_term}
                              </span>
                            )}
                          </div>
                          {!isLocked && (
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                onClick={() => openEditModal(out)}
                                title="Edit learning outcome"
                                className="p-1.5 rounded-lg hover:bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeletingOutcome(out)}
                                title="Delete learning outcome"
                                className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="text-xs text-[hsl(var(--text-primary))] leading-relaxed">{out.description}</p>
                        {out.topic_title && (
                          <p className="text-[10px] font-semibold text-[hsl(var(--text-tertiary))] truncate">
                            Topic: {out.topic_title}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
                <Award className="w-5 h-5 text-[hsl(var(--accent))]" />
                {editingOutcome ? 'Edit Learning Outcome' : 'Create Learning Outcome'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                  Curriculum Version *
                </label>
                <select
                  value={form.version_id}
                  onChange={(e) => handleVersionChange(e.target.value)}
                  disabled={Boolean(editingOutcome)}
                  required
                  className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                >
                  <option value="">Select draft curriculum version…</option>
                  {(editingOutcome ? versions : editableVersions).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.subject_name} · {v.grade_level} · {v.academic_year_name} (v{v.version})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                  Topic (Optional)
                </label>
                <select
                  value={form.topic_id}
                  onChange={(e) => setForm((p) => ({ ...p, topic_id: e.target.value }))}
                  disabled={!form.version_id || loadingTopics}
                  className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                >
                  <option value="">{loadingTopics ? 'Loading topics…' : 'General (no specific topic)'}</option>
                  {modalTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {'\u00A0'.repeat(t.depth * 3)}{t.depth > 0 ? '└ ' : ''}{t.title}{t.term ? ` (T${t.term})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                    Code
                  </label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="e.g. LO-1.1"
                    className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-mono font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                    Bloom&apos;s Level
                  </label>
                  <select
                    value={form.cognitive_level}
                    onChange={(e) => setForm((p) => ({ ...p, cognitive_level: e.target.value }))}
                    className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    <option value="">None</option>
                    {BLOOM_LEVELS.map((b) => (
                      <option key={b.value} value={b.value}>{b.label}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                    Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.sequence}
                    onChange={(e) => setForm((p) => ({ ...p, sequence: parseInt(e.target.value, 10) || 1 }))}
                    className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] text-center focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                  Outcome Statement *
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  required
                  rows={3}
                  placeholder="Students will be able to…"
                  className="w-full px-4 py-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !form.version_id || !form.description.trim()}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving ? 'Saving…' : editingOutcome ? 'Save Changes' : 'Create Outcome'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deletingOutcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Learning Outcome?</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              This will permanently remove{' '}
              <strong className="text-[hsl(var(--text-primary))]">
                {deletingOutcome.code ? `${deletingOutcome.code}: ` : ''}
                &ldquo;{deletingOutcome.description.slice(0, 80)}{deletingOutcome.description.length > 80 ? '…' : ''}&rdquo;
              </strong>{' '}
              from {deletingOutcome.subject_name} (v{deletingOutcome.version}).
            </p>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setDeletingOutcome(null)}
                className="flex-1 h-10 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 h-10 rounded-2xl bg-red-500 text-white text-xs font-bold hover:bg-red-600 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete Outcome'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
