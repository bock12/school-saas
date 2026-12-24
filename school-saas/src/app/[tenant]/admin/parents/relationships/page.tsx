'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import {
  Plus,
  Search,
  RefreshCw,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Shield,
  Users,
} from 'lucide-react';
import {
  getRelationshipsWorkspace,
  upsertStudentParentRelationship,
  deleteStudentParentRelationship,
  type RelationshipLinkRow,
  type ParentOptionItem,
  type StudentOptionItem,
} from '@/lib/actions/parents';

export default function RelationshipsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [links, setLinks] = useState<RelationshipLinkRow[]>([]);
  const [parents, setParents] = useState<ParentOptionItem[]>([]);
  const [students, setStudents] = useState<StudentOptionItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [search, setSearch] = useState('');

  // Link modal
  const [modalOpen, setModalOpen] = useState(false);
  const [parentId, setParentId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [relationship, setRelationship] = useState('Father');
  const [isPrimary, setIsPrimary] = useState(true);
  const [isEmergencyContact, setIsEmergencyContact] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<RelationshipLinkRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError('');
    const res = await getRelationshipsWorkspace(tenant);
    if (res.success) {
      setLinks(res.data.links);
      setParents(res.data.parents);
      setStudents(res.data.students);
      setCanManage(res.data.canManage);
    } else {
      setError(res.error || 'Failed to load student-parent relationships.');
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
    if (!q) return links;
    return links.filter(
      (r) =>
        r.parentName.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.relationship.toLowerCase().includes(q),
    );
  }, [links, search]);

  const openModal = (preset?: RelationshipLinkRow) => {
    setParentId(preset?.parentId || parents[0]?.id || '');
    setStudentId(preset?.studentId || students[0]?.id || '');
    setRelationship(preset?.relationship || 'Father');
    setIsPrimary(preset ? preset.isPrimary : true);
    setIsEmergencyContact(preset ? preset.isEmergencyContact : true);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentId || !studentId) {
      setFormError('Please select both an adult contact and a student.');
      return;
    }

    setSaving(true);
    setFormError('');
    const res = await upsertStudentParentRelationship(tenant, {
      parentId,
      studentId,
      relationship,
      isPrimary,
      isEmergencyContact,
    });
    setSaving(false);

    if (res.success) {
      setModalOpen(false);
      setFeedback({ type: 'success', message: 'Relationship permissions saved.' });
      await loadData();
    } else {
      setFormError(res.error || 'Failed to save relationship.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteStudentParentRelationship(tenant, deleteTarget.linkId);
    setDeleting(false);

    if (res.success) {
      setDeleteTarget(null);
      setFeedback({ type: 'success', message: 'Relationship link removed.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to remove relationship link.' });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Student Relationships &amp; Permissions
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure legal linkages, primary billing contacts, and emergency priority profiles.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => openModal()}
              className="h-10 px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Link Adult to Student
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400">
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search adult, student, or role..."
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
        <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
          {filtered.length} relationship link{filtered.length === 1 ? '' : 's'}
        </p>
      </div>

      <div className="glass-card border border-[hsl(var(--border))] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3">
                  Adult Contact
                </th>
                <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3">
                  Student
                </th>
                <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3">
                  Relationship
                </th>
                <th className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3">
                  Access Profile
                </th>
                {canManage && <th className="px-5 py-3" />}
              </tr>
            </thead>
            <tbody>
              {loading && links.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-[hsl(var(--text-tertiary))]">
                    Loading relationship links...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center space-y-2">
                    <Users className="w-6 h-6 text-[hsl(var(--text-tertiary))] mx-auto" />
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      No student-parent links found.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const flags = [
                    row.isPrimary ? 'Primary Billing' : 'Secondary',
                    row.isEmergencyContact ? 'Emergency Contact' : null,
                    row.portalActive ? 'Portal Linked' : 'No Portal Account',
                  ].filter(Boolean);

                  return (
                    <tr
                      key={row.linkId}
                      className="border-b border-[hsl(var(--border)/0.5)] hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {row.parentName}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))]">{row.parentPhone}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-sm text-[hsl(var(--text-primary))]">{row.studentName}</p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))]">
                          {row.className || 'Unplaced'}
                          {row.admissionNumber ? ` · ${row.admissionNumber}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-[hsl(var(--text-secondary))]">
                        {row.relationship}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                        <span className="inline-flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                          {flags.join(' · ')}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openModal(row)}
                            className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline mr-3"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            aria-label={`Unlink ${row.parentName}`}
                            className="p-1.5 rounded text-[hsl(var(--text-tertiary))] hover:text-red-400 hover:bg-red-500/10 align-middle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Link / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Link Adult to Student
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Adult Contact
                </label>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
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
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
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
                  Relationship Role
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
                  <option value="Aunt">Aunt</option>
                  <option value="Uncle">Uncle</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                  />
                  Primary Academic &amp; Financial Contact
                </label>
                <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEmergencyContact}
                    onChange={(e) => setIsEmergencyContact(e.target.checked)}
                  />
                  Authorized Emergency &amp; Pickup Contact
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Relationship'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
              Unlink {deleteTarget.parentName}?
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              This removes the relationship link between <strong className="text-[hsl(var(--text-primary))]">{deleteTarget.parentName}</strong> and{' '}
              <strong className="text-[hsl(var(--text-primary))]">{deleteTarget.studentName}</strong>. Neither record is deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? 'Removing...' : 'Unlink'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
