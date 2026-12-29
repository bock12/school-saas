'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  FileText,
  CheckCircle2,
  Printer,
  Search,
  Loader2,
  AlertTriangle,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  getReportCardsWorkspace,
  activateDefaultGradingScheme,
  type ReportCardsWorkspaceData,
  type CompiledStudentReportCard,
} from '@/app/actions/examinations';

export default function ReportCardsPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [workspace, setWorkspace] = useState<ReportCardsWorkspaceData | null>(null);
  const [selectedSession, setSelectedSession] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewCard, setPreviewCard] = useState<CompiledStudentReportCard | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getReportCardsWorkspace(tenant, {
      sessionId: selectedSession || undefined,
      className: selectedClass || undefined,
    });
    if (res.success && res.data) {
      setWorkspace(res.data);
    } else {
      setError(res.error || 'Failed to load report cards workspace.');
    }
    setLoading(false);
  }, [tenant, selectedSession, selectedClass]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const handleActivateScheme = async (schemeId: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await activateDefaultGradingScheme(tenant, schemeId);
    if (res.success) {
      setNotice('Active grading template updated and report cards recompiled.');
      await loadWorkspace();
    } else {
      setError(res.error || 'Failed to activate grading template.');
    }
    setSaving(false);
  };

  const filteredCards = useMemo(() => {
    const cards = workspace?.cards || [];
    const q = search.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.student_name.toLowerCase().includes(q) ||
        c.class_name.toLowerCase().includes(q) ||
        (c.admission_number || '').toLowerCase().includes(q)
    );
  }, [workspace, search]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Report Cards &amp; Grading Templates
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Activate school grading templates and compile official printable report cards directly from recorded marks.
          </p>
        </div>
        <Link
          href={`/${tenant}/admin/academics/examinations/gpa`}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))]"
        >
          <ExternalLink className="w-3.5 h-3.5" /> Configure Grading Scales
        </Link>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-500 text-sm print:hidden">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300 print:hidden">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading || !workspace ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : (
        <>
          {/* Grading Templates */}
          {workspace.schemes.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 print:hidden">
              {workspace.schemes.map((scheme) => (
                <div key={scheme.id} className="glass-card p-5 space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-[hsl(var(--border))]">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">{scheme.name}</h3>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        scheme.is_default
                          ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                          : 'bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                      }`}
                    >
                      {scheme.is_default ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-xs text-[hsl(var(--text-secondary))] space-y-1">
                    <p>
                      Format: <span className="font-semibold text-[hsl(var(--text-primary))]">{scheme.scale_type.toUpperCase()}</span>
                    </p>
                    <p>
                      Grade Bands: <span className="font-semibold text-[hsl(var(--text-primary))]">{scheme.band_count}</span>
                    </p>
                  </div>
                  {!scheme.is_default && (
                    <button
                      onClick={() => handleActivateScheme(scheme.id)}
                      disabled={saving}
                      className="w-full py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Activate Template
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Filters */}
          <div className="glass-card p-4 flex flex-col sm:flex-row gap-3 print:hidden">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                placeholder="Search compiled student report cards..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
              />
            </div>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
            >
              {workspace.sessions.length === 0 ? (
                <option value="">No Sessions</option>
              ) : (
                workspace.sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.term})
                  </option>
                ))
              )}
            </select>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
            >
              <option value="">All Classes</option>
              {workspace.classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          {/* Compiled Report Cards Table */}
          <div className="glass-card overflow-hidden print:hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Rank', 'Student', 'Admission No', 'Class', 'Subjects Passed', 'Mean Score', 'GPA', 'Action'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredCards.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-secondary))]">
                        No compiled report cards available for this selection yet. Enter marks in the Marks Entry Desk first.
                      </td>
                    </tr>
                  ) : (
                    filteredCards.map((card) => (
                      <tr key={card.student_key} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover">
                        <td className="px-5 py-3.5 text-sm font-bold text-[hsl(var(--accent))]">
                          #{card.rank} / {card.cohort_size}
                        </td>
                        <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {card.student_name}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono text-[hsl(var(--text-secondary))]">
                          {card.admission_number || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{card.class_name}</td>
                        <td className="px-5 py-3.5 text-xs font-semibold tabular-nums">
                          {card.passed_subjects} / {card.total_subjects}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-bold tabular-nums">{card.average_score}%</td>
                        <td className="px-5 py-3.5 text-xs font-bold text-emerald-500 tabular-nums">
                          {card.gpa.toFixed(2)}
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            onClick={() => setPreviewCard(card)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                          >
                            <Printer className="w-3.5 h-3.5" /> View &amp; Print Card
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Printable Report Card Modal */}
      {previewCard && workspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm print:static print:bg-white print:p-0">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-white text-slate-900 p-8 shadow-2xl space-y-6 print:max-h-none print:border-0 print:shadow-none">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-black uppercase tracking-tight text-slate-900">
                  {workspace.school.name}
                </h2>
                {workspace.school.address && (
                  <p className="text-xs text-slate-600">{workspace.school.address}</p>
                )}
                {workspace.school.motto && (
                  <p className="text-xs italic text-slate-500 mt-0.5">&quot;{workspace.school.motto}&quot;</p>
                )}
                <p className="text-xs font-bold text-indigo-700 mt-2 uppercase tracking-wider">
                  Official Terminal Academic Report Card — {previewCard.session_name} ({previewCard.academic_year})
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                </button>
                <button
                  onClick={() => setPreviewCard(null)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-4 text-xs border border-slate-200">
              <div>
                <span className="text-slate-500 block">Student Name</span>
                <span className="font-bold text-slate-900">{previewCard.student_name}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Admission No.</span>
                <span className="font-bold text-slate-900">{previewCard.admission_number || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Class &amp; Term</span>
                <span className="font-bold text-slate-900">
                  {previewCard.class_name} • {previewCard.term}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Position in Cohort</span>
                <span className="font-bold text-indigo-700">
                  #{previewCard.rank} of {previewCard.cohort_size}
                </span>
              </div>
            </div>

            <table className="w-full text-xs border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="border border-slate-200 px-3 py-2 text-left">Subject</th>
                  <th className="border border-slate-200 px-3 py-2 text-right">CA</th>
                  <th className="border border-slate-200 px-3 py-2 text-right">Exam</th>
                  <th className="border border-slate-200 px-3 py-2 text-right">Total</th>
                  <th className="border border-slate-200 px-3 py-2 text-center">Grade</th>
                  <th className="border border-slate-200 px-3 py-2 text-left">Remark</th>
                </tr>
              </thead>
              <tbody>
                {previewCard.subjects.map((sub, i) => (
                  <tr key={`${sub.subject_name}-${i}`}>
                    <td className="border border-slate-200 px-3 py-2 font-semibold">{sub.subject_name}</td>
                    <td className="border border-slate-200 px-3 py-2 text-right tabular-nums">{sub.ca_score}</td>
                    <td className="border border-slate-200 px-3 py-2 text-right tabular-nums">{sub.exam_score}</td>
                    <td className="border border-slate-200 px-3 py-2 text-right font-bold tabular-nums">{sub.total_score}</td>
                    <td className="border border-slate-200 px-3 py-2 text-center font-bold">{sub.grade}</td>
                    <td className="border border-slate-200 px-3 py-2">{sub.remark || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 text-xs">
              <div className="flex gap-6">
                <span>
                  Cumulative Average: <strong>{previewCard.average_score}%</strong>
                </span>
                <span>
                  Term GPA: <strong>{previewCard.gpa.toFixed(2)}</strong>
                </span>
                <span>
                  Subjects Passed: <strong>{previewCard.passed_subjects} / {previewCard.total_subjects}</strong>
                </span>
              </div>
              <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200 mt-1">
                <div className="text-center">
                  <div className="h-10 flex items-end justify-center border-b border-slate-300 pb-1">
                    {workspace.school.form_master_signature_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={workspace.school.form_master_signature_url}
                        alt="Form master signature"
                        className="max-h-9 max-w-[140px] object-contain"
                      />
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700 mt-1">Form Master / Class Teacher</p>
                </div>
                <div className="text-center">
                  <div className="h-10 flex items-end justify-center border-b border-slate-300 pb-1">
                    {workspace.school.exam_officer_signature_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={workspace.school.exam_officer_signature_url}
                        alt="Exam officer signature"
                        className="max-h-9 max-w-[140px] object-contain"
                      />
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700 mt-1">Examination Officer</p>
                </div>
                <div className="text-center">
                  <div className="h-10 flex items-end justify-center border-b border-slate-300 pb-1">
                    {workspace.school.principal_signature_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={workspace.school.principal_signature_url}
                        alt="Principal signature"
                        className="max-h-9 max-w-[140px] object-contain"
                      />
                    )}
                  </div>
                  <p className="font-semibold text-slate-800 mt-1">{workspace.school.principal_name}</p>
                  <p className="text-[11px] text-slate-500">Principal / Academic Dean Signature</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
