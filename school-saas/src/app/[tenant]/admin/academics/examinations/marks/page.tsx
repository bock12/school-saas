'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Save, Loader2, AlertTriangle } from 'lucide-react';
import { getExamSchedules, getExamSessions, getExamMarks, updateExamMark } from '@/app/actions/examinations';

interface StudentMark {
  id: string;
  session_id: string;
  schedule_id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  class_name: string;
  subject_name: string;
  ca_score: number | null;
  exam_score: number | null;
  total_score: number | null;
  grade: string | null;
  status: string;
  marked_by: string | null;
  marked_at: string | null;
  created_at: string;
  updated_at: string;
}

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

export default function MarksEntryPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [marks, setMarks] = useState<StudentMark[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedSchedule, setSelectedSchedule] = useState<string>('');

  const fetchSessions = async () => {
    if (!tenant) return;
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
      if (result.data.length > 0 && !selectedSession) {
        setSelectedSession(result.data[0].id);
      }
    }
  };

  const fetchSchedules = async () => {
    if (!tenant || !selectedSession) return;
    const result = await getExamSchedules(tenant, selectedSession);
    if (result.success) {
      setSchedules(result.data);
      if (result.data.length > 0 && !selectedSchedule) {
        setSelectedSchedule(result.data[0].id);
      }
    }
  };

  const fetchMarks = async () => {
    if (!selectedSchedule) return;
    setLoading(true);
    setError(null);
    const result = await getExamMarks(tenant, selectedSchedule);
    if (result.success) {
      setMarks(result.data);
    } else {
      setError(result.error || 'Failed to load marks');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchSessions();
  }, [tenant]);

  useEffect(() => {
    fetchSchedules();
  }, [selectedSession, tenant]);

  useEffect(() => {
    fetchMarks();
  }, [selectedSchedule]);

  const handleScoreChange = (id: string, field: 'ca_score' | 'exam_score', value: number) => {
    const limit = field === 'ca_score' ? 30 : 70;
    if (value < 0 || value > limit) return;

    setMarks(prev => prev.map(m => {
      if (m.id === id) {
        const newCa = field === 'ca_score' ? value : (m.ca_score || 0);
        const newExam = field === 'exam_score' ? value : (m.exam_score || 0);
        return {
          ...m,
          [field]: value,
          total_score: newCa + newExam
        };
      }
      return m;
    }));
  };

  const handleSave = async (mark: StudentMark) => {
    if (!mark.id) return;
    setSaving(mark.id);
    const result = await updateExamMark(tenant, mark.id, {
      ca_score: mark.ca_score,
      exam_score: mark.exam_score,
      total_score: (mark.ca_score || 0) + (mark.exam_score || 0),
      grade: mark.grade,
      status: 'Finalized'
    });
    if (result.success) {
      fetchMarks();
    } else {
      setError(result.error || 'Failed to save marks');
    }
    setSaving(null);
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
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Secure Marks Entry Desk</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            {schedules.find(s => s.id === selectedSchedule)?.subject_name || 'Select a schedule'} •
            {schedules.find(s => s.id === selectedSchedule)?.class_name || 'Select a class'}
          </p>
        </div>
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
              onChange={(e) => { setSelectedSession(e.target.value); setSelectedSchedule(''); }}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 flex-1">
            <label className="text-sm text-[hsl(var(--text-secondary))]">Subject/Schedule:</label>
            <select
              value={selectedSchedule}
              onChange={(e) => setSelectedSchedule(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {schedules.map(s => <option key={s.id} value={s.id}>{s.subject_name} - {s.class_name} ({s.exam_date || 'TBD'})</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Student Name', 'Admission No.', 'Continuous Assessment (CA) /30', 'Final Examination /70', 'Final Score /100', 'Grade', 'Action'].map(h => (
                  <th key={h} className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {marks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-[hsl(var(--text-secondary))]">
                    No students found for this schedule. Add students to begin marks entry.
                  </td>
                </tr>
              ) : (
                marks.map((row) => (
                  <tr key={row.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">{row.student_name}</td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.admission_number}</td>
                    <td className="px-5 py-3.5">
                      <input
                        type="number"
                        value={row.ca_score ?? ''}
                        onChange={(e) => handleScoreChange(row.id, 'ca_score', parseInt(e.target.value) || 0)}
                        min={0}
                        max={30}
                        className="w-20 h-9 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                        placeholder="CA"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <input
                        type="number"
                        value={row.exam_score ?? ''}
                        onChange={(e) => handleScoreChange(row.id, 'exam_score', parseInt(e.target.value) || 0)}
                        min={0}
                        max={70}
                        className="w-20 h-9 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                        placeholder="Exam"
                      />
                    </td>
                    <td className="px-5 py-3.5 text-sm font-bold text-[hsl(var(--text-primary))]">
                      {((row.ca_score || 0) + (row.exam_score || 0))}/100
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                      {row.grade || '-'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {saving === row.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[hsl(var(--accent))] mx-auto" />
                      ) : (
                        <button
                          onClick={() => handleSave(row)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all text-xs font-semibold"
                        >
                          <Save className="w-3.5 h-3.5" /> Save
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
