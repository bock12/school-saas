'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Home,
  Plus,
  Search,
  Users,
  Edit3,
  Trash2,
  X,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import {
  getAllocationWorkspace,
  upsertSchoolHouse,
  deleteSchoolHouse,
  type AllocationWorkspaceData,
  type AllocationHouseItem,
} from '@/lib/actions/allocations';

const COLOR_PRESETS = [
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Crimson', hex: '#ef4444' },
  { label: 'Cobalt', hex: '#3b82f6' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Teal', hex: '#14b8a6' },
  { label: 'Rose', hex: '#f43f5e' },
];

export default function HousesPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [workspace, setWorkspace] = useState<AllocationWorkspaceData | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [search, setSearch] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHouse, setEditingHouse] = useState<AllocationHouseItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState('#6366f1');
  const [formMotto, setFormMotto] = useState('');
  const [formCapacity, setFormCapacity] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<AllocationHouseItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Roster drawer / modal state
  const [rosterHouse, setRosterHouse] = useState<AllocationHouseItem | null>(null);

  const loadHouses = useCallback(
    async (yearId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError('');
      const res = await getAllocationWorkspace(tenant, yearId || undefined);
      if (res.success) {
        setWorkspace(res.data);
        if (!yearId && res.data.selectedAcademicYearId) {
          setSelectedYearId(res.data.selectedAcademicYearId);
        }
      } else {
        setError(res.error || 'Failed to load school houses.');
      }
      setLoading(false);
    },
    [tenant],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHouses(selectedYearId || undefined);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadHouses, selectedYearId]);

  const houses = useMemo(() => workspace?.houses ?? [], [workspace]);
  const students = useMemo(() => workspace?.students ?? [], [workspace]);
  const canManage = workspace?.permissions.canManage ?? false;

  const filteredHouses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return houses;
    return houses.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        (h.motto && h.motto.toLowerCase().includes(q)),
    );
  }, [houses, search]);

  const stats = useMemo(() => {
    const assigned = students.filter((s) => Boolean(s.houseId)).length;
    const unassigned = Math.max(0, students.length - assigned);
    const totalCapacity = houses.reduce((sum, h) => sum + (h.capacity ?? 0), 0);
    const housesWithCap = houses.filter((h) => h.capacity !== null).length;
    return {
      totalHouses: houses.length,
      assigned,
      unassigned,
      totalCapacity,
      housesWithCap,
    };
  }, [houses, students]);

  const rosterStudents = useMemo(() => {
    if (!rosterHouse) return [];
    return students
      .filter((s) => s.houseId === rosterHouse.id)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students, rosterHouse]);

  const openCreateModal = () => {
    setEditingHouse(null);
    setFormName('');
    setFormColor('#6366f1');
    setFormMotto('');
    setFormCapacity('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (house: AllocationHouseItem) => {
    setEditingHouse(house);
    setFormName(house.name);
    setFormColor(house.color || '#6366f1');
    setFormMotto(house.motto || '');
    setFormCapacity(house.capacity ? String(house.capacity) : '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('House name is required.');
      return;
    }

    const parsedCap = formCapacity.trim() ? Number(formCapacity.trim()) : null;
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap <= 0)) {
      setFormError('Capacity must be a positive whole number or left blank.');
      return;
    }

    setSaving(true);
    setFormError('');
    const res = await upsertSchoolHouse(tenant, {
      id: editingHouse?.id,
      name: formName.trim(),
      color: formColor,
      motto: formMotto.trim() || null,
      capacity: parsedCap,
    });
    setSaving(false);

    if (res.success) {
      setModalOpen(false);
      setFeedback({
        type: 'success',
        message: editingHouse
          ? `${formName.trim()} updated successfully.`
          : `${formName.trim()} created successfully.`,
      });
      await loadHouses(selectedYearId || undefined);
    } else {
      setFormError(res.error || 'Failed to save school house.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteSchoolHouse(tenant, deleteTarget.id);
    setDeleting(false);

    if (res.success) {
      const removedName = deleteTarget.name;
      setDeleteTarget(null);
      if (rosterHouse?.id === deleteTarget.id) setRosterHouse(null);
      setFeedback({
        type: 'success',
        message: `${removedName} deleted. Assigned students remain active without a house.`,
      });
      await loadHouses(selectedYearId || undefined);
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Failed to delete school house.',
      });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            School Houses
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure pastoral and sporting houses, monitor capacity limits, and manage cohort rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {workspace?.academicYears && workspace.academicYears.length > 0 && (
            <select
              value={selectedYearId}
              onChange={(e) => setSelectedYearId(e.target.value)}
              aria-label="Academic Year"
              className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {workspace.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.is_current ? '(Current)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => void loadHouses(selectedYearId || undefined)}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            href={`/${tenant}/admin/students/allocation`}
            className="h-10 px-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            Assign Students
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="h-10 px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Create House
            </button>
          )}
        </div>
      </div>

      {/* Notices & Errors */}
      {workspace?.migrationNotice && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{workspace.migrationNotice}</span>
        </div>
      )}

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
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notice"
            className="p-1 rounded hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Configured Houses</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {stats.totalHouses}
          </p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Students Assigned</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {stats.assigned}
          </p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Unassigned Students</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {stats.unassigned}
          </p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Total Capacity</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {stats.housesWithCap > 0 ? stats.totalCapacity : 'Open'}
          </p>
        </div>
      </div>

      {/* Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by house name or motto..."
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
        <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
          Showing {filteredHouses.length} of {houses.length} houses
        </p>
      </div>

      {/* Content */}
      {loading && houses.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="glass-card p-5 border border-[hsl(var(--border))] h-48 animate-pulse space-y-4"
            >
              <div className="h-5 w-32 bg-[hsl(var(--bg-tertiary))] rounded" />
              <div className="h-3 w-48 bg-[hsl(var(--bg-tertiary))] rounded" />
              <div className="h-2 w-full bg-[hsl(var(--bg-tertiary))] rounded mt-6" />
            </div>
          ))}
        </div>
      ) : filteredHouses.length === 0 ? (
        <div className="glass-card p-10 border border-[hsl(var(--border))] text-center space-y-3">
          <Home className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            {houses.length === 0 ? 'No school houses configured yet' : 'No matching school houses'}
          </h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {houses.length === 0
              ? 'Create your first school house to organize students into pastoral and athletic teams.'
              : 'Try adjusting your search query to view configured houses.'}
          </p>
          {houses.length === 0 && canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create First House
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredHouses.map((house) => {
            const pct =
              house.capacity && house.capacity > 0
                ? Math.min(100, Math.round((house.current_count / house.capacity) * 100))
                : null;
            const houseColor = house.color || '#6366f1';

            return (
              <div
                key={house.id}
                className="glass-card p-5 border border-[hsl(var(--border))] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/15"
                        style={{ backgroundColor: houseColor }}
                        aria-hidden="true"
                      />
                      <h3 className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                        {house.name}
                      </h3>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(house)}
                          title={`Edit ${house.name}`}
                          aria-label={`Edit ${house.name}`}
                          className="p-1.5 rounded-md text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(house)}
                          title={`Delete ${house.name}`}
                          aria-label={`Delete ${house.name}`}
                          className="p-1.5 rounded-md text-[hsl(var(--text-tertiary))] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[hsl(var(--text-secondary))] min-h-[2rem] line-clamp-2">
                    {house.motto ? `“${house.motto}”` : 'No house motto specified.'}
                  </p>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[hsl(var(--text-tertiary))]">Assigned Students</span>
                      <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                        {house.current_count}
                        {house.capacity ? ` / ${house.capacity}` : ''}
                      </span>
                    </div>
                    {pct !== null && (
                      <div className="h-1.5 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: pct >= 95 ? '#ef4444' : houseColor,
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[hsl(var(--border))] flex items-center justify-between gap-2">
                  <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                    {pct !== null ? `${pct}% filled` : 'No cap'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRosterHouse(house)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    View Roster
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="house-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="house-modal-title" className="text-lg font-bold text-[hsl(var(--text-primary))]">
                {editingHouse ? 'Edit School House' : 'Create School House'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveHouse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  House Name *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Mandela House"
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  House Color
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setFormColor(preset.hex)}
                      title={preset.label}
                      aria-label={`Select ${preset.label}`}
                      className={`w-7 h-7 rounded-lg border-2 transition-transform ${
                        formColor.toLowerCase() === preset.hex
                          ? 'border-white scale-110'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    aria-label="Custom house color"
                    className="w-8 h-7 rounded bg-transparent border border-[hsl(var(--border))] cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Motto
                </label>
                <input
                  type="text"
                  value={formMotto}
                  onChange={(e) => setFormMotto(e.target.value)}
                  placeholder="e.g., Courage and Integrity"
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Student Capacity (Optional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={formCapacity}
                  onChange={(e) => setFormCapacity(e.target.value)}
                  placeholder="Leave blank for unlimited"
                  className="w-full h-10 px-3.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingHouse ? 'Save Changes' : 'Create House'}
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
          aria-labelledby="delete-house-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <h2 id="delete-house-title" className="text-base font-bold text-[hsl(var(--text-primary))]">
              Delete {deleteTarget.name}?
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              This removes the house configuration. Any currently assigned students ({deleteTarget.current_count}) will remain enrolled in their classes without a house assignment.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete House'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Roster Modal */}
      {rosterHouse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roster-modal-title"
        >
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-sm shrink-0"
                  style={{ backgroundColor: rosterHouse.color || '#6366f1' }}
                  aria-hidden="true"
                />
                <div>
                  <h2 id="roster-modal-title" className="text-base font-bold text-[hsl(var(--text-primary))]">
                    {rosterHouse.name} Roster
                  </h2>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                    {rosterStudents.length} assigned student{rosterStudents.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRosterHouse(null)}
                aria-label="Close roster"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {rosterStudents.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <Users className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto" />
                  <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                    No students assigned yet
                  </p>
                  <p className="text-xs text-[hsl(var(--text-secondary))]">
                    Use the Allocation Workspace to place students into {rosterHouse.name}.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] text-xs text-[hsl(var(--text-tertiary))]">
                        <th className="py-2.5 pr-4 font-semibold">Student</th>
                        <th className="py-2.5 pr-4 font-semibold">Admission No.</th>
                        <th className="py-2.5 font-semibold">Class &amp; Section</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border)/0.5)] text-xs">
                      {rosterStudents.map((st) => (
                        <tr key={st.studentId} className="hover:bg-[hsl(var(--bg-tertiary)/0.3)]">
                          <td className="py-2.5 pr-4 font-medium text-[hsl(var(--text-primary))]">
                            {st.fullName}
                          </td>
                          <td className="py-2.5 pr-4 text-[hsl(var(--text-secondary))] font-mono tabular-nums">
                            {st.admissionNumber || '—'}
                          </td>
                          <td className="py-2.5 text-[hsl(var(--text-secondary))]">
                            {st.className
                              ? st.sectionName
                                ? `${st.className} · ${st.sectionName}`
                                : st.className
                              : 'Unplaced'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-[hsl(var(--border))] flex items-center justify-between bg-[hsl(var(--bg-primary)/0.4)]">
              <Link
                href={`/${tenant}/admin/students/allocation`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
              >
                Manage assignments in Allocation Workspace
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setRosterHouse(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
