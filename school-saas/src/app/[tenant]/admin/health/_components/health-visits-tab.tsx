'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Download, Plus, Stethoscope } from 'lucide-react';
import {
  createClinicVisit,
  updateClinicVisitStatus,
  type ClinicVisitRecord,
  type HealthStudentOption,
} from '@/lib/actions/health';
import {
  csvEscapeCell,
  formatEnumLabel,
  type HealthNotificationChannel,
  type HealthTriageLevel,
  type HealthVisitStatus,
} from '@/lib/health/validation';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  HealthModal,
  HealthStatusBadge,
  INPUT_CLS,
  LABEL_CLS,
  triggerCsvDownload,
} from './health-shared';

interface Props {
  tenantSlug: string;
  students: HealthStudentOption[];
  visits: ClinicVisitRecord[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_VISIT_FORM = {
  student_id: '',
  triage_level: 'routine' as HealthTriageLevel,
  chief_complaint: '',
  symptoms: '',
  temperature_c: '',
  pulse_bpm: '',
  blood_pressure: '',
  spo2_percent: '',
  assessment: '',
  treatment_given: '',
  disposition: 'observation' as HealthVisitStatus,
  parent_notified: false,
  parent_notified_channel: 'phone' as HealthNotificationChannel,
  referral_facility: '',
  referral_notes: '',
  follow_up_date: '',
  attending_staff_name: '',
};

export function HealthVisitsTab({
  tenantSlug,
  students,
  visits,
  canManage,
  onRefresh,
  onFeedback,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | HealthVisitStatus>('all');
  const [triageFilter, setTriageFilter] = useState<'all' | HealthTriageLevel>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_VISIT_FORM);
  const [transitionTarget, setTransitionTarget] = useState<{
    visit: ClinicVisitRecord;
    nextStatus: HealthVisitStatus;
  } | null>(null);
  const [transitionForm, setTransitionForm] = useState({
    treatment_given: '',
    parent_notified: false,
    parent_notified_channel: 'phone' as HealthNotificationChannel,
    referral_facility: '',
    referral_notes: '',
  });

  const filtered = useMemo(() => {
    return visits.filter((v) => {
      if (statusFilter !== 'all' && v.disposition !== statusFilter) return false;
      if (triageFilter !== 'all' && v.triage_level !== triageFilter) return false;
      return true;
    });
  }, [visits, statusFilter, triageFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createClinicVisit(tenantSlug, {
      ...form,
      symptoms: form.symptoms || null,
      temperature_c: form.temperature_c || null,
      pulse_bpm: form.pulse_bpm || null,
      blood_pressure: form.blood_pressure || null,
      spo2_percent: form.spo2_percent || null,
      assessment: form.assessment || null,
      treatment_given: form.treatment_given || null,
      parent_notified_channel: form.parent_notified ? form.parent_notified_channel : null,
      referral_facility: form.referral_facility || null,
      referral_notes: form.referral_notes || null,
      follow_up_date: form.follow_up_date || null,
      attending_staff_name: form.attending_staff_name || null,
    });
    setSaving(false);
    if (res.success) {
      setCreateOpen(false);
      setForm(DEFAULT_VISIT_FORM);
      onFeedback(
        'success',
        res.visitNumber ? `Clinic visit logged (${res.visitNumber}).` : 'Clinic visit logged.',
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not log clinic visit.');
    }
  };

  const openTransition = (visit: ClinicVisitRecord, nextStatus: HealthVisitStatus) => {
    setTransitionForm({
      treatment_given: visit.treatment_given ?? '',
      parent_notified: visit.parent_notified,
      parent_notified_channel: visit.parent_notified_channel ?? 'phone',
      referral_facility: visit.referral_facility ?? '',
      referral_notes: visit.referral_notes ?? '',
    });
    setTransitionTarget({ visit, nextStatus });
  };

  const handleConfirmTransition = async (e: FormEvent) => {
    e.preventDefault();
    if (!transitionTarget) return;
    setSaving(true);
    const res = await updateClinicVisitStatus(tenantSlug, transitionTarget.visit.id, {
      disposition: transitionTarget.nextStatus,
      treatment_given: transitionForm.treatment_given || null,
      parent_notified: transitionForm.parent_notified,
      parent_notified_channel: transitionForm.parent_notified
        ? transitionForm.parent_notified_channel
        : null,
      referral_facility: transitionForm.referral_facility || null,
      referral_notes: transitionForm.referral_notes || null,
    });
    setSaving(false);
    if (res.success) {
      setTransitionTarget(null);
      onFeedback(
        'success',
        `Visit updated to ${formatEnumLabel(transitionTarget.nextStatus)}.`,
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update visit.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Visit #',
      'Date',
      'Student',
      'Triage',
      'Complaint',
      'Temp (C)',
      'Pulse',
      'BP',
      'Treatment',
      'Disposition',
      'Parent Notified',
    ];
    const rows = filtered.map((v) => [
      csvEscapeCell(v.visit_number),
      csvEscapeCell(v.visit_at),
      csvEscapeCell(v.student_name),
      csvEscapeCell(v.triage_level),
      csvEscapeCell(v.chief_complaint),
      csvEscapeCell(v.temperature_c ?? ''),
      csvEscapeCell(v.pulse_bpm ?? ''),
      csvEscapeCell(v.blood_pressure || ''),
      csvEscapeCell(v.treatment_given || ''),
      csvEscapeCell(formatEnumLabel(v.disposition)),
      csvEscapeCell(v.parent_notified ? 'Yes' : 'No'),
    ]);
    const csv = [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerCsvDownload(`clinic-visits-${tenantSlug}.csv`, csv);
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Clinic &amp; Sickbay Visits
          </h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | HealthVisitStatus)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Dispositions</option>
            <option value="observation">Observation</option>
            <option value="treated">Treated</option>
            <option value="sent_home">Sent Home</option>
            <option value="referred">Referred</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={triageFilter}
            onChange={(e) => setTriageFilter(e.target.value as 'all' | HealthTriageLevel)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Triage</option>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
            <option value="emergency">Emergency</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className={BTN_SECONDARY_CLS}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              disabled={students.length === 0}
              className={BTN_PRIMARY_CLS}
            >
              <Plus className="w-3.5 h-3.5" /> Record Visit
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <Stethoscope className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No clinic visits recorded
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Log sickbay visits, vitals, treatments, parent notifications, and hospital referrals.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px]">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Visit #', 'Student', 'Complaint / Treatment', 'Vitals', 'Triage', 'Status', 'Actions'].map((h) => (
                  <th
                    key={h}
                    className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => {
                const isClosed = v.disposition === 'closed';
                return (
                  <tr
                    key={v.id}
                    className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                  >
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="text-xs font-mono font-semibold text-[hsl(var(--text-primary))]">
                        {v.visit_number}
                      </div>
                      <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        {new Date(v.visit_at).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                        {v.student_name}
                      </div>
                      {v.parent_notified && (
                        <div className="inline-flex items-center gap-1 text-[10px] text-emerald-400 mt-0.5">
                          <Bell className="w-2.5 h-2.5" /> Guardian notified
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 max-w-[260px]">
                      <div className="text-xs font-medium text-[hsl(var(--text-primary))] truncate">
                        {v.chief_complaint}
                      </div>
                      {v.treatment_given && (
                        <div className="text-[11px] text-[hsl(var(--text-secondary))] truncate">
                          {v.treatment_given}
                        </div>
                      )}
                      {v.referral_facility && (
                        <div className="text-[10px] text-rose-400 truncate">
                          Referred: {v.referral_facility}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      {[
                        v.temperature_c !== null ? `${v.temperature_c}°C` : null,
                        v.pulse_bpm !== null ? `${v.pulse_bpm} bpm` : null,
                        v.blood_pressure || null,
                        v.spo2_percent !== null ? `${v.spo2_percent}%` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-3">
                      <HealthStatusBadge value={v.triage_level} />
                    </td>
                    <td className="px-3 py-3">
                      <HealthStatusBadge value={v.disposition} />
                    </td>
                    <td className="px-3 py-3">
                      {isClosed ? (
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Closed</span>
                      ) : !canManage ? (
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))]">View only</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {v.disposition === 'observation' && (
                            <button
                              type="button"
                              onClick={() => openTransition(v, 'treated')}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                            >
                              Treated
                            </button>
                          )}
                          {(v.disposition === 'observation' || v.disposition === 'treated') && (
                            <>
                              <button
                                type="button"
                                onClick={() => openTransition(v, 'sent_home')}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25"
                              >
                                Send Home
                              </button>
                              <button
                                type="button"
                                onClick={() => openTransition(v, 'referred')}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                              >
                                Refer
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openTransition(v, 'closed')}
                            className="px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                          >
                            Close
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Record Visit Modal */}
      {createOpen && (
        <HealthModal
          title="Record Clinic Visit"
          subtitle="A unique visit number is generated automatically."
          onClose={() => setCreateOpen(false)}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Student *</label>
                <select
                  required
                  value={form.student_id}
                  onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select student…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} {s.admission_number ? `(${s.admission_number})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Triage Level</label>
                <select
                  value={form.triage_level}
                  onChange={(e) =>
                    setForm({ ...form, triage_level: e.target.value as HealthTriageLevel })
                  }
                  className={INPUT_CLS}
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="emergency">Emergency</option>
                </select>
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Chief Complaint *</label>
              <input
                required
                value={form.chief_complaint}
                onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })}
                className={INPUT_CLS}
                placeholder="e.g., Headache and fever, Sprained ankle during PE"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={LABEL_CLS}>Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  min={30}
                  max={45}
                  value={form.temperature_c}
                  onChange={(e) => setForm({ ...form, temperature_c: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="37.0"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Pulse (bpm)</label>
                <input
                  type="number"
                  min={20}
                  max={250}
                  value={form.pulse_bpm}
                  onChange={(e) => setForm({ ...form, pulse_bpm: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="80"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Blood Pressure</label>
                <input
                  value={form.blood_pressure}
                  onChange={(e) => setForm({ ...form, blood_pressure: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="120/80"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>SpO2 (%)</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={form.spo2_percent}
                  onChange={(e) => setForm({ ...form, spo2_percent: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="98"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Disposition</label>
                <select
                  value={form.disposition}
                  onChange={(e) =>
                    setForm({ ...form, disposition: e.target.value as HealthVisitStatus })
                  }
                  className={INPUT_CLS}
                >
                  <option value="observation">Under Observation</option>
                  <option value="treated">Treated &amp; Returned</option>
                  <option value="sent_home">Sent Home</option>
                  <option value="referred">Referred to Hospital</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Attending Staff / Nurse</label>
                <input
                  value={form.attending_staff_name}
                  onChange={(e) => setForm({ ...form, attending_staff_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., School Nurse"
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Treatment Given / Action Taken</label>
              <textarea
                rows={2}
                value={form.treatment_given}
                onChange={(e) => setForm({ ...form, treatment_given: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            {form.disposition === 'referred' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Referral Facility</label>
                  <input
                    value={form.referral_facility}
                    onChange={(e) => setForm({ ...form, referral_facility: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Referral Notes</label>
                  <input
                    value={form.referral_notes}
                    onChange={(e) => setForm({ ...form, referral_notes: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))]">
              <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.parent_notified}
                  onChange={(e) => setForm({ ...form, parent_notified: e.target.checked })}
                />
                Guardian Notified
              </label>
              {form.parent_notified && (
                <select
                  value={form.parent_notified_channel}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      parent_notified_channel: e.target.value as HealthNotificationChannel,
                    })
                  }
                  className="px-3 py-1 rounded-lg text-xs bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                >
                  <option value="phone">Phone Call</option>
                  <option value="sms">SMS</option>
                  <option value="email">Email</option>
                  <option value="in_person">In Person</option>
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setCreateOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Record Visit'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}

      {/* Update Disposition Modal */}
      {transitionTarget && (
        <HealthModal
          title={`Update Visit to ${formatEnumLabel(transitionTarget.nextStatus)}`}
          subtitle={`${transitionTarget.visit.visit_number} · ${transitionTarget.visit.student_name}`}
          onClose={() => setTransitionTarget(null)}
        >
          <form onSubmit={(e) => void handleConfirmTransition(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Treatment / Outcome Notes</label>
              <textarea
                rows={2}
                value={transitionForm.treatment_given}
                onChange={(e) =>
                  setTransitionForm({ ...transitionForm, treatment_given: e.target.value })
                }
                className={INPUT_CLS}
              />
            </div>

            {transitionTarget.nextStatus === 'referred' && (
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className={LABEL_CLS}>Referral Facility</label>
                  <input
                    value={transitionForm.referral_facility}
                    onChange={(e) =>
                      setTransitionForm({ ...transitionForm, referral_facility: e.target.value })
                    }
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Referral Notes</label>
                  <textarea
                    rows={2}
                    value={transitionForm.referral_notes}
                    onChange={(e) =>
                      setTransitionForm({ ...transitionForm, referral_notes: e.target.value })
                    }
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))]">
              <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={transitionForm.parent_notified}
                  onChange={(e) =>
                    setTransitionForm({ ...transitionForm, parent_notified: e.target.checked })
                  }
                />
                Guardian Notified
              </label>
              {transitionForm.parent_notified && (
                <select
                  value={transitionForm.parent_notified_channel}
                  onChange={(e) =>
                    setTransitionForm({
                      ...transitionForm,
                      parent_notified_channel: e.target.value as HealthNotificationChannel,
                    })
                  }
                  className="px-3 py-1 rounded-lg text-xs bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                >
                  <option value="phone">Phone Call</option>
                  <option value="sms">SMS</option>
                  <option value="email">Email</option>
                  <option value="in_person">In Person</option>
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setTransitionTarget(null)}
                className={BTN_SECONDARY_CLS}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Updating…' : 'Confirm Update'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}
    </div>
  );
}
