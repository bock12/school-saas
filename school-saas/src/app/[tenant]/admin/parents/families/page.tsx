'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  UsersRound,
  Plus,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  X,
  Phone,
  Mail,
  ArrowRight,
} from 'lucide-react';
import {
  getFamilyGroupsWorkspace,
  upsertStudentParentRelationship,
  type FamilyGroupRecord,
  type ParentOptionItem,
  type StudentOptionItem,
} from '@/lib/actions/parents';
import { formatCurrency } from '@/lib/utils';

export default function FamilyGroupsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [families, setFamilies] = useState<FamilyGroupRecord[]>([]);
  const [parents, setParents] = useState<ParentOptionItem[]>([]);
  const [students, setStudents] = useState<StudentOptionItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [search, setSearch] = useState('');
  const [multiChildOnly, setMultiChildOnly] = useState(false);

  // Link child to household modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [selectedParentId, setSelectedParentId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [relationship, setRelationship] = useState('Guardian');
  const [isPrimary, setIsPrimary] = useState(true);
  const [savingLink, setSavingLink] = useState(false);
  const [linkFormError, setLinkFormError] = useState('');

  // Household detail modal
  const [activeFamily, setActiveFamily] = useState<FamilyGroupRecord | null>(null);

  const loadFamilies = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError('');
    const res = await getFamilyGroupsWorkspace(tenant);
    if (res.success) {
      setFamilies(res.data.families);
      setParents(res.data.parents);
      setStudents(res.data.students);
      setCanManage(res.data.canManage);
    } else {
      setError(res.error || 'Failed to load family groups.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadFamilies();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadFamilies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return families.filter((f) => {
      if (multiChildOnly && f.children.length < 2) return false;
      if (!q) return true;
      return (
        f.familyLabel.toLowerCase().includes(q) ||
        f.representativeName.toLowerCase().includes(q) ||
        f.children.some((c) => c.fullName.toLowerCase().includes(q))
      );
    });
  }, [families, search, multiChildOnly]);

  const openLinkModal = (presetParentId?: string) => {
    setSelectedParentId(presetParentId || parents[0]?.id || '');
    setSelectedStudentId(students[0]?.id || '');
    setRelationship('Parent');
    setIsPrimary(true);
    setLinkFormError('');
    setLinkModalOpen(true);
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParentId || !selectedStudentId) {
      setLinkFormError('Select both a parent representative and a student.');
      return;
    }
    setSavingLink(true);
    setLinkFormError('');
    const res = await upsertStudentParentRelationship(tenant, {
      parentId: selectedParentId,
      studentId: selectedStudentId,
      relationship,
      isPrimary,
      isEmergencyContact: true,
    });
    setSavingLink(false);

    if (res.success) {
      setLinkModalOpen(false);
      setFeedback({ type: 'success', message: 'Student linked to family household.' });
      await loadFamilies();
    } else {
      setLinkFormError(res.error || 'Failed to link student to family.');
    }
  };

  const totalOutstanding = useMemo(
    () => families.reduce((sum, f) => sum + f.consolidatedBalance, 0),
    [families],
  );
  const multiSiblingHouseholds = useMemo(
    () => families.filter((f) => f.children.length >= 2).length,
    [families],
  );

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-12">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Family Groups Directory</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Consolidated sibling households, primary guardian contacts, and combined fee balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadFamilies()}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            href={`/${tenant}/admin/parents/contacts/new`}
            className="h-10 px-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center gap-1.5"
          >
            New Adult Contact
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {canManage && (
            <button
              type="button"
              onClick={() => openLinkModal()}
              className="h-10 px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Link Sibling to Family
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs font-medium text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              : 'bg-red-500/10 border-red-500/20 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Total Households</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {families.length}
          </p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Multi-Sibling Families</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {multiSiblingHouseholds}
          </p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Total Outstanding Balance</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {formatCurrency(totalOutstanding)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search household, guardian, or child..."
              className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          <button
            type="button"
            onClick={() => setMultiChildOnly((v) => !v)}
            className={`h-10 px-3.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              multiChildOnly
                ? 'bg-[hsl(var(--accent)/0.12)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
            }`}
          >
            Multi-Child Only
          </button>
        </div>

        <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
          Showing {filtered.length} of {families.length} households
        </p>
      </div>

      {/* Grid */}
      {loading && families.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-card p-5 border border-[hsl(var(--border))] h-44 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-10 border border-[hsl(var(--border))] text-center space-y-2">
          <UsersRound className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <p className="text-base font-semibold text-[hsl(var(--text-primary))]">
            No family households found
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Register parent contacts and link students to automatically organize family groups.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((fam) => (
            <div
              key={fam.parentId}
              className="glass-card p-5 border border-[hsl(var(--border))] flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                      {fam.familyLabel}
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                      Representative:{' '}
                      <Link
                        href={`/${tenant}/admin/parents/${fam.parentId}`}
                        className="font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))]"
                      >
                        {fam.representativeName}
                      </Link>
                      {' · '}
                      <span>{fam.phone || 'No phone'}</span>
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] whitespace-nowrap shrink-0">
                    {fam.portalActive ? 'Portal Active' : 'No Portal Login'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)]">
                    <span className="text-[hsl(var(--text-tertiary))] block">Linked Children</span>
                    <p className="font-bold text-sm text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">
                      {fam.children.length} student{fam.children.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)]">
                    <span className="text-[hsl(var(--text-tertiary))] block">Consolidated Balance</span>
                    <p className="font-bold text-sm text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">
                      {formatCurrency(fam.consolidatedBalance)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <p className="font-medium text-[hsl(var(--text-secondary))]">Students in Household</p>
                  {fam.children.length === 0 ? (
                    <p className="text-[hsl(var(--text-tertiary))]">No students linked yet.</p>
                  ) : (
                    <p className="text-[hsl(var(--text-primary))]">
                      {fam.children.map((c) => c.fullName).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[hsl(var(--border))] flex items-center justify-between gap-2">
                <Link
                  href={`/${tenant}/admin/parents/${fam.parentId}`}
                  className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                >
                  Open Parent 360°
                </Link>
                <div className="flex items-center gap-2">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openLinkModal(fam.parentId)}
                      className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                    >
                      + Link Child
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveFamily(fam)}
                    className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                  >
                    Household Details
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Household Details Modal */}
      {activeFamily && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                  {activeFamily.familyLabel}
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  {activeFamily.representativeName}
                </p>
              </div>
              <button type="button" onClick={() => setActiveFamily(null)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-[hsl(var(--text-secondary))]">
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" /> {activeFamily.phone || 'Not recorded'}
              </span>
              {activeFamily.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> {activeFamily.email}
                </span>
              )}
            </div>

            <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
              {activeFamily.children.length === 0 ? (
                <p className="p-4 text-xs text-[hsl(var(--text-tertiary))] text-center">
                  No linked students in this household.
                </p>
              ) : (
                activeFamily.children.map((ch) => (
                  <div key={ch.studentId} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[hsl(var(--text-primary))]">{ch.fullName}</p>
                      <p className="text-[hsl(var(--text-tertiary))]">
                        {ch.className || 'Unplaced'} · {ch.relationship}
                      </p>
                    </div>
                    <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                      {formatCurrency(ch.outstandingBalance)} due
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveFamily(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link Child Modal */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Link Student to Family Household
              </h2>
              <button type="button" onClick={() => setLinkModalOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            {linkFormError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                {linkFormError}
              </div>
            )}

            <form onSubmit={handleSaveLink} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Parent / Guardian Representative
                </label>
                <select
                  value={selectedParentId}
                  onChange={(e) => setSelectedParentId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {parents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Student
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} {s.admissionNumber ? `(${s.admissionNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Relationship
                </label>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Guardian">Guardian</option>
                  <option value="Sponsor">Sponsor</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                />
                Primary billing &amp; household contact
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLinkModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLink}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingLink ? 'Linking...' : 'Link Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
