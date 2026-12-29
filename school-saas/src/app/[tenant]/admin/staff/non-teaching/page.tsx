'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Shield, Search, Phone, Mail, Eye, LayoutGrid, List, UserPlus, Building, Loader2, X, AlertCircle, CreditCard } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffDirectoryWorkspace,
  createStaffMember,
  type StaffDirectoryEntry,
} from '@/lib/actions/staff-hcm';
import { OfficerSignatureCapture } from '@/components/shared/OfficerSignatureCapture';
import {
  inferOfficerSignatureRole,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';
import {
  StaffIdCardModal,
  staffEntryToIdCardData,
} from '../_components/staff-id-card-modal';

export default function NonTeachingStaffPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [shift, setShift] = useState('08:00 AM – 04:30 PM');
  const [sigRole, setSigRole] = useState<OfficerSignatureRole>('bursar');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigMethod, setSigMethod] = useState<SignatureCaptureMethod>('drawn');
  const [idCardEntry, setIdCardEntry] = useState<StaffDirectoryEntry | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffDirectoryWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load support staff.');
    } else {
      setStaff(res.data.staff.filter((s) => s.category === 'support'));
      setDepartments(res.data.departments);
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
    return staff.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.position.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q),
    );
  }, [staff, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const res = await createStaffMember(tenant, {
      firstName,
      lastName,
      email,
      phone,
      category: 'support',
      position: roleTitle,
      departmentId: departmentId || null,
      shift,
      officialSignature: sigDataUrl
        ? {
            roleDesignation: sigRole,
            signatureDataUrl: sigDataUrl,
            captureMethod: sigMethod,
            customTitle: roleTitle.trim() || undefined,
          }
        : undefined,
    });
    if (!res.success) {
      setFormError(res.error || 'Failed to add support staff.');
      setSaving(false);
      return;
    }
    setIsAddOpen(false);
    setFirstName('');
    setLastName('');
    setRoleTitle('');
    setEmail('');
    setPhone('');
    setSigDataUrl(null);
    setSaving(false);
    await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Non-Teaching Support Staff"
        subtitle="Directory of administrative officers, accountants, facilities managers, security, and transport operators."
        badge={`${filtered.length} Support Personnel`}
        actionButton={
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Support Staff</span>
          </button>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search by staff name, department, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>

        <div className="flex items-center bg-[hsl(var(--bg-tertiary))] rounded-xl border border-[hsl(var(--border))] p-1 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`p-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              viewMode === 'cards' ? 'bg-[hsl(var(--accent))] text-white shadow-sm' : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
            }`}
            title="Card View"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              viewMode === 'table' ? 'bg-[hsl(var(--accent))] text-white shadow-sm' : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
            }`}
            title="Table View"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading support staff...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] text-center space-y-2">
          <Shield className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))] opacity-60" />
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No support personnel recorded</p>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((s) => (
            <div
              key={s.id}
              className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] hover:-translate-y-1 hover:border-[hsl(var(--accent)/0.5)] transition-all duration-300 shadow-sm flex flex-col justify-between space-y-4 group"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500/20 to-teal-500/20 border border-[hsl(var(--border))] flex items-center justify-center text-teal-400 font-black text-base shrink-0 group-hover:scale-105 transition-transform shadow-inner">
                      {s.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-[hsl(var(--text-primary))] truncate group-hover:text-[hsl(var(--accent))] transition-colors">
                        {s.name}
                      </h3>
                      <p className="text-xs text-[hsl(var(--text-secondary))] truncate mt-0.5">{s.position}</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] flex items-center gap-1">
                    <Building className="w-3 h-3 text-[hsl(var(--text-tertiary))]" />
                    {s.department}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    s.status === 'Active' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                  }`}>
                    {s.status}
                  </span>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--text-tertiary))]">
                  <p className="flex items-center gap-2 truncate"><Mail className="w-3.5 h-3.5" /> {s.email}</p>
                  <p className="flex items-center gap-2 truncate"><Phone className="w-3.5 h-3.5" /> {s.phone}</p>
                  <p className="text-[10px] text-[hsl(var(--text-secondary))] pt-1">Shift: {s.shift || 'Standard'}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIdCardEntry(s)}
                  className="flex-1 py-2 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent))] text-[hsl(var(--text-primary))] hover:text-white border border-[hsl(var(--border))] transition-all text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>ID Card</span>
                </button>
                <Link
                  href={`/${tenant}/admin/staff/${s.id}`}
                  className="flex-1 py-2 px-3 rounded-xl bg-[hsl(var(--accent)/0.1)] hover:bg-[hsl(var(--accent))] text-[hsl(var(--accent))] hover:text-white transition-all text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>360° Profile</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Role', 'Department', 'Contact', 'Shift', 'Status', ''].map((h) => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{s.name}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-medium whitespace-nowrap">{s.position}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{s.department}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] whitespace-nowrap">
                      <p className="flex items-center gap-1"><Mail className="w-3 h-3" /> {s.email}</p>
                      <p className="flex items-center gap-1 mt-0.5"><Phone className="w-3 h-3" /> {s.phone}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{s.shift || 'Standard'}</td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                        s.status === 'Active' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                      }`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIdCardEntry(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent))] text-[hsl(var(--text-primary))] hover:text-white border border-[hsl(var(--border))] transition-all text-xs font-bold cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> ID Card
                        </button>
                        <Link
                          href={`/${tenant}/admin/staff/${s.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white transition-all text-xs font-bold"
                        >
                          <Eye className="w-3.5 h-3.5" /> 360° Profile
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Add Support Staff Member</h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">First Name *</label>
                  <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Last Name *</label>
                  <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Role / Title *</label>
                <input
                  required
                  placeholder="e.g. Bursar, Registrar, Librarian"
                  value={roleTitle}
                  onChange={(e) => {
                    const next = e.target.value;
                    setRoleTitle(next);
                    const inferred = inferOfficerSignatureRole(next);
                    if (inferred) setSigRole(inferred);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Department</label>
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  <option value="">General Operations</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Phone</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Work Shift</label>
                <input value={shift} onChange={(e) => setShift(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
              </div>
              <OfficerSignatureCapture
                compact
                roleDesignation={sigRole}
                onRoleDesignationChange={(next) => setSigRole(next)}
                value={sigDataUrl}
                captureMethod={sigMethod}
                onChange={(url, m) => {
                  setSigDataUrl(url);
                  setSigMethod(m);
                }}
                requiredForRole={Boolean(inferOfficerSignatureRole(roleTitle))}
              />
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Saving...' : 'Add Support Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StaffIdCardModal
        isOpen={Boolean(idCardEntry)}
        onClose={() => setIdCardEntry(null)}
        tenantSlug={tenant}
        staff={idCardEntry ? staffEntryToIdCardData(idCardEntry) : null}
      />
    </div>
  );
}
