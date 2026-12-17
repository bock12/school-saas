'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { FlaskConical, Plus, Search, Calendar, Loader2, AlertCircle, X } from 'lucide-react';
import {
  getExamSessions,
  createExamSession,
  deleteExamSession,
  type ExamSessionRecord,
} from '@/app/actions/examinations';

export default function ExaminationsListPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [search, setSearch] = useState('');
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newSession, setNewSession] = useState({
    name: '',
    academic_year: '',
    term_name: '',
    start_date: '',
    end_date: '',
    release_date: '',
    status: 'Draft'
  });

  const fetchSessions = async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
    } else {
      setError(result.error || 'Failed to load sessions');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchSessions();
  }, [tenant]);

  const filtered = sessions.filter(ex =>
    ex.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const result = await createExamSession(tenant, {
      name: newSession.name,
      academic_year: newSession.academic_year,
      term: newSession.term_name,
      start_date: newSession.start_date || null,
      end_date: newSession.end_date || null,
      mark_deadline: newSession.release_date || null,
      status: newSession.status,
    });
    if (result.success) {
      setCreating(false);
      setNewSession({ name: '', academic_year: '', term_name: '', start_date: '', end_date: '', release_date: '', status: 'Draft' });
      fetchSessions();
    } else {
      setCreating(false);
      setError(result.error || 'Failed to create session');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this examination session?')) return;
    const result = await deleteExamSession(tenant, id);
    if (result.success) {
      fetchSessions();
    } else {
      setError(result.error || 'Failed to delete session');
    }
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
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Examinations Session Registry</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Create examinations, specify eligible class stream levels, and set result release dates.</p>
        </div>
        <button
          onClick={() => document.getElementById('create-modal')?.classList.remove('hidden')}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" /> Create Examination
        </button>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</p>
          <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-300"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="glass-card p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search examinations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <FlaskConical className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="mt-4 text-[hsl(var(--text-secondary))]">No examination sessions found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map(ex => (
            <div key={ex.id} className="glass-card p-5 space-y-4 hover:scale-[1.01] transition-transform">
              <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-[hsl(var(--accent))]" />
                  <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{ex.name}</h3>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  ex.status === 'Active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                  ex.status === 'Completed' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                  'bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                }`}>
                  {ex.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs text-[hsl(var(--text-secondary))]">
                <div>
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Session / Term</span>
                  <p className="font-semibold text-[hsl(var(--text-primary))] mt-1">{ex.academic_year} • {ex.term}</p>
                </div>
                <div>
                  <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Timeline Window</span>
                  <p className="font-semibold text-[hsl(var(--text-primary))] mt-1 flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />{ex.start_date || 'TBD'} to {ex.end_date || 'TBD'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => handleDelete(ex.id)}
                  className="flex-1 px-3 py-1.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500 hover:text-white transition-all"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <div id="create-modal" className="fixed inset-0 z-50 hidden items-center justify-center bg-black/50">
        <div className="glass-card w-full max-w-md mx-4 p-6 rounded-2xl">
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-4">Create Examination Session</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Examination Name *</label>
              <input
                type="text"
                value={newSession.name}
                onChange={(e) => setNewSession({...newSession, name: e.target.value})}
                required
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                placeholder="e.g., First Term Final Examinations"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Academic Year *</label>
              <input
                type="text"
                value={newSession.academic_year}
                onChange={(e) => setNewSession({...newSession, academic_year: e.target.value})}
                required
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                placeholder="e.g., 2026/2027"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Term *</label>
              <input
                type="text"
                value={newSession.term_name}
                onChange={(e) => setNewSession({...newSession, term_name: e.target.value})}
                required
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                placeholder="e.g., First Term"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Start Date *</label>
                <input
                  type="date"
                  value={newSession.start_date}
                  onChange={(e) => setNewSession({...newSession, start_date: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">End Date *</label>
                <input
                  type="date"
                  value={newSession.end_date}
                  onChange={(e) => setNewSession({...newSession, end_date: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Release Date</label>
              <input
                type="date"
                value={newSession.release_date}
                onChange={(e) => setNewSession({...newSession, release_date: e.target.value})}
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => document.getElementById('create-modal')?.classList.add('hidden')}
                className="flex-1 px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Session'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
