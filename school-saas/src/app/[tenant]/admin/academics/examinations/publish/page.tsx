'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  FileText,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Plus,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  getExamPublications,
  getExamSessions,
  toggleExamPublication,
  createExamPublication,
  type ExamPublishRecord,
  type ExamSessionRecord,
} from '@/app/actions/examinations';

export default function ResultPublicationPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [pubs, setPubs] = useState<ExamPublishRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formSessionId, setFormSessionId] = useState('');
  const [formName, setFormName] = useState('');
  const [formReleaseDate, setFormReleaseDate] = useState('');

  const fetchData = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [pubRes, sessRes] = await Promise.all([
      getExamPublications(tenant),
      getExamSessions(tenant),
    ]);
    if (pubRes.success) {
      setPubs(pubRes.data);
    } else {
      setError(pubRes.error || 'Failed to load publications');
    }
    if (sessRes.success) {
      setSessions(sessRes.data);
      if (sessRes.data.length > 0 && !formSessionId) {
        setFormSessionId(sessRes.data[0].id);
        setFormName(sessRes.data[0].name);
      }
    }
    setLoading(false);
  }, [tenant, formSessionId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchData();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchData]);

  const handleToggle = async (id: string, published: boolean) => {
    const newPublished = !published;
    const newPortalVisibility = newPublished;
    setError(null);
    setNotice(null);
    const result = await toggleExamPublication(tenant, id, newPublished, newPortalVisibility);
    if (result.success) {
      setNotice(newPublished ? 'Examination results published to portal.' : 'Results withdrawn from portal.');
      await fetchData();
    } else {
      setError(result.error || 'Failed to update publication');
    }
  };

  const handleCreatePublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSessionId) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const res = await createExamPublication(tenant, {
      session_id: formSessionId,
      name: formName,
      release_date: formReleaseDate || null,
    });
    if (res.success) {
      setNotice('Publication record registered. You can now publish when approvals are complete.');
      setShowCreateModal(false);
      await fetchData();
    } else {
      setError(res.error || 'Failed to register publication');
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1600px] animate-fade-in">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Results Publication Panel
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Publish verified final grade registers, toggle student and parent portal availability, or withdraw result sheets.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          disabled={sessions.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Register Publication
        </button>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-500 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {error}
          </p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Examination', 'Planned Release Date', 'Published Status', 'Portal Visibility', 'Action'].map((h) => (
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
              {pubs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-[hsl(var(--text-secondary))]">
                    No publications found. Click &quot;Register Publication&quot; to queue an examination session for release.
                  </td>
                </tr>
              ) : (
                pubs.map((row) => (
                  <tr key={row.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[hsl(var(--accent))]" />
                        <span>{row.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                      {row.release_date ? String(row.release_date).split('T')[0] : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                          row.published
                            ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                        }`}
                      >
                        {row.published ? 'Published' : 'Hidden'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" /> Portal access: {row.portal_visibility ? 'On' : 'Off'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleToggle(row.id, row.published)}
                        className={`px-3 py-1.5 rounded text-xs font-semibold hover:opacity-90 transition-opacity ${
                          row.published
                            ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                            : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                        }`}
                      >
                        {row.published ? 'Withdraw results' : 'Publish marks'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Register Exam Publication</h2>
              <button onClick={() => setShowCreateModal(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePublication} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                  Exam Session
                </label>
                <select
                  value={formSessionId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFormSessionId(id);
                    const s = sessions.find((item) => item.id === id);
                    if (s) setFormName(s.name);
                  }}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.term})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                  Publication Label
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                  Planned Release Date
                </label>
                <input
                  type="date"
                  value={formReleaseDate}
                  onChange={(e) => setFormReleaseDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
