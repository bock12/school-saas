'use client';

import { useState, useEffect } from 'react';
import { ClipboardList, Plus, Search, HelpCircle, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import { getExamMalpractices, getExamSessions } from '@/app/actions/examinations';

interface ExamMalpractice {
  id: string;
  session_id: string;
  student_id: string;
  student_name: string;
  exam_schedule_id: string;
  subject_name: string;
  class_name: string;
  incident_type: string;
  description: string;
  reported_by: string;
  status: string;
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

interface ExamSession {
  id: string;
  name: string;
}

export default function ModerationPage() {
  const params = new URLSearchParams(window.location.search);
  const tenant = params.get('tenant') || '';

  const [malpractices, setMalpractices] = useState<ExamMalpractice[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [search, setSearch] = useState('');

  const fetchSessions = async () => {
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
      if (result.data.length > 0 && !selectedSession) {
        setSelectedSession(result.data[0].id);
      }
    }
  };

  const fetchMalpractices = async () => {
    if (!selectedSession) return;
    setLoading(true);
    setError(null);
    const result = await getExamMalpractices(tenant, selectedSession);
    if (result.success) {
      setMalpractices(result.data);
    } else {
      setError(result.error || 'Failed to load malpractices');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchSessions();
  }, [tenant]);

  useEffect(() => {
    fetchMalpractices();
  }, [selectedSession, tenant]);

  const filtered = malpractices.filter(m =>
    m.student_name.toLowerCase().includes(search.toLowerCase()) ||
    m.subject_name.toLowerCase().includes(search.toLowerCase()) ||
    m.incident_type.toLowerCase().includes(search.toLowerCase())
  );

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
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Head of Department (HOD) Moderation</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Review grade distributions variances, correct marking anomalies, and sign off departmental grade registers.</p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
        </div>
      )}

      <div className="glass-card p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <label className="text-sm text-[hsl(var(--text-secondary))]">Exam Session:</label>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search malpractices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <ClipboardList className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="mt-4 text-[hsl(var(--text-secondary))]">No malpractice cases found for this session</p>
          </div>
        ) : (
          filtered.map(row => (
            <div key={row.id} className="glass-card p-5 space-y-4">
              <div className="flex items-start justify-between pb-3 border-b border-[hsl(var(--border))]">
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{row.subject_name}</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">Student: {row.student_name} • Class: {row.class_name}</p>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  row.status === 'Investigating' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                  row.status === 'Resolved' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                  'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                }`}>
                  {row.incident_type}: {row.status}
                </span>
              </div>

              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                <span className="font-medium">Incident:</span> {row.description}
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                <span className="font-medium">Reported by:</span> {row.reported_by} • <span className="font-medium">Resolution:</span> {row.resolution || 'Pending'}
              </p>

              <div className="flex gap-2 pt-2">
                <button className="px-3.5 py-1.5 rounded bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity">Review Case</button>
                <button className="px-3.5 py-1.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-xs font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all">Request corrections</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
