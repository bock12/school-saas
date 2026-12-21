'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, ClipboardCheck, Pill, Plus } from 'lucide-react';
import {
  createStudentMedication,
  logMedicationAdministration,
  toggleStudentMedicationActive,
  type HealthStudentOption,
  type MedicationAdminLogRecord,
  type StudentMedicationRecord,
} from '@/lib/actions/health';
import {
  formatEnumLabel,
  isDateExpired,
  isDateExpiringSoon,
  type HealthMedicationRoute,
} from '@/lib/health/validation';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  HealthModal,
  INPUT_CLS,
  LABEL_CLS,
} from './health-shared';

interface Props {
  tenantSlug: string;
  students: HealthStudentOption[];
  medications: StudentMedicationRecord[];
  administrationLogs: MedicationAdminLogRecord[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_MED_FORM = {
  student_id: '',
  medication_name: '',
  dosage: '',
  route: 'oral' as HealthMedicationRoute,
  frequency: '',
  prescriber_name: '',
  storage_location: '',
  expires_on: '',
  quantity_on_hand: '',
  guardian_authorized: true,
  guardian_authorized_at: new Date().toISOString().slice(0, 10),
  is_prn: false,
  notes: '',
};

const DEFAULT_LOG_FORM = {
  dose_given: '',
  administered_by_name: '',
  witness_name: '',
  units_consumed: '1',
  outcome_notes: '',
};

export function HealthMedicationsTab({
  tenantSlug,
  students,
  medications,
  administrationLogs,
  canManage,
  onRefresh,
  onFeedback,
}: Props) {
  const [showInactive, setShowInactive] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [logTarget, setLogTarget] = useState<StudentMedicationRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_MED_FORM);
  const [logForm, setLogForm] = useState(DEFAULT_LOG_FORM);

  const visibleMeds = useMemo(
    () => (showInactive ? medications : medications.filter((m) => m.is_active)),
    [medications, showInactive],
  );

  const handleAddMedication = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createStudentMedication(tenantSlug, {
      ...form,
      frequency: form.frequency || null,
      prescriber_name: form.prescriber_name || null,
      storage_location: form.storage_location || null,
      expires_on: form.expires_on || null,
      quantity_on_hand: form.quantity_on_hand || null,
      guardian_authorized_at: form.guardian_authorized ? form.guardian_authorized_at || null : null,
      notes: form.notes || null,
    });
    setSaving(false);
    if (res.success) {
      setAddOpen(false);
      setForm({
        ...DEFAULT_MED_FORM,
        guardian_authorized_at: new Date().toISOString().slice(0, 10),
      });
      onFeedback('success', 'Student medication added.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not add medication.');
    }
  };

  const handleToggleActive = async (med: StudentMedicationRecord) => {
    const res = await toggleStudentMedicationActive(tenantSlug, med.id, !med.is_active);
    if (res.success) {
      onFeedback(
        'success',
        `${med.medication_name} marked ${med.is_active ? 'inactive' : 'active'}.`,
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update medication status.');
    }
  };

  const handleLogDose = async (e: FormEvent) => {
    e.preventDefault();
    if (!logTarget) return;
    setSaving(true);
    const res = await logMedicationAdministration(tenantSlug, {
      medication_id: logTarget.id,
      dose_given: logForm.dose_given,
      administered_by_name: logForm.administered_by_name || null,
      witness_name: logForm.witness_name || null,
      units_consumed: logForm.units_consumed || null,
      outcome_notes: logForm.outcome_notes || null,
    });
    setSaving(false);
    if (res.success) {
      setLogTarget(null);
      setLogForm(DEFAULT_LOG_FORM);
      onFeedback('success', 'Dose administration logged.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not log medication dose.');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {/* Standing Medications */}
      <div className="xl:col-span-2 glass-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Medications Held at Clinic
            </h3>
            <label className="inline-flex items-center gap-1.5 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              Show inactive
            </label>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              disabled={students.length === 0}
              className={BTN_PRIMARY_CLS}
            >
              <Plus className="w-3.5 h-3.5" /> Add Medication
            </button>
          )}
        </div>

        {visibleMeds.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Pill className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No active medications on file
            </p>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Track inhalers, EpiPens, insulin, and authorized daily medications with expiry monitoring.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleMeds.map((m) => {
              const expired = isDateExpired(m.expires_on);
              const expiringSoon = !expired && isDateExpiringSoon(m.expires_on, 30);
              return (
                <div
                  key={m.id}
                  className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {m.medication_name}
                      </span>
                      <span className="text-xs font-mono text-[hsl(var(--accent))]">
                        {m.dosage}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[10px] capitalize text-[hsl(var(--text-secondary))]">
                        {formatEnumLabel(m.route)}
                      </span>
                      {m.is_prn && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 text-[10px] font-semibold">
                          PRN
                        </span>
                      )}
                      {!m.is_active && (
                        <span className="px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))] text-[10px]">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[hsl(var(--text-secondary))]">
                      {m.student_name}
                      {m.frequency ? ` · ${m.frequency}` : ''}
                      {m.storage_location ? ` · Stored: ${m.storage_location}` : ''}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-[11px] text-[hsl(var(--text-tertiary))]">
                      {m.quantity_on_hand !== null && (
                        <span>On hand: {m.quantity_on_hand}</span>
                      )}
                      {m.expires_on && (
                        <span
                          className={
                            expired
                              ? 'text-rose-400 font-semibold'
                              : expiringSoon
                                ? 'text-amber-400 font-semibold'
                                : ''
                          }
                        >
                          {expired ? 'Expired: ' : expiringSoon ? 'Expiring soon: ' : 'Exp: '}
                          {m.expires_on}
                        </span>
                      )}
                      <span className={m.guardian_authorized ? 'text-emerald-400' : 'text-amber-400'}>
                        {m.guardian_authorized ? 'Guardian authorized' : 'No guardian auth'}
                      </span>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2 shrink-0">
                      {m.is_active && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogForm({
                              ...DEFAULT_LOG_FORM,
                              dose_given: m.dosage,
                            });
                            setLogTarget(m);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Log Dose
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(m)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                      >
                        {m.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Immutable Administration Ledger */}
      <div className="glass-card p-5 space-y-4 h-fit">
        <div className="flex items-center gap-2 pb-3 border-b border-[hsl(var(--border))]">
          <ClipboardCheck className="w-4 h-4 text-[hsl(var(--accent))]" />
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Administration Log
          </h3>
        </div>

        {administrationLogs.length === 0 ? (
          <p className="text-xs text-[hsl(var(--text-secondary))] py-6 text-center">
            No doses administered yet. Logged entries are append-only for safety auditing.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {administrationLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border)/0.6)] text-xs space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[hsl(var(--text-primary))] truncate">
                    {log.medication_name} — {log.dose_given}
                  </span>
                </div>
                <div className="text-[11px] text-[hsl(var(--text-secondary))]">
                  {log.student_name}
                </div>
                <div className="text-[10px] text-[hsl(var(--text-tertiary))]">
                  {new Date(log.administered_at).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  {log.administered_by_name ? ` · By ${log.administered_by_name}` : ''}
                  {log.witness_name ? ` · Witness: ${log.witness_name}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Medication Modal */}
      {addOpen && (
        <HealthModal
          title="Add Student Medication"
          subtitle="Record authorized standing or as-needed (PRN) medications stored at the clinic."
          onClose={() => setAddOpen(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={(e) => void handleAddMedication(e)} className="space-y-4">
            <div>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Medication Name *</label>
                <input
                  required
                  value={form.medication_name}
                  onChange={(e) => setForm({ ...form, medication_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., Salbutamol Inhaler"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Dosage *</label>
                <input
                  required
                  value={form.dosage}
                  onChange={(e) => setForm({ ...form, dosage: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., 2 puffs / 500mg"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Route</label>
                <select
                  value={form.route}
                  onChange={(e) =>
                    setForm({ ...form, route: e.target.value as HealthMedicationRoute })
                  }
                  className={INPUT_CLS}
                >
                  <option value="oral">Oral</option>
                  <option value="inhaled">Inhaled</option>
                  <option value="injection">Injection</option>
                  <option value="topical">Topical</option>
                  <option value="eye_ear_drop">Eye/Ear Drop</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Frequency</label>
                <input
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., Once daily / As needed"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Expiry Date</label>
                <input
                  type="date"
                  value={form.expires_on}
                  onChange={(e) => setForm({ ...form, expires_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Quantity On Hand</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.quantity_on_hand}
                  onChange={(e) => setForm({ ...form, quantity_on_hand: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Prescriber Name</label>
                <input
                  value={form.prescriber_name}
                  onChange={(e) => setForm({ ...form, prescriber_name: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Storage Location</label>
                <input
                  value={form.storage_location}
                  onChange={(e) => setForm({ ...form, storage_location: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Locked Cabinet A"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[hsl(var(--text-primary))]">
                <input
                  type="checkbox"
                  checked={form.guardian_authorized}
                  onChange={(e) => setForm({ ...form, guardian_authorized: e.target.checked })}
                />
                Guardian Authorization On File
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[hsl(var(--text-primary))]">
                <input
                  type="checkbox"
                  checked={form.is_prn}
                  onChange={(e) => setForm({ ...form, is_prn: e.target.checked })}
                />
                As-Needed (PRN)
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setAddOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Medication'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}

      {/* Log Dose Administration Modal */}
      {logTarget && (
        <HealthModal
          title="Log Medication Administration"
          subtitle={`${logTarget.medication_name} · ${logTarget.student_name}`}
          onClose={() => setLogTarget(null)}
        >
          <form onSubmit={(e) => void handleLogDose(e)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Dose Given *</label>
                <input
                  required
                  value={logForm.dose_given}
                  onChange={(e) => setLogForm({ ...logForm, dose_given: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Units Consumed</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={logForm.units_consumed}
                  onChange={(e) => setLogForm({ ...logForm, units_consumed: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Administered By</label>
                <input
                  value={logForm.administered_by_name}
                  onChange={(e) =>
                    setLogForm({ ...logForm, administered_by_name: e.target.value })
                  }
                  className={INPUT_CLS}
                  placeholder="Staff / Nurse name"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Witness Name</label>
                <input
                  value={logForm.witness_name}
                  onChange={(e) => setLogForm({ ...logForm, witness_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Optional second staff"
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Outcome / Observation Notes</label>
              <textarea
                rows={2}
                value={logForm.outcome_notes}
                onChange={(e) => setLogForm({ ...logForm, outcome_notes: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setLogTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Logging…' : 'Confirm Dose Log'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}
    </div>
  );
}
