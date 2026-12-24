'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutGrid, Plus, Search, ArrowLeft, Layers, BookMarked,
  Pencil, Trash2, CheckCircle2, AlertCircle, X, Check,
  AlertTriangle, ShieldAlert, Link2, BookOpen, Building2,
  SlidersHorizontal, Sparkles
} from 'lucide-react';
import {
  getSubjectGroups,
  saveSubjectGroup,
  deleteSubjectGroup,
  getSubjectSelectionRules,
  upsertSubjectSelectionRule,
  deleteSubjectSelectionRule,
  getCurriculumStreams,
  getSubjects,
  type SubjectGroupRecord,
  type SubjectSelectionRuleRecord,
  type SelectionRuleType,
  type CurriculumStreamRecord,
  type SubjectRecord,
} from '@/app/actions/subjects';
import { getSimpleAcademicYears } from '@/app/actions/academic-sessions';

const RULE_TYPE_LABELS: Record<SelectionRuleType, string> = {
  incompatible: 'Incompatible Pair',
  prerequisite: 'Prerequisite',
  mandatory: 'Mandatory Subject',
  min_electives: 'Min Electives',
  max_electives: 'Max Electives',
  stream_restriction: 'Stream Restriction',
};

const RULE_TYPE_COLORS: Record<SelectionRuleType, string> = {
  incompatible: 'bg-red-500/10 text-red-400 border-red-500/20',
  prerequisite: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  mandatory: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  min_electives: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  max_electives: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  stream_restriction: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
};

export default function SubjectGroupsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeTab, setActiveTab] = useState<'groups' | 'constraints'>('groups');
  const [groups, setGroups] = useState<SubjectGroupRecord[]>([]);
  const [rules, setRules] = useState<SubjectSelectionRuleRecord[]>([]);
  const [streams, setStreams] = useState<CurriculumStreamRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [academicYears, setAcademicYears] = useState<{ id: string; name: string; is_current: boolean }[]>([]);
  const [normalizedTableReady, setNormalizedTableReady] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [streamFilter, setStreamFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | 'core' | 'elective'>('');

  // Group Modal State
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<SubjectGroupRecord | null>(null);
  const [subjectSearch, setSubjectSearch] = useState('');
  const [groupForm, setGroupForm] = useState({
    stream_id: '',
    academic_year_id: '',
    grade_level: '',
    name: '',
    code: '',
    description: '',
    rule_type: 'elective' as 'core' | 'elective',
    min_selections: 1,
    max_selections: 1,
    subject_ids: [] as string[],
  });

  // Delete Group Modal
  const [deletingGroup, setDeletingGroup] = useState<SubjectGroupRecord | null>(null);

  // Cross-Subject Constraint Modal State
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<SubjectSelectionRuleRecord | null>(null);
  const [deletingRule, setDeletingRule] = useState<SubjectSelectionRuleRecord | null>(null);
  const [ruleForm, setRuleForm] = useState({
    rule_type: 'incompatible' as SelectionRuleType,
    stream_id: '',
    grade_level: '',
    subject_id: '',
    target_subject_id: '',
    numeric_value: 1,
    description: '',
  });

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    try {
      const [groupsRes, rulesRes, streamsRes, subjectsRes, yearsRes] = await Promise.all([
        getSubjectGroups(tenant, {
          stream_id: streamFilter || undefined,
          academic_year_id: yearFilter || undefined,
          rule_type: typeFilter || undefined,
        }),
        getSubjectSelectionRules(tenant, {
          stream_id: streamFilter || undefined,
        }),
        getCurriculumStreams(tenant),
        getSubjects(tenant, { is_active: true, limit: 500 }),
        getSimpleAcademicYears(tenant),
      ]);

      if (groupsRes.success) {
        setGroups(groupsRes.data);
        setNormalizedTableReady(groupsRes.normalizedTableReady);
      } else if (groupsRes.error) {
        showNotification('error', groupsRes.error);
      }

      if (rulesRes.success) setRules(rulesRes.data);
      if (streamsRes.success) setStreams(streamsRes.data);
      if (subjectsRes.success) setSubjects(subjectsRes.data);
      if (yearsRes) setAcademicYears(yearsRes);
    } catch (err: unknown) {
      showNotification('error', err instanceof Error ? err.message : 'Failed to load subject groups.');
    } finally {
      setLoading(false);
    }
  }, [tenant, streamFilter, yearFilter, typeFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  // Open Create Group Modal
  const openCreateGroupModal = () => {
    setEditingGroup(null);
    setSubjectSearch('');
    setGroupForm({
      stream_id: streamFilter || streams[0]?.id || '',
      academic_year_id: yearFilter || '',
      grade_level: '',
      name: '',
      code: '',
      description: '',
      rule_type: 'elective',
      min_selections: 1,
      max_selections: 1,
      subject_ids: [],
    });
    setGroupModalOpen(true);
  };

  // Open Edit Group Modal
  const openEditGroupModal = (group: SubjectGroupRecord) => {
    setEditingGroup(group);
    setSubjectSearch('');
    setGroupForm({
      stream_id: group.stream_id,
      academic_year_id: group.academic_year_id || '',
      grade_level: group.grade_level || '',
      name: group.name,
      code: group.code || '',
      description: group.description || '',
      rule_type: group.rule_type,
      min_selections: group.min_selections,
      max_selections: group.max_selections,
      subject_ids: group.subjects.map(s => s.subject_id),
    });
    setGroupModalOpen(true);
  };

  const toggleGroupSubject = (subjectId: string) => {
    setGroupForm(prev => ({
      ...prev,
      subject_ids: prev.subject_ids.includes(subjectId)
        ? prev.subject_ids.filter(id => id !== subjectId)
        : [...prev.subject_ids, subjectId],
    }));
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupForm.stream_id) {
      showNotification('error', 'Please select a curriculum stream.');
      return;
    }
    if (groupForm.rule_type === 'elective' && groupForm.max_selections < groupForm.min_selections) {
      showNotification('error', 'Maximum picks cannot be less than minimum picks.');
      return;
    }

    setSaving(true);
    const res = await saveSubjectGroup(tenant, {
      id: editingGroup?.id,
      original_name: editingGroup?.name,
      original_stream_id: editingGroup?.stream_id,
      original_academic_year_id: editingGroup?.academic_year_id,
      original_rule_type: editingGroup?.rule_type,
      stream_id: groupForm.stream_id,
      academic_year_id: groupForm.academic_year_id || null,
      grade_level: groupForm.grade_level || null,
      name: groupForm.rule_type === 'core' ? (groupForm.name.trim() || 'Core Subjects') : groupForm.name.trim(),
      code: groupForm.code || null,
      description: groupForm.description || null,
      rule_type: groupForm.rule_type,
      min_selections: groupForm.rule_type === 'core' ? 1 : groupForm.min_selections,
      max_selections: groupForm.rule_type === 'core' ? 1 : groupForm.max_selections,
      subject_ids: groupForm.subject_ids,
    });
    setSaving(false);

    if (res.success) {
      showNotification('success', editingGroup ? 'Subject group updated and rules synced.' : 'Subject group created.');
      setGroupModalOpen(false);
      setEditingGroup(null);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to save subject group.');
    }
  };

  const handleSyncDriftedGroup = async (group: SubjectGroupRecord) => {
    setSaving(true);
    const res = await saveSubjectGroup(tenant, {
      id: group.id,
      original_name: group.name,
      original_stream_id: group.stream_id,
      original_academic_year_id: group.academic_year_id,
      original_rule_type: group.rule_type,
      stream_id: group.stream_id,
      academic_year_id: group.academic_year_id || null,
      name: group.name,
      rule_type: group.rule_type,
      min_selections: group.min_selections,
      max_selections: group.max_selections,
      subject_ids: group.subjects.map(s => s.subject_id),
    });
    setSaving(false);
    if (res.success) {
      showNotification('success', `Synced pick limits across all subjects in "${group.name}".`);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to sync group.');
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!deletingGroup) return;
    setSaving(true);
    const res = await deleteSubjectGroup(tenant, {
      id: deletingGroup.id,
      stream_id: deletingGroup.stream_id,
      academic_year_id: deletingGroup.academic_year_id,
      rule_type: deletingGroup.rule_type,
      name: deletingGroup.name,
    });
    setSaving(false);

    if (res.success) {
      showNotification('success', `Removed subject group "${deletingGroup.name}".`);
      setDeletingGroup(null);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to delete subject group.');
    }
  };

  // Cross-Subject Rule handlers
  const openCreateRuleModal = () => {
    setEditingRule(null);
    setRuleForm({
      rule_type: 'incompatible',
      stream_id: streamFilter || '',
      grade_level: '',
      subject_id: '',
      target_subject_id: '',
      numeric_value: 1,
      description: '',
    });
    setRuleModalOpen(true);
  };

  const openEditRuleModal = (rule: SubjectSelectionRuleRecord) => {
    setEditingRule(rule);
    setRuleForm({
      rule_type: rule.rule_type,
      stream_id: rule.stream_id || '',
      grade_level: rule.grade_level || '',
      subject_id: rule.subject_id || '',
      target_subject_id: rule.target_subject_id || '',
      numeric_value: rule.numeric_value ?? 1,
      description: rule.description || '',
    });
    setRuleModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await upsertSubjectSelectionRule(tenant, {
      id: editingRule?.id,
      rule_type: ruleForm.rule_type,
      stream_id: ruleForm.stream_id || null,
      grade_level: ruleForm.grade_level || null,
      subject_id: ruleForm.subject_id || null,
      target_subject_id: (ruleForm.rule_type === 'incompatible' || ruleForm.rule_type === 'prerequisite')
        ? (ruleForm.target_subject_id || null)
        : null,
      numeric_value: (ruleForm.rule_type === 'min_electives' || ruleForm.rule_type === 'max_electives')
        ? ruleForm.numeric_value
        : null,
      description: ruleForm.description || null,
    });
    setSaving(false);

    if (res.success) {
      showNotification('success', editingRule ? 'Selection rule updated.' : 'Selection rule created.');
      setRuleModalOpen(false);
      setEditingRule(null);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to save rule.');
    }
  };

  const handleConfirmDeleteRule = async () => {
    if (!deletingRule) return;
    setSaving(true);
    const res = await deleteSubjectSelectionRule(tenant, deletingRule.id);
    setSaving(false);
    if (res.success) {
      showNotification('success', 'Selection rule removed.');
      setDeletingRule(null);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to delete rule.');
    }
  };

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(g =>
      g.name.toLowerCase().includes(q) ||
      g.stream_name.toLowerCase().includes(q) ||
      g.stream_code.toLowerCase().includes(q) ||
      g.subjects.some(s => s.subject_name.toLowerCase().includes(q) || s.subject_code.toLowerCase().includes(q))
    );
  }, [groups, search]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(r =>
      (r.subject_name || '').toLowerCase().includes(q) ||
      (r.target_subject_name || '').toLowerCase().includes(q) ||
      (r.stream_name || '').toLowerCase().includes(q) ||
      (r.description || '').toLowerCase().includes(q) ||
      RULE_TYPE_LABELS[r.rule_type].toLowerCase().includes(q)
    );
  }, [rules, search]);

  const pickerSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(s =>
      s.name.toLowerCase().includes(q) ||
      (s.code || '').toLowerCase().includes(q) ||
      (s.department_name || '').toLowerCase().includes(q)
    );
  }, [subjects, subjectSearch]);

  const coreGroupCount = groups.filter(g => g.rule_type === 'core').length;
  const electiveGroupCount = groups.filter(g => g.rule_type === 'elective').length;
  const totalUniqueSubjects = new Set(groups.flatMap(g => g.subjects.map(s => s.subject_id))).size;
  const driftedCount = groups.filter(g => g.has_drift).length;

  return (
    <div className="space-y-6 max-w-[1680px] mx-auto animate-fade-in w-full pb-16">
      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg border text-sm font-semibold ${
          notification.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            : 'bg-red-500/10 border-red-500/30 text-red-400'
        }`}>
          {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {notification.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-[hsl(var(--border))]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-tertiary))] mb-1 flex-wrap">
            <Link href={`/${tenant}/admin/academics`} className="hover:text-[hsl(var(--accent))] transition-colors flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Academic Hub
            </Link>
            <span>/</span>
            <Link href={`/${tenant}/admin/academics/subjects`} className="hover:text-[hsl(var(--accent))] transition-colors">
              Subjects
            </Link>
            <span>/</span>
            <span className="text-[hsl(var(--text-secondary))]">Subject Groups</span>
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <LayoutGrid className="w-7 h-7 text-[hsl(var(--accent))]" />
            Subject Groups &amp; Selection Rules
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Bundle core &amp; elective subjects per stream with synchronized min/max picks, prerequisites, and clash protections
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href={`/${tenant}/admin/academics/streams`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <Layers className="w-3.5 h-3.5" /> Streams
          </Link>
          <Link
            href={`/${tenant}/admin/academics/electives`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <BookMarked className="w-3.5 h-3.5" /> Elective Approvals
          </Link>
          {activeTab === 'groups' ? (
            <button
              onClick={openCreateGroupModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Create Subject Group
            </button>
          ) : (
            <button
              onClick={openCreateRuleModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" /> Add Selection Rule
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <p className="text-xs font-bold text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
            <LayoutGrid className="w-4 h-4 text-[hsl(var(--accent))]" /> Total Groups
          </p>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">{groups.length}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {coreGroupCount} core · {electiveGroupCount} elective
          </p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <p className="text-xs font-bold text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-emerald-400" /> Bundled Subjects
          </p>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">{totalUniqueSubjects}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Across {streams.length} active stream(s)</p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <p className="text-xs font-bold text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-violet-400" /> Cross-Subject Rules
          </p>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">{rules.length}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">Prerequisites &amp; clash checks</p>
        </div>

        <div className="glass-card rounded-3xl p-5 border border-[hsl(var(--border))] space-y-1">
          <p className="text-xs font-bold text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-400" /> Sync Health
          </p>
          <p className={`text-2xl font-black tabular-nums ${driftedCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {driftedCount > 0 ? `${driftedCount} Drift` : 'Synced'}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {driftedCount > 0 ? 'Click Sync Rules on flagged cards' : 'All group pick rules aligned'}
          </p>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="glass-card p-4 rounded-3xl space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border)/0.5)]">
          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] w-fit">
            <button
              onClick={() => setActiveTab('groups')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                activeTab === 'groups'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
              }`}
            >
              Subject Groups ({groups.length})
            </button>
            <button
              onClick={() => setActiveTab('constraints')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                activeTab === 'constraints'
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
              }`}
            >
              Prerequisites &amp; Constraints ({rules.length})
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!normalizedTableReady && (
              <span className="text-[11px] font-semibold px-3 py-1 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Running in stream-rule sync mode (run migration 071 for empty groups &amp; descriptions)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={activeTab === 'groups' ? 'Search groups, streams, or subjects…' : 'Search rules or subjects…'}
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          <select
            value={streamFilter}
            onChange={e => setStreamFilter(e.target.value)}
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[160px]"
          >
            <option value="">All Streams</option>
            {streams.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>

          {activeTab === 'groups' && (
            <>
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value as '' | 'core' | 'elective')}
                className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[140px]"
              >
                <option value="">All Types</option>
                <option value="core">Core (Mandatory)</option>
                <option value="elective">Elective Groups</option>
              </select>

              {academicYears.length > 0 && (
                <select
                  value={yearFilter}
                  onChange={e => setYearFilter(e.target.value)}
                  className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[160px]"
                >
                  <option value="">All Academic Years</option>
                  {academicYears.map(y => (
                    <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Current)' : ''}</option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </div>

      {/* Tab 1: Subject Groups Grid */}
      {activeTab === 'groups' && (
        loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="glass-card rounded-3xl p-6 animate-pulse space-y-4">
                <div className="h-5 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2" />
                <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4" />
                <div className="h-12 bg-[hsl(var(--bg-tertiary))] rounded-2xl" />
              </div>
            ))}
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="glass-card rounded-3xl p-14 text-center space-y-3 border border-[hsl(var(--border))]">
            <LayoutGrid className="w-10 h-10 text-[hsl(var(--text-tertiary))] mx-auto" />
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">No subject groups found</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Create core and elective subject groups for each curriculum stream so student subject selection and auto-enrollment stay synchronized.
            </p>
            <button
              onClick={openCreateGroupModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90"
            >
              <Plus className="w-4 h-4" /> Create First Subject Group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredGroups.map(group => (
              <div
                key={group.key}
                className="glass-card rounded-3xl p-5 sm:p-6 border border-[hsl(var(--border))] hover:shadow-lg transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-lg bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]">
                          {group.stream_code}
                        </span>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg border ${
                          group.rule_type === 'core'
                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                            : 'bg-violet-500/10 text-violet-400 border-violet-500/20'
                        }`}>
                          {group.rule_type === 'core'
                            ? 'Core · Mandatory'
                            : group.min_selections === group.max_selections
                              ? `Pick ${group.min_selections}`
                              : `Pick ${group.min_selections}–${group.max_selections}`}
                        </span>
                        {group.academic_year_name && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))]">
                            {group.academic_year_name}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-black text-[hsl(var(--text-primary))] leading-snug">
                        {group.name}
                      </h3>
                      <p className="text-xs text-[hsl(var(--text-secondary))]">{group.stream_name}</p>
                    </div>

                    {/* Always-visible actions for touch/mobile accessibility */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditGroupModal(group)}
                        className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] transition-colors"
                        title="Edit Subject Group"
                        aria-label={`Edit ${group.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingGroup(group)}
                        className="p-2 rounded-xl hover:bg-red-500/10 text-[hsl(var(--text-tertiary))] hover:text-red-400 transition-colors"
                        title="Delete Subject Group"
                        aria-label={`Delete ${group.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {group.description && (
                    <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">{group.description}</p>
                  )}

                  {group.has_drift && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-400 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Pick limits differ across rows
                      </span>
                      <button
                        onClick={() => handleSyncDriftedGroup(group)}
                        disabled={saving}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold whitespace-nowrap"
                      >
                        Sync Rules
                      </button>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block">
                      Included Subjects ({group.subjects.length})
                    </span>
                    {group.subjects.length === 0 ? (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] italic">No subjects assigned yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {group.subjects.map(sub => (
                          <Link
                            key={sub.subject_id}
                            href={`/${tenant}/admin/academics/subjects/${sub.subject_id}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] text-xs font-semibold text-[hsl(var(--text-primary))] transition-colors"
                          >
                            <span className="font-mono text-[10px] font-bold text-[hsl(var(--accent))]">{sub.subject_code}</span>
                            <span>{sub.subject_name}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[hsl(var(--border)/0.5)] flex items-center justify-between text-[11px] text-[hsl(var(--text-tertiary))]">
                  <span>
                    {group.rule_type === 'core' ? 'Auto-enrolled for stream' : 'Student elective pool'}
                  </span>
                  <button
                    onClick={() => openEditGroupModal(group)}
                    className="font-bold text-[hsl(var(--accent))] hover:underline"
                  >
                    Manage subjects →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Tab 2: Cross-Subject Selection Rules */}
      {activeTab === 'constraints' && (
        <div className="glass-card rounded-3xl overflow-hidden border border-[hsl(var(--border))]">
          {loading ? (
            <div className="p-14 text-center text-xs text-[hsl(var(--text-tertiary))]">Loading selection rules…</div>
          ) : filteredRules.length === 0 ? (
            <div className="p-14 text-center space-y-3">
              <ShieldAlert className="w-10 h-10 text-[hsl(var(--text-tertiary))] mx-auto" />
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">No cross-subject rules configured</h3>
              <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                Add prerequisite requirements (e.g. Further Maths requires Physics) or incompatible pairs (e.g. CRS cannot be combined with IRS). These are enforced when students submit electives.
              </p>
              <button
                onClick={openCreateRuleModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90"
              >
                <Plus className="w-4 h-4" /> Add First Rule
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] uppercase tracking-wider bg-[hsl(var(--bg-tertiary)/0.4)]">
                    <th className="py-3 px-4">Rule Type</th>
                    <th className="py-3 px-4">Subjects / Value</th>
                    <th className="py-3 px-4">Stream / Grade</th>
                    <th className="py-3 px-4">Explanation</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.5)]">
                  {filteredRules.map(rule => (
                    <tr key={rule.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase ${RULE_TYPE_COLORS[rule.rule_type]}`}>
                          {RULE_TYPE_LABELS[rule.rule_type]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[hsl(var(--text-primary))]">
                        {rule.rule_type === 'min_electives' || rule.rule_type === 'max_electives' ? (
                          <span>{rule.numeric_value ?? 0} elective(s)</span>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{rule.subject_name || 'Any subject'}</span>
                            {rule.target_subject_name && (
                              <>
                                <Link2 className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                                <span>{rule.target_subject_name}</span>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))]">
                        {rule.stream_name || 'All Streams'}
                        {rule.grade_level ? ` · ${rule.grade_level}` : ''}
                      </td>
                      <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))] max-w-xs">
                        {rule.description || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditRuleModal(rule)}
                            className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                            aria-label="Edit rule"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeletingRule(rule)}
                            className="p-2 rounded-xl hover:bg-red-500/10 text-[hsl(var(--text-tertiary))] hover:text-red-400"
                            aria-label="Delete rule"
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
        </div>
      )}

      {/* Create / Edit Subject Group Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.15)]">
                  <LayoutGrid className="w-5 h-5 text-[hsl(var(--accent))]" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                    {editingGroup ? 'Edit Subject Group' : 'Create Subject Group'}
                  </h2>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    Pick rules apply uniformly to every subject in this group
                  </p>
                </div>
              </div>
              <button onClick={() => setGroupModalOpen(false)} className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]" aria-label="Close modal">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Curriculum Stream *</label>
                  <select
                    required
                    value={groupForm.stream_id}
                    onChange={e => setGroupForm(p => ({ ...p, stream_id: e.target.value }))}
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))]"
                  >
                    <option value="">-- Select Stream --</option>
                    {streams.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Group Type *</label>
                  <select
                    value={groupForm.rule_type}
                    onChange={e => {
                      const val = e.target.value as 'core' | 'elective';
                      setGroupForm(p => ({
                        ...p,
                        rule_type: val,
                        name: val === 'core' ? 'Core Subjects' : (p.name === 'Core Subjects' ? '' : p.name),
                      }));
                    }}
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))]"
                  >
                    <option value="elective">Elective Group (Student Choice)</option>
                    <option value="core">Core Subjects (Mandatory / Auto-Enrolled)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Group Name *</label>
                  <input
                    required
                    type="text"
                    value={groupForm.name}
                    onChange={e => setGroupForm(p => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Group A (Science Electives)"
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Academic Year</label>
                  <select
                    value={groupForm.academic_year_id}
                    onChange={e => setGroupForm(p => ({ ...p, academic_year_id: e.target.value }))}
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                  >
                    <option value="">All Academic Years</option>
                    {academicYears.map(y => (
                      <option key={y.id} value={y.id}>{y.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {groupForm.rule_type === 'elective' && (
                <div className="grid grid-cols-2 gap-4 p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Minimum Picks</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={groupForm.min_selections}
                      onChange={e => setGroupForm(p => ({ ...p, min_selections: parseInt(e.target.value, 10) || 0 }))}
                      className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Maximum Picks</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={groupForm.max_selections}
                      onChange={e => setGroupForm(p => ({ ...p, max_selections: parseInt(e.target.value, 10) || 1 }))}
                      className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))]"
                    />
                  </div>
                </div>
              )}

              {normalizedTableReady && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Description (Optional)</label>
                  <textarea
                    rows={2}
                    value={groupForm.description}
                    onChange={e => setGroupForm(p => ({ ...p, description: e.target.value }))}
                    placeholder="Guidance shown to administrators and students..."
                    className="w-full px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] resize-none"
                  />
                </div>
              )}

              {/* Subject Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">
                    Included Subjects ({groupForm.subject_ids.length} selected)
                  </label>
                  {groupForm.subject_ids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupForm(p => ({ ...p, subject_ids: [] }))}
                      className="text-[11px] font-bold text-[hsl(var(--accent))] hover:underline"
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                  <input
                    type="text"
                    value={subjectSearch}
                    onChange={e => setSubjectSearch(e.target.value)}
                    placeholder="Filter subjects by name, code, or department…"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.3)] divide-y divide-[hsl(var(--border)/0.4)]">
                  {pickerSubjects.length === 0 ? (
                    <p className="p-4 text-center text-xs text-[hsl(var(--text-tertiary))]">No matching subjects found.</p>
                  ) : (
                    pickerSubjects.map(sub => {
                      const selected = groupForm.subject_ids.includes(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => toggleGroupSubject(sub.id)}
                          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                            selected ? 'bg-[hsl(var(--accent)/0.1)]' : 'hover:bg-[hsl(var(--bg-tertiary))]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10px] font-bold text-[hsl(var(--accent))]">{sub.code || 'SUB'}</span>
                              <span className="text-xs font-bold text-[hsl(var(--text-primary))] truncate">{sub.name}</span>
                            </div>
                            {sub.department_name && (
                              <span className="text-[10px] text-[hsl(var(--text-tertiary))] flex items-center gap-1 mt-0.5">
                                <Building2 className="w-2.5 h-2.5" /> {sub.department_name}
                              </span>
                            )}
                          </div>
                          <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] text-white'
                              : 'border-[hsl(var(--border))]'
                          }`}>
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Saving…' : editingGroup ? 'Save & Sync Group' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Group Confirm Modal */}
      {deletingGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/10">
                <Trash2 className="w-5 h-5 text-red-400" />
              </div>
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Subject Group</h3>
            </div>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
              Remove <strong className="text-[hsl(var(--text-primary))]">{deletingGroup.name}</strong> from{' '}
              <strong className="text-[hsl(var(--text-primary))]">{deletingGroup.stream_name}</strong>? Existing student grades and master subjects will be preserved.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeletingGroup(null)}
                className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={handleConfirmDeleteGroup}
                className="flex-1 h-11 rounded-2xl bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-500/30 disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Delete Group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cross-Subject Rule Modal */}
      {ruleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[hsl(var(--border))]">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-violet-500/15">
                  <SlidersHorizontal className="w-5 h-5 text-violet-400" />
                </div>
                <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                  {editingRule ? 'Edit Selection Rule' : 'New Selection Rule'}
                </h2>
              </div>
              <button onClick={() => setRuleModalOpen(false)} className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]" aria-label="Close modal">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Rule Type *</label>
                  <select
                    value={ruleForm.rule_type}
                    onChange={e => setRuleForm(p => ({ ...p, rule_type: e.target.value as SelectionRuleType }))}
                    className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
                  >
                    {(Object.keys(RULE_TYPE_LABELS) as SelectionRuleType[]).map(t => (
                      <option key={t} value={t}>{RULE_TYPE_LABELS[t]}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Stream Scope</label>
                  <select
                    value={ruleForm.stream_id}
                    onChange={e => setRuleForm(p => ({ ...p, stream_id: e.target.value }))}
                    className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                  >
                    <option value="">All Streams</option>
                    {streams.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>

              {(ruleForm.rule_type === 'min_electives' || ruleForm.rule_type === 'max_electives') ? (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Number of Electives *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={20}
                    value={ruleForm.numeric_value}
                    onChange={e => setRuleForm(p => ({ ...p, numeric_value: parseInt(e.target.value, 10) || 0 }))}
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))]"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Primary Subject *</label>
                    <select
                      required
                      value={ruleForm.subject_id}
                      onChange={e => setRuleForm(p => ({ ...p, subject_id: e.target.value }))}
                      className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                    >
                      <option value="">-- Select Subject --</option>
                      {subjects.map(s => <option key={s.id} value={s.id}>{s.name} ({s.code || 'SUB'})</option>)}
                    </select>
                  </div>

                  {(ruleForm.rule_type === 'incompatible' || ruleForm.rule_type === 'prerequisite') && (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">
                        {ruleForm.rule_type === 'prerequisite' ? 'Requires Subject *' : 'Cannot Combine With *'}
                      </label>
                      <select
                        required
                        value={ruleForm.target_subject_id}
                        onChange={e => setRuleForm(p => ({ ...p, target_subject_id: e.target.value }))}
                        className="w-full h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                      >
                        <option value="">-- Select Subject --</option>
                        {subjects
                          .filter(s => s.id !== ruleForm.subject_id)
                          .map(s => <option key={s.id} value={s.id}>{s.name} ({s.code || 'SUB'})</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Description / Reason (shown to students)</label>
                <textarea
                  rows={2}
                  value={ruleForm.description}
                  onChange={e => setRuleForm(p => ({ ...p, description: e.target.value }))}
                  placeholder="e.g. Students cannot select both CRS and IRS in the same academic year."
                  className="w-full px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setRuleModalOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Saving…' : editingRule ? 'Save Rule' : 'Create Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Rule Confirm Modal */}
      {deletingRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Selection Rule</h3>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
              Remove this <strong className="text-[hsl(var(--text-primary))]">{RULE_TYPE_LABELS[deletingRule.rule_type]}</strong> rule?
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeletingRule(null)}
                className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={handleConfirmDeleteRule}
                className="flex-1 h-11 rounded-2xl bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-500/30 disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Delete Rule'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
