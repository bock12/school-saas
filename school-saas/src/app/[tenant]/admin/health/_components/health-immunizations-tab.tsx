'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { ExternalLink, Plus, Syringe } from 'lucide-react';
import {
  createStudentImmunization,
  updateStudentImmunizationStatus,
  type HealthStudentOption,
  type StudentImmunizationRecord,
} from '@/lib/actions/health';
import {
  sanitizeSafeHttpUrl,
  type HealthImmunizationStatus,
} from '@/lib/health/validation';
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  HealthModal,
  HealthStatusBadge,
  INPUT_CLS,
  LABEL_CLS,
} from './health-shared';

interface Props {
  tenantSlug: string;
  students: HealthStudentOption[];
  immunizations: StudentImmunizationRecord[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_IMM_FORM = {
  student_id: '',
  vaccine_name: '',
  dose_label: '',
  administered_on: new Date().toISOString().slice(0, 10),
  next_due_on: '',
  lot_number: '',
  provider_name: '',
  status: 'completed' as HealthImmunizationStatus,
  certificate_url: '',
  notes: '',
};

export function HealthImmunizationsTab({
  tenantSlug,
  students,
  immunizations,
  canManage,
  onRefresh,
  onFeedback,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | HealthImmunizationStatus>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_IMM_FORM);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return immunizations;
    return immunizations.filter((i) => i.status === statusFilter);
  }, [immunizations, statusFilter]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createStudentImmunization(tenantSlug, {
      ...form,
      dose_label: form.dose_label || null,
      administered_on: form.administered_on || null,
      next_due_on: form.next_due_on || null,
      lot_number: form.lot_number || null,
      provider_name: form.provider_name || null,
      certificate_url: form.certificate_url || null,
      notes: form.notes || null,
    });
    setSaving(false);
    if (res.success) {
      setAddOpen(false);
      setForm({
        ...DEFAULT_IMM_FORM,
        administered_on: new Date().toISOString().slice(0, 10),
      });
      onFeedback('success', 'Immunization record saved.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not save immunization record.');
    }
  };

  const handleMarkCompleted = async (rec: StudentImmunizationRecord) => {
    const res = await updateStudentImmunizationStatus(tenantSlug, rec.id, 'completed');
    if (res.success) {
      onFeedback('success', `${rec.vaccine_name} marked completed.`);
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update immunization.');
    }
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Immunization Records
          </h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | HealthImmunizationStatus)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="due">Due</option>
            <option value="overdue">Overdue</option>
            <option value="exempt">Exempt</option>
            <option value="declined">Declined</option>
          </select>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            disabled={students.length === 0}
            className={BTN_PRIMARY_CLS}
          >
            <Plus className="w-3.5 h-3.5" /> Record Immunization
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <Syringe className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No immunization records found
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Track vaccination compliance, due/overdue boosters, exemptions, and certificate links.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Student', 'Vaccine / Dose', 'Given On', 'Next Due', 'Provider / Lot', 'Status', 'Actions'].map((h) => (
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
              {filtered.map((rec) => {
                const safeUrl = sanitizeSafeHttpUrl(rec.certificate_url);
                return (
                  <tr
                    key={rec.id}
                    className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                  >
                    <td className="px-3 py-3 text-xs font-semibold text-[hsl(var(--text-primary))]">
                      {rec.student_name}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-medium text-[hsl(var(--text-primary))]">
                        {rec.vaccine_name}
                      </div>
                      {rec.dose_label && (
                        <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          {rec.dose_label}
                        </div>
                      )}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 mt-0.5 text-[11px] text-[hsl(var(--accent))] hover:underline"
                        >
                          Certificate <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      {rec.administered_on || '—'}
                    </td>
                    <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      {rec.next_due_on || '—'}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-[hsl(var(--text-tertiary))]">
                      {[rec.provider_name, rec.lot_number ? `Lot ${rec.lot_number}` : null]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-3">
                      <HealthStatusBadge value={rec.status} />
                    </td>
                    <td className="px-3 py-3">
                      {canManage && (rec.status === 'due' || rec.status === 'overdue') ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkCompleted(rec)}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Mark Completed
                        </button>
                      ) : (
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {addOpen && (
        <HealthModal
          title="Record Immunization"
          subtitle="Track vaccination status, booster dates, and optional certificate URLs."
          onClose={() => setAddOpen(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={(e) => void handleAdd(e)} className="space-y-4">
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
                <label className={LABEL_CLS}>Vaccine Name *</label>
                <input
                  required
                  value={form.vaccine_name}
                  onChange={(e) => setForm({ ...form, vaccine_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., MMR, Tetanus, Hepatitis B"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Dose Label</label>
                <input
                  value={form.dose_label}
                  onChange={(e) => setForm({ ...form, dose_label: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Dose 1, Booster…"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Status</label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value as HealthImmunizationStatus })
                  }
                  className={INPUT_CLS}
                >
                  <option value="completed">Completed</option>
                  <option value="due">Due</option>
                  <option value="overdue">Overdue</option>
                  <option value="exempt">Exempt</option>
                  <option value="declined">Declined</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Administered On</label>
                <input
                  type="date"
                  value={form.administered_on}
                  onChange={(e) => setForm({ ...form, administered_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Next Due Date</label>
                <input
                  type="date"
                  value={form.next_due_on}
                  onChange={(e) => setForm({ ...form, next_due_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Lot Number</label>
                <input
                  value={form.lot_number}
                  onChange={(e) => setForm({ ...form, lot_number: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Provider / Clinic</label>
              <input
                value={form.provider_name}
                onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Certificate URL (optional)</label>
              <input
                type="url"
                value={form.certificate_url}
                onChange={(e) => setForm({ ...form, certificate_url: e.target.value })}
                className={INPUT_CLS}
                placeholder="https://..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setAddOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Record'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}
    </div>
  );
}
