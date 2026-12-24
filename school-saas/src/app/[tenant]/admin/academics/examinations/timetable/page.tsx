'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Clock, AlertTriangle, Loader2, Plus, Edit2, Trash2, Calendar } from 'lucide-react';
import {
  getExamSchedules,
  createExamSchedule,
  updateExamSchedule,
  deleteExamSchedule,
  getExamSessions,
  type ExamScheduleRecord,
} from '@/app/actions/examinations';

interface ExamSession {
  id: string;
  name: string;
}

export default function TimetablePage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [schedules, setSchedules] = useState<ExamScheduleRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [creating, setCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [newSchedule, setNewSchedule] = useState({
    session_id: '',
    class_name: '',
    subject_id: '',
    subject_name: '',
    exam_date: '',
    start_time: '',
    end_time: '',
    room_number: '',
    invigilator_name: '',
    status: 'Scheduled'
  });

  const fetchSessions = async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    const result = await getExamSessions(tenant);
    if (result.success) {
      setSessions(result.data);
      if (result.data.length > 0) {
        setSelectedSession((prev) => prev || result.data[0].id);
      } else {
        setLoading(false);
      }
    } else {
      setError(result.error || 'Failed to load sessions');
      setLoading(false);
    }
  };

  const fetchSchedules = async () => {
    if (!tenant || !selectedSession) return;
    setLoading(true);
    setError(null);
    const result = await getExamSchedules(tenant, selectedSession);
    if (result.success) {
      setSchedules(result.data);
    } else {
      setError(result.error || 'Failed to load schedules');
    }
    setLoading(false);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSessions();
    }, 0);
    return () => clearTimeout(timer);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSchedules();
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedSession, tenant]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const result = await createExamSchedule(tenant, {
      ...newSchedule,
      session_id: newSchedule.session_id || selectedSession,
      subject_id: newSchedule.subject_id || null,
    });
    if (result.success) {
      setCreating(false);
      setShowCreateModal(false);
      setNewSchedule({ session_id: selectedSession, class_name: '', subject_id: '', subject_name: '', exam_date: '', start_time: '', end_time: '', room_number: '', invigilator_name: '', status: 'Scheduled' });
      fetchSchedules();
    } else {
      setCreating(false);
      setError(result.error || 'Failed to create schedule');
    }
  };

  const handleUpdate = async (id: string, payload: Partial<typeof newSchedule>) => {
    const result = await updateExamSchedule(tenant, id, payload);
    if (result.success) {
      setEditing(null);
      fetchSchedules();
    } else {
      setError(result.error || 'Failed to update schedule');
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteId) return;
    const result = await deleteExamSchedule(tenant, pendingDeleteId);
    if (result.success) {
      setPendingDeleteId(null);
      fetchSchedules();
    } else {
      setError(result.error || 'Failed to delete schedule');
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
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Examinations Timetable &amp; Clash Detector</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Configure dates, sessions, rooms allocations, and verify schedules for invigilation time clashes.</p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
        </div>
      )}

      <div className="glass-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <label className="text-sm text-[hsl(var(--text-secondary))]">Exam Session:</label>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
          >
            <Plus className="w-4 h-4" /> Add Schedule
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {schedules.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <Calendar className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="mt-4 text-[hsl(var(--text-secondary))]">No schedules found for this session</p>
          </div>
        ) : (
          schedules.map((row, idx) => {
            const isEditing = editing === row.id;
            return (
              <div key={row.id} className="glass-card p-5 space-y-4">
                <div className="flex items-start justify-between flex-wrap gap-2 pb-3 border-b border-[hsl(var(--border))]">
                  <div>
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{row.subject_name}</h3>
                    <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> {row.exam_date} • {row.start_time} - {row.end_time}</p>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    row.status === 'Completed' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20' :
                    row.status === 'Cancelled' ? 'bg-rose-500/15 text-rose-400 border-rose-500/20' :
                    'bg-blue-500/15 text-blue-400 border-blue-500/20'
                  }`}>
                    {row.status}
                  </span>
                </div>

                {isEditing ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-[hsl(var(--text-tertiary))] mb-1">Date</label>
                      <input
                        type="date"
                        value={row.exam_date || ''}
                        onChange={(e) => handleUpdate(row.id, { exam_date: e.target.value || undefined })}
                        className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[hsl(var(--text-tertiary))] mb-1">Room</label>
                      <input
                        type="text"
                        value={row.room_number || ''}
                        onChange={(e) => handleUpdate(row.id, { room_number: e.target.value || undefined })}
                        className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[hsl(var(--text-tertiary))] mb-1">Start Time</label>
                      <input
                        type="time"
                        value={row.start_time || ''}
                        onChange={(e) => handleUpdate(row.id, { start_time: e.target.value || undefined })}
                        className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[hsl(var(--text-tertiary))] mb-1">End Time</label>
                      <input
                        type="time"
                        value={row.end_time || ''}
                        onChange={(e) => handleUpdate(row.id, { end_time: e.target.value || undefined })}
                        className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleUpdate(row.id, { status: 'Completed' })}
                        className="px-3 py-1.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white text-xs font-semibold transition-all"
                      >
                        Mark Complete
                      </button>
                      <button
                        onClick={() => setEditing(null)}
                        className="px-3 py-1.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-xs font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[hsl(var(--text-secondary))]">
                    <div>
                      <p>Class: <span className="font-semibold text-[hsl(var(--text-primary))]">{row.class_name}</span></p>
                      <p className="mt-1">Room: <span className="font-semibold text-[hsl(var(--text-primary))]">{row.room_number}</span></p>
                    </div>
                    <div>
                      <p>Subject: <span className="font-semibold text-[hsl(var(--text-primary))]">{row.subject_name}</span></p>
                      <p className="mt-1">Invigilator: <span className="font-semibold text-[hsl(var(--text-primary))]">{row.invigilator_name || 'Not assigned'}</span></p>
                    </div>
                    <div className="flex items-end justify-end gap-2">
                      <button
                        onClick={() => setEditing(row.id)}
                        className="px-3 py-1.5 rounded bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                      >
                        <Edit2 className="w-3.5 h-3.5 inline mr-1" /> Edit
                      </button>
                      <button
                        onClick={() => setPendingDeleteId(row.id)}
                        className="px-3 py-1.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500 hover:text-white text-xs font-semibold transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline mr-1" /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Create Schedule Modal */}
      {showCreateModal && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
        <div className="glass-card w-full max-w-md mx-4 p-6 rounded-2xl max-h-[90vh] overflow-y-auto">
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-4">Add Exam Schedule</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <input type="hidden" value={selectedSession} />
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Class Name *</label>
              <input
                type="text"
                value={newSchedule.class_name}
                onChange={(e) => setNewSchedule({...newSchedule, class_name: e.target.value, session_id: selectedSession})}
                required
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                placeholder="e.g., SS2 Science"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Subject ID *</label>
                <input
                  type="text"
                  value={newSchedule.subject_id}
                  onChange={(e) => setNewSchedule({...newSchedule, subject_id: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  placeholder="e.g., MTH101"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Subject Name *</label>
                <input
                  type="text"
                  value={newSchedule.subject_name}
                  onChange={(e) => setNewSchedule({...newSchedule, subject_name: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  placeholder="e.g., Mathematics"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Exam Date *</label>
                <input
                  type="date"
                  value={newSchedule.exam_date}
                  onChange={(e) => setNewSchedule({...newSchedule, exam_date: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Room *</label>
                <input
                  type="text"
                  value={newSchedule.room_number}
                  onChange={(e) => setNewSchedule({...newSchedule, room_number: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  placeholder="e.g., Hall A"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Start Time *</label>
                <input
                  type="time"
                  value={newSchedule.start_time}
                  onChange={(e) => setNewSchedule({...newSchedule, start_time: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">End Time *</label>
                <input
                  type="time"
                  value={newSchedule.end_time}
                  onChange={(e) => setNewSchedule({...newSchedule, end_time: e.target.value})}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">Invigilator</label>
              <input
                type="text"
                value={newSchedule.invigilator_name}
                onChange={(e) => setNewSchedule({...newSchedule, invigilator_name: e.target.value})}
                className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                placeholder="e.g., Mr. Asante"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Add Schedule'}
              </button>
            </div>
          </form>
        </div>
      </div>
      )}

      {pendingDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">Delete Exam Schedule?</h2>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              This will remove the scheduled exam slot and linked invigilation duties.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
