'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Plus, Trash2, Workflow, CheckCircle2, AlertCircle, ChevronRight,
  School, Calendar, GraduationCap, X, Pencil
} from 'lucide-react';
import {
  getAcademicSessions,
  createAcademicSession,
  updateAcademicSession,
  deleteAcademicSession,
  generateAcademicStructure,
  type GenerateStructureResult,
} from '@/app/actions/academic-sessions';

export interface TermConfig {
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  sortOrder?: number;
}

export interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  terms: TermConfig[];
}

export interface GradeStructure {
  level: string;
  streams: string[];
  sectionsPerStream: number;
}

interface AcademicStructureProps {
  organization?: { id?: string; name?: string };
  isEmbedded?: boolean;
}

type BannerState = { type: 'success' | 'error'; text: string } | null;

export default function AcademicStructure({ organization, isEmbedded = false }: AcademicStructureProps) {
  const params = useParams();
  const tenantSlug = (params?.tenant as string) || organization?.id || '';

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<BannerState>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Modals
  const [isAddingYear, setIsAddingYear] = useState(false);
  const [editingYear, setEditingYear] = useState<AcademicYear | null>(null);
  const [deletingYear, setDeletingYear] = useState<AcademicYear | null>(null);

  const currentYear = new Date().getFullYear();
  const [newYearData, setNewYearData] = useState<{
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    terms: TermConfig[];
  }>({
    name: `${currentYear}/${currentYear + 1}`,
    startDate: `${currentYear}-09-01`,
    endDate: `${currentYear + 1}-07-31`,
    isCurrent: false,
    terms: [
      { name: 'First Term', startDate: `${currentYear}-09-01`, endDate: `${currentYear}-12-20`, isCurrent: true, sortOrder: 1 },
      { name: 'Second Term', startDate: `${currentYear + 1}-01-05`, endDate: `${currentYear + 1}-04-10`, isCurrent: false, sortOrder: 2 },
      { name: 'Third Term', startDate: `${currentYear + 1}-04-25`, endDate: `${currentYear + 1}-07-20`, isCurrent: false, sortOrder: 3 },
    ],
  });

  const [editYearData, setEditYearData] = useState<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    terms: TermConfig[];
  }>({
    id: '',
    name: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    terms: [],
  });

  const [gradeStructures, setGradeStructures] = useState<GradeStructure[]>([
    { level: 'JSS 1', streams: ['General'], sectionsPerStream: 2 },
    { level: 'JSS 2', streams: ['General'], sectionsPerStream: 2 },
    { level: 'JSS 3', streams: ['General'], sectionsPerStream: 2 },
    { level: 'SS 1', streams: ['Science', 'Arts', 'Commercial'], sectionsPerStream: 1 },
    { level: 'SS 2', streams: ['Science', 'Arts', 'Commercial'], sectionsPerStream: 1 },
    { level: 'SS 3', streams: ['Science', 'Arts', 'Commercial'], sectionsPerStream: 1 },
  ]);

  const [generationResult, setGenerationResult] = useState<GenerateStructureResult | null>(null);

  const fetchSessions = useCallback(async () => {
    if (!tenantSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await getAcademicSessions(tenantSlug);
    if (res.success && res.data) {
      const formatted: AcademicYear[] = res.data.map(d => ({
        id: d.id,
        name: d.name,
        startDate: d.start_date,
        endDate: d.end_date,
        isCurrent: d.is_current,
        terms: d.terms.map((t, idx) => ({
          id: t.id,
          name: t.name,
          startDate: t.start_date,
          endDate: t.end_date,
          isCurrent: t.is_current,
          sortOrder: t.sort_order || idx + 1,
        })),
      }));
      setAcademicYears(formatted);
      setSelectedYear(prev => {
        if (prev && formatted.some(y => y.id === prev)) return prev;
        const current = formatted.find(y => y.isCurrent) || formatted[0];
        return current?.id || '';
      });
    } else if (res.error) {
      setBanner({ type: 'error', text: res.error });
    }
    setLoading(false);
  }, [tenantSlug]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const addGradeLevel = () => {
    setGradeStructures(prev => [...prev, { level: '', streams: ['General'], sectionsPerStream: 1 }]);
  };

  const removeGradeLevel = (index: number) => {
    setGradeStructures(prev => prev.filter((_, i) => i !== index));
  };

  const updateGradeLevel = (index: number, updates: Partial<GradeStructure>) => {
    setGradeStructures(prev => {
      const next = [...prev];
      next[index] = { ...next[index], ...updates };
      return next;
    });
  };

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newYearData.name.trim()) return;

    setSaving(true);
    const res = await createAcademicSession(tenantSlug, {
      name: newYearData.name.trim(),
      startDate: newYearData.startDate,
      endDate: newYearData.endDate,
      isCurrent: newYearData.isCurrent || academicYears.length === 0,
      terms: newYearData.terms,
    });
    setSaving(false);

    if (res.success) {
      setIsAddingYear(false);
      setBanner({ type: 'success', text: `Created academic session "${newYearData.name.trim()}".` });
      fetchSessions();
    } else {
      setFormError(res.error || 'Failed to create academic session.');
    }
  };

  const handleEditYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!editingYear || !editYearData.name.trim()) return;

    setSaving(true);
    const res = await updateAcademicSession(tenantSlug, editYearData.id, {
      name: editYearData.name.trim(),
      startDate: editYearData.startDate,
      endDate: editYearData.endDate,
      isCurrent: editYearData.isCurrent,
      terms: editYearData.terms,
    });
    setSaving(false);

    if (res.success) {
      setEditingYear(null);
      setBanner({ type: 'success', text: `Updated academic session "${editYearData.name.trim()}".` });
      fetchSessions();
    } else {
      setFormError(res.error || 'Failed to update academic session.');
    }
  };

  const handleDeleteYear = async () => {
    if (!deletingYear) return;

    setSaving(true);
    const res = await deleteAcademicSession(tenantSlug, deletingYear.id);
    setSaving(false);

    if (res.success) {
      if (selectedYear === deletingYear.id) {
        setSelectedYear(academicYears.find(y => y.id !== deletingYear.id)?.id || '');
      }
      setBanner({ type: 'success', text: `Deleted academic session "${deletingYear.name}".` });
      setDeletingYear(null);
      fetchSessions();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to delete academic session.' });
      setDeletingYear(null);
    }
  };

  const generateStructure = async () => {
    setBanner(null);
    if (!selectedYear) {
      setBanner({ type: 'error', text: 'Please select an academic session first.' });
      return;
    }

    setSaving(true);
    const res = await generateAcademicStructure(tenantSlug, selectedYear, gradeStructures);
    setSaving(false);

    if (res.success) {
      setGenerationResult(res);
      setStep(3);
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to generate classes and sections.' });
    }
  };

  const selectedYearObj = academicYears.find(y => y.id === selectedYear);

  return (
    <div className={isEmbedded ? 'space-y-5 md:space-y-6' : 'max-w-4xl mx-auto space-y-5 md:space-y-6'}>
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--accent))] mb-1">
            Live Database Sync
          </p>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[hsl(var(--text-primary))]">Academic Structure</h2>
          <p className="text-[hsl(var(--text-secondary))] mt-0.5 text-xs sm:text-sm">
            Configure academic sessions and generate real grade levels, streams, and section arms in your database.
          </p>
        </div>

        {/* Wizard Step Progress */}
        <div className="flex items-center gap-1.5 bg-[hsl(var(--bg-tertiary))] p-1 rounded-xl border border-[hsl(var(--border))] w-full sm:w-auto overflow-x-auto shrink-0">
          {[
            { stepNum: 1, label: 'Session' },
            { stepNum: 2, label: 'Levels & Streams' },
            { stepNum: 3, label: 'Complete' },
          ].map(({ stepNum, label }) => (
            <div
              key={stepNum}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors shrink-0 ${
                step === stepNum
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] font-black'
                  : 'text-[hsl(var(--text-tertiary))]'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-md flex items-center justify-center font-black text-[11px] ${
                  step === stepNum
                    ? 'bg-[hsl(var(--accent))] text-white'
                    : step > stepNum
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))]'
                }`}
              >
                {step > stepNum ? <CheckCircle2 className="w-3.5 h-3.5" /> : stepNum}
              </div>
              <span className="text-xs font-bold hidden sm:inline">{label}</span>
            </div>
          ))}
        </div>
      </header>

      {/* Inline Banner */}
      {banner && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-500/10 border-red-500/25 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="font-semibold break-words">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Step 1: Session Selection */}
      {step === 1 && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Select Academic Session</h3>
                <p className="text-xs text-[hsl(var(--text-secondary))]">Choose or create the school year to configure.</p>
              </div>
            </div>
            <Link
              href={`/${tenantSlug}/admin/academics/years`}
              className="text-xs font-bold text-[hsl(var(--accent))] hover:underline shrink-0"
            >
              Open Session Registry →
            </Link>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-7 h-7 border-4 border-[hsl(var(--accent)/0.2)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {academicYears.map(year => {
                const isSelected = selectedYear === year.id;
                return (
                  <div
                    key={year.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedYear(year.id)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setSelectedYear(year.id); }}
                    className={`group flex items-center justify-between p-4 rounded-xl border-2 transition-colors text-left cursor-pointer ${
                      isSelected
                        ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.06)]'
                        : 'border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] bg-[hsl(var(--bg-tertiary)/0.35)]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-black text-[hsl(var(--text-primary))] text-sm sm:text-base">{year.name}</p>
                        {year.isCurrent && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[hsl(var(--text-secondary))] tabular-nums">
                        {year.terms?.length || 0} Terms · {year.startDate} → {year.endDate}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setFormError(null);
                          setEditingYear(year);
                          setEditYearData({
                            id: year.id,
                            name: year.name,
                            startDate: year.startDate,
                            endDate: year.endDate,
                            isCurrent: Boolean(year.isCurrent),
                            terms: year.terms || [],
                          });
                        }}
                        aria-label={`Edit ${year.name}`}
                        className="p-1.5 hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))] rounded-lg text-[hsl(var(--text-tertiary))]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setDeletingYear(year);
                        }}
                        aria-label={`Delete ${year.name}`}
                        className="p-1.5 hover:bg-red-500/10 hover:text-red-500 rounded-lg text-[hsl(var(--text-tertiary))]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {isSelected && <CheckCircle2 className="w-5 h-5 text-[hsl(var(--accent))] shrink-0 ml-1" />}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => { setFormError(null); setIsAddingYear(true); }}
                className="p-5 rounded-xl border-2 border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.2)] flex flex-col items-center justify-center text-center hover:border-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.04)] transition-colors min-h-[96px]"
              >
                <Plus className="w-5 h-5 text-[hsl(var(--text-tertiary))] mb-1" />
                <span className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                  Create New Session
                </span>
              </button>
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={!selectedYear}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-6 bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
            >
              <span>Continue to Levels &amp; Streams</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Levels & Streams Configuration */}
      {step === 2 && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-violet-500/10 text-violet-600 dark:text-violet-400 rounded-xl shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Grade Levels &amp; Streams Blueprint</h3>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Creates missing classes and section arms directly in PostgreSQL for <strong className="text-[hsl(var(--accent))]">{selectedYearObj?.name}</strong> (existing rows are preserved).
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={addGradeLevel}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white rounded-xl font-bold text-xs shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" /> Add Level
            </button>
          </div>

          <div className="space-y-3.5">
            {gradeStructures.map((grade, idx) => (
              <div
                key={idx}
                className="p-4 bg-[hsl(var(--bg-tertiary)/0.35)] rounded-xl border border-[hsl(var(--border))] space-y-3"
              >
                <div className="flex items-end justify-between gap-3">
                  <div className="flex-1 max-w-xs">
                    <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Grade Level Title
                    </label>
                    <input
                      type="text"
                      value={grade.level}
                      onChange={e => updateGradeLevel(idx, { level: e.target.value })}
                      placeholder="e.g. SS 1"
                      className="w-full min-h-[40px] px-3 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg font-bold text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeGradeLevel(idx)}
                    aria-label="Remove level"
                    className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                    Streams
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['Science', 'Arts', 'Commercial', 'General', 'Technical'].map(s => {
                      const isSelected = grade.streams.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            const streams = isSelected
                              ? grade.streams.filter(item => item !== s)
                              : [...grade.streams, s];
                            updateGradeLevel(idx, { streams });
                          }}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                            isSelected
                              ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                              : 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  <div>
                    <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Sections per Stream
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={grade.sectionsPerStream}
                      onChange={e => updateGradeLevel(idx, { sectionsPerStream: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                      className="w-full min-h-[40px] px-3 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg font-bold text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <div className="flex items-end">
                    <div className="w-full min-h-[40px] px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] flex items-center text-xs text-[hsl(var(--text-secondary))]">
                      Will configure{' '}
                      <strong className="text-[hsl(var(--accent))] mx-1 tabular-nums">
                        {grade.streams.length * grade.sectionsPerStream}
                      </strong>{' '}
                      section arms
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
            >
              ← Back to Session
            </button>

            <button
              type="button"
              onClick={generateStructure}
              disabled={saving || gradeStructures.length === 0}
              className="min-h-[44px] sm:min-h-[40px] px-6 bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Workflow className="w-4 h-4" />
              <span>{saving ? 'Saving to Database…' : 'Generate & Save Classes'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Persisted Complete */}
      {step === 3 && generationResult && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto border border-emerald-500/20">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xl font-black text-[hsl(var(--text-primary))]">Academic Structure Saved</h3>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Real class and section records have been saved for <strong>{selectedYearObj?.name}</strong>.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-xl mx-auto text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
              <p className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Classes Created</p>
              <p className="text-lg font-black text-emerald-700 dark:text-emerald-400">{generationResult.classesCreated}</p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
              <p className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Classes Reused</p>
              <p className="text-lg font-black text-[hsl(var(--text-primary))]">{generationResult.classesReused}</p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
              <p className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Arms Created</p>
              <p className="text-lg font-black text-emerald-700 dark:text-emerald-400">{generationResult.sectionsCreated}</p>
            </div>
            <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
              <p className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Arms Reused</p>
              <p className="text-lg font-black text-[hsl(var(--text-primary))]">{generationResult.sectionsReused}</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <Link
              href={`/${tenantSlug}/admin/academics/classes`}
              className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold inline-flex items-center justify-center"
            >
              Open Classes &amp; Sections →
            </Link>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
            >
              Back to Sessions
            </button>
          </div>
        </div>
      )}

      {/* Callout Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-blue-500/5 border border-blue-500/20 flex gap-3.5">
        <div className="p-2.5 bg-blue-500/10 rounded-xl shrink-0 self-start text-blue-600 dark:text-blue-400">
          <School className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h4 className="font-bold text-sm text-[hsl(var(--text-primary))]">Sierra Leone 6-3-3-4 Standard</h4>
          <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
            Running the structure generator is safe and repeatable — it creates missing grade levels and stream arms in your database without overwriting existing classes, capacities, or teacher assignments.
          </p>
        </div>
      </div>

      {/* Add / Edit Session Modal */}
      {(isAddingYear || editingYear) && (() => {
        const isEdit = Boolean(editingYear);
        const form = isEdit ? editYearData : newYearData;
        const setForm = (updater: (prev: typeof editYearData) => typeof editYearData) => {
          if (isEdit) setEditYearData(updater);
          else setNewYearData(prev => updater({ id: '', ...prev }));
        };

        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true">
            <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] shadow-2xl border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
                <div>
                  <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                    {isEdit ? 'Edit Academic Session' : 'Add New Academic Session'}
                  </h3>
                  <p className="text-xs text-[hsl(var(--text-secondary))]">Update session dates and term windows.</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setIsAddingYear(false); setEditingYear(null); }}
                  aria-label="Close modal"
                  className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={isEdit ? handleEditYear : handleAddYear} className="flex flex-col flex-1 min-h-0">
                <div className="p-5 space-y-4 overflow-y-auto flex-1">
                  {formError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Academic Year Name *
                    </label>
                    <input
                      required
                      type="text"
                      value={form.name}
                      onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. 2026/2027"
                      className="w-full min-h-[44px] px-3.5 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Start Date *</label>
                      <input
                        required
                        type="date"
                        value={form.startDate}
                        onChange={e => setForm(p => ({ ...p, startDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs text-[hsl(var(--text-primary))]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">End Date *</label>
                      <input
                        required
                        type="date"
                        value={form.endDate}
                        onChange={e => setForm(p => ({ ...p, endDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs text-[hsl(var(--text-primary))]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isCurrent}
                      onChange={e => setForm(p => ({ ...p, isCurrent: e.target.checked }))}
                      className="w-4 h-4 accent-[hsl(var(--accent))] rounded"
                    />
                    <span className="text-xs font-bold text-[hsl(var(--text-primary))]">Set as current active session</span>
                  </label>

                  <div className="space-y-2.5 pt-2 border-t border-[hsl(var(--border))]">
                    <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">
                      Term Boundaries
                    </label>
                    {form.terms.map((term, idx) => (
                      <div key={term.id || idx} className="p-3 bg-[hsl(var(--bg-tertiary)/0.4)] rounded-xl border border-[hsl(var(--border))] grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">Term Name</label>
                          <input
                            required
                            type="text"
                            value={term.name}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item));
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2.5 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg text-xs font-bold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">Start</label>
                          <input
                            required
                            type="date"
                            value={term.startDate}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) => (i === idx ? { ...item, startDate: e.target.value } : item));
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">End</label>
                          <input
                            required
                            type="date"
                            value={term.endDate}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) => (i === idx ? { ...item, endDate: e.target.value } : item));
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))] shrink-0">
                  <button
                    type="button"
                    onClick={() => { setIsAddingYear(false); setEditingYear(null); }}
                    className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Session'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Delete Confirmation Modal */}
      {deletingYear && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-500 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Academic Session?</h3>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  Are you sure you want to delete <strong className="text-[hsl(var(--text-primary))]">&ldquo;{deletingYear.name}&rdquo;</strong>? Deletion is automatically blocked if linked grades, invoices, offerings, or exam sessions exist.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingYear(null)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteYear}
                disabled={saving}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
