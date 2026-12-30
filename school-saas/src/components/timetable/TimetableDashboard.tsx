'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Calendar, LayoutGrid, Shield, Settings, X, Plus, Trash2, Edit3,
  Clock, CheckCircle2, AlertCircle, AlertTriangle, ArrowLeft, Loader2,
  Save, ChevronLeft, Layers
} from 'lucide-react';
import {
  getTimetableWorkspace,
  saveTimetable,
  deleteTimetable,
  getTimetableEntries,
  replaceTimetableEntries,
  saveTimetableTemplate,
  deleteTimetableTemplate,
  saveTimetableRule,
  deleteTimetableRule,
  saveTimetableSettings,
  type TimetableRecord,
  type TimetableTemplateRecord,
  type TimetableRuleRecord,
  type TimetableEngineSettingsRecord,
  type TimetableEntryRecord,
  type TimetableSlotDef,
} from '@/app/actions/academics-hub';
import {
  evaluateTimetableMbsseBaseline,
  MBSSE_TIMETABLE_BASELINE,
} from '@/lib/academics/sl-sssc-framework';

type Tab = 'timetables' | 'templates' | 'rules';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const STANDARD_8_SLOTS: TimetableSlotDef[] = [
  { label: 'Period 1', duration: 45, isBreak: false },
  { label: 'Period 2', duration: 45, isBreak: false },
  { label: 'Period 3', duration: 45, isBreak: false },
  { label: 'Short Break', duration: 15, isBreak: true },
  { label: 'Period 4', duration: 45, isBreak: false },
  { label: 'Period 5', duration: 45, isBreak: false },
  { label: 'Lunch Break', duration: 30, isBreak: true },
  { label: 'Period 6', duration: 45, isBreak: false },
  { label: 'Period 7', duration: 45, isBreak: false },
  { label: 'Period 8', duration: 45, isBreak: false },
];

const COMPACT_6_SLOTS: TimetableSlotDef[] = [
  { label: 'Period 1', duration: 50, isBreak: false },
  { label: 'Period 2', duration: 50, isBreak: false },
  { label: 'Break', duration: 20, isBreak: true },
  { label: 'Period 3', duration: 50, isBreak: false },
  { label: 'Period 4', duration: 50, isBreak: false },
  { label: 'Period 5', duration: 50, isBreak: false },
  { label: 'Period 6', duration: 50, isBreak: false },
];

function computeSlotRanges(startTime: string, slots: TimetableSlotDef[]) {
  const [h0, m0] = (startTime || '07:30').split(':').map(n => Number(n) || 0);
  let total = h0 * 60 + m0;
  return slots.map((s, idx) => {
    const start = `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    total += Math.max(5, Number(s.duration) || 45);
    const end = `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    return { key: `s${idx + 1}`, label: s.label, isBreak: s.isBreak, start, end, duration: s.duration };
  });
}

export function TimetableDashboard() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeTab, setActiveTab] = useState<Tab>('timetables');
  const [loading, setLoading] = useState(true);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Workspace data
  const [timetables, setTimetables] = useState<TimetableRecord[]>([]);
  const [templates, setTemplates] = useState<TimetableTemplateRecord[]>([]);
  const [rules, setRules] = useState<TimetableRuleRecord[]>([]);
  const [settings, setSettings] = useState<TimetableEngineSettingsRecord>({
    strictness: 'balanced',
    prioritizeTeacherAvailability: true,
    prioritizeRoomCapacity: true,
    allowConsecutiveSubjects: false,
    optimizationGoal: 'balance',
  });
  const [academicYears, setAcademicYears] = useState<{ id: string; name: string; is_current: boolean }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [classSections, setClassSections] = useState<{ id: string; label: string }[]>([]);

  // Active Timetable Editor
  const [editingTimetable, setEditingTimetable] = useState<TimetableRecord | null>(null);
  const [entries, setEntries] = useState<TimetableEntryRecord[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [savingEntries, setSavingEntries] = useState(false);
  const [selectedClassFilter, setSelectedClassFilter] = useState('all');

  // Entry modal
  const [entryModal, setEntryModal] = useState<{ dayOfWeek: number; slotKey: string; existing?: TimetableEntryRecord } | null>(null);
  const [entryForm, setEntryForm] = useState({ classSectionId: '', className: '', subjectId: '', subject: '', teacherId: '', teacherName: '', roomName: '' });

  // Settings modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [pendingSettings, setPendingSettings] = useState<TimetableEngineSettingsRecord>(settings);

  // Timetable modal
  const [ttModalOpen, setTtModalOpen] = useState(false);
  const [ttForm, setTtForm] = useState({ id: '', name: '', academicYearId: '', templateId: '', status: 'draft' as TimetableRecord['status'] });

  // Template modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplForm, setTplForm] = useState<{ id: string; name: string; description: string; daysPerWeek: number; shift: TimetableTemplateRecord['shift']; startTime: string; slots: TimetableSlotDef[] }>({
    id: '',
    name: '',
    description: '',
    daysPerWeek: 5,
    shift: 'full_day',
    startTime: '07:30',
    slots: STANDARD_8_SLOTS.map(s => ({ ...s })),
  });

  // Rule modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState<{ id: string; name: string; type: TimetableRuleRecord['type']; priority: number; active: boolean; description: string }>({
    id: '',
    name: '',
    type: 'teacher_availability',
    priority: 1,
    active: true,
    description: '',
  });

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const res = await getTimetableWorkspace(tenant);
    if (res.success) {
      setTimetables(res.timetables);
      setTemplates(res.templates);
      setRules(res.rules);
      setSettings(res.settings);
      setAcademicYears(res.academicYears);
      setTeachers(res.teachers);
      setSubjects(res.subjects);
      setClassSections(res.classSections);
      setMigrationNotice(res.migrationNotice || null);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to load timetable workspace.' });
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const openEditor = async (tt: TimetableRecord) => {
    setEditingTimetable(tt);
    setLoadingEntries(true);
    const res = await getTimetableEntries(tenant, tt.id);
    if (res.success) setEntries(res.data);
    setLoadingEntries(false);
  };

  const activeTemplate = useMemo(() => {
    if (!editingTimetable) return templates[0] || null;
    return templates.find(t => t.id === editingTimetable.templateId) || templates[0] || null;
  }, [editingTimetable, templates]);

  const editorSlots = useMemo(() => {
    if (activeTemplate && activeTemplate.slots.length > 0) {
      return computeSlotRanges(activeTemplate.startTime, activeTemplate.slots);
    }
    return computeSlotRanges('07:30', STANDARD_8_SLOTS);
  }, [activeTemplate]);

  const editorDays = useMemo(() => {
    const count = activeTemplate ? Math.max(1, Math.min(7, activeTemplate.daysPerWeek)) : 5;
    return DAYS.slice(0, count);
  }, [activeTemplate]);

  // Real clash detection across all entries
  const conflicts = useMemo(() => {
    const issues: string[] = [];
    const seenTeacher = new Map<string, string>();
    const seenRoom = new Map<string, string>();
    for (const e of entries) {
      if (e.teacherName) {
        const tk = `${e.dayOfWeek}-${e.slotId}-${e.teacherName.toLowerCase()}`;
        const prev = seenTeacher.get(tk);
        if (prev) issues.push(`Teacher clash: ${e.teacherName} scheduled for both ${prev} and ${e.className} on ${DAYS[e.dayOfWeek]} (${e.slotId}).`);
        else seenTeacher.set(tk, e.className);
      }
      if (e.roomName.trim()) {
        const rk = `${e.dayOfWeek}-${e.slotId}-${e.roomName.trim().toLowerCase()}`;
        const prev = seenRoom.get(rk);
        if (prev) issues.push(`Room clash: ${e.roomName} assigned to both ${prev} and ${e.className} on ${DAYS[e.dayOfWeek]} (${e.slotId}).`);
        else seenRoom.set(rk, e.className);
      }
    }
    return issues;
  }, [entries]);

  const openEntryModal = (dayOfWeek: number, slotKey: string, existing?: TimetableEntryRecord) => {
    setEntryModal({ dayOfWeek, slotKey, existing });
    setEntryForm({
      classSectionId: existing?.classSectionId || classSections[0]?.id || '',
      className: existing?.className || classSections[0]?.label || '',
      subjectId: existing?.subjectId || subjects[0]?.id || '',
      subject: existing?.subject || subjects[0]?.name || '',
      teacherId: existing?.teacherId || teachers[0]?.id || '',
      teacherName: existing?.teacherName || teachers[0]?.full_name || '',
      roomName: existing?.roomName || '',
    });
  };

  const applyEntryModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModal || !entryForm.className.trim() || !entryForm.subject.trim()) return;
    const item: TimetableEntryRecord = {
      id: entryModal.existing?.id || `tmp-${Date.now()}`,
      slotId: entryModal.slotKey,
      dayOfWeek: entryModal.dayOfWeek,
      classSectionId: entryForm.classSectionId,
      className: entryForm.className.trim(),
      teacherId: entryForm.teacherId,
      teacherName: entryForm.teacherName.trim() || 'TBD',
      subjectId: entryForm.subjectId,
      subject: entryForm.subject.trim(),
      roomName: entryForm.roomName.trim(),
      color: '',
    };
    setEntries(prev =>
      entryModal.existing ? prev.map(x => (x.id === entryModal.existing!.id ? item : x)) : [...prev, item]
    );
    setEntryModal(null);
  };

  const handleSaveEntries = async () => {
    if (!editingTimetable) return;
    setSavingEntries(true);
    const res = await replaceTimetableEntries(tenant, editingTimetable.id, entries);
    setSavingEntries(false);
    if (res.success) {
      setFeedback({ type: 'success', message: `Saved ${entries.length} scheduled periods.` });
      await loadWorkspace();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to save schedule.' });
    }
  };

  const handleSaveTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    const yr = academicYears.find(y => y.id === ttForm.academicYearId);
    const tpl = templates.find(t => t.id === ttForm.templateId);
    const res = await saveTimetable(tenant, {
      id: ttForm.id || undefined,
      name: ttForm.name,
      academicYearId: ttForm.academicYearId || null,
      academicYear: yr?.name || '',
      templateId: ttForm.templateId || null,
      templateName: tpl?.name || 'Standard 8-Period Day',
      status: ttForm.status,
    });
    if (res.success) {
      setTtModalOpen(false);
      setFeedback({ type: 'success', message: ttForm.id ? 'Timetable updated.' : 'Timetable created.' });
      await loadWorkspace();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save timetable.' });
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveTimetableTemplate(tenant, {
      id: tplForm.id || undefined,
      name: tplForm.name,
      description: tplForm.description,
      daysPerWeek: tplForm.daysPerWeek,
      shift: tplForm.shift,
      startTime: tplForm.startTime,
      slots: tplForm.slots,
    });
    if (res.success) {
      setTplModalOpen(false);
      setFeedback({ type: 'success', message: tplForm.id ? 'Template updated.' : 'Template saved.' });
      await loadWorkspace();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save template.' });
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveTimetableRule(tenant, {
      id: ruleForm.id || undefined,
      name: ruleForm.name,
      type: ruleForm.type,
      priority: ruleForm.priority,
      active: ruleForm.active,
      description: ruleForm.description,
      config: {},
    });
    if (res.success) {
      setRuleModalOpen(false);
      setFeedback({ type: 'success', message: ruleForm.id ? 'Rule updated.' : 'Rule saved.' });
      await loadWorkspace();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save rule.' });
    }
  };

  const handleSaveSettings = async () => {
    const res = await saveTimetableSettings(tenant, pendingSettings);
    if (res.success) {
      setSettings(pendingSettings);
      setIsSettingsOpen(false);
      setFeedback({ type: 'success', message: 'Scheduling engine settings saved.' });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to save settings.' });
    }
  };

  const visibleEntries = selectedClassFilter === 'all'
    ? entries
    : entries.filter(e => e.className === selectedClassFilter);

  const uniqueClassesInEntries = useMemo(() => {
    const set = new Set<string>(classSections.map(c => c.label));
    entries.forEach(e => set.add(e.className));
    return Array.from(set);
  }, [classSections, entries]);

  // ── Editor Sub-View ──
  if (editingTimetable) {
    return (
      <div className="space-y-5 max-w-[1600px] mx-auto pb-10 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[hsl(var(--border))]">
          <div className="min-w-0 space-y-1">
            <button
              type="button"
              onClick={() => setEditingTimetable(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))]"
            >
              <ChevronLeft className="w-4 h-4" /> Back to Timetables
            </button>
            <h1 className="text-xl sm:text-2xl font-black text-[hsl(var(--text-primary))] truncate">{editingTimetable.name}</h1>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              {editingTimetable.academicYear || 'Unassigned session'} • {entries.length} scheduled periods • {conflicts.length} conflicts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={selectedClassFilter}
              onChange={e => setSelectedClassFilter(e.target.value)}
              aria-label="Filter by class"
              className="min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
            >
              <option value="all">All Classes</option>
              {uniqueClassesInEntries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button
              type="button"
              disabled={savingEntries}
              onClick={handleSaveEntries}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold disabled:opacity-60"
            >
              {savingEntries ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Schedule
            </button>
          </div>
        </div>

        {feedback && (
          <div className={`rounded-xl border p-3 flex items-center justify-between gap-2 text-xs font-semibold ${feedback.type === 'success' ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'}`}>
            <span>{feedback.message}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-1 text-xs text-amber-800 dark:text-amber-300">
            <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {conflicts.length} scheduling conflict{conflicts.length === 1 ? '' : 's'} detected</p>
            <ul className="list-disc pl-5 space-y-0.5">{conflicts.slice(0, 4).map((c, i) => <li key={i}>{c}</li>)}</ul>
          </div>
        )}

        {loadingEntries ? (
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-16 flex items-center justify-center gap-2 text-sm text-[hsl(var(--text-secondary))]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading schedule entries…
          </div>
        ) : (
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)]">
                    <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] w-32">Period</th>
                    {editorDays.map(d => (
                      <th key={d} className="px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {editorSlots.map(slot => (
                    <tr key={slot.key} className={slot.isBreak ? 'bg-[hsl(var(--bg-tertiary)/0.35)]' : ''}>
                      <td className="px-3 py-3 align-top">
                        <p className="text-xs font-bold text-[hsl(var(--text-primary))]">{slot.label}</p>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] font-mono tabular-nums">{slot.start}–{slot.end}</p>
                      </td>
                      {slot.isBreak ? (
                        <td colSpan={editorDays.length} className="px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                          {slot.label} ({slot.duration} min)
                        </td>
                      ) : (
                        editorDays.map((_, dayIdx) => {
                          const cellItems = visibleEntries.filter(e => e.dayOfWeek === dayIdx && e.slotId === slot.key);
                          return (
                            <td key={dayIdx} className="px-2 py-2 align-top">
                              <div className="space-y-1.5 min-h-[56px]">
                                {cellItems.map(item => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => openEntryModal(dayIdx, slot.key, item)}
                                    className="w-full text-left p-2 rounded-lg border border-[hsl(var(--accent)/0.3)] bg-[hsl(var(--accent)/0.08)] hover:border-[hsl(var(--accent))] transition-colors"
                                  >
                                    <p className="text-[11px] font-bold text-[hsl(var(--text-primary))] truncate">{item.subject}</p>
                                    <p className="text-[10px] text-[hsl(var(--text-secondary))] truncate">{item.className} • {item.teacherName}</p>
                                    {item.roomName && <p className="text-[10px] text-[hsl(var(--text-tertiary))] truncate">Room: {item.roomName}</p>}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => openEntryModal(dayIdx, slot.key)}
                                  className="w-full py-1 rounded-lg border border-dashed border-[hsl(var(--border))] text-[10px] font-bold text-[hsl(var(--text-tertiary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] transition-colors"
                                >
                                  + Assign
                                </button>
                              </div>
                            </td>
                          );
                        })
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {entryModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
            <form onSubmit={applyEntryModal} className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                  {entryModal.existing ? 'Edit Period Entry' : 'Assign Period'} — {DAYS[entryModal.dayOfWeek]}
                </h3>
                <button type="button" onClick={() => setEntryModal(null)} aria-label="Close"><X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" /></button>
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Class / Section *</label>
                  {classSections.length > 0 ? (
                    <select
                      value={entryForm.classSectionId}
                      onChange={e => {
                        const match = classSections.find(c => c.id === e.target.value);
                        setEntryForm(p => ({ ...p, classSectionId: e.target.value, className: match?.label || '' }));
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
                    >
                      {classSections.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  ) : (
                    <input required type="text" placeholder="e.g. SS1 Science" value={entryForm.className} onChange={e => setEntryForm(p => ({ ...p, className: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Subject *</label>
                  {subjects.length > 0 ? (
                    <select
                      value={entryForm.subjectId}
                      onChange={e => {
                        const match = subjects.find(s => s.id === e.target.value);
                        setEntryForm(p => ({ ...p, subjectId: e.target.value, subject: match?.name || '' }));
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
                    >
                      {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  ) : (
                    <input required type="text" placeholder="e.g. Mathematics" value={entryForm.subject} onChange={e => setEntryForm(p => ({ ...p, subject: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Teacher</label>
                  {teachers.length > 0 ? (
                    <select
                      value={entryForm.teacherId}
                      onChange={e => {
                        const match = teachers.find(t => t.id === e.target.value);
                        setEntryForm(p => ({ ...p, teacherId: e.target.value, teacherName: match?.full_name || '' }));
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
                    >
                      <option value="">TBD / Unassigned</option>
                      {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                    </select>
                  ) : (
                    <input type="text" placeholder="Teacher name" value={entryForm.teacherName} onChange={e => setEntryForm(p => ({ ...p, teacherName: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Room / Lab</label>
                  <input type="text" placeholder="e.g. Room 12, Physics Lab" value={entryForm.roomName} onChange={e => setEntryForm(p => ({ ...p, roomName: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]" />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
                {entryModal.existing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEntries(prev => prev.filter(x => x.id !== entryModal.existing!.id));
                      setEntryModal(null);
                    }}
                    className="min-h-[40px] px-3 rounded-xl text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-500/10"
                  >
                    Remove
                  </button>
                ) : <span />}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEntryModal(null)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
                  <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">Apply</button>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1600px] mx-auto pb-10 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="space-y-1 min-w-0">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <Clock className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
            <span>Master Timetable</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Create period templates, scheduling constraints, and conflict-checked weekly class timetables saved to your database.
          </p>
        </div>

        <button
          type="button"
          onClick={() => { setPendingSettings(settings); setIsSettingsOpen(true); }}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] shrink-0 w-full sm:w-auto"
        >
          <Settings className="w-4 h-4" /> Engine Settings
        </button>
      </div>

      {(() => {
        const refTpl = templates[0];
        const evaluation = refTpl ? evaluateTimetableMbsseBaseline(refTpl) : null;
        return (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.7)] px-4 py-3 flex items-start gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-[hsl(var(--text-primary))]">
                MBSSE SSSC Baseline: {MBSSE_TIMETABLE_BASELINE.periodMinutes} min × {MBSSE_TIMETABLE_BASELINE.periodsPerDay} periods/day × {MBSSE_TIMETABLE_BASELINE.daysPerWeek} days ({MBSSE_TIMETABLE_BASELINE.periodsPerWeek} periods/week)
              </p>
              <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                {evaluation
                  ? evaluation.matchesBaseline
                    ? `Template "${refTpl.name}" matches the MBSSE SSSC teaching-time baseline.`
                    : `Template "${refTpl.name}" differs from baseline: ${evaluation.differences.join(', ')} (non-blocking).`
                  : 'Reference guidance for Senior Secondary schools delivering up to 5 specialist streams.'}
              </p>
            </div>
          </div>
        );
      })()}

      {migrationNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{migrationNotice}</span>
        </div>
      )}

      {feedback && (
        <div className={`rounded-xl border p-3.5 flex items-center justify-between gap-2 text-xs font-semibold ${feedback.type === 'success' ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'}`}>
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'timetables' as const, label: 'Timetables', count: timetables.length, icon: Calendar },
          { id: 'templates' as const, label: 'Templates', count: templates.length, icon: LayoutGrid },
          { id: 'rules' as const, label: 'Rules & Constraints', count: rules.length, icon: Shield },
        ].map(t => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                  : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${active ? 'bg-white/20' : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'}`}>{t.count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-16 flex items-center justify-center gap-2 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading timetable workspace…
        </div>
      ) : activeTab === 'timetables' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const currentYr = academicYears.find(y => y.is_current) || academicYears[0];
                setTtForm({ id: '', name: '', academicYearId: currentYr?.id || '', templateId: templates[0]?.id || '', status: 'draft' });
                setTtModalOpen(true);
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> New Timetable
            </button>
          </div>
          {timetables.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2">
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No timetables created yet</p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">Create a period template (optional) and start building your first weekly master schedule.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {timetables.map(tt => (
                <div key={tt.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-5 space-y-4 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-black text-[hsl(var(--text-primary))]">{tt.name}</h3>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border shrink-0 ${
                        tt.status === 'published'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                          : tt.status === 'archived'
                            ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border-[hsl(var(--border))]'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                      }`}>{tt.status}</span>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">{tt.academicYear || 'No session linked'} • {tt.templateName || 'Default 8-Period'}</p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">{tt.entryCount} scheduled periods • Updated {tt.lastModified}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[hsl(var(--border)/0.6)]">
                    <button type="button" onClick={() => openEditor(tt)} className="flex-1 min-h-[38px] rounded-xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white text-xs font-bold transition-colors">
                      Open Schedule
                    </button>
                    <button type="button" aria-label="Edit details" onClick={() => { setTtForm({ id: tt.id, name: tt.name, academicYearId: tt.academicYearId || '', templateId: tt.templateId || '', status: tt.status }); setTtModalOpen(true); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"><Edit3 className="w-4 h-4" /></button>
                    <button type="button" aria-label="Delete timetable" onClick={async () => { const r = await deleteTimetable(tenant, tt.id); if (r.success) await loadWorkspace(); else setFeedback({ type: 'error', message: r.error || 'Delete failed' }); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'templates' ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setTplForm({ id: '', name: '', description: '', daysPerWeek: 5, shift: 'full_day', startTime: '07:30', slots: STANDARD_8_SLOTS.map(s => ({ ...s })) });
                setTplModalOpen(true);
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> New Template
            </button>
          </div>
          {templates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2">
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No period templates saved</p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">Add an 8-period full-day or 6-period morning template to standardize schedules.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map(tpl => (
                <div key={tpl.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-[hsl(var(--text-primary))] flex items-center gap-2"><Layers className="w-4 h-4 text-[hsl(var(--accent))]" />{tpl.name}</h3>
                      <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{tpl.description || `${tpl.daysPerWeek} days/week • Starts ${tpl.startTime}`}</p>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => { setTplForm({ id: tpl.id, name: tpl.name, description: tpl.description, daysPerWeek: tpl.daysPerWeek, shift: tpl.shift, startTime: tpl.startTime, slots: tpl.slots }); setTplModalOpen(true); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"><Edit3 className="w-4 h-4" /></button>
                      <button type="button" onClick={async () => { const r = await deleteTimetableTemplate(tenant, tpl.id); if (r.success) await loadWorkspace(); else setFeedback({ type: 'error', message: r.error || 'Delete failed' }); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <p className="text-[11px] font-semibold text-[hsl(var(--text-tertiary))] tabular-nums">
                    {tpl.slots.filter(s => !s.isBreak).length} teaching periods • {tpl.slots.filter(s => s.isBreak).length} breaks • {tpl.shift.replace('_', ' ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => { setRuleForm({ id: '', name: '', type: 'teacher_availability', priority: rules.length + 1, active: true, description: '' }); setRuleModalOpen(true); }}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Add Rule
            </button>
          </div>
          {rules.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2">
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No scheduling rules configured</p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">Add teacher availability, room capacity, or double-period constraints.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {rules.map(rule => (
                <div key={rule.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] tabular-nums">P{rule.priority}</span>
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{rule.name}</h3>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${rule.active ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20' : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border-[hsl(var(--border))]'}`}>
                        {rule.active ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">{rule.description || rule.type.replace(/_/g, ' ')}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => { setRuleForm({ id: rule.id, name: rule.name, type: rule.type, priority: rule.priority, active: rule.active, description: rule.description }); setRuleModalOpen(true); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"><Edit3 className="w-4 h-4" /></button>
                    <button type="button" onClick={async () => { const r = await deleteTimetableRule(tenant, rule.id); if (r.success) await loadWorkspace(); else setFeedback({ type: 'error', message: r.error || 'Delete failed' }); }} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New / Edit Timetable Modal */}
      {ttModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form onSubmit={handleSaveTimetable} className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{ttForm.id ? 'Edit Timetable' : 'Create Timetable'}</h3>
              <button type="button" onClick={() => setTtModalOpen(false)} aria-label="Close"><X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" /></button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Timetable Name *</label>
                <input required type="text" placeholder="e.g. 2026/2027 Term 1 Master" value={ttForm.name} onChange={e => setTtForm(p => ({ ...p, name: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Academic Session</label>
                <select value={ttForm.academicYearId} onChange={e => setTtForm(p => ({ ...p, academicYearId: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]">
                  <option value="">Select session…</option>
                  {academicYears.map(y => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (Active)' : ''}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Template</label>
                  <select value={ttForm.templateId} onChange={e => setTtForm(p => ({ ...p, templateId: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]">
                    <option value="">Standard 8-Period</option>
                    {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">Status</label>
                  <select value={ttForm.status} onChange={e => setTtForm(p => ({ ...p, status: e.target.value as TimetableRecord['status'] }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]">
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setTtModalOpen(false)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="submit" className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Template Modal */}
      {tplModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form onSubmit={handleSaveTemplate} className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{tplForm.id ? 'Edit Template' : 'New Period Template'}</h3>
              <button type="button" onClick={() => setTplModalOpen(false)} aria-label="Close"><X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" /></button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setTplForm(p => ({ ...p, name: p.name || 'Standard 8-Period Day', shift: 'full_day', slots: STANDARD_8_SLOTS.map(s => ({ ...s })) }))} className="px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))]">Load 8-Period Preset</button>
                <button type="button" onClick={() => setTplForm(p => ({ ...p, name: p.name || '6-Period Compact Day', shift: 'morning', slots: COMPACT_6_SLOTS.map(s => ({ ...s })) }))} className="px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))]">Load 6-Period Preset</button>
              </div>
              <input required type="text" placeholder="Template Name *" value={tplForm.name} onChange={e => setTplForm(p => ({ ...p, name: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
              <div className="grid grid-cols-3 gap-2.5">
                <input type="number" min={1} max={7} value={tplForm.daysPerWeek} onChange={e => setTplForm(p => ({ ...p, daysPerWeek: Number(e.target.value) || 5 }))} className="min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums" aria-label="Days per week" />
                <select value={tplForm.shift} onChange={e => setTplForm(p => ({ ...p, shift: e.target.value as TimetableTemplateRecord['shift'] }))} className="min-h-[44px] px-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]">
                  <option value="full_day">Full Day</option>
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                </select>
                <input type="time" value={tplForm.startTime} onChange={e => setTplForm(p => ({ ...p, startTime: e.target.value }))} className="min-h-[44px] px-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
              </div>
              <p className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">{tplForm.slots.length} configured slots ({tplForm.slots.filter(s => !s.isBreak).length} periods)</p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setTplModalOpen(false)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="submit" className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">Save Template</button>
            </div>
          </form>
        </div>
      )}

      {/* Rule Modal */}
      {ruleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form onSubmit={handleSaveRule} className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{ruleForm.id ? 'Edit Rule' : 'Add Scheduling Rule'}</h3>
              <button type="button" onClick={() => setRuleModalOpen(false)} aria-label="Close"><X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" /></button>
            </div>
            <div className="p-5 space-y-3">
              <input required type="text" placeholder="Rule Name *" value={ruleForm.name} onChange={e => setRuleForm(p => ({ ...p, name: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]" />
              <div className="grid grid-cols-3 gap-2.5">
                <select value={ruleForm.type} onChange={e => setRuleForm(p => ({ ...p, type: e.target.value as TimetableRuleRecord['type'] }))} className="col-span-2 min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]">
                  <option value="teacher_availability">Teacher Availability</option>
                  <option value="room_capacity">Room Capacity</option>
                  <option value="subject_consecutive">No Consecutive Subject</option>
                  <option value="double_period">Double Period Limit</option>
                  <option value="other">Custom Rule</option>
                </select>
                <input type="number" min={1} value={ruleForm.priority} onChange={e => setRuleForm(p => ({ ...p, priority: Number(e.target.value) || 1 }))} className="min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums" aria-label="Priority" />
              </div>
              <input type="text" placeholder="Description" value={ruleForm.description} onChange={e => setRuleForm(p => ({ ...p, description: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]" />
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-primary))] cursor-pointer">
                <input type="checkbox" checked={ruleForm.active} onChange={e => setRuleForm(p => ({ ...p, active: e.target.checked }))} />
                Rule Active
              </label>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setRuleModalOpen(false)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="submit" className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">Save Rule</button>
            </div>
          </form>
        </div>
      )}

      {/* Engine Settings Modal */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Scheduling Engine Settings</h3>
              <button type="button" onClick={() => setIsSettingsOpen(false)} aria-label="Close"><X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1.5">Strictness</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['relaxed', 'balanced', 'strict'] as const).map(s => (
                    <button key={s} type="button" onClick={() => setPendingSettings(p => ({ ...p, strictness: s }))} className={`min-h-[40px] rounded-xl border text-xs font-bold capitalize ${pendingSettings.strictness === s ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]' : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'}`}>{s}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                {[
                  { key: 'prioritizeTeacherAvailability' as const, label: 'Prevent teacher double-booking' },
                  { key: 'prioritizeRoomCapacity' as const, label: 'Enforce room capacity limits' },
                  { key: 'allowConsecutiveSubjects' as const, label: 'Allow consecutive same subject' },
                ].map(item => (
                  <label key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)] text-xs font-bold text-[hsl(var(--text-primary))] cursor-pointer">
                    <span>{item.label}</span>
                    <input type="checkbox" checked={pendingSettings[item.key]} onChange={e => setPendingSettings(p => ({ ...p, [item.key]: e.target.checked }))} />
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setIsSettingsOpen(false)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="button" onClick={handleSaveSettings} className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">Save Settings</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
