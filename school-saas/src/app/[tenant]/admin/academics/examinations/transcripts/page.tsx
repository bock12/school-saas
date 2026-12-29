'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  FileText,
  Search,
  Download,
  ShieldCheck,
  Printer,
  Plus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  getTranscriptsWorkspace,
  issueStudentTranscript,
  type TranscriptsWorkspaceData,
  type StudentTranscriptRecord,
} from '@/app/actions/examinations';
import { csvCell } from '@/lib/academics/assessment-scoring';

export default function TranscriptsPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [workspace, setWorkspace] = useState<TranscriptsWorkspaceData | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showIssueModal, setShowIssueModal] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [previewTranscript, setPreviewTranscript] = useState<StudentTranscriptRecord | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getTranscriptsWorkspace(tenant);
    if (res.success && res.data) {
      setWorkspace(res.data);
      if (res.data.candidateStudents.length > 0 && !selectedStudentId) {
        setSelectedStudentId(res.data.candidateStudents[0].id);
      }
    } else {
      setError(res.error || 'Failed to load transcripts workspace.');
    }
    setLoading(false);
  }, [tenant, selectedStudentId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const filtered = useMemo(() => {
    const list = workspace?.transcripts || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.student_name.toLowerCase().includes(q) ||
        t.transcript_code.toLowerCase().includes(q) ||
        (t.admission_number || '').toLowerCase().includes(q)
    );
  }, [workspace, search]);

  const handleIssueTranscript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    setIssuing(true);
    setError(null);
    setNotice(null);
    const res = await issueStudentTranscript(tenant, selectedStudentId);
    if (res.success) {
      setNotice(`Official transcript issued and registered (${res.documentNumber}).`);
      setShowIssueModal(false);
      await loadWorkspace();
    } else {
      setError(res.error || 'Failed to issue official transcript.');
    }
    setIssuing(false);
  };

  const downloadTranscriptCsv = (tr: StudentTranscriptRecord) => {
    const headers = ['Transcript Code', 'Verification Hash', 'Academic Year', 'Term', 'Session', 'Subject', 'Score', 'Grade', 'GPA Points'];
    const lines = [
      headers.map(csvCell).join(','),
      ...tr.entries.map((entry) =>
        [
          tr.transcript_code,
          tr.verification_hash,
          entry.academic_year,
          entry.term,
          entry.session_name,
          entry.subject_name,
          entry.total_score,
          entry.grade,
          entry.gpa_points.toFixed(2),
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tr.transcript_code}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Verified Academic Transcripts
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Issue official academic history transcripts with SHA-256 verification digests persisted in school records.
          </p>
        </div>
        <button
          onClick={() => setShowIssueModal(true)}
          disabled={!workspace || workspace.candidateStudents.length === 0}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Generate &amp; Issue Transcript
        </button>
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

      <div className="glass-card p-4 print:hidden">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search by student name, admission number, or transcript code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-[hsl(var(--text-secondary))]">
          No student transcripts available yet. Record exam marks or click &quot;Generate &amp; Issue Transcript&quot; to register one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 print:hidden">
          {filtered.map((row) => (
            <div key={row.student_id} className="glass-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                      {row.student_name}
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">
                      Code: <code className="font-mono text-[hsl(var(--accent))]">{row.transcript_code}</code>
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                    row.document_id
                      ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                  }`}
                >
                  {row.document_id ? 'Issued & Registered' : 'Compiled Draft'}
                </span>
              </div>

              <div className="text-xs space-y-1.5 text-[hsl(var(--text-secondary))]">
                <p>
                  Class / Subjects:{' '}
                  <span className="font-semibold text-[hsl(var(--text-primary))]">
                    {row.class_name || 'Student Record'} • {row.subjects_completed} subjects
                  </span>
                </p>
                <p>
                  Cumulative GPA / Mean:{' '}
                  <span className="font-bold text-emerald-500">
                    {row.cumulative_gpa.toFixed(2)} GPA ({row.cumulative_average}%)
                  </span>
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Digest:</span>
                  <code className="font-mono text-[hsl(var(--text-tertiary))] truncate" title={row.verification_hash}>
                    {row.verification_hash}
                  </code>
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setPreviewTranscript(row)}
                  className="flex-1 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Official View &amp; PDF
                </button>
                <button
                  onClick={() => downloadTranscriptCsv(row)}
                  className="px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Issue Official Transcript */}
      {showIssueModal && workspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">
                Issue Official Academic Transcript
              </h2>
              <button onClick={() => setShowIssueModal(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleIssueTranscript} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1.5">
                  Select Student
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                >
                  {workspace.candidateStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.admission_number || 'No Adm#'}) — {st.subjects_recorded} subjects
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Issuing records a verified transcript document in your school document vault with an auditable transcript code.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuing}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {issuing ? 'Issuing...' : 'Issue Official Transcript'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Transcript Modal */}
      {previewTranscript && workspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm print:static print:bg-white print:p-0">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-white text-slate-900 p-8 shadow-2xl space-y-6 print:max-h-none print:border-0 print:shadow-none">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-black uppercase text-slate-900">{workspace.school.name}</h2>
                {workspace.school.address && <p className="text-xs text-slate-600">{workspace.school.address}</p>}
                <p className="text-xs font-bold text-indigo-700 mt-1 uppercase tracking-wider">
                  Official Academic Transcript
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
                  onClick={() => setPreviewTranscript(null)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-4 text-xs border border-slate-200">
              <div>
                <span className="text-slate-500 block">Student</span>
                <span className="font-bold">{previewTranscript.student_name}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Admission No.</span>
                <span className="font-bold">{previewTranscript.admission_number || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Transcript Code</span>
                <span className="font-mono font-bold text-indigo-700">{previewTranscript.transcript_code}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Cumulative GPA</span>
                <span className="font-bold text-emerald-700">
                  {previewTranscript.cumulative_gpa.toFixed(2)} ({previewTranscript.cumulative_average}%)
                </span>
              </div>
            </div>

            <table className="w-full text-xs border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="border border-slate-200 px-3 py-2 text-left">Year &amp; Term</th>
                  <th className="border border-slate-200 px-3 py-2 text-left">Subject</th>
                  <th className="border border-slate-200 px-3 py-2 text-right">Score %</th>
                  <th className="border border-slate-200 px-3 py-2 text-center">Grade</th>
                  <th className="border border-slate-200 px-3 py-2 text-right">GPA Points</th>
                </tr>
              </thead>
              <tbody>
                {previewTranscript.entries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="border border-slate-200 px-3 py-6 text-center text-slate-500">
                      No subject marks recorded on this transcript yet.
                    </td>
                  </tr>
                ) : (
                  previewTranscript.entries.map((e, idx) => (
                    <tr key={`${e.subject_name}-${idx}`}>
                      <td className="border border-slate-200 px-3 py-2">
                        {e.academic_year} • {e.term}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 font-semibold">{e.subject_name}</td>
                      <td className="border border-slate-200 px-3 py-2 text-right tabular-nums">{e.total_score}</td>
                      <td className="border border-slate-200 px-3 py-2 text-center font-bold">{e.grade}</td>
                      <td className="border border-slate-200 px-3 py-2 text-right tabular-nums">
                        {e.gpa_points.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 text-xs">
              <div>
                <p className="font-mono text-[11px] text-slate-500">
                  Verification Digest: {previewTranscript.verification_hash}
                </p>
                {previewTranscript.issued_on && (
                  <p className="text-[11px] text-slate-500">Issued Date: {previewTranscript.issued_on}</p>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-6">
                <div className="text-center min-w-[140px]">
                  <div className="h-10 flex items-end justify-center border-b border-slate-300 pb-1">
                    {workspace.school.registrar_signature_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={workspace.school.registrar_signature_url}
                        alt="Registrar signature"
                        className="max-h-9 max-w-[140px] object-contain"
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">Registrar / Exam Office</p>
                </div>
                <div className="text-center min-w-[150px]">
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
                  <p className="text-[11px] text-slate-500">Principal Certification</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
