'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Download,
  HeartPulse,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  createStudentAllergy,
  toggleStudentAllergyActive,
  upsertStudentHealthProfile,
  type HealthStudentOption,
  type StudentAllergyRecord,
  type StudentHealthProfileRecord,
} from '@/lib/actions/health';
import {
  csvEscapeCell,
  formatEnumLabel,
  type HealthAllergyCategory,
  type HealthAllergySeverity,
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
  profiles: StudentHealthProfileRecord[];
  allergies: StudentAllergyRecord[];
  studentsWithoutProfileCount: number;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_PROFILE_FORM = {
  student_id: '',
  blood_group: '',
  genotype: '',
  chronic_conditions: '',
  allergies_summary: '',
  dietary_restrictions: '',
  activity_restrictions: '',
  emergency_action_plan: '',
  physician_name: '',
  physician_phone: '',
  insurance_provider: '',
  insurance_policy_number: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  emergency_contact_relationship: '',
  emergency_consent_given: false,
  emergency_consent_date: '',
  has_medical_alert: false,
  medical_alert_summary: '',
  clinical_notes: '',
};

const DEFAULT_ALLERGY_FORM = {
  student_id: '',
  allergen: '',
  category: 'food' as HealthAllergyCategory,
  severity: 'moderate' as HealthAllergySeverity,
  reaction: '',
  treatment_protocol: '',
};

export function HealthProfilesTab({
  tenantSlug,
  students,
  profiles,
  allergies,
  studentsWithoutProfileCount,
  canManage,
  onRefresh,
  onFeedback,
}: Props) {
  const [search, setSearch] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | 'alerts' | 'no_consent'>('all');
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingStudentName, setEditingStudentName] = useState<string | null>(null);
  const [allergyOpen, setAllergyOpen] = useState(false);
  const [summaryTarget, setSummaryTarget] = useState<StudentHealthProfileRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_PROFILE_FORM);
  const [allergyForm, setAllergyForm] = useState(DEFAULT_ALLERGY_FORM);

  const allergiesByStudent = useMemo(() => {
    const map = new Map<string, StudentAllergyRecord[]>();
    for (const a of allergies) {
      const list = map.get(a.student_id) ?? [];
      list.push(a);
      map.set(a.student_id, list);
    }
    return map;
  }, [allergies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (alertFilter === 'alerts' && !p.has_medical_alert && p.severe_allergy_count === 0) {
        return false;
      }
      if (alertFilter === 'no_consent' && p.emergency_consent_given) return false;
      if (!q) return true;
      return (
        p.student_name.toLowerCase().includes(q) ||
        (p.admission_number ?? '').toLowerCase().includes(q) ||
        (p.blood_group ?? '').toLowerCase().includes(q) ||
        (p.allergies_summary ?? '').toLowerCase().includes(q) ||
        p.chronic_conditions.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [profiles, search, alertFilter]);

  const openNewProfile = () => {
    setEditingStudentName(null);
    setForm(DEFAULT_PROFILE_FORM);
    setProfileOpen(true);
  };

  const openEditProfile = (p: StudentHealthProfileRecord) => {
    setEditingStudentName(p.student_name);
    setForm({
      student_id: p.student_id,
      blood_group: p.blood_group ?? '',
      genotype: p.genotype ?? '',
      chronic_conditions: p.chronic_conditions.join(', '),
      allergies_summary: p.allergies_summary ?? '',
      dietary_restrictions: p.dietary_restrictions ?? '',
      activity_restrictions: p.activity_restrictions ?? '',
      emergency_action_plan: p.emergency_action_plan ?? '',
      physician_name: p.physician_name ?? '',
      physician_phone: p.physician_phone ?? '',
      insurance_provider: p.insurance_provider ?? '',
      insurance_policy_number: p.insurance_policy_number ?? '',
      emergency_contact_name: p.emergency_contact_name ?? '',
      emergency_contact_phone: p.emergency_contact_phone ?? '',
      emergency_contact_relationship: p.emergency_contact_relationship ?? '',
      emergency_consent_given: p.emergency_consent_given,
      emergency_consent_date: p.emergency_consent_date ?? '',
      has_medical_alert: p.has_medical_alert,
      medical_alert_summary: p.medical_alert_summary ?? '',
      clinical_notes: p.clinical_notes ?? '',
    });
    setProfileOpen(true);
  };

  const handleSelectStudentForProfile = (studentId: string) => {
    const stu = students.find((s) => s.id === studentId);
    const existing = profiles.find((p) => p.student_id === studentId);
    if (existing) {
      openEditProfile(existing);
      return;
    }
    setForm((prev) => ({
      ...prev,
      student_id: studentId,
      blood_group: stu?.blood_group ?? prev.blood_group,
      emergency_contact_name: stu?.guardian_name ?? prev.emergency_contact_name,
      emergency_contact_phone: stu?.guardian_phone ?? prev.emergency_contact_phone,
      emergency_contact_relationship:
        stu?.guardian_relationship ?? prev.emergency_contact_relationship,
    }));
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await upsertStudentHealthProfile(tenantSlug, {
      ...form,
      blood_group: form.blood_group || null,
      genotype: form.genotype || null,
      chronic_conditions: form.chronic_conditions,
      allergies_summary: form.allergies_summary || null,
      dietary_restrictions: form.dietary_restrictions || null,
      activity_restrictions: form.activity_restrictions || null,
      emergency_action_plan: form.emergency_action_plan || null,
      physician_name: form.physician_name || null,
      physician_phone: form.physician_phone || null,
      insurance_provider: form.insurance_provider || null,
      insurance_policy_number: form.insurance_policy_number || null,
      emergency_contact_name: form.emergency_contact_name || null,
      emergency_contact_phone: form.emergency_contact_phone || null,
      emergency_contact_relationship: form.emergency_contact_relationship || null,
      emergency_consent_date: form.emergency_consent_date || null,
      medical_alert_summary: form.medical_alert_summary || null,
      clinical_notes: form.clinical_notes || null,
    });
    setSaving(false);
    if (res.success) {
      setProfileOpen(false);
      onFeedback('success', 'Student health profile saved.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not save health profile.');
    }
  };

  const handleAddAllergy = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createStudentAllergy(tenantSlug, {
      student_id: allergyForm.student_id,
      allergen: allergyForm.allergen,
      category: allergyForm.category,
      severity: allergyForm.severity,
      reaction: allergyForm.reaction || null,
      treatment_protocol: allergyForm.treatment_protocol || null,
    });
    setSaving(false);
    if (res.success) {
      setAllergyOpen(false);
      setAllergyForm(DEFAULT_ALLERGY_FORM);
      onFeedback('success', 'Student allergy recorded.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not record allergy.');
    }
  };

  const handleToggleAllergy = async (allergy: StudentAllergyRecord) => {
    const res = await toggleStudentAllergyActive(tenantSlug, allergy.id, !allergy.is_active);
    if (res.success) {
      onFeedback(
        'success',
        `${allergy.allergen} marked ${allergy.is_active ? 'inactive' : 'active'}.`,
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update allergy status.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Student Name',
      'Admission No',
      'Blood Group',
      'Genotype',
      'Medical Alert',
      'Chronic Conditions',
      'Allergies Summary',
      'Emergency Contact',
      'Emergency Phone',
      'Emergency Consent',
    ];
    const rows = filtered.map((p) => [
      csvEscapeCell(p.student_name),
      csvEscapeCell(p.admission_number || ''),
      csvEscapeCell(p.blood_group || ''),
      csvEscapeCell(p.genotype || ''),
      csvEscapeCell(p.has_medical_alert ? 'Yes' : 'No'),
      csvEscapeCell(p.chronic_conditions.join('; ')),
      csvEscapeCell(p.allergies_summary || ''),
      csvEscapeCell(p.emergency_contact_name || ''),
      csvEscapeCell(p.emergency_contact_phone || ''),
      csvEscapeCell(p.emergency_consent_given ? 'Yes' : 'No'),
    ]);
    const csv = [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerCsvDownload(`health-profiles-${tenantSlug}.csv`, csv);
  };

  return (
    <div className="space-y-4">
      {studentsWithoutProfileCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{studentsWithoutProfileCount}</strong> student
              {studentsWithoutProfileCount === 1 ? '' : 's'} do not yet have a dedicated health profile.
            </span>
          </div>
          {canManage && (
            <button type="button" onClick={openNewProfile} className={BTN_SECONDARY_CLS}>
              <Plus className="w-3.5 h-3.5" /> Add Health Profile
            </button>
          )}
        </div>
      )}

      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
          <div className="flex items-center gap-2.5 flex-wrap flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, blood group, condition…"
                className={`${INPUT_CLS} pl-9 py-1.5 text-xs`}
              />
            </div>
            <select
              value={alertFilter}
              onChange={(e) => setAlertFilter(e.target.value as 'all' | 'alerts' | 'no_consent')}
              className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
            >
              <option value="all">All Profiles</option>
              <option value="alerts">Active Medical Alerts</option>
              <option value="no_consent">Missing Emergency Consent</option>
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
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAllergyForm(DEFAULT_ALLERGY_FORM);
                    setAllergyOpen(true);
                  }}
                  disabled={students.length === 0}
                  className={BTN_SECONDARY_CLS}
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> Add Allergy
                </button>
                <button
                  type="button"
                  onClick={openNewProfile}
                  disabled={students.length === 0}
                  className={BTN_PRIMARY_CLS}
                >
                  <Plus className="w-3.5 h-3.5" /> New Profile
                </button>
              </>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <HeartPulse className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No student health profiles found
            </p>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Create confidential profiles with blood group, chronic conditions, allergies, emergency plans, and consent records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  {['Student', 'Blood / Genotype', 'Conditions & Allergies', 'Emergency Contact', 'Consent', 'Actions'].map((h) => (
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
                {filtered.map((p) => {
                  const stuAllergies = (allergiesByStudent.get(p.student_id) ?? []).filter(
                    (a) => a.is_active,
                  );
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                    >
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                            {p.student_name}
                          </span>
                          {(p.has_medical_alert || p.severe_allergy_count > 0) && (
                            <span
                              title={p.medical_alert_summary || 'Active severe medical alert'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/25 text-[10px] font-bold"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" /> Alert
                            </span>
                          )}
                        </div>
                        {p.admission_number && (
                          <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            {p.admission_number}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-sky-500/15 text-sky-400 border border-sky-500/25">
                            {p.blood_group || '—'}
                          </span>
                          {p.genotype && (
                            <span className="text-[11px] font-mono text-[hsl(var(--text-secondary))]">
                              {p.genotype}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 max-w-[260px]">
                        <div className="flex flex-wrap gap-1">
                          {p.chronic_conditions.map((c) => (
                            <span
                              key={c}
                              className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/25 text-[10px] font-medium"
                            >
                              {c}
                            </span>
                          ))}
                          {stuAllergies.map((a) => (
                            <span
                              key={a.id}
                              className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 text-[10px] font-medium"
                              title={`Severity: ${formatEnumLabel(a.severity)}`}
                            >
                              {a.allergen} ({a.severity})
                            </span>
                          ))}
                          {p.chronic_conditions.length === 0 &&
                            stuAllergies.length === 0 && (
                              <span className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                {p.allergies_summary || 'None documented'}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-xs text-[hsl(var(--text-primary))]">
                          {p.emergency_contact_name || '—'}
                        </div>
                        {p.emergency_contact_phone && (
                          <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            {p.emergency_contact_phone}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            p.emergency_consent_given
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                              : 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
                          }`}
                        >
                          {p.emergency_consent_given ? 'On File' : 'Missing'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openEditProfile(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSummaryTarget(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.25)]"
                          >
                            <Printer className="w-3 h-3" /> Emergency Sheet
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Health Profile Modal */}
      {profileOpen && (
        <HealthModal
          title={editingStudentName ? `Edit Health Profile — ${editingStudentName}` : 'New Student Health Profile'}
          subtitle="Confidential clinical record accessible only to authorized administrators."
          onClose={() => setProfileOpen(false)}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            {!editingStudentName && (
              <div>
                <label className={LABEL_CLS}>Student *</label>
                <select
                  required
                  value={form.student_id}
                  onChange={(e) => handleSelectStudentForProfile(e.target.value)}
                  className={INPUT_CLS}
                >
                  <option value="">Select student…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} {s.admission_number ? `(${s.admission_number})` : ''}
                      {s.has_profile ? ' — Has Profile' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Blood Group</label>
                <select
                  value={form.blood_group}
                  onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Unknown</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Genotype</label>
                <input
                  value={form.genotype}
                  onChange={(e) => setForm({ ...form, genotype: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="AA, AS, SS…"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Emergency Consent Date</label>
                <input
                  type="date"
                  value={form.emergency_consent_date}
                  onChange={(e) => setForm({ ...form, emergency_consent_date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Chronic Conditions (comma-separated)</label>
                <input
                  value={form.chronic_conditions}
                  onChange={(e) => setForm({ ...form, chronic_conditions: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Asthma, Epilepsy, Diabetes Type 1"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Allergies Summary</label>
                <input
                  value={form.allergies_summary}
                  onChange={(e) => setForm({ ...form, allergies_summary: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Peanuts, Penicillin"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Dietary Restrictions</label>
                <input
                  value={form.dietary_restrictions}
                  onChange={(e) => setForm({ ...form, dietary_restrictions: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>PE / Activity Restrictions</label>
                <input
                  value={form.activity_restrictions}
                  onChange={(e) => setForm({ ...form, activity_restrictions: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Emergency Contact Name</label>
                <input
                  value={form.emergency_contact_name}
                  onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Emergency Phone</label>
                <input
                  value={form.emergency_contact_phone}
                  onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Relationship</label>
                <input
                  value={form.emergency_contact_relationship}
                  onChange={(e) =>
                    setForm({ ...form, emergency_contact_relationship: e.target.value })
                  }
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Physician Name</label>
                <input
                  value={form.physician_name}
                  onChange={(e) => setForm({ ...form, physician_name: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Physician Phone</label>
                <input
                  value={form.physician_phone}
                  onChange={(e) => setForm({ ...form, physician_phone: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Insurance Provider</label>
                <input
                  value={form.insurance_provider}
                  onChange={(e) => setForm({ ...form, insurance_provider: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Policy Number</label>
                <input
                  value={form.insurance_policy_number}
                  onChange={(e) => setForm({ ...form, insurance_policy_number: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="space-y-2 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))]">
              <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.emergency_consent_given}
                  onChange={(e) =>
                    setForm({ ...form, emergency_consent_given: e.target.checked })
                  }
                />
                Emergency medical &amp; first-aid consent signed by guardian
              </label>
              <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.has_medical_alert}
                  onChange={(e) => setForm({ ...form, has_medical_alert: e.target.checked })}
                />
                Flag student with active Medical Alert badge
              </label>
              {form.has_medical_alert && (
                <input
                  value={form.medical_alert_summary}
                  onChange={(e) => setForm({ ...form, medical_alert_summary: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Short non-clinical safety note (e.g., Carries EpiPen / Asthma inhaler)"
                />
              )}
            </div>

            <div>
              <label className={LABEL_CLS}>Emergency Action Plan</label>
              <textarea
                rows={2}
                value={form.emergency_action_plan}
                onChange={(e) => setForm({ ...form, emergency_action_plan: e.target.value })}
                className={INPUT_CLS}
                placeholder="Immediate response steps in an emergency…"
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Confidential Clinical Notes</label>
              <textarea
                rows={2}
                value={form.clinical_notes}
                onChange={(e) => setForm({ ...form, clinical_notes: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setProfileOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving || !form.student_id} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}

      {/* Add Allergy Modal */}
      {allergyOpen && (
        <HealthModal
          title="Record Student Allergy"
          subtitle="Severe or anaphylactic allergies automatically enable the student's medical alert flag."
          onClose={() => setAllergyOpen(false)}
        >
          <form onSubmit={(e) => void handleAddAllergy(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Student *</label>
              <select
                required
                value={allergyForm.student_id}
                onChange={(e) => setAllergyForm({ ...allergyForm, student_id: e.target.value })}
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
              <label className={LABEL_CLS}>Allergen *</label>
              <input
                required
                value={allergyForm.allergen}
                onChange={(e) => setAllergyForm({ ...allergyForm, allergen: e.target.value })}
                className={INPUT_CLS}
                placeholder="e.g., Peanuts, Penicillin, Bee Stings"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Category</label>
                <select
                  value={allergyForm.category}
                  onChange={(e) =>
                    setAllergyForm({
                      ...allergyForm,
                      category: e.target.value as HealthAllergyCategory,
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="food">Food</option>
                  <option value="medication">Medication</option>
                  <option value="environmental">Environmental</option>
                  <option value="insect">Insect</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Severity</label>
                <select
                  value={allergyForm.severity}
                  onChange={(e) =>
                    setAllergyForm({
                      ...allergyForm,
                      severity: e.target.value as HealthAllergySeverity,
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                  <option value="anaphylactic">Anaphylactic</option>
                </select>
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Typical Reaction</label>
              <input
                value={allergyForm.reaction}
                onChange={(e) => setAllergyForm({ ...allergyForm, reaction: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Treatment Protocol</label>
              <textarea
                rows={2}
                value={allergyForm.treatment_protocol}
                onChange={(e) =>
                  setAllergyForm({ ...allergyForm, treatment_protocol: e.target.value })
                }
                className={INPUT_CLS}
                placeholder="e.g., Administer EpiPen immediately and call emergency services"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setAllergyOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Record Allergy'}
              </button>
            </div>
          </form>
        </HealthModal>
      )}

      {/* Printable Emergency Sheet (Pure React JSX, no raw HTML injection) */}
      {summaryTarget && (
        <HealthModal
          title="Emergency Health Summary"
          subtitle={summaryTarget.student_name}
          onClose={() => setSummaryTarget(null)}
          maxWidth="max-w-lg"
        >
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-3 text-xs">
              <div className="flex items-start justify-between border-b border-[hsl(var(--border))] pb-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Confidential Emergency Sheet
                  </div>
                  <div className="text-base font-bold text-[hsl(var(--text-primary))]">
                    {summaryTarget.student_name}
                  </div>
                  {summaryTarget.admission_number && (
                    <div className="text-[11px] text-[hsl(var(--text-secondary))]">
                      Adm #: {summaryTarget.admission_number}
                    </div>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded font-mono font-bold bg-sky-500/15 text-sky-400 border border-sky-500/25">
                  {summaryTarget.blood_group || 'N/A'}
                  {summaryTarget.genotype ? ` · ${summaryTarget.genotype}` : ''}
                </span>
              </div>

              {summaryTarget.has_medical_alert && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 font-semibold">
                  ALERT: {summaryTarget.medical_alert_summary || 'Active medical alert on file'}
                </div>
              )}

              <div>
                <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">
                  Allergies
                </div>
                {(allergiesByStudent.get(summaryTarget.student_id) ?? []).length === 0 ? (
                  <p className="text-[hsl(var(--text-secondary))]">
                    {summaryTarget.allergies_summary || 'None documented'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(allergiesByStudent.get(summaryTarget.student_id) ?? []).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 p-2 rounded bg-[hsl(var(--bg-tertiary)/0.5)]"
                      >
                        <div>
                          <span className="font-semibold text-[hsl(var(--text-primary))]">
                            {a.allergen}
                          </span>
                          <span className="ml-2">
                            <HealthStatusBadge value={a.severity} />
                          </span>
                          {!a.is_active && (
                            <span className="ml-2 text-[10px] text-[hsl(var(--text-tertiary))]">
                              (Inactive)
                            </span>
                          )}
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleToggleAllergy(a)}
                            className="text-[10px] text-[hsl(var(--accent))] hover:underline print:hidden"
                          >
                            {a.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[hsl(var(--border)/0.6)]">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Emergency Contact
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))]">
                    {summaryTarget.emergency_contact_name || '—'}
                  </div>
                  <div className="text-[hsl(var(--text-secondary))]">
                    {summaryTarget.emergency_contact_phone || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Primary Physician
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))]">
                    {summaryTarget.physician_name || '—'}
                  </div>
                  <div className="text-[hsl(var(--text-secondary))]">
                    {summaryTarget.physician_phone || '—'}
                  </div>
                </div>
              </div>

              {summaryTarget.emergency_action_plan && (
                <div className="pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Emergency Action Plan
                  </div>
                  <p className="text-[hsl(var(--text-primary))] mt-0.5">
                    {summaryTarget.emergency_action_plan}
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 print:hidden">
              <button type="button" onClick={() => setSummaryTarget(null)} className={BTN_SECONDARY_CLS}>
                Close
              </button>
              <button type="button" onClick={() => window.print()} className={BTN_PRIMARY_CLS}>
                <Printer className="w-3.5 h-3.5" /> Print Summary
              </button>
            </div>
          </div>
        </HealthModal>
      )}
    </div>
  );
}
