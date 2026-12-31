'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Layers, Plus, Search, Trash2, X, Loader2 } from 'lucide-react';
import {
  archiveNoticeBoardItem,
  dispatchCommunication,
  getNoticeBoardWorkspace,
  type CommAudience,
  type NoticeBoardItem,
} from '@/lib/actions/communication';

export default function NoticeBoardPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [notices, setNotices] = useState<NoticeBoardItem[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('General');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_community');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getNoticeBoardWorkspace(tenant);
    if (res.success) {
      setNotices(res.notices);
    } else {
      setErrorMsg(res.error ?? 'Failed to load notice board.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const res = await dispatchCommunication(tenant, {
      mode: 'notice_board',
      title,
      body,
      category,
      audienceType,
      channels: ['in_app'],
    });
    setSubmitting(false);
    if (res.success) {
      setModalOpen(false);
      setTitle('');
      setBody('');
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to publish bulletin notice.');
    }
  };

  const handleArchive = async (id: string) => {
    const res = await archiveNoticeBoardItem(tenant, id);
    if (res.success) {
      setNotices((prev) => prev.filter((n) => n.id !== id));
    } else {
      setErrorMsg(res.error ?? 'Failed to archive notice.');
    }
  };

  const categories = ['All', 'General', 'Academics', 'Examinations', 'Sports & Clubs', 'Administration'];
  const filtered = notices.filter((n) => {
    const matchesCat = categoryFilter === 'All' || n.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.body.toLowerCase().includes(q) ||
      n.target.toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Digital Notice Board
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Publish bulletins categorized by campus, academics, or school community notice boards.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create Bulletin Notice
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="glass-card p-3 sm:p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bulletin notices..."
            className="w-full h-11 sm:h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 lg:flex-wrap no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[hsl(var(--accent)/0.15)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                  : 'bg-[hsl(var(--bg-tertiary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
          Loading digital notice board...
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
          No active bulletin notices match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {filtered.map((row) => (
            <div key={row.id} className="glass-card p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-start gap-2 min-w-0">
                  <Layers className="w-5 h-5 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                  <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] leading-snug">
                    {row.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => void handleArchive(row.id)}
                  title="Archive notice"
                  aria-label={`Archive ${row.title}`}
                  className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 -mr-1 -mt-1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-[hsl(var(--text-secondary))] whitespace-pre-line line-clamp-3">
                {row.body}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-[hsl(var(--text-secondary))] pt-2.5 border-t border-[hsl(var(--border)/0.5)]">
                <div>
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Category</span>
                  <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">{row.category}</p>
                </div>
                <div>
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Audience</span>
                  <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">{row.target}</p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Posted Date</span>
                  <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">{row.date}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
          <div className="glass-card w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Publish Bulletin Notice</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    {categories
                      .filter((c) => c !== 'All')
                      .map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Target Audience
                  </label>
                  <select
                    value={audienceType}
                    onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="all_community">Entire School Community</option>
                    <option value="all_parents">All Parents</option>
                    <option value="all_students">All Students</option>
                    <option value="all_teachers">Teaching Faculty</option>
                    <option value="all_staff">All Staff</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Notice Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., PTA General Assembly Rescheduled"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Bulletin Details
                </label>
                <textarea
                  required
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Enter full notice content..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] w-full sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
