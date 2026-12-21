'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  Briefcase,
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  createAlumniProfile,
  syncGraduatedStudentsToAlumni,
  updateAlumniProfile,
  type AlumniProfileRecord,
} from '@/lib/actions/alumni';
import {
  csvEscapeCell,
  formatCurrencyAmount,
  sanitizeSafeHttpUrl,
} from '@/lib/alumni/validation';
import {
  AlumniModal,
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  INPUT_CLS,
  LABEL_CLS,
  triggerCsvDownload,
} from './alumni-shared';

interface Props {
  tenantSlug: string;
  profiles: AlumniProfileRecord[];
  unlinkedGraduatesCount: number;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

interface ProfileFormState {
  full_name: string;
  graduation_year: string;
  programme_name: string;
  email: string;
  phone: string;
  current_city: string;
  current_country: string;
  current_organization: string;
  current_job_title: string;
  linkedin_url: string;
  bio: string;
  is_verified: boolean;
  consent_directory_visible: boolean;
}

const EMPTY_FORM: ProfileFormState = {
  full_name: '',
  graduation_year: '',
  programme_name: '',
  email: '',
  phone: '',
  current_city: '',
  current_country: '',
  current_organization: '',
  current_job_title: '',
  linkedin_url: '',
  bio: '',
  is_verified: false,
  consent_directory_visible: true,
};

export function AlumniDirectoryTab({
  tenantSlug,
  profiles,
  unlinkedGraduatesCount,
  onRefresh,
  onFeedback,
}: Props) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AlumniProfileRecord | null>(null);
  const [form, setForm] = useState<ProfileFormState>(EMPTY_FORM);

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const p of profiles) {
      if (p.graduation_year) set.add(p.graduation_year);
    }
    return [...set].sort((a, b) => b - a);
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'archived' && p.is_active) return false;
      if (yearFilter !== 'all' && String(p.graduation_year ?? '') !== yearFilter) return false;
      if (!q) return true;
      return (
        p.full_name.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q) ||
        (p.current_organization ?? '').toLowerCase().includes(q) ||
        (p.current_job_title ?? '').toLowerCase().includes(q) ||
        (p.programme_name ?? '').toLowerCase().includes(q) ||
        (p.admission_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [profiles, search, yearFilter, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p: AlumniProfileRecord) => {
    setEditing(p);
    setForm({
      full_name: p.full_name,
      graduation_year: p.graduation_year ? String(p.graduation_year) : '',
      programme_name: p.programme_name ?? '',
      email: p.email ?? '',
      phone: p.phone ?? '',
      current_city: p.current_city ?? '',
      current_country: p.current_country ?? '',
      current_organization: p.current_organization ?? '',
      current_job_title: p.current_job_title ?? '',
      linkedin_url: p.linkedin_url ?? '',
      bio: p.bio ?? '',
      is_verified: p.is_verified,
      consent_directory_visible: p.consent_directory_visible,
    });
    setModalOpen(true);
  };

  const handleSyncGraduates = async () => {
    setSyncing(true);
    const res = await syncGraduatedStudentsToAlumni(tenantSlug);
    setSyncing(false);
    if (res.success) {
      onFeedback(
        'success',
        res.created > 0
          ? `Imported ${res.created} graduated student${res.created === 1 ? '' : 's'} into the Alumni Directory.`
          : 'All graduated students are already linked to alumni profiles.',
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not sync graduated students.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const parsedYear = form.graduation_year.trim() ? Number(form.graduation_year.trim()) : null;
    const payload = {
      full_name: form.full_name,
      graduation_year: parsedYear,
      programme_name: form.programme_name || null,
      email: form.email || null,
      phone: form.phone || null,
      current_city: form.current_city || null,
      current_country: form.current_country || null,
      current_organization: form.current_organization || null,
      current_job_title: form.current_job_title || null,
      linkedin_url: form.linkedin_url || null,
      bio: form.bio || null,
      is_verified: form.is_verified,
      consent_directory_visible: form.consent_directory_visible,
    };

    const res = editing
      ? await updateAlumniProfile(tenantSlug, editing.id, payload)
      : await createAlumniProfile(tenantSlug, payload);

    setSaving(false);
    if (res.success) {
      setModalOpen(false);
      onFeedback('success', editing ? 'Alumni profile updated.' : 'Alumni profile added.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Failed to save alumni profile.');
    }
  };

  const handleToggleActive = async (profile: AlumniProfileRecord) => {
    const res = await updateAlumniProfile(tenantSlug, profile.id, {
      is_active: !profile.is_active,
    });
    if (res.success) {
      onFeedback(
        'success',
        profile.is_active ? 'Alumni profile archived.' : 'Alumni profile restored.',
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update profile status.');
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Full Name',
      'Graduation Year',
      'Programme',
      'Email',
      'Phone',
      'Organization',
      'Role',
      'City',
      'Country',
      'Verified',
      'Status',
      'Total Donated',
    ].join(',');
    const rows = filtered.map((p) =>
      [
        p.full_name,
        p.graduation_year ?? '',
        p.programme_name ?? '',
        p.email ?? '',
        p.phone ?? '',
        p.current_organization ?? '',
        p.current_job_title ?? '',
        p.current_city ?? '',
        p.current_country ?? '',
        p.is_verified ? 'Yes' : 'No',
        p.is_active ? 'Active' : 'Archived',
        p.total_donated ?? 0,
      ]
        .map(csvEscapeCell)
        .join(','),
    );
    triggerCsvDownload(`alumni-directory-${tenantSlug}.csv`, [header, ...rows].join('\n'));
  };

  return (
    <div className="space-y-4">
      {unlinkedGraduatesCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25">
          <div className="flex items-center gap-2.5 text-xs text-indigo-200">
            <UserCheck className="w-4 h-4 shrink-0 text-indigo-400" />
            <span>
              <strong>{unlinkedGraduatesCount}</strong> finalized graduated student
              {unlinkedGraduatesCount === 1 ? '' : 's'} can be imported into the Alumni Directory.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSyncGraduates()}
            disabled={syncing}
            className={BTN_PRIMARY_CLS}
          >
            {syncing ? 'Importing…' : 'Sync Graduated Students'}
          </button>
        </div>
      )}

      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, employer, programme…"
                className={`${INPUT_CLS} pl-9`}
              />
            </div>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-3 py-2 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
            >
              <option value="all">All Classes</option>
              {years.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Class of {yr}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
              className="px-3 py-2 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All Statuses</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleExportCsv} className={BTN_SECONDARY_CLS} disabled={filtered.length === 0}>
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button type="button" onClick={openCreate} className={BTN_PRIMARY_CLS}>
              <Plus className="w-3.5 h-3.5" /> Add Alumnus
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Users className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No alumni profiles found
            </p>
            <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Add an alumnus manually or sync finalized graduates from the Graduation module.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((al) => {
              const safeLinkedin = sanitizeSafeHttpUrl(al.linkedin_url);
              const location = [al.current_city, al.current_country].filter(Boolean).join(', ');
              return (
                <div
                  key={al.id}
                  className={`p-4 rounded-xl border transition-colors ${
                    al.is_active
                      ? 'bg-[hsl(var(--bg-tertiary)/0.55)] border-[hsl(var(--border))]'
                      : 'bg-[hsl(var(--bg-tertiary)/0.25)] border-[hsl(var(--border)/0.5)] opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                          {al.full_name}
                        </h4>
                        {al.graduation_year && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))]">
                            Class of {al.graduation_year}
                          </span>
                        )}
                        {al.is_verified && (
                          <span
                            title="Verified graduate"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Verified
                          </span>
                        )}
                      </div>
                      {al.programme_name && (
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          {al.programme_name}
                          {al.admission_number ? ` · ${al.admission_number}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(al)}
                        title="Edit profile"
                        className="p-1.5 rounded-lg text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-secondary))]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(al)}
                        title={al.is_active ? 'Archive profile' : 'Restore profile'}
                        className="p-1.5 rounded-lg text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-secondary))]"
                      >
                        {al.is_active ? (
                          <Archive className="w-3.5 h-3.5" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-[hsl(var(--text-secondary))]">
                    {(al.current_job_title || al.current_organization) && (
                      <p className="flex items-center gap-1.5 truncate">
                        <Briefcase className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        <span className="truncate">
                          {[al.current_job_title, al.current_organization].filter(Boolean).join(' at ')}
                        </span>
                      </p>
                    )}
                    {location && (
                      <p className="flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        <span>{location}</span>
                      </p>
                    )}
                    {al.email && (
                      <p className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        <span className="truncate">{al.email}</span>
                      </p>
                    )}
                    {al.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        <span>{al.phone}</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[hsl(var(--border)/0.6)] flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-3">
                      {safeLinkedin && (
                        <a
                          href={safeLinkedin}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[hsl(var(--accent))] hover:underline font-medium"
                        >
                          LinkedIn <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!al.consent_directory_visible && (
                        <span className="text-amber-400 font-medium">Private</span>
                      )}
                    </div>
                    <span className="font-semibold text-emerald-400">
                      {formatCurrencyAmount(al.total_donated ?? 0, 'USD')} given
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <AlumniModal
          title={editing ? 'Edit Alumni Profile' : 'Add Alumni Profile'}
          subtitle="Original student records linked to alumni profiles are always preserved."
          onClose={() => setModalOpen(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Full Name *</label>
                <input
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., Aminata Kamara"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Graduation Year</label>
                <input
                  type="number"
                  min={1900}
                  max={2200}
                  value={form.graduation_year}
                  onChange={(e) => setForm({ ...form, graduation_year: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="2024"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Programme / Stream</label>
                <input
                  value={form.programme_name}
                  onChange={(e) => setForm({ ...form, programme_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="SSS 3 Science"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="name@example.org"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="+232 ..."
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Current Role</label>
                <input
                  value={form.current_job_title}
                  onChange={(e) => setForm({ ...form, current_job_title: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Software Engineer"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Organization</label>
                <input
                  value={form.current_organization}
                  onChange={(e) => setForm({ ...form, current_organization: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Company / University"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>City</label>
                <input
                  value={form.current_city}
                  onChange={(e) => setForm({ ...form, current_city: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Country</label>
                <input
                  value={form.current_country}
                  onChange={(e) => setForm({ ...form, current_country: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>LinkedIn / Profile URL</label>
                <input
                  type="url"
                  value={form.linkedin_url}
                  onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="https://linkedin.com/in/..."
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Notes / Bio</label>
                <textarea
                  rows={2}
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[hsl(var(--text-secondary))]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_verified}
                  onChange={(e) => setForm({ ...form, is_verified: e.target.checked })}
                  className="rounded"
                />
                Verified graduate
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.consent_directory_visible}
                  onChange={(e) => setForm({ ...form, consent_directory_visible: e.target.checked })}
                  className="rounded"
                />
                Visible in directory
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setModalOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Profile'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}
    </div>
  );
}
