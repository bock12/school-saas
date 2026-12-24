'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Heart,
  Search,
  Phone,
  Mail,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Star,
  RefreshCw,
} from 'lucide-react';
import {
  getEmergencyContactsWorkspace,
  toggleEmergencyPriority,
  type StudentEmergencyCard,
} from '@/lib/actions/parents';

type DirectoryFilter = 'all' | 'medical_alerts' | 'no_emergency';

export default function EmergencyContactsPage() {
  const params = useParams();
  const tenant = String(params.tenant || '');

  const [students, setStudents] = useState<StudentEmergencyCard[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<DirectoryFilter>('all');

  const loadDirectory = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getEmergencyContactsWorkspace(tenant);
    if (!res.success) {
      setError(res.error || 'Failed to load emergency directory.');
      setStudents([]);
    } else {
      setStudents(res.data.students);
      setCanManage(res.data.canManage);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDirectory();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDirectory]);

  const handleTogglePriority = async (linkId: string, nextValue: boolean) => {
    setBusyLinkId(linkId);
    setError(null);
    setFeedback(null);
    const res = await toggleEmergencyPriority(tenant, linkId, nextValue);
    setBusyLinkId(null);
    if (!res.success) {
      setError(res.error || 'Failed to update emergency priority.');
      return;
    }
    setFeedback(
      nextValue
        ? 'Contact designated as a primary emergency contact.'
        : 'Contact removed from primary emergency call priority.',
    );
    await loadDirectory();
  };

  const stats = useMemo(() => {
    let medicalAlerts = 0;
    let missingEmergency = 0;
    for (const s of students) {
      if (s.medicalAlert) medicalAlerts++;
      if (!s.contacts.some((c) => c.isEmergencyContact)) missingEmergency++;
    }
    return { total: students.length, medicalAlerts, missingEmergency };
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (filterMode === 'medical_alerts' && !s.medicalAlert) return false;
      if (filterMode === 'no_emergency' && s.contacts.some((c) => c.isEmergencyContact)) {
        return false;
      }
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        (s.admissionNumber || '').toLowerCase().includes(q) ||
        (s.className || '').toLowerCase().includes(q) ||
        s.contacts.some(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.relationship.toLowerCase().includes(q),
        )
      );
    });
  }, [students, search, filterMode]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Emergency Contact Priority Lists
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Review student call hierarchies, clinic medical alerts, and authorized emergency contacts across the school.
          </p>
        </div>
        <button
          onClick={() => void loadDirectory()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors w-full sm:w-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Roster
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Active Students</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-1">{stats.total}</p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Logged Medical Alerts</p>
          <p className="text-2xl font-bold text-rose-500 tabular-nums mt-1">{stats.medicalAlerts}</p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Missing Emergency Contact</p>
          <p className="text-2xl font-bold text-amber-500 tabular-nums mt-1">{stats.missingEmergency}</p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="glass-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search student, admission ID, class, guardian name, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `All (${stats.total})` },
              { id: 'medical_alerts', label: `Medical Alerts (${stats.medicalAlerts})` },
              { id: 'no_emergency', label: `Missing Priority (${stats.missingEmergency})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterMode === f.id
                  ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
                  : 'text-[hsl(var(--text-secondary))] bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cards List */}
      {loading ? (
        <div className="glass-card p-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
          Loading student emergency contacts...
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
          No student emergency contact records match your criteria.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => (
            <div key={item.studentId} className="glass-card p-5 space-y-4 border border-[hsl(var(--border))]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Heart className="w-4 h-4 text-rose-500 flex-shrink-0" />
                  <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                    {item.studentName}
                  </h3>
                  {item.admissionNumber && (
                    <span className="text-xs font-mono text-[hsl(var(--text-tertiary))] bg-[hsl(var(--bg-tertiary))] px-2 py-0.5 rounded">
                      {item.admissionNumber}
                    </span>
                  )}
                  {item.className && (
                    <span className="text-xs text-[hsl(var(--text-secondary))]">
                      · {item.className}
                    </span>
                  )}
                </div>
                {item.contacts.length === 0 && (
                  <Link
                    href={`/${tenant}/admin/parents/relationships`}
                    className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                  >
                    + Link Emergency Guardian
                  </Link>
                )}
              </div>

              {item.medicalAlert && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>
                    <strong>Clinic Medical Alert:</strong> {item.medicalAlert}
                  </span>
                </div>
              )}

              {item.contacts.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-2">
                  No parent or emergency guardian contact linked to this student yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {item.contacts.map((c, idx) => (
                    <div
                      key={c.linkId || `${item.studentId}-${idx}`}
                      className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))] space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider tabular-nums">
                              Call Priority #{c.priority} · {c.relationship}
                            </p>
                            {c.parentId ? (
                              <Link
                                href={`/${tenant}/admin/parents/${c.parentId}`}
                                className="text-sm font-bold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors"
                              >
                                {c.name}
                              </Link>
                            ) : (
                              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{c.name}</p>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                              c.isEmergencyContact
                                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                : 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))] border-[hsl(var(--border))]'
                            }`}
                          >
                            {c.isEmergencyContact ? 'Emergency Auth' : 'Standard Link'}
                          </span>
                        </div>

                        <div className="space-y-1 pt-1">
                          <p className="text-xs text-[hsl(var(--text-secondary))] flex items-center gap-1.5 tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" /> {c.phone}
                          </p>
                          {c.email && (
                            <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 truncate">
                              <Mail className="w-3.5 h-3.5 flex-shrink-0" /> {c.email}
                            </p>
                          )}
                        </div>
                      </div>

                      {canManage && c.linkId && (
                        <div className="pt-2 border-t border-[hsl(var(--border)/0.6)]">
                          <button
                            onClick={() => void handleTogglePriority(c.linkId!, !c.isEmergencyContact)}
                            disabled={busyLinkId === c.linkId}
                            className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                              c.isEmergencyContact
                                ? 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-secondary))]'
                                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white'
                            }`}
                          >
                            <Star className="w-3.5 h-3.5" />
                            {c.isEmergencyContact
                              ? 'Remove Emergency Priority'
                              : 'Promote to Emergency Priority'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
