'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import {
  Search, Award, Eye, BookOpen, Users,
  LayoutGrid, List, UserPlus, Loader2, X, AlertCircle, CreditCard
} from 'lucide-react';
import Link from 'next/link';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffDirectoryWorkspace,
  assignTeacherCourse,
  type StaffDirectoryEntry,
} from '@/lib/actions/staff-hcm';
import {
  StaffIdCardModal,
  staffEntryToIdCardData,
} from '../_components/staff-id-card-modal';

export default function TeachersPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [teachers, setTeachers] = useState<StaffDirectoryEntry[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [sections, setSections] = useState<Array<{ id: string; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // Assign Course Modal
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [saving, setSaving] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [idCardEntry, setIdCardEntry] = useState<StaffDirectoryEntry | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffDirectoryWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load teaching staff.');
    } else {
      setTeachers(res.data.staff.filter((s) => s.category === 'teaching'));
      setSubjects(res.data.subjects);
      setSections(res.data.sections);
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
    return teachers.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.position.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        t.subjects.some((s) => s.toLowerCase().includes(q)),
    );
  }, [teachers, search]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setAssignError(null);
    const res = await assignTeacherCourse(tenant, {
      teacherId: selectedTeacherId,
      subjectId: selectedSubjectId,
      sectionId: selectedSectionId,
    });
    if (!res.success) {
      setAssignError(res.error || 'Could not assign course.');
      setSaving(false);
      return;
    }
    setIsAssignOpen(false);
    setSaving(false);
    await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Academic Teaching Staff"
        subtitle="Review certified educators, classroom teaching loads, license statuses, and student allocations."
        badge={`${filtered.length} Teaching Faculty`}
        actionButton={
          <button
            type="button"
            onClick={() => {
              setSelectedTeacherId(teachers[0]?.id || '');
              setSelectedSubjectId(subjects[0]?.id || '');
              setSelectedSectionId(sections[0]?.id || '');
              setAssignError(null);
              setIsAssignOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Assign Course</span>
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
            placeholder="Search teachers by name, subject, or department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <div className="flex items-center bg-[hsl(var(--bg-tertiary))] rounded-xl border border-[hsl(var(--border))] p-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'cards' ? 'bg-[hsl(var(--accent))] text-white shadow-sm' : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
              title="Card Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'table' ? 'bg-[hsl(var(--accent))] text-white shadow-sm' : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
              title="Table List View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading teaching faculty...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] text-center space-y-2">
          <Users className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))] opacity-60" />
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No teaching staff found</p>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((t) => (
            <div
              key={t.id}
              className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] hover:-translate-y-1 hover:border-[hsl(var(--accent)/0.5)] transition-all duration-300 shadow-sm flex flex-col justify-between space-y-4 group"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500/20 to-indigo-500/20 border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--accent))] font-black text-base shrink-0 group-hover:scale-105 transition-transform shadow-inner">
                      {t.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-[hsl(var(--text-primary))] truncate group-hover:text-[hsl(var(--accent))] transition-colors">
                        {t.name}
                      </h3>
                      <p className="text-xs text-[hsl(var(--text-secondary))] truncate mt-0.5">{t.position}</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                    <Award className="w-3 h-3" /> {t.qualification || t.status}
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
                    {t.department}
                  </span>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block">Courses Taught</span>
                  {t.subjects.length === 0 ? (
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">No course allocations yet</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {t.subjects.map((sub) => (
                        <span key={sub} className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] border border-[hsl(var(--border))]">
                          {sub}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2 text-[11px] text-[hsl(var(--text-secondary))] space-y-1">
                  <p className="flex items-center gap-1.5 truncate">
                    <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                    Classes: {t.classes.length > 0 ? t.classes.join(', ') : 'Unassigned'}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                    Students: {t.totalStudents} enrolled
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIdCardEntry(t)}
                  className="flex-1 py-2 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent))] text-[hsl(var(--text-primary))] hover:text-white border border-[hsl(var(--border))] transition-all text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>ID Card</span>
                </button>
                <Link
                  href={`/${tenant}/admin/staff/${t.id}`}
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
                  {['Teacher', 'Position', 'Assigned Courses', 'Classes', 'Qualification', ''].map((h) => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500/20 to-indigo-500/20 border border-[hsl(var(--border))] flex items-center justify-center text-[hsl(var(--accent))] font-bold text-xs shrink-0">
                          {t.avatarInitials}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{t.name}</p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{t.department}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-medium whitespace-nowrap">{t.position}</td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex gap-1 flex-wrap">
                        {t.subjects.length === 0 ? (
                          <span className="text-xs text-[hsl(var(--text-tertiary))]">—</span>
                        ) : (
                          t.subjects.map((s) => (
                            <span key={s} className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">{s}</span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      {t.classes.length > 0 ? t.classes.join(', ') : '—'}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                        {t.qualification || t.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIdCardEntry(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent))] text-[hsl(var(--text-primary))] hover:text-white border border-[hsl(var(--border))] transition-all text-xs font-bold cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> ID Card
                        </button>
                        <Link
                          href={`/${tenant}/admin/staff/${t.id}`}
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

      {isAssignOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Assign Teacher to Course</h3>
              <button type="button" onClick={() => setIsAssignOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="p-6 space-y-4">
              {assignError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold">
                  {assignError}
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Teacher</label>
                <select
                  required
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                >
                  <option value="">Select teacher...</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Subject</label>
                <select
                  required
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                >
                  <option value="">Select subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Class Section</label>
                <select
                  required
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                >
                  <option value="">Select section...</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsAssignOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Assigning...' : 'Assign Course'}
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
