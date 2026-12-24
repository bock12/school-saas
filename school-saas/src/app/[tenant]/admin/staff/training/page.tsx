'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { Plus, Calendar, CheckCircle2, Search, Building, X, Loader2, AlertCircle } from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffTrainingsWorkspace,
  createStaffTrainingSession,
  enrollInStaffTraining,
  updateStaffTrainingStatus,
  type StaffTrainingRow,
} from '@/lib/actions/staff-hcm';

export default function TrainingPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [trainings, setTrainings] = useState<StaffTrainingRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [host, setHost] = useState('');
  const [location, setLocation] = useState('');
  const [expectedAttendees, setExpectedAttendees] = useState('25');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffTrainingsWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load training workshops.');
    } else {
      setTrainings(res.trainings);
      setCurrentUserId(res.currentUserId);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainings.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.host.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q),
    );
  }, [trainings, search]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createStaffTrainingSession(tenant, {
      title,
      date: sessionDate,
      host,
      location,
      expectedAttendees: Number(expectedAttendees),
    });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to schedule workshop.');
      setSaving(false);
      return;
    }
    setIsAddOpen(false);
    setTitle('');
    setSessionDate('');
    setHost('');
    setLocation('');
    setSaving(false);
    await loadData();
  };

  const handleEnroll = async (id: string) => {
    setEnrollingId(id);
    const res = await enrollInStaffTraining(tenant, id);
    if (!res.success) {
      setErrorMsg(res.error || 'Unable to enroll in workshop.');
    } else {
      await loadData();
    }
    setEnrollingId(null);
  };

  const handleToggleStatus = async (id: string, nextStatus: 'Upcoming' | 'Completed') => {
    setEnrollingId(id);
    const res = await updateStaffTrainingStatus(tenant, id, nextStatus);
    if (!res.success) {
      setErrorMsg(res.error || 'Unable to update training status.');
    } else {
      await loadData();
    }
    setEnrollingId(null);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Professional Development & Training"
        subtitle="Continuous teacher development workshops, pedagogical certifications, and compliance training seminars."
        badge={`${trainings.length} Scheduled Sessions`}
        actionButton={
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Workshop</span>
          </button>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search training programs by topic or provider..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading training workshops...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] text-center text-xs text-[hsl(var(--text-tertiary))]">
          No training workshops scheduled yet. Click &quot;Schedule Workshop&quot; to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {filtered.map((t) => {
            const isEnrolled = t.enrolledUserIds.includes(currentUserId);
            return (
              <div key={t.id} className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-4 hover:-translate-y-1 hover:border-[hsl(var(--accent)/0.5)] transition-all duration-300 shadow-sm flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{t.title}</h3>
                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                      t.status === 'Completed' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' : 'bg-blue-500/15 text-blue-400 border border-blue-500/20'
                    }`}>
                      {t.status}
                    </span>
                  </div>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5" /> Organized by: <span className="font-bold text-[hsl(var(--text-secondary))]">{t.host}</span>
                  </p>
                  <div className="pt-2 text-xs text-[hsl(var(--text-secondary))] space-y-1">
                    <p>Location: {t.location}</p>
                    <p>Capacity / Enrolled: {t.enrolledUserIds.length} enrolled (target {t.attendeesCount})</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--text-tertiary))]">
                  <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> {t.date}</span>
                  <div className="flex items-center gap-2.5">
                    {t.status === 'Completed' ? (
                      <>
                        <span className="flex items-center gap-1 text-emerald-400 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Certified</span>
                        <button
                          type="button"
                          disabled={enrollingId === t.id}
                          onClick={() => handleToggleStatus(t.id, 'Upcoming')}
                          className="text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Reopen
                        </button>
                      </>
                    ) : (
                      <>
                        {isEnrolled ? (
                          <span className="flex items-center gap-1 text-emerald-400 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Enrolled</span>
                        ) : (
                          <button
                            type="button"
                            disabled={enrollingId === t.id}
                            onClick={() => handleEnroll(t.id)}
                            className="text-xs font-bold text-[hsl(var(--accent))] hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {enrollingId === t.id ? '...' : 'Enroll'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={enrollingId === t.id}
                          onClick={() => handleToggleStatus(t.id, 'Completed')}
                          className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Mark Done
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Schedule Training Workshop</h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Workshop Title *</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Date *</label>
                  <input required type="date" value={sessionDate} onChange={(e) => setSessionDate(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Expected Attendees</label>
                  <input type="number" min={1} value={expectedAttendees} onChange={(e) => setExpectedAttendees(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Host / Provider *</label>
                <input required value={host} onChange={(e) => setHost(e.target.value)} placeholder="e.g. Academic Affairs" className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Location *</label>
                <input required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Auditorium" className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Scheduling...' : 'Schedule Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
