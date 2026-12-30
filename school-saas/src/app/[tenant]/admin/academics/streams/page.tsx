'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Layers, Plus, Search, BookOpen, Users, ArrowLeft,
  Pencil, Trash2, CheckCircle2, AlertCircle, X,
  Shield, Check, AlertTriangle, Settings2, Sliders,
  HelpCircle, ChevronRight, GraduationCap, Tag, LayoutGrid, Download
} from 'lucide-react';
import {
  getCurriculumStreams, createCurriculumStream,
  updateCurriculumStream, deleteCurriculumStream,
  getStreamSubjectRules, upsertStreamSubjectRule, deleteStreamSubjectRule,
  getSubjects, getTenantCurriculumMode, updateTenantCurriculumMode, seedMbsseCatalog,
  SubjectRecord, CurriculumStreamRecord
} from '@/app/actions/subjects';
import {
  MBSSE_SSSC_STREAMS,
  MBSSE_OPTIONAL_LATER_SUBJECTS,
  MBSSE_TIER_META,
  evaluateSchoolStreamReadiness,
  inferSubjectTier,
  subjectTierToRuleType,
  type MbsseStreamCode,
  type SssCurriculumMode,
  type SubjectTier,
} from '@/lib/academics/sl-sssc-framework';

interface StreamRuleItem {
  id: string;
  stream_id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  rule_type: 'core' | 'elective';
  subject_tier?: SubjectTier | null;
  elective_group?: string;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  is_active: boolean;
}

export default function StreamsManagementPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [streams, setStreams] = useState<CurriculumStreamRecord[]>([]);
  const [allSubjects, setAllSubjects] = useState<SubjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');

  // Modals & Drawers
  const [streamModalOpen, setStreamModalOpen] = useState(false);
  const [editingStream, setEditingStream] = useState<CurriculumStreamRecord | null>(null);
  const [streamForm, setStreamForm] = useState({
    code: '',
    name: '',
    description: '',
    level: 'SSS',
    sort_order: 1,
  });

  // Selected stream for rules management
  const [selectedStreamForRules, setSelectedStreamForRules] = useState<CurriculumStreamRecord | null>(null);
  const [streamRules, setStreamRules] = useState<StreamRuleItem[]>([]);
  const [loadingRules, setLoadingRules] = useState(false);

  // New Rule Form
  const [newRuleForm, setNewRuleForm] = useState<{
    subject_id: string;
    rule_type: 'core' | 'elective';
    subject_tier: SubjectTier;
    elective_group: string;
    min_selections: number;
    max_selections: number;
  }>({
    subject_id: '',
    rule_type: 'core',
    subject_tier: 'core',
    elective_group: 'Group A',
    min_selections: 1,
    max_selections: 1,
  });

  // MBSSE SSSC Mode & Catalog Seeder state
  const [curriculumMode, setCurriculumMode] = useState<SssCurriculumMode>('flexible');
  const [migration076Missing, setMigration076Missing] = useState(false);
  const [modeUpdating, setModeUpdating] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [selectedCatalogStreams, setSelectedCatalogStreams] = useState<MbsseStreamCode[]>(
    MBSSE_SSSC_STREAMS.map(s => s.code)
  );
  const [selectedOptionalLater, setSelectedOptionalLater] = useState<string[]>([]);
  const [seedingCatalog, setSeedingCatalog] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deletingStream, setDeletingStream] = useState<CurriculumStreamRecord | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const [streamsRes, subjectsRes, modeRes] = await Promise.all([
      getCurriculumStreams(tenant),
      getSubjects(tenant, { is_active: true, limit: 500 }),
      getTenantCurriculumMode(tenant),
    ]);

    if (streamsRes.success) setStreams(streamsRes.data);
    if (subjectsRes.success) setAllSubjects(subjectsRes.data);
    if (modeRes.success) {
      setCurriculumMode(modeRes.mode);
      setMigration076Missing(Boolean(modeRes.migration076Missing));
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

  // Load rules when a stream is selected for rules
  const loadRulesForStream = useCallback(async (streamId: string) => {
    setLoadingRules(true);
    const res = await getStreamSubjectRules(tenant, streamId);
    if (res.success) {
      setStreamRules(res.data);
    } else {
      showNotification('error', res.error || 'Failed to load rules.');
    }
    setLoadingRules(false);
  }, [tenant]);

  useEffect(() => {
    if (!selectedStreamForRules) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadRulesForStream(selectedStreamForRules.id);
    });
    return () => {
      active = false;
    };
  }, [selectedStreamForRules, loadRulesForStream]);

  // Save Stream (Create or Update)
  const handleSaveStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!streamForm.code.trim() || !streamForm.name.trim()) return;
    setSaving(true);

    if (editingStream) {
      const res = await updateCurriculumStream(tenant, editingStream.id, streamForm);
      if (res.success) {
        showNotification('success', `Stream "${streamForm.name}" updated.`);
        setStreamModalOpen(false);
        setEditingStream(null);
        loadData();
      } else {
        showNotification('error', res.error || 'Failed to update stream.');
      }
    } else {
      const res = await createCurriculumStream(tenant, streamForm);
      if (res.success) {
        showNotification('success', `Stream "${streamForm.name}" created.`);
        setStreamModalOpen(false);
        loadData();
      } else {
        showNotification('error', res.error || 'Failed to create stream.');
      }
    }
    setSaving(false);
  };

  // Delete Stream
  const handleConfirmDeleteStream = async () => {
    if (!deletingStream) return;
    setSaving(true);
    const res = await deleteCurriculumStream(tenant, deletingStream.id);
    setSaving(false);
    if (res.success) {
      showNotification('success', `Stream "${deletingStream.name}" deactivated.`);
      setDeletingStream(null);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to delete stream.');
    }
  };

  // Add/Upsert Stream Subject Rule
  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStreamForRules || !newRuleForm.subject_id) return;
    setSaving(true);

    const isMbsse = curriculumMode === 'sl_mbsse_sssc';
    const effectiveRuleType = isMbsse
      ? subjectTierToRuleType(newRuleForm.subject_tier)
      : newRuleForm.rule_type;
    const effectiveElectiveGroup = isMbsse
      ? effectiveRuleType === 'elective'
        ? MBSSE_TIER_META[newRuleForm.subject_tier].electiveGroupName
        : undefined
      : newRuleForm.rule_type === 'elective'
      ? newRuleForm.elective_group
      : undefined;

    const res = await upsertStreamSubjectRule(tenant, {
      stream_id: selectedStreamForRules.id,
      subject_id: newRuleForm.subject_id,
      rule_type: effectiveRuleType,
      subject_tier: isMbsse
        ? newRuleForm.subject_tier
        : effectiveRuleType === 'core'
        ? 'core'
        : undefined,
      elective_group: effectiveElectiveGroup,
      min_selections: isMbsse ? (effectiveRuleType === 'core' ? 3 : 1) : newRuleForm.min_selections,
      max_selections: isMbsse ? (effectiveRuleType === 'core' ? 4 : 2) : newRuleForm.max_selections,
    });

    setSaving(false);
    if (res.success) {
      showNotification('success', 'Subject rule applied to stream.');
      setNewRuleForm({
        subject_id: '',
        rule_type: 'core',
        subject_tier: 'core',
        elective_group: 'Group A',
        min_selections: 1,
        max_selections: 1,
      });
      loadRulesForStream(selectedStreamForRules.id);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to add rule.');
    }
  };

  // Switch tenant SSS curriculum mode
  const handleChangeMode = async (nextMode: SssCurriculumMode) => {
    if (nextMode === curriculumMode) return;
    setModeUpdating(true);
    const res = await updateTenantCurriculumMode(tenant, nextMode);
    setModeUpdating(false);
    if (res.success) {
      setCurriculumMode(nextMode);
      showNotification(
        'success',
        nextMode === 'sl_mbsse_sssc'
          ? 'Switched to Sierra Leone MBSSE SSSC mode.'
          : 'Switched to Flexible / Legacy mode.'
      );
    } else {
      showNotification('error', res.error || 'Failed to update curriculum mode.');
    }
  };

  // Seed MBSSE SSSC official catalog
  const handleSeedCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCatalogStreams.length === 0) {
      showNotification('error', 'Select at least one MBSSE SSSC stream.');
      return;
    }
    setSeedingCatalog(true);
    const res = await seedMbsseCatalog(tenant, {
      streamCodes: selectedCatalogStreams,
      optionalLaterCodes: selectedOptionalLater,
    });
    setSeedingCatalog(false);
    if (res.success) {
      setCatalogModalOpen(false);
      if (res.migration076Missing) setMigration076Missing(true);
      showNotification(
        'success',
        `Catalog loaded: +${res.streamsCreated} streams (${res.streamsReused} reused), +${res.subjectsCreated} subjects (${res.subjectsReused} reused), +${res.rulesCreated} rules.`
      );
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to load MBSSE catalog.');
    }
  };

  // Delete Rule
  const handleDeleteRule = async (ruleId: string) => {
    setSaving(true);
    const res = await deleteStreamSubjectRule(tenant, ruleId);
    setSaving(false);
    if (res.success && selectedStreamForRules) {
      showNotification('success', 'Subject rule removed.');
      loadRulesForStream(selectedStreamForRules.id);
      loadData();
    } else {
      showNotification('error', res.error || 'Failed to remove rule.');
    }
  };

  const filteredStreams = streams.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(search.toLowerCase()) ||
                          s.code.toLowerCase().includes(search.toLowerCase());
    const matchesLevel = !levelFilter || s.level === levelFilter;
    return matchesSearch && matchesLevel;
  });

  // Calculate graduation summary & MBSSE readiness
  const readiness = evaluateSchoolStreamReadiness(streams);
  const coreRules = streamRules.filter(r => r.rule_type === 'core');
  const electiveRules = streamRules.filter(r => r.rule_type === 'elective');
  const electiveGroups = Array.from(new Set(electiveRules.map(r => r.elective_group || 'Group A')));
  const mbsseCoreRules = streamRules.filter(r => inferSubjectTier(r) === 'core');
  const mbsseAppliedRules = streamRules.filter(r => inferSubjectTier(r) === 'applied');
  const mbsseEverydayRules = streamRules.filter(r => inferSubjectTier(r) === 'everyday');

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto animate-fade-in w-full pb-16">
      {/* Toast Notification */}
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
            href={`/${tenant}/admin/academics/subjects`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Subjects Catalogue
          </Link>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <Layers className="w-7 h-7 text-[hsl(var(--accent))]" />
            Curriculum Streams &amp; Faculty Rules
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Configure academic faculties (Science, Arts, Commercial), core curricula, and elective graduation rules
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setCatalogModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.3)] text-xs font-bold text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.2)] transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Load MBSSE SSSC Catalog
          </button>
          <Link
            href={`/${tenant}/admin/academics/subject-groups`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Subject Groups
          </Link>
          <Link
            href={`/${tenant}/admin/academics/stream-assignments`}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <GraduationCap className="w-3.5 h-3.5" /> Student Stream Assignments
          </Link>
          <button
            onClick={() => {
              setEditingStream(null);
              setStreamForm({ code: '', name: '', description: '', level: 'SSS', sort_order: streams.length + 1 });
              setStreamModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" /> Add Curriculum Stream
          </button>
        </div>
      </div>

      {/* Curriculum Framework Mode & MBSSE Readiness Bar */}
      <div className={`rounded-3xl p-4 sm:p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
        curriculumMode === 'sl_mbsse_sssc' && !readiness.isCompliant
          ? 'bg-amber-500/10 border-amber-500/30'
          : curriculumMode === 'sl_mbsse_sssc'
          ? 'bg-emerald-500/5 border-emerald-500/25'
          : 'glass-card border-[hsl(var(--border))]'
      }`}>
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {curriculumMode === 'sl_mbsse_sssc' && !readiness.isCompliant ? (
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            ) : curriculumMode === 'sl_mbsse_sssc' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <Shield className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
            )}
            <span className="text-xs font-black uppercase tracking-wider text-[hsl(var(--text-primary))]">
              SSS Curriculum Mode: {curriculumMode === 'sl_mbsse_sssc' ? 'Sierra Leone MBSSE SSSC' : 'Flexible / Legacy'}
            </span>
          </div>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            {curriculumMode === 'sl_mbsse_sssc'
              ? readiness.message
              : 'Students auto-enroll in all stream core subjects and pick from configured elective groups. Switch to MBSSE SSSC to enable Core / Applied / Everyday tiers and the 4-bucket Choice Template.'}
          </p>
          {migration076Missing && (
            <p className="text-[11px] font-semibold text-amber-500">
              Pending DB migration: run 076_sl_sssc_curriculum_tiers.sql in Supabase SQL Editor to enable mode switching and tier persistence.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] shrink-0 w-fit">
          <button
            type="button"
            disabled={modeUpdating}
            onClick={() => handleChangeMode('flexible')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
              curriculumMode === 'flexible'
                ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
            }`}
          >
            Flexible / Legacy
          </button>
          <button
            type="button"
            disabled={modeUpdating}
            onClick={() => handleChangeMode('sl_mbsse_sssc')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
              curriculumMode === 'sl_mbsse_sssc'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
            }`}
          >
            MBSSE SSSC (5 Streams)
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="glass-card p-4 rounded-3xl">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search streams by name or code…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>
          <select
            value={levelFilter}
            onChange={e => setLevelFilter(e.target.value)}
            className="h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] focus:outline-none min-w-[150px]"
          >
            <option value="">All Levels</option>
            <option value="SSS">Senior Secondary (SSS)</option>
            <option value="JSS">Junior Secondary (JSS)</option>
            <option value="TVET">Technical / Vocational</option>
            <option value="ALL">All Levels</option>
          </select>
        </div>
      </div>

      {/* Stream Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card rounded-3xl p-6 animate-pulse space-y-4">
              <div className="h-5 bg-[hsl(var(--bg-tertiary))] rounded-lg w-1/2" />
              <div className="h-4 bg-[hsl(var(--bg-tertiary))] rounded-lg w-3/4" />
              <div className="h-10 bg-[hsl(var(--bg-tertiary))] rounded-2xl" />
            </div>
          ))}
        </div>
      ) : filteredStreams.length === 0 ? (
        <div className="glass-card rounded-3xl p-16 text-center space-y-3">
          <Layers className="w-10 h-10 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h3 className="text-base font-black text-[hsl(var(--text-primary))]">No streams found</h3>
          <p className="text-xs text-[hsl(var(--text-secondary))]">Try adjusting your filters or create a new curriculum stream.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredStreams.map(stream => (
            <div
              key={stream.id}
              className="glass-card rounded-3xl p-6 border border-[hsl(var(--border))] hover:shadow-xl transition-all space-y-4 flex flex-col justify-between group"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black font-mono text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)] px-2.5 py-0.5 rounded-lg">
                        {stream.code}
                      </span>
                      {stream.level && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]">
                          {stream.level}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-[hsl(var(--text-primary))] leading-tight">
                      {stream.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingStream(stream);
                        setStreamForm({
                          code: stream.code,
                          name: stream.name,
                          description: stream.description || '',
                          level: stream.level || 'SSS',
                          sort_order: stream.sort_order,
                        });
                        setStreamModalOpen(true);
                      }}
                      className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] transition-colors"
                      title="Edit Stream"
                      aria-label={`Edit ${stream.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeletingStream(stream)}
                      className="p-2 rounded-xl hover:bg-red-500/10 text-[hsl(var(--text-tertiary))] hover:text-red-400 transition-colors"
                      title="Deactivate Stream"
                      aria-label={`Deactivate ${stream.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {stream.description && (
                  <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">
                    {stream.description}
                  </p>
                )}

                <div className="flex items-center gap-4 text-xs font-bold text-[hsl(var(--text-tertiary))] pt-2 border-t border-[hsl(var(--border)/0.5)]">
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                    {stream.subject_count ?? 0} Subjects
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    {stream.student_count ?? 0} Students
                  </span>
                </div>
              </div>

              <button
                onClick={() => setSelectedStreamForRules(stream)}
                className="w-full flex items-center justify-center gap-2 h-11 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" /> Configure Subject Rules
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Stream Modal (Add / Edit) */}
      {streamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-5 animate-fade-in">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.15)]">
                  <Layers className="w-5 h-5 text-[hsl(var(--accent))]" />
                </div>
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                  {editingStream ? 'Edit Curriculum Stream' : 'New Curriculum Stream'}
                </h3>
              </div>
              <button
                onClick={() => setStreamModalOpen(false)}
                className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSaveStream} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Stream Code *</label>
                  <input
                    required
                    type="text"
                    value={streamForm.code}
                    onChange={e => setStreamForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                    placeholder="e.g. SCI_TECH"
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono font-bold text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Education Level</label>
                  <select
                    value={streamForm.level}
                    onChange={e => setStreamForm(p => ({ ...p, level: e.target.value }))}
                    className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))]"
                  >
                    <option value="SSS">Senior Secondary (SSS)</option>
                    <option value="JSS">Junior Secondary (JSS)</option>
                    <option value="TVET">Technical / Vocational</option>
                    <option value="ALL">All Levels</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Stream Name *</label>
                <input
                  required
                  type="text"
                  value={streamForm.name}
                  onChange={e => setStreamForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Sciences & Technologies"
                  className="w-full h-11 px-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Description / Focus Areas</label>
                <textarea
                  value={streamForm.description}
                  onChange={e => setStreamForm(p => ({ ...p, description: e.target.value }))}
                  rows={3}
                  placeholder="e.g. Physics, Chemistry, Biology, Further Maths, ICT..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStreamModalOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90"
                >
                  {saving ? 'Saving…' : editingStream ? 'Save Changes' : 'Create Stream'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stream Subject Rules Drawer / Modal */}
      {selectedStreamForRules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-4xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl max-h-[90vh] overflow-y-auto flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-[hsl(var(--border))] sticky top-0 bg-[hsl(var(--bg-secondary))] z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[hsl(var(--accent)/0.15)]">
                  <Sliders className="w-5 h-5 text-[hsl(var(--accent))]" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                    Subject Rules — {selectedStreamForRules.name}
                  </h2>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    Define Core subjects (mandatory) vs Elective Groups (student selectable)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/${tenant}/admin/academics/subject-groups?stream=${selectedStreamForRules.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
                >
                  <LayoutGrid className="w-3 h-3" /> Manage Groups
                </Link>
                <button
                  onClick={() => setSelectedStreamForRules(null)}
                  className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]"
                  aria-label="Close subject rules modal"
                >
                  <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {/* Graduation Rule Summary Banner */}
              <div className="p-4 rounded-2xl bg-[hsl(var(--accent)/0.08)] border border-[hsl(var(--accent)/0.2)] space-y-1">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-[hsl(var(--accent))]" />
                  <h4 className="text-xs font-black text-[hsl(var(--text-primary))]">
                    Student Enrollment &amp; Graduation Blueprint
                  </h4>
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  {curriculumMode === 'sl_mbsse_sssc' ? (
                    <>
                      MBSSE SSSC mode active: learners specializing in this stream choose{' '}
                      <strong className="text-[hsl(var(--text-primary))]">3–4 Core</strong> (from {mbsseCoreRules.length} configured) and{' '}
                      <strong className="text-[hsl(var(--text-primary))]">1–2 Applied</strong> (from {mbsseAppliedRules.length} configured), plus{' '}
                      <strong className="text-[hsl(var(--text-primary))]">1–2 Applied</strong> and{' '}
                      <strong className="text-[hsl(var(--text-primary))]">1–2 Everyday</strong> from other streams ({mbsseEverydayRules.length} Everyday here are reserved for other streams).
                    </>
                  ) : (
                    <>
                      Students assigned to this stream will automatically be enrolled in{' '}
                      <strong className="text-[hsl(var(--text-primary))]">{coreRules.length} Core subject(s)</strong>.
                      {electiveGroups.length > 0 ? (
                        <>
                          {' '}Additionally, they select from{' '}
                          <strong className="text-[hsl(var(--text-primary))]">
                            {electiveGroups.length} elective group(s)
                          </strong>{' '}
                          ({electiveGroups.join(', ')}).
                        </>
                      ) : (
                        ' No elective groups configured yet.'
                      )}
                    </>
                  )}
                </p>
              </div>

              {/* Add New Rule Form */}
              <form onSubmit={handleAddRule} className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-3">
                <h4 className="text-xs font-black text-[hsl(var(--text-primary))] uppercase tracking-wider flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Add Subject to Stream
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">Select Subject *</label>
                    <select
                      required
                      value={newRuleForm.subject_id}
                      onChange={e => setNewRuleForm(p => ({ ...p, subject_id: e.target.value }))}
                      className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                    >
                      <option value="">-- Choose Subject --</option>
                      {allSubjects
                        .filter(s => !streamRules.some(r => r.subject_id === s.id))
                        .map(s => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.code || 'NO-CODE'})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">
                      {curriculumMode === 'sl_mbsse_sssc' ? 'MBSSE Subject Tier' : 'Requirement Type'}
                    </label>
                    {curriculumMode === 'sl_mbsse_sssc' ? (
                      <select
                        value={newRuleForm.subject_tier}
                        onChange={e => {
                          const tier = e.target.value as SubjectTier;
                          setNewRuleForm(p => ({
                            ...p,
                            subject_tier: tier,
                            rule_type: subjectTierToRuleType(tier),
                            elective_group: MBSSE_TIER_META[tier].electiveGroupName,
                          }));
                        }}
                        className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                      >
                        <option value="core">Core (Pure / Specialist)</option>
                        <option value="applied">Applied (Practical)</option>
                        <option value="everyday">Everyday (Cross-Stream Only)</option>
                      </select>
                    ) : (
                      <select
                        value={newRuleForm.rule_type}
                        onChange={e => setNewRuleForm(p => ({ ...p, rule_type: e.target.value as 'core' | 'elective' }))}
                        className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                      >
                        <option value="core">Core (Mandatory)</option>
                        <option value="elective">Elective Group</option>
                      </select>
                    )}
                  </div>

                  {curriculumMode !== 'sl_mbsse_sssc' && newRuleForm.rule_type === 'elective' ? (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[hsl(var(--text-secondary))]">Elective Group</label>
                      <input
                        type="text"
                        value={newRuleForm.elective_group}
                        onChange={e => setNewRuleForm(p => ({ ...p, elective_group: e.target.value }))}
                        placeholder="e.g. Group A"
                        className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                      />
                    </div>
                  ) : (
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={saving || !newRuleForm.subject_id}
                        className="w-full h-10 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                      >
                        {saving ? 'Adding…' : 'Add Subject'}
                      </button>
                    </div>
                  )}
                </div>

                {curriculumMode !== 'sl_mbsse_sssc' && newRuleForm.rule_type === 'elective' && (
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[hsl(var(--border)/0.5)]">
                    <div>
                      <label className="text-[10px] font-bold text-[hsl(var(--text-secondary))]">Min Picks from Group</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={newRuleForm.min_selections}
                        onChange={e => setNewRuleForm(p => ({ ...p, min_selections: parseInt(e.target.value) || 1 }))}
                        className="w-full h-9 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-[hsl(var(--text-secondary))]">Max Picks from Group</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={newRuleForm.max_selections}
                        onChange={e => setNewRuleForm(p => ({ ...p, max_selections: parseInt(e.target.value) || 1 }))}
                        className="w-full h-9 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={saving || !newRuleForm.subject_id}
                        className="w-full h-9 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                      >
                        {saving ? 'Adding…' : 'Add Elective'}
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Rules List */}
              {loadingRules ? (
                <div className="p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">Loading rules…</div>
              ) : streamRules.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))]">
                  No subjects assigned to this stream yet. Use the form above to add core and elective subjects.
                </div>
              ) : curriculumMode === 'sl_mbsse_sssc' ? (
                <div className="space-y-5">
                  {(
                    [
                      { tier: 'core' as SubjectTier, items: mbsseCoreRules, hint: 'Own-stream learners choose 3–4 Core subjects' },
                      { tier: 'applied' as SubjectTier, items: mbsseAppliedRules, hint: 'Own-stream choose 1–2; other streams choose 1–2' },
                      { tier: 'everyday' as SubjectTier, items: mbsseEverydayRules, hint: 'Available only to learners from other streams (pick 1–2)' },
                    ]
                  ).map(section => (
                    <div key={section.tier} className="space-y-2 pt-2 first:pt-0 border-t first:border-t-0 border-[hsl(var(--border)/0.5)]">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <h4 className="text-xs font-black uppercase tracking-wider text-[hsl(var(--text-primary))] flex items-center gap-2">
                          <span>{MBSSE_TIER_META[section.tier].label}s ({section.items.length})</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${MBSSE_TIER_META[section.tier].badgeClass}`}>
                            {MBSSE_TIER_META[section.tier].shortLabel}
                          </span>
                        </h4>
                        <span className="text-[10px] font-semibold text-[hsl(var(--text-tertiary))]">{section.hint}</span>
                      </div>
                      {section.items.length === 0 ? (
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] italic py-1">
                          No {MBSSE_TIER_META[section.tier].shortLabel.toLowerCase()} subjects added yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {section.items.map(rule => (
                            <div key={rule.id} className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-xs font-mono font-bold text-[hsl(var(--accent))] shrink-0">{rule.subject_code}</span>
                                <span className="text-xs font-bold text-[hsl(var(--text-primary))] truncate">{rule.subject_name}</span>
                              </div>
                              <button
                                onClick={() => handleDeleteRule(rule.id)}
                                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Core Subjects */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-[hsl(var(--text-primary))] uppercase tracking-wider flex items-center justify-between">
                      <span>Core Subjects ({coreRules.length})</span>
                      <span className="text-[10px] font-semibold text-[hsl(var(--text-tertiary))] lowercase">Mandatory for all stream students</span>
                    </h4>
                    <div className="space-y-1.5">
                      {coreRules.map(rule => (
                        <div key={rule.id} className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <span className="text-xs font-mono font-bold text-[hsl(var(--accent))]">{rule.subject_code}</span>
                            <span className="text-xs font-bold text-[hsl(var(--text-primary))]">{rule.subject_name}</span>
                          </div>
                          <button
                            onClick={() => handleDeleteRule(rule.id)}
                            className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Elective Groups */}
                  {electiveGroups.map(group => {
                    const groupRules = electiveRules.filter(r => (r.elective_group || 'Group A') === group);
                    const minPicks = groupRules[0]?.min_selections ?? 1;
                    const maxPicks = groupRules[0]?.max_selections ?? 1;

                    return (
                      <div key={group} className="space-y-2 pt-2 border-t border-[hsl(var(--border)/0.5)]">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black text-violet-400 uppercase tracking-wider">
                            {group} Electives ({groupRules.length} subjects)
                          </h4>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-violet-500/10 text-violet-400 border border-violet-500/20">
                            Pick {minPicks === maxPicks ? `${minPicks}` : `${minPicks} to ${maxPicks}`}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {groupRules.map(rule => (
                            <div key={rule.id} className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between">
                              <div className="flex items-center gap-2.5">
                                <span className="text-xs font-mono font-bold text-violet-400">{rule.subject_code}</span>
                                <span className="text-xs font-bold text-[hsl(var(--text-primary))]">{rule.subject_name}</span>
                              </div>
                              <button
                                onClick={() => handleDeleteRule(rule.id)}
                                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Load MBSSE SSSC Official Catalog Modal */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div>
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Load MBSSE SSSC Catalog</h3>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Idempotently creates missing streams, subjects, and Core / Applied / Everyday rules without overwriting existing rows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="p-2 rounded-xl hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <form onSubmit={handleSeedCatalog} className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-[hsl(var(--text-secondary))]">
                    National Specialist Streams ({selectedCatalogStreams.length}/5)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCatalogStreams(
                        selectedCatalogStreams.length === MBSSE_SSSC_STREAMS.length
                          ? []
                          : MBSSE_SSSC_STREAMS.map(s => s.code)
                      )
                    }
                    className="text-[11px] font-bold text-[hsl(var(--accent))] hover:underline"
                  >
                    {selectedCatalogStreams.length === MBSSE_SSSC_STREAMS.length ? 'Clear all' : 'Select all 5'}
                  </button>
                </div>

                <div className="space-y-2">
                  {MBSSE_SSSC_STREAMS.map(st => {
                    const checked = selectedCatalogStreams.includes(st.code);
                    const coreCount = st.subjects.filter(s => s.tier === 'core').length;
                    const appliedCount = st.subjects.filter(s => s.tier === 'applied').length;
                    const everydayCount = st.subjects.filter(s => s.tier === 'everyday').length;
                    return (
                      <label
                        key={st.code}
                        className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[hsl(var(--accent)/0.08)] border-[hsl(var(--accent)/0.4)]'
                            : 'bg-[hsl(var(--bg-tertiary)/0.5)] border-[hsl(var(--border))]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCatalogStreams(prev =>
                              prev.includes(st.code) ? prev.filter(c => c !== st.code) : [...prev, st.code]
                            )
                          }
                          className="mt-0.5 rounded border-[hsl(var(--border))]"
                        />
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-[hsl(var(--text-primary))]">{st.name}</span>
                            <span className="text-[10px] font-mono font-bold text-[hsl(var(--accent))]">{st.code}</span>
                          </div>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            {coreCount} Core · {appliedCount} Applied · {everydayCount} Everyday
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
                {selectedCatalogStreams.length < 3 && (
                  <p className="text-[11px] font-semibold text-amber-500">
                    Note: MBSSE requires each Senior Secondary school to offer at least 3 of the 5 national streams.
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-[hsl(var(--border)/0.6)]">
                <label className="text-xs font-black uppercase tracking-wider text-[hsl(var(--text-secondary))]">
                  Optional &ldquo;(Later)&rdquo; Subjects from Framework Menu
                </label>
                <div className="space-y-2">
                  {MBSSE_OPTIONAL_LATER_SUBJECTS.map(opt => {
                    const checked = selectedOptionalLater.includes(opt.code);
                    return (
                      <label
                        key={opt.code}
                        className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedOptionalLater(prev =>
                              prev.includes(opt.code) ? prev.filter(c => c !== opt.code) : [...prev, opt.code]
                            )
                          }
                          className="rounded border-[hsl(var(--border))]"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                            {opt.name} (Later)
                          </p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">
                            {opt.streamName} · {MBSSE_TIER_META[opt.tier].shortLabel}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCatalogModalOpen(false)}
                  className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={seedingCatalog || selectedCatalogStreams.length === 0}
                  className="flex-1 h-11 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {seedingCatalog ? 'Loading Catalog…' : `Load ${selectedCatalogStreams.length} Stream(s)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate Stream Confirm Modal */}
      {deletingStream && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/10">
                <AlertTriangle className="w-5 h-5 text-red-400" />
              </div>
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Deactivate Stream</h3>
            </div>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              Are you sure you want to deactivate stream{' '}
              <strong className="text-[hsl(var(--text-primary))]">{deletingStream.name}</strong>?
              Historical assignments and records will be preserved.
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingStream(null)}
                className="flex-1 h-11 rounded-2xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDeleteStream}
                className="flex-1 h-11 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-500/25 transition-colors disabled:opacity-50"
              >
                {saving ? 'Deactivating…' : 'Deactivate Stream'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
