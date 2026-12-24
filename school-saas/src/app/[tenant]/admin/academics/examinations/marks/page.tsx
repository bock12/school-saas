'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Save, Loader2, AlertTriangle, CheckCircle2, Settings2, Info } from 'lucide-react';
import {
  getExamSchedules,
  getExamSessions,
  getExamMarks,
  getScheduleAssessmentConfig,
  updateExamMark,
  type ExamMarkRecord,
  type ScheduleAssessmentConfig,
  type AssessmentComponentRecord,
} from '@/app/actions/examinations';
import {
  computeScoresFromComponents,
  type ExamMarkComponentInput,
  round2,
} from '@/lib/academics/assessment-scoring';

interface ExamSchedule {
  id: string;
  session_id: string;
  subject_id: string | null;
  subject_name: string;
  class_name: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_number: string | null;
  invigilator_name: string | null;
  status: string;
  created_at: string;
}

interface ExamSession {
  id: string;
  name: string;
  academic_year: string;
  term: string;
  type: string;
  mode: string;
  weightage: string;
  start_date: string | null;
  end_date: string | null;
  status: string;
  classes_count: number;
  candidates_count: number;
  clearance_required: boolean;
  mark_deadline: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

type ComponentDraftMap = Record<string, Record<string, string>>;

function buildInitialDrafts(
  rows: ExamMarkRecord[],
  components: AssessmentComponentRecord[]
): ComponentDraftMap {
  const drafts: ComponentDraftMap = {};
  for (const row of rows) {
    const rowDraft: Record<string, string> = {};
    const savedByCode = new Map(
      (row.components || []).map((c) => [c.component_code.toUpperCase(), c])
    );
    for (const comp of components) {
      const saved = savedByCode.get(comp.code.toUpperCase());
      // Never invent CA1/CA2/CA3 values from a legacy aggregate ca_score.
      rowDraft[comp.code] =
        saved && saved.raw_score !== null && saved.raw_score !== undefined
          ? String(saved.raw_score)
          : '';
    }
    drafts[row.id] = rowDraft;
  }
  return drafts;
}

export default function MarksEntryPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [marks, setMarks] = useState<ExamMarkRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [config, setConfig] = useState<ScheduleAssessmentConfig | null>(null);
  const [drafts, setDrafts] = useState<ComponentDraftMap>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedSchedule, setSelectedSchedule] = useState<string>('');
  const [requestedScheduleId, setRequestedScheduleId] = useState<string>('');

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window === 'undefined') return;
      const sp = new URLSearchParams(window.location.search);
      const qSession = sp.get('sessionId');
      const qSchedule = sp.get('scheduleId');
      if (qSession) setSelectedSession(qSession);
      if (qSchedule) {
        setRequestedScheduleId(qSchedule);
        setSelectedSchedule(qSchedule);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const fetchSessions = useCallback(async () => {
    if (!tenant) return;
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
      if (result.data.length > 0) {
        setSelectedSession((prev) => prev || result.data[0].id);
      }
    }
  }, [tenant]);

  const fetchSchedules = useCallback(async () => {
    if (!tenant || !selectedSession) return;
    const result = await getExamSchedules(tenant, selectedSession);
    if (result.success) {
      setSchedules(result.data);
      if (result.data.length > 0) {
        setSelectedSchedule((prev) => {
          if (requestedScheduleId && result.data.some((s) => s.id === requestedScheduleId)) {
            return requestedScheduleId;
          }
          return result.data.some((s) => s.id === prev) ? prev : result.data[0].id;
        });
      } else {
        setSelectedSchedule('');
      }
    }
  }, [tenant, selectedSession, requestedScheduleId]);

  const fetchMarksAndConfig = useCallback(async () => {
    if (!tenant || !selectedSchedule) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    const [marksRes, cfgRes] = await Promise.all([
      getExamMarks(tenant, selectedSchedule),
      getScheduleAssessmentConfig(tenant, selectedSchedule),
    ]);

    const resolvedConfig = cfgRes.success ? cfgRes.data : null;
    setConfig(resolvedConfig);

    if (marksRes.success) {
      setMarks(marksRes.data);
      setDrafts(buildInitialDrafts(marksRes.data, resolvedConfig?.components || []));
    } else {
      setError(marksRes.error || 'Failed to load marks');
    }
    setLoading(false);
  }, [tenant, selectedSchedule]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSessions();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchSessions]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSchedules();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchSchedules]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchMarksAndConfig();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchMarksAndConfig]);

  const activeComponents = config?.components || [];
  const useCustomComponents = activeComponents.length > 0;
  const caWeightTotal = round2(
    activeComponents
      .filter((c) => !c.is_exam && c.category !== 'exam')
      .reduce((s, c) => s + c.weight, 0)
  );
  const examWeightTotal = round2(
    activeComponents
      .filter((c) => c.is_exam || c.category === 'exam')
      .reduce((s, c) => s + c.weight, 0)
  );

  const handleLegacyScoreChange = (
    id: string,
    field: 'ca_score' | 'exam_score',
    rawValue: string
  ) => {
    const numeric = rawValue === '' ? 0 : Number(rawValue);
    if (!Number.isFinite(numeric)) return;
    const limit = field === 'ca_score' ? 30 : 70;
    if (numeric < 0 || numeric > limit) return;

    setMarks((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const newCa = field === 'ca_score' ? numeric : m.ca_score || 0;
        const newExam = field === 'exam_score' ? numeric : m.exam_score || 0;
        return {
          ...m,
          [field]: numeric,
          total_score: round2(newCa + newExam),
        };
      })
    );
  };

  const handleComponentChange = (
    markId: string,
    component: AssessmentComponentRecord,
    rawValue: string
  ) => {
    if (rawValue !== '') {
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > component.max_score) {
        return;
      }
    }
    setDrafts((prev) => ({
      ...prev,
      [markId]: {
        ...(prev[markId] || {}),
        [component.code]: rawValue,
      },
    }));
  };

  const computeRowPreview = (row: ExamMarkRecord) => {
    if (!useCustomComponents) {
      const ca = Number(row.ca_score || 0);
      const exam = Number(row.exam_score || 0);
      return {
        ca: round2(ca),
        exam: round2(exam),
        total: round2(ca + exam),
        hasAnyComponentDraft: false,
      };
    }

    const rowDraft = drafts[row.id] || {};
    const hasAnyComponentDraft = activeComponents.some(
      (c) => rowDraft[c.code] !== undefined && rowDraft[c.code] !== ''
    );
    if (!hasAnyComponentDraft && row.score_mode === 'legacy_aggregate') {
      const ca = Number(row.ca_score || 0);
      const exam = Number(row.exam_score || 0);
      return {
        ca: round2(ca),
        exam: round2(exam),
        total: round2(ca + exam),
        hasAnyComponentDraft: false,
      };
    }

    const inputs: ExamMarkComponentInput[] = activeComponents.map((c, idx) => ({
      component_id: c.id.startsWith('legacy-') ? null : c.id,
      component_code: c.code,
      component_label: c.label,
      category: c.category,
      is_exam: c.is_exam,
      raw_score: rowDraft[c.code] === '' || rowDraft[c.code] === undefined ? null : Number(rowDraft[c.code]),
      max_score: c.max_score,
      weight: c.weight,
      sort_order: idx + 1,
    }));

    const result = computeScoresFromComponents(inputs);
    if (!result.ok || !result.totals) {
      return {
        ca: Number(row.ca_score || 0),
        exam: Number(row.exam_score || 0),
        total: Number(row.total_score || 0),
        hasAnyComponentDraft,
      };
    }

    return {
      ca: result.totals.ca_score,
      exam: result.totals.exam_score,
      total: result.totals.total_score,
      hasAnyComponentDraft,
    };
  };

  const handleSave = async (mark: ExamMarkRecord) => {
    if (!mark.id) return;
    setSaving(mark.id);
    setError(null);
    setSuccessMsg(null);

    if (useCustomComponents) {
      const rowDraft = drafts[mark.id] || {};
      const hasAnyEntry = activeComponents.some(
        (c) => rowDraft[c.code] !== undefined && rowDraft[c.code] !== ''
      );

      if (hasAnyEntry) {
        const componentInputs: ExamMarkComponentInput[] = activeComponents.map((c, idx) => ({
          component_id: c.id.startsWith('legacy-') ? null : c.id,
          component_code: c.code,
          component_label: c.label,
          category: c.category,
          is_exam: c.is_exam,
          raw_score:
            rowDraft[c.code] === '' || rowDraft[c.code] === undefined
              ? null
              : Number(rowDraft[c.code]),
          max_score: c.max_score,
          weight: c.weight,
          sort_order: idx + 1,
        }));

        const res = await updateExamMark(tenant, mark.id, {
          assessment_rule_id: config?.ruleId || null,
          components: componentInputs,
          grade: mark.grade,
          status: 'Finalized',
        });

        if (res.success) {
          setSuccessMsg(`Saved component marks for ${mark.student_name}.`);
          await fetchMarksAndConfig();
        } else {
          setError(res.error || 'Failed to save marks');
        }
        setSaving(null);
        return;
      }
    }

    // Legacy aggregate fallback (keeps existing aggregate score intact)
    const result = await updateExamMark(tenant, mark.id, {
      ca_score: mark.ca_score,
      exam_score: mark.exam_score,
      grade: mark.grade,
      status: 'Finalized',
    });
    if (result.success) {
      setSuccessMsg(`Saved aggregate marks for ${mark.student_name}.`);
      await fetchMarksAndConfig();
    } else {
      setError(result.error || 'Failed to save marks');
    }
    setSaving(null);
  };

  const activeScheduleObj = schedules.find((s) => s.id === selectedSchedule);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Secure Marks Entry Desk
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            {activeScheduleObj?.subject_name || 'Select a schedule'} •{' '}
            {activeScheduleObj?.class_name || 'Select a class'}
          </p>
        </div>
        <Link
          href={`/${tenant}/admin/academics/assessment-rules`}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:border-[hsl(var(--accent))] text-xs font-bold text-[hsl(var(--text-primary))] transition-colors shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
          Customize Assessment Rule
        </Link>
      </div>

      {config?.migrationNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{config.migrationNotice}</span>
        </div>
      )}

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-500 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </p>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
        </div>
      )}

      <div className="glass-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <label className="text-xs font-bold text-[hsl(var(--text-secondary))] whitespace-nowrap">
              Exam Session:
            </label>
            <select
              value={selectedSession}
              onChange={(e) => {
                setSelectedSession(e.target.value);
                setSelectedSchedule('');
              }}
              className="h-10 flex-1 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <label className="text-xs font-bold text-[hsl(var(--text-secondary))] whitespace-nowrap">
              Subject / Schedule:
            </label>
            <select
              value={selectedSchedule}
              onChange={(e) => setSelectedSchedule(e.target.value)}
              className="h-10 flex-1 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_name} - {s.class_name} ({s.exam_date || 'TBD'})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[hsl(var(--text-secondary))]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[hsl(var(--text-primary))]">
            <Info className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
            Active Rule: {config?.ruleName || 'Legacy Aggregate (30% CA / 70% Exam)'}
          </span>
          {useCustomComponents ? (
            <span className="tabular-nums">
              {activeComponents.map((c) => `${c.label} (${c.weight}%)`).join(' + ')} = 100%
            </span>
          ) : (
            <span>
              No custom assessment rule configured yet — using legacy aggregate CA/30 + Exam/70 entry.
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-4 py-3 whitespace-nowrap">
                    Student
                  </th>
                  <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-4 py-3 whitespace-nowrap">
                    Admission No.
                  </th>
                  {useCustomComponents ? (
                    <>
                      {activeComponents.map((comp) => (
                        <th
                          key={comp.code}
                          className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-3 whitespace-nowrap"
                        >
                          <div>{comp.label}</div>
                          <div className="text-[10px] font-semibold normal-case text-[hsl(var(--text-tertiary)/0.85)] tabular-nums">
                            /{comp.max_score} ({comp.weight}%)
                          </div>
                        </th>
                      ))}
                      <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-3 whitespace-nowrap">
                        CA /{caWeightTotal}
                      </th>
                      <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-3 whitespace-nowrap">
                        Exam /{examWeightTotal}
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-4 py-3 whitespace-nowrap">
                        CA /30
                      </th>
                      <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-4 py-3 whitespace-nowrap">
                        Exam /70
                      </th>
                    </>
                  )}
                  <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-3 whitespace-nowrap">
                    Total /100
                  </th>
                  <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-3 whitespace-nowrap">
                    Grade
                  </th>
                  <th className="text-right text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-4 py-3 whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {marks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={useCustomComponents ? activeComponents.length + 7 : 7}
                      className="px-5 py-12 text-center text-[hsl(var(--text-secondary))]"
                    >
                      No students found for this schedule. Add students to begin marks entry.
                    </td>
                  </tr>
                ) : (
                  marks.map((row) => {
                    const preview = computeRowPreview(row);
                    const isLegacyUnbroken =
                      useCustomComponents &&
                      row.score_mode === 'legacy_aggregate' &&
                      !preview.hasAnyComponentDraft;
                    return (
                      <tr
                        key={row.id}
                        className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                      >
                        <td className="px-4 py-3 text-sm font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap">
                          <div>{row.student_name}</div>
                          {isLegacyUnbroken && (
                            <span className="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Legacy CA: {row.ca_score ?? 0} • Exam: {row.exam_score ?? 0}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm text-[hsl(var(--text-secondary))] whitespace-nowrap">
                          {row.admission_number || '-'}
                        </td>
                        {useCustomComponents ? (
                          <>
                            {activeComponents.map((comp) => {
                              const value = drafts[row.id]?.[comp.code] ?? '';
                              return (
                                <td key={comp.code} className="px-3 py-3">
                                  <input
                                    type="number"
                                    value={value}
                                    onChange={(e) =>
                                      handleComponentChange(row.id, comp, e.target.value)
                                    }
                                    min={0}
                                    max={comp.max_score}
                                    step="0.5"
                                    className="w-20 h-9 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm tabular-nums text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                                    placeholder={`/${comp.max_score}`}
                                    aria-label={`${row.student_name} ${comp.label}`}
                                  />
                                </td>
                              );
                            })}
                            <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                              {preview.ca}
                            </td>
                            <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                              {preview.exam}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                value={row.ca_score ?? ''}
                                onChange={(e) =>
                                  handleLegacyScoreChange(row.id, 'ca_score', e.target.value)
                                }
                                min={0}
                                max={30}
                                step="0.5"
                                className="w-20 h-9 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm tabular-nums text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                                placeholder="CA"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                value={row.exam_score ?? ''}
                                onChange={(e) =>
                                  handleLegacyScoreChange(row.id, 'exam_score', e.target.value)
                                }
                                min={0}
                                max={70}
                                step="0.5"
                                className="w-20 h-9 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm tabular-nums text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                                placeholder="Exam"
                              />
                            </td>
                          </>
                        )}
                        <td className="px-3 py-3 text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums whitespace-nowrap">
                          {preview.total}/100
                        </td>
                        <td className="px-3 py-3 text-sm text-[hsl(var(--text-secondary))]">
                          {row.grade || '-'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {saving === row.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[hsl(var(--accent))] ml-auto" />
                          ) : (
                            <button
                              onClick={() => handleSave(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all text-xs font-semibold"
                            >
                              <Save className="w-3.5 h-3.5" /> Save
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
