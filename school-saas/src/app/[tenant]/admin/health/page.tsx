'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Pill,
  RefreshCw,
  Stethoscope,
  Syringe,
  X,
} from 'lucide-react';
import {
  getHealthOverview,
  type HealthOverviewData,
} from '@/lib/actions/health';
import { isDateExpired, isDateExpiringSoon } from '@/lib/health/validation';
import { HealthProfilesTab } from './_components/health-profiles-tab';
import { HealthVisitsTab } from './_components/health-visits-tab';
import { HealthMedicationsTab } from './_components/health-medications-tab';
import { HealthImmunizationsTab } from './_components/health-immunizations-tab';
import { BTN_SECONDARY_CLS } from './_components/health-shared';

type HealthTab = 'profiles' | 'visits' | 'medications' | 'immunizations';

const EMPTY_OVERVIEW: HealthOverviewData = {
  students: [],
  profiles: [],
  allergies: [],
  visits: [],
  medications: [],
  administrationLogs: [],
  immunizations: [],
  studentsWithoutProfileCount: 0,
  permissions: {
    canManageRecords: false,
    canManageVisits: false,
    canManageMedications: false,
  },
};

export default function HealthCenterPage() {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [activeTab, setActiveTab] = useState<HealthTab>('profiles');
  const [data, setData] = useState<HealthOverviewData>(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadOverview = useCallback(
    async (isBackground = false) => {
      if (!tenantSlug) return;
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);

      const res = await getHealthOverview(tenantSlug);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setLoadError(res.error || 'Unable to load Medical & Health Center records.');
      }

      setLoading(false);
      setRefreshing(false);
    },
    [tenantSlug],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadOverview(false);
    });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const handleFeedback = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  }, []);

  const metrics = useMemo(() => {
    const activeAlerts = data.profiles.filter(
      (p) => p.has_medical_alert || p.severe_allergy_count > 0,
    ).length;
    const underObservation = data.visits.filter((v) => v.disposition === 'observation').length;
    const referredVisits = data.visits.filter((v) => v.disposition === 'referred').length;
    const expiringMeds = data.medications.filter(
      (m) => m.is_active && (isDateExpired(m.expires_on) || isDateExpiringSoon(m.expires_on, 30)),
    ).length;
    const overdueImm = data.immunizations.filter((i) => i.status === 'overdue').length;

    return {
      activeAlerts,
      underObservation,
      referredVisits,
      expiringMeds,
      overdueImm,
    };
  }, [data]);

  const isReadOnly =
    !loading &&
    !loadError &&
    !data.permissions.canManageRecords &&
    !data.permissions.canManageVisits &&
    !data.permissions.canManageMedications;

  const tabs: Array<{
    id: HealthTab;
    label: string;
    count: number;
    icon: typeof HeartPulse;
  }> = [
    { id: 'profiles', label: 'Profiles & Allergies', count: data.profiles.length, icon: HeartPulse },
    { id: 'visits', label: 'Clinic Visits', count: data.visits.length, icon: Stethoscope },
    { id: 'medications', label: 'Medications', count: data.medications.filter((m) => m.is_active).length, icon: Pill },
    { id: 'immunizations', label: 'Immunizations', count: data.immunizations.length, icon: Syringe },
  ];

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Medical &amp; Health Center
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Confidential student health profiles, allergy alerts, clinic visits, medications, and immunization tracking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview(true)}
          disabled={loading || refreshing}
          className={BTN_SECONDARY_CLS}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Health Profiles
            </span>
            <HeartPulse className="w-4 h-4 text-[hsl(var(--accent))]" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : data.profiles.length}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {data.studentsWithoutProfileCount > 0
              ? `${data.studentsWithoutProfileCount} student${data.studentsWithoutProfileCount === 1 ? '' : 's'} pending profile`
              : 'All enrolled students covered'}
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Severe Alerts
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-400">
            {loading ? '—' : metrics.activeAlerts}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            Active medical &amp; anaphylaxis flags
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Under Observation
            </span>
            <Stethoscope className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400">
            {loading ? '—' : metrics.underObservation}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {metrics.referredVisits} referred visit{metrics.referredVisits === 1 ? '' : 's'} on record
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Action Needed
            </span>
            <Pill className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.expiringMeds + metrics.overdueImm}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {metrics.expiringMeds} expiring meds · {metrics.overdueImm} overdue vaccines
          </p>
        </div>
      </div>

      {/* Read-Only Banner for View-Only Roles */}
      {isReadOnly && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            You have <strong>view-only</strong> access to confidential health records. Creating or updating records requires a health management role.
          </span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[hsl(var(--border))]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-lg text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))] bg-[hsl(var(--accent)/0.08)]'
                  : 'border-transparent text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary)/0.4)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  active
                    ? 'bg-[hsl(var(--accent)/0.2)] text-[hsl(var(--accent))]'
                    : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Body Content */}
      {loading ? (
        <div className="glass-card p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 mx-auto animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Loading Medical &amp; Health Center…
          </p>
        </div>
      ) : loadError ? (
        <div className="glass-card p-8 text-center space-y-3 border border-rose-500/30">
          <AlertCircle className="w-8 h-8 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
            Could not load Medical &amp; Health Center
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className={BTN_SECONDARY_CLS}
          >
            Try Again
          </button>
        </div>
      ) : activeTab === 'profiles' ? (
        <HealthProfilesTab
          tenantSlug={tenantSlug}
          students={data.students}
          profiles={data.profiles}
          allergies={data.allergies}
          studentsWithoutProfileCount={data.studentsWithoutProfileCount}
          canManage={data.permissions.canManageRecords}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : activeTab === 'visits' ? (
        <HealthVisitsTab
          tenantSlug={tenantSlug}
          students={data.students}
          visits={data.visits}
          canManage={data.permissions.canManageVisits}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : activeTab === 'medications' ? (
        <HealthMedicationsTab
          tenantSlug={tenantSlug}
          students={data.students}
          medications={data.medications}
          administrationLogs={data.administrationLogs}
          canManage={data.permissions.canManageMedications}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : (
        <HealthImmunizationsTab
          tenantSlug={tenantSlug}
          students={data.students}
          immunizations={data.immunizations}
          canManage={data.permissions.canManageRecords}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      )}
    </div>
  );
}
