'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  MonitorCheck,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getCardSecurityWorkspaceAction,
  issueStudentIdCardAction,
  reportMissingStudentIdCardAction,
  resolveIdCardIncidentAction,
  scanStudentIdForFacilityAccessAction,
} from '@/lib/actions/student-id-card';
import {
  getStaffCardSecurityWorkspaceAction,
  issueStaffIdCardAction,
  reportMissingStaffIdCardAction,
  resolveStaffIdCardIncidentAction,
  scanStaffIdForFacilityAccessAction,
} from '@/lib/actions/staff-id-card';
import {
  FACILITY_CHECKPOINT_NAMES,
  type IdCardAccessLogRecord,
  type IdCardIncidentRecord,
} from '@/lib/types/student-id-card';
import type {
  StaffIdCardAccessLogRecord,
  StaffIdCardIncidentRecord,
  StaffIdCardSource,
} from '@/lib/types/staff-id-card';
import { cn } from '@/lib/utils';

export type SecurityTab = 'overview' | 'scanner' | 'incidents' | 'logs';
export type SecurityScope = 'all' | 'student' | 'staff';

export interface SecurityStudentChoice {
  id: string;
  fullName: string;
  admissionNumber: string;
}

export interface SecurityStaffChoice {
  id: string;
  source: StaffIdCardSource;
  fullName: string;
  employeeId: string;
  department: string;
  position: string;
}

export interface SecurityStats {
  openComplaints: number;
  flaggedAttempts: number;
  revokedCards: number;
  totalScansToday: number;
}

interface SecurityDashboardClientProps {
  tenant: string;
  schoolName: string;
  initialTab?: SecurityTab;
  initialScope?: SecurityScope;
  initialStudentIncidents: IdCardIncidentRecord[];
  initialStudentAccessLogs: IdCardAccessLogRecord[];
  initialStudentStats: SecurityStats;
  initialStaffIncidents: StaffIdCardIncidentRecord[];
  initialStaffAccessLogs: StaffIdCardAccessLogRecord[];
  initialStaffStats: SecurityStats;
  staffAttendanceSummary: {
    presentOnCampus: number;
    checkedInToday: number;
    checkedOutToday: number;
    lateArrivals: number;
    totalRoster: number;
  };
  studentChoices: SecurityStudentChoice[];
  staffChoices: SecurityStaffChoice[];
}

interface UnifiedIncident {
  id: string;
  scope: 'student' | 'staff';
  personId: string;
  staffSource?: StaffIdCardSource;
  personName: string;
  identifier: string;
  subtitle: string | null;
  cardSerial: string | null;
  incidentType: 'lost_report' | 'stolen_report' | 'damaged_report' | 'flagged_access_attempt';
  status: 'open' | 'acknowledged' | 'reissued' | 'resolved' | 'dismissed';
  facilityName: string | null;
  description: string;
  autoRevoked: boolean;
  createdAt: string;
}

interface UnifiedAccessLog {
  id: string;
  scope: 'student' | 'staff';
  personName: string | null;
  identifier: string | null;
  scannedIdentifier: string;
  cardSerial: string | null;
  facilityName: string;
  decision: 'granted' | 'flagged';
  flagReason: string | null;
  createdAt: string;
}

interface UnifiedScanResult {
  scope: 'student' | 'staff';
  decision: 'granted' | 'flagged';
  headline: string;
  reason: string;
  facilityName: string;
  scannedAt: string;
  personName?: string;
  personIdentifier?: string;
  personMeta?: string;
  cardSerial?: string | null;
}

function playAlertTone(kind: 'granted' | 'flagged') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'flagged') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, ctx.currentTime);
      osc.frequency.setValueAtTime(420, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    }
  } catch {
    // Optional audio feedback
  }
}

export function SecurityDashboardClient({
  tenant,
  schoolName,
  initialTab = 'overview',
  initialScope = 'all',
  initialStudentIncidents,
  initialStudentAccessLogs,
  initialStudentStats,
  initialStaffIncidents,
  initialStaffAccessLogs,
  initialStaffStats,
  staffAttendanceSummary,
  studentChoices,
  staffChoices,
}: SecurityDashboardClientProps) {
  const [activeTab, setActiveTab] = useState<SecurityTab>(initialTab);
  const [scopeFilter, setScopeFilter] = useState<SecurityScope>(initialScope);

  const [studentIncidents, setStudentIncidents] = useState(initialStudentIncidents);
  const [studentAccessLogs, setStudentAccessLogs] = useState(initialStudentAccessLogs);
  const [studentStats, setStudentStats] = useState(initialStudentStats);

  const [staffIncidents, setStaffIncidents] = useState(initialStaffIncidents);
  const [staffAccessLogs, setStaffAccessLogs] = useState(initialStaffAccessLogs);
  const [staffStats, setStaffStats] = useState(initialStaffStats);

  // Scanner state
  const [facilityName, setFacilityName] = useState<string>(FACILITY_CHECKPOINT_NAMES[0]);
  const [scanAudience, setScanAudience] = useState<'auto' | 'student' | 'staff'>('auto');
  const [scanInput, setScanInput] = useState('');
  const [lastScan, setLastScan] = useState<UnifiedScanResult | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [scanning, setScanning] = useState(false);

  // Filtering state
  const [incidentSearch, setIncidentSearch] = useState('');
  const [incidentStatusFilter, setIncidentStatusFilter] = useState<string>('all');
  const [incidentTypeFilter, setIncidentTypeFilter] = useState<string>('all');

  const [logSearch, setLogSearch] = useState('');
  const [logDecisionFilter, setLogDecisionFilter] = useState<'all' | 'granted' | 'flagged'>('all');
  const [logFacilityFilter, setLogFacilityFilter] = useState<string>('all');

  // Action feedback & transitions
  const [refreshing, startRefreshTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Report missing/stolen modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportScope, setReportScope] = useState<'student' | 'staff'>(
    studentChoices.length > 0 ? 'student' : 'staff',
  );
  const [reportStudentId, setReportStudentId] = useState(studentChoices[0]?.id || '');
  const [reportStaffId, setReportStaffId] = useState(staffChoices[0]?.id || '');
  const [reportType, setReportType] = useState<'lost_report' | 'stolen_report' | 'damaged_report'>(
    'lost_report',
  );
  const [reportLocation, setReportLocation] = useState<string>(FACILITY_CHECKPOINT_NAMES[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const combinedStats = useMemo<SecurityStats>(
    () => ({
      openComplaints: studentStats.openComplaints + staffStats.openComplaints,
      flaggedAttempts: studentStats.flaggedAttempts + staffStats.flaggedAttempts,
      revokedCards: studentStats.revokedCards + staffStats.revokedCards,
      totalScansToday: studentStats.totalScansToday + staffStats.totalScansToday,
    }),
    [studentStats, staffStats],
  );

  const unifiedIncidents = useMemo<UnifiedIncident[]>(() => {
    const stu: UnifiedIncident[] = studentIncidents.map((inc) => ({
      id: inc.id,
      scope: 'student',
      personId: inc.studentId,
      personName: inc.studentName,
      identifier: inc.admissionNumber,
      subtitle: inc.className || 'Student',
      cardSerial: inc.cardSerial,
      incidentType: inc.incidentType,
      status: inc.status,
      facilityName: inc.facilityName,
      description: inc.description,
      autoRevoked: inc.autoRevoked,
      createdAt: inc.createdAt,
    }));
    const stf: UnifiedIncident[] = staffIncidents.map((inc) => ({
      id: inc.id,
      scope: 'staff',
      personId: inc.staffRecordId,
      staffSource: inc.staffSource,
      personName: inc.staffName,
      identifier: inc.employeeId,
      subtitle: [inc.position, inc.department].filter(Boolean).join(' · ') || 'Staff Member',
      cardSerial: inc.cardSerial,
      incidentType: inc.incidentType,
      status: inc.status,
      facilityName: inc.facilityName,
      description: inc.description,
      autoRevoked: inc.autoRevoked,
      createdAt: inc.createdAt,
    }));
    return [...stu, ...stf].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [studentIncidents, staffIncidents]);

  const unifiedLogs = useMemo<UnifiedAccessLog[]>(() => {
    const stu: UnifiedAccessLog[] = studentAccessLogs.map((log) => ({
      id: `stu-${log.id}`,
      scope: 'student',
      personName: log.studentName,
      identifier: log.admissionNumber,
      scannedIdentifier: log.scannedIdentifier,
      cardSerial: log.cardSerial,
      facilityName: log.facilityName,
      decision: log.decision,
      flagReason: log.flagReason,
      createdAt: log.createdAt,
    }));
    const stf: UnifiedAccessLog[] = staffAccessLogs.map((log) => ({
      id: `stf-${log.id}`,
      scope: 'staff',
      personName: log.staffName,
      identifier: log.employeeId,
      scannedIdentifier: log.scannedIdentifier,
      cardSerial: log.cardSerial,
      facilityName: log.facilityName,
      decision: log.decision,
      flagReason: log.flagReason,
      createdAt: log.createdAt,
    }));
    return [...stu, ...stf].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [studentAccessLogs, staffAccessLogs]);

  const filteredIncidents = useMemo(() => {
    const q = incidentSearch.trim().toLowerCase();
    return unifiedIncidents.filter((inc) => {
      if (scopeFilter !== 'all' && inc.scope !== scopeFilter) return false;
      if (incidentStatusFilter !== 'all' && inc.status !== incidentStatusFilter) return false;
      if (incidentTypeFilter !== 'all' && inc.incidentType !== incidentTypeFilter) return false;
      if (q) {
        const hay = `${inc.personName} ${inc.identifier} ${inc.cardSerial || ''} ${inc.description} ${inc.facilityName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedIncidents, scopeFilter, incidentStatusFilter, incidentTypeFilter, incidentSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return unifiedLogs.filter((log) => {
      if (scopeFilter !== 'all' && log.scope !== scopeFilter) return false;
      if (logDecisionFilter !== 'all' && log.decision !== logDecisionFilter) return false;
      if (logFacilityFilter !== 'all' && log.facilityName !== logFacilityFilter) return false;
      if (q) {
        const hay = `${log.personName || ''} ${log.identifier || ''} ${log.scannedIdentifier} ${log.cardSerial || ''} ${log.flagReason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedLogs, scopeFilter, logDecisionFilter, logFacilityFilter, logSearch]);

  function resolveScanAudience(raw: string): 'student' | 'staff' {
    if (scanAudience === 'student' || scanAudience === 'staff') {
      return scanAudience;
    }
    const clean = raw.trim();
    const upper = clean.toUpperCase();
    if (upper.includes('TYPE=STAFF') || upper.includes('STF-')) return 'staff';
    if (upper.includes('TYPE=STUDENT') || upper.includes('CID-')) return 'student';

    const matchStaff = staffChoices.some(
      (s) => s.employeeId.toLowerCase() === clean.toLowerCase(),
    );
    if (matchStaff) return 'staff';

    const matchStudent = studentChoices.some(
      (s) => s.admissionNumber.toLowerCase() === clean.toLowerCase(),
    );
    if (matchStudent) return 'student';

    if (upper.startsWith('EMP') || upper.startsWith('ADM-')) return 'staff';
    return 'student';
  }

  async function reloadWorkspaces() {
    startRefreshTransition(async () => {
      const [stuWs, stfWs] = await Promise.all([
        getCardSecurityWorkspaceAction(tenant),
        getStaffCardSecurityWorkspaceAction(tenant),
      ]);
      if (stuWs.success) {
        setStudentIncidents(stuWs.incidents);
        setStudentAccessLogs(stuWs.accessLogs);
        setStudentStats(stuWs.stats);
      }
      if (stfWs.success) {
        setStaffIncidents(stfWs.incidents);
        setStaffAccessLogs(stfWs.accessLogs);
        setStaffStats(stfWs.stats);
      }
    });
  }

  async function handleCheckpointScan(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = scanInput.trim();
    if (!cleaned || scanning) return;
    setScanning(true);
    setNotice(null);

    const targetScope = resolveScanAudience(cleaned);
    try {
      if (targetScope === 'staff') {
        const res = await scanStaffIdForFacilityAccessAction(tenant, {
          identifier: cleaned,
          facilityName,
        });
        if (!res.success || !res.scan) {
          setNotice({ type: 'err', text: res.message || 'Staff checkpoint scan failed.' });
          return;
        }
        setLastScan({
          scope: 'staff',
          decision: res.scan.decision,
          headline: res.scan.headline,
          reason: res.scan.reason,
          facilityName: res.scan.facilityName,
          scannedAt: res.scan.scannedAt,
          personName: res.scan.staff?.fullName,
          personIdentifier: res.scan.staff?.employeeId,
          personMeta: res.scan.staff
            ? `${res.scan.staff.position} · ${res.scan.staff.department}`
            : undefined,
          cardSerial: res.scan.staff?.cardSerial,
        });
        if (soundOn) playAlertTone(res.scan.decision);
      } else {
        const res = await scanStudentIdForFacilityAccessAction(tenant, {
          identifier: cleaned,
          facilityName,
        });
        if (!res.success || !res.scan) {
          setNotice({ type: 'err', text: res.message || 'Student checkpoint scan failed.' });
          return;
        }
        setLastScan({
          scope: 'student',
          decision: res.scan.decision,
          headline: res.scan.headline,
          reason: res.scan.reason,
          facilityName: res.scan.facilityName,
          scannedAt: res.scan.scannedAt,
          personName: res.scan.student?.fullName,
          personIdentifier: res.scan.student?.admissionNumber,
          personMeta: res.scan.student?.className || undefined,
          cardSerial: res.scan.student?.cardSerial,
        });
        if (soundOn) playAlertTone(res.scan.decision);
      }
      setScanInput('');
      await reloadWorkspaces();
    } finally {
      setScanning(false);
    }
  }

  async function handleIncidentAction(
    incident: UnifiedIncident,
    action: 'acknowledged' | 'reissued' | 'resolved' | 'dismissed',
  ) {
    setBusyId(`${incident.scope}-${incident.id}`);
    setNotice(null);
    try {
      if (incident.scope === 'student') {
        if (action === 'reissued') {
          const issued = await issueStudentIdCardAction(tenant, {
            studentId: incident.personId,
            notes: `Replacement issued after ${incident.incidentType.replace(/_/g, ' ')}`,
          });
          if (!issued.success) {
            setNotice({ type: 'err', text: issued.message });
            return;
          }
          await resolveIdCardIncidentAction(tenant, {
            incidentId: incident.id,
            status: 'reissued',
            resolutionNotes: `Replacement card ${issued.record?.cardSerial || ''} issued`,
          });
          setNotice({ type: 'ok', text: issued.message });
        } else {
          const res = await resolveIdCardIncidentAction(tenant, {
            incidentId: incident.id,
            status: action,
          });
          setNotice({ type: res.success ? 'ok' : 'err', text: res.message });
        }
      } else {
        if (action === 'reissued') {
          if (!incident.staffSource) {
            setNotice({
              type: 'err',
              text: 'Cannot reissue this card because its staff record source is missing. Refresh the security workspace and try again.',
            });
            return;
          }
          const issued = await issueStaffIdCardAction(tenant, {
            staffRecordId: incident.personId,
            staffSource: incident.staffSource,
            employeeId: incident.identifier,
            notes: `Replacement issued after ${incident.incidentType.replace(/_/g, ' ')}`,
          });
          if (!issued.success) {
            setNotice({ type: 'err', text: issued.error || 'Failed to reissue staff ID card.' });
            return;
          }
          await resolveStaffIdCardIncidentAction(tenant, {
            incidentId: incident.id,
            status: 'reissued',
            resolutionNotes: `Replacement staff card ${issued.card?.cardSerial || ''} issued`,
          });
          setNotice({
            type: 'ok',
            text: `Replacement staff badge ${issued.card?.cardSerial || ''} issued successfully.`,
          });
        } else {
          const res = await resolveStaffIdCardIncidentAction(tenant, {
            incidentId: incident.id,
            status: action,
          });
          setNotice({ type: res.success ? 'ok' : 'err', text: res.message });
        }
      }
      await reloadWorkspaces();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReportMissingSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (reportDetails.trim().length < 5) {
      setNotice({ type: 'err', text: 'Please provide at least a short incident description.' });
      return;
    }
    setSubmittingReport(true);
    setNotice(null);
    try {
      if (reportScope === 'student') {
        if (!reportStudentId) {
          setNotice({ type: 'err', text: 'Select a student to report.' });
          return;
        }
        const res = await reportMissingStudentIdCardAction(tenant, {
          studentId: reportStudentId,
          incidentType: reportType,
          lastSeenLocation: reportLocation,
          description: reportDetails.trim(),
        });
        setNotice({ type: res.success ? 'ok' : 'err', text: res.message });
        if (res.success) {
          setShowReportModal(false);
          setReportDetails('');
          await reloadWorkspaces();
        }
      } else {
        const target = staffChoices.find((s) => s.id === reportStaffId);
        if (!target) {
          setNotice({ type: 'err', text: 'Select a staff member to report.' });
          return;
        }
        const res = await reportMissingStaffIdCardAction(tenant, {
          staffRecordId: target.id,
          staffSource: target.source,
          incidentType: reportType,
          lastSeenLocation: reportLocation,
          description: reportDetails.trim(),
        });
        setNotice({ type: res.success ? 'ok' : 'err', text: res.message });
        if (res.success) {
          setShowReportModal(false);
          setReportDetails('');
          await reloadWorkspaces();
        }
      }
    } finally {
      setSubmittingReport(false);
    }
  }

  const incidentBadgeClass = (type: UnifiedIncident['incidentType']) => {
    switch (type) {
      case 'stolen_report':
        return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
      case 'lost_report':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'damaged_report':
        return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
      default:
        return 'bg-rose-600/20 text-rose-300 border-rose-500/40';
    }
  };

  const openAlertTotal = combinedStats.openComplaints + combinedStats.flaggedAttempts;
  const detectedAudienceLabel =
    scanInput.trim().length > 0 && scanAudience === 'auto'
      ? resolveScanAudience(scanInput) === 'staff'
        ? 'Auto-detected: Staff ID'
        : 'Auto-detected: Student ID'
      : null;

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-16">
      {/* Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--accent))] mb-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Campus Security Operations</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[hsl(var(--text-primary))] tracking-tight">
            Security Dashboard
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Central hub for {schoolName} gate check-ins, ID verification, missing or stolen card alerts, and facility access logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-secondary))] inline-flex items-center gap-1.5 hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
          >
            {soundOn ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            Sound {soundOn ? 'On' : 'Muted'}
          </button>
          <button
            type="button"
            onClick={() => void reloadWorkspaces()}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-secondary))] inline-flex items-center gap-1.5 hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
            Refresh
          </button>
          <Link
            href={`/${tenant}/admin/security/checkin`}
            className="px-3.5 py-2 rounded-xl border border-[hsl(var(--accent)/0.35)] bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.2)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <MonitorCheck className="w-4 h-4" />
            Launch Check-In Kiosk
          </Link>
          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Log Missing / Stolen ID
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={cn(
            'p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3',
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300',
          )}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl">
          {[
            { id: 'overview' as SecurityTab, label: 'Overview', icon: LayoutDashboard },
            { id: 'scanner' as SecurityTab, label: 'Gate Scanner', icon: ScanLine },
            {
              id: 'incidents' as SecurityTab,
              label: 'Missing & Flagged IDs',
              icon: ShieldAlert,
              badge: openAlertTotal > 0 ? openAlertTotal : undefined,
            },
            { id: 'logs' as SecurityTab, label: 'Access Logs', icon: ClipboardList },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]',
              )}
            >
              <tab.icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-full text-[10px] font-black',
                    activeTab === tab.id ? 'bg-white text-rose-600' : 'bg-rose-500 text-white',
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {(activeTab === 'incidents' || activeTab === 'logs') && (
          <div className="flex items-center gap-1 p-1 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-xl text-xs font-semibold">
            {(['all', 'student', 'staff'] as SecurityScope[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScopeFilter(s)}
                className={cn(
                  'px-3 py-1.5 rounded-lg capitalize cursor-pointer transition-colors',
                  scopeFilter === s
                    ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))]'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]',
                )}
              >
                {s === 'all' ? 'All People' : s === 'student' ? 'Students' : 'Staff'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Unified KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
          <p className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] font-semibold">
            Staff On Campus
          </p>
          <p className="text-2xl font-black text-emerald-400 mt-1 tabular-nums">
            {staffAttendanceSummary.presentOnCampus}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
            {staffAttendanceSummary.checkedInToday} checked in · {staffAttendanceSummary.checkedOutToday} out
          </p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
          <p className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] font-semibold">
            Gate Scans Today
          </p>
          <p className="text-2xl font-black text-[hsl(var(--accent))] mt-1 tabular-nums">
            {combinedStats.totalScansToday}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
            {studentStats.totalScansToday} student · {staffStats.totalScansToday} staff
          </p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
          <p className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] font-semibold">
            Open Missing / Stolen
          </p>
          <p className="text-2xl font-black text-amber-400 mt-1 tabular-nums">
            {combinedStats.openComplaints}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
            {studentStats.openComplaints} student · {staffStats.openComplaints} staff
          </p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
          <p className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] font-semibold">
            Flagged Attempts
          </p>
          <p className="text-2xl font-black text-rose-400 mt-1 tabular-nums">
            {combinedStats.flaggedAttempts}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
            {studentStats.flaggedAttempts} student · {staffStats.flaggedAttempts} staff
          </p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] col-span-2 lg:col-span-1">
          <p className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))] font-semibold">
            Revoked Cards
          </p>
          <p className="text-2xl font-black text-[hsl(var(--text-primary))] mt-1 tabular-nums">
            {combinedStats.revokedCards}
          </p>
          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
            {studentStats.revokedCards} student · {staffStats.revokedCards} staff
          </p>
        </div>
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Quick Station Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              href={`/${tenant}/admin/security/checkin`}
              className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] transition-all group space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <ExternalLink className="w-4 h-4 text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--accent))]" />
              </div>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Staff &amp; Gate Check-In Kiosk
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Full-screen terminal for badge scan clock-in/clock-out, 4-digit PIN entry, and gate ID verification.
              </p>
            </Link>

            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] transition-all group text-left space-y-2 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <ScanLine className="w-4 h-4 text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--accent))]" />
              </div>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Live ID Checkpoint Scanner
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Verify student or staff QR seals, serials, or IDs at any gate, library, or exam hall with instant alerts.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('incidents')}
              className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] hover:border-rose-500/40 transition-all group text-left space-y-2 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                {openAlertTotal > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                    {openAlertTotal} Open
                  </span>
                )}
              </div>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Missing &amp; Flagged ID Queue
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Track lost/stolen ID complaints, investigate flagged access attempts, revoke badges, and issue replacements.
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  Recent Alerts &amp; Missing ID Complaints
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('incidents')}
                  className="text-xs font-bold text-[hsl(var(--accent))] hover:underline cursor-pointer"
                >
                  View all ({unifiedIncidents.length})
                </button>
              </div>
              <div className="space-y-2.5">
                {unifiedIncidents.slice(0, 6).length === 0 ? (
                  <p className="p-8 text-center text-xs text-[hsl(var(--text-tertiary))] border border-dashed border-[hsl(var(--border))] rounded-xl">
                    No active missing ID reports or flagged checkpoint alerts.
                  </p>
                ) : (
                  unifiedIncidents.slice(0, 6).map((inc) => (
                    <div
                      key={`${inc.scope}-${inc.id}`}
                      className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] flex flex-wrap items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1',
                              inc.scope === 'staff'
                                ? 'bg-indigo-500/15 text-indigo-300'
                                : 'bg-sky-500/15 text-sky-300',
                            )}
                          >
                            {inc.scope === 'staff' ? <Users className="w-2.5 h-2.5" /> : <GraduationCap className="w-2.5 h-2.5" />}
                            {inc.scope}
                          </span>
                          <span className="text-xs font-bold text-[hsl(var(--text-primary))]">
                            {inc.personName}
                          </span>
                          <span className="text-[11px] font-mono text-[hsl(var(--text-tertiary))]">
                            {inc.identifier}
                          </span>
                        </div>
                        <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-1">
                          {inc.description}
                        </p>
                        <p className="text-[10px] text-[hsl(var(--text-tertiary))]">
                          {inc.facilityName || 'Campus'} · {new Date(inc.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border shrink-0',
                          incidentBadgeClass(inc.incidentType),
                        )}
                      >
                        {inc.incidentType.replace(/_/g, ' ')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="xl:col-span-5 glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Latest Gate Activity
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('logs')}
                  className="text-xs font-bold text-[hsl(var(--accent))] hover:underline cursor-pointer"
                >
                  Full log
                </button>
              </div>
              <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                {unifiedLogs.slice(0, 7).length === 0 ? (
                  <p className="p-8 text-center text-xs text-[hsl(var(--text-tertiary))] border border-dashed border-[hsl(var(--border))] rounded-xl">
                    No checkpoint scans recorded yet.
                  </p>
                ) : (
                  unifiedLogs.slice(0, 7).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-[hsl(var(--text-primary))] truncate">
                          {log.personName || log.scannedIdentifier}
                          <span className="ml-1.5 text-[10px] font-semibold uppercase text-[hsl(var(--text-tertiary))]">
                            ({log.scope})
                          </span>
                        </p>
                        <p className="text-[10px] text-[hsl(var(--text-tertiary))] truncate">
                          {log.facilityName} · {new Date(log.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0',
                          log.decision === 'granted'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400',
                        )}
                      >
                        {log.decision}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Direct Links to ID Card Issuance Modules & Verification */}
          <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[hsl(var(--text-secondary))]">
              Looking to design or bulk print ID cards? Issuance stays in HR &amp; Student directories.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/${tenant}/admin/students`}
                className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] font-bold text-[hsl(var(--text-primary))]"
              >
                Student Directory &amp; IDs
              </Link>
              <Link
                href={`/${tenant}/admin/staff/id-cards`}
                className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] font-bold text-[hsl(var(--text-primary))]"
              >
                Staff ID Cards Hub
              </Link>
              <Link
                href={`/${tenant}/verify`}
                target="_blank"
                className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] font-bold text-[hsl(var(--text-primary))] inline-flex items-center gap-1"
              >
                Public Verify
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* SCANNER TAB */}
      {activeTab === 'scanner' && (
        <div className="space-y-5">
          <div className="glass-card p-6 rounded-2xl space-y-5 border border-[hsl(var(--accent)/0.25)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[hsl(var(--accent))]" />
                  Unified Gate &amp; Facility Checkpoint Scanner
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                  Scan student or staff QR seals, serials (<code className="font-mono">CID-...</code> /{' '}
                  <code className="font-mono">STF-...</code>), admission numbers, or employee IDs.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[hsl(var(--bg-tertiary))] rounded-xl border border-[hsl(var(--border))] text-xs font-bold">
                {(['auto', 'student', 'staff'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setScanAudience(mode)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg capitalize cursor-pointer',
                      scanAudience === mode
                        ? 'bg-[hsl(var(--accent))] text-white'
                        : 'text-[hsl(var(--text-secondary))]',
                    )}
                  >
                    {mode === 'auto' ? 'Auto-Detect' : mode}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCheckpointScan} className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <label className="block text-[11px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                  Checkpoint / Facility
                </label>
                <select
                  value={facilityName}
                  onChange={(e) => setFacilityName(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {FACILITY_CHECKPOINT_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-6">
                <label className="block text-[11px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                  Scan QR URL, Serial, Admission # or Staff ID
                </label>
                <input
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="CID-2026-..., STF-2026-..., Admission #, or Employee ID"
                  className="w-full h-11 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))]"
                />
                {detectedAudienceLabel && (
                  <p className="text-[11px] text-[hsl(var(--accent))] font-semibold mt-1">
                    {detectedAudienceLabel}
                  </p>
                )}
              </div>
              <div className="md:col-span-2 flex items-start md:pt-5">
                <button
                  type="submit"
                  disabled={scanning || !scanInput.trim()}
                  className="w-full h-11 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
                  Verify
                </button>
              </div>
            </form>

            {lastScan && (
              <div
                className={cn(
                  'rounded-2xl border-2 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                  lastScan.decision === 'granted'
                    ? 'border-emerald-500/60 bg-emerald-500/10'
                    : 'border-rose-500 bg-rose-500/15',
                )}
              >
                <div className="flex items-start gap-3">
                  {lastScan.decision === 'granted' ? (
                    <ShieldCheck className="w-8 h-8 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Ban className="w-8 h-8 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-black uppercase',
                          lastScan.scope === 'staff'
                            ? 'bg-indigo-500/20 text-indigo-200'
                            : 'bg-sky-500/20 text-sky-200',
                        )}
                      >
                        {lastScan.scope}
                      </span>
                      <p
                        className={cn(
                          'text-sm font-black uppercase tracking-wide',
                          lastScan.decision === 'granted' ? 'text-emerald-300' : 'text-rose-200',
                        )}
                      >
                        {lastScan.headline}
                      </p>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-primary))]">{lastScan.reason}</p>
                    {lastScan.personName && (
                      <p className="text-xs font-mono text-[hsl(var(--text-secondary))]">
                        {lastScan.personName} · {lastScan.personIdentifier}
                        {lastScan.personMeta ? ` · ${lastScan.personMeta}` : ''}
                        {lastScan.cardSerial ? ` · Serial ${lastScan.cardSerial}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider shrink-0 self-start sm:self-center',
                    lastScan.decision === 'granted'
                      ? 'bg-emerald-500 text-white'
                      : 'bg-rose-600 text-white',
                  )}
                >
                  {lastScan.decision === 'granted' ? 'ALLOW ENTRY' : 'FLAG & HOLD'}
                </span>
              </div>
            )}
          </div>

          <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Dedicated Staff Attendance Check-In Terminal
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Need clock-in / clock-out recording with fullscreen badge scanning or 4-digit PIN entry?
              </p>
            </div>
            <Link
              href={`/${tenant}/admin/security/checkin`}
              className="px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold inline-flex items-center gap-2 shrink-0 hover:opacity-90"
            >
              <MonitorCheck className="w-4 h-4" />
              Open Check-In Kiosk
            </Link>
          </div>
        </div>
      )}

      {/* INCIDENTS TAB */}
      {activeTab === 'incidents' && (
        <div className="space-y-4">
          <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={incidentSearch}
                onChange={(e) => setIncidentSearch(e.target.value)}
                placeholder="Search name, ID, card serial, description..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
              />
            </div>
            <select
              value={incidentStatusFilter}
              onChange={(e) => setIncidentStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="reissued">Reissued</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
            <select
              value={incidentTypeFilter}
              onChange={(e) => setIncidentTypeFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
            >
              <option value="all">All Types</option>
              <option value="lost_report">Lost Report</option>
              <option value="stolen_report">Stolen Report</option>
              <option value="damaged_report">Damaged Report</option>
              <option value="flagged_access_attempt">Flagged Gate Attempt</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredIncidents.length === 0 ? (
              <div className="glass-card p-10 text-center text-xs text-[hsl(var(--text-tertiary))] rounded-2xl border border-dashed border-[hsl(var(--border))]">
                No missing ID complaints or flagged attempts match your current filters.
              </div>
            ) : (
              filteredIncidents.map((inc) => {
                const rowKey = `${inc.scope}-${inc.id}`;
                const isBusy = busyId === rowKey;
                return (
                  <div
                    key={rowKey}
                    className="glass-card rounded-2xl border border-[hsl(var(--border))] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[hsl(var(--text-primary))] flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1',
                              inc.scope === 'staff'
                                ? 'bg-indigo-500/15 text-indigo-300'
                                : 'bg-sky-500/15 text-sky-300',
                            )}
                          >
                            {inc.scope === 'staff' ? (
                              <Users className="w-3 h-3" />
                            ) : (
                              <GraduationCap className="w-3 h-3" />
                            )}
                            {inc.scope}
                          </span>
                          <span>{inc.personName}</span>
                          <span className="text-xs font-mono text-[hsl(var(--text-tertiary))]">
                            {inc.identifier}
                          </span>
                          {inc.cardSerial && (
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]">
                              {inc.cardSerial}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                          {inc.subtitle ? `${inc.subtitle} · ` : ''}
                          {inc.facilityName || 'School Registry'} ·{' '}
                          {new Date(inc.createdAt).toLocaleString()}
                          {inc.autoRevoked ? ' · Card auto-revoked' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border',
                            incidentBadgeClass(inc.incidentType),
                          )}
                        >
                          {inc.incidentType.replace(/_/g, ' ')}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]">
                          {inc.status}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                      {inc.description}
                    </p>

                    {(inc.status === 'open' || inc.status === 'acknowledged') && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {inc.status === 'open' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleIncidentAction(inc, 'acknowledged')}
                            className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-[11px] font-semibold hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncidentAction(inc, 'reissued')}
                          className="px-2.5 py-1.5 rounded-lg bg-[hsl(var(--accent))] text-white text-[11px] font-bold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          Issue Replacement Card
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncidentAction(inc, 'resolved')}
                          className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold hover:bg-emerald-500/10 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncidentAction(inc, 'dismissed')}
                          className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] text-[11px] font-semibold hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ACCESS LOGS TAB */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search person, ID, card serial, or flag reason..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
              />
            </div>
            <select
              value={logDecisionFilter}
              onChange={(e) => setLogDecisionFilter(e.target.value as 'all' | 'granted' | 'flagged')}
              className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
            >
              <option value="all">All Decisions</option>
              <option value="granted">Granted</option>
              <option value="flagged">Flagged</option>
            </select>
            <select
              value={logFacilityFilter}
              onChange={(e) => setLogFacilityFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
            >
              <option value="all">All Checkpoints</option>
              {FACILITY_CHECKPOINT_NAMES.map((cp) => (
                <option key={cp} value={cp}>
                  {cp}
                </option>
              ))}
            </select>
          </div>

          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)] text-[hsl(var(--text-tertiary))] uppercase text-[10px]">
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Person / Scanned Token</th>
                    <th className="py-3 px-4">Checkpoint</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-4 text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[hsl(var(--text-tertiary))]">
                        No checkpoint scans match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.3)]">
                        <td className="py-3 px-4 whitespace-nowrap text-[hsl(var(--text-secondary))]">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                              log.scope === 'staff'
                                ? 'bg-indigo-500/15 text-indigo-300'
                                : 'bg-sky-500/15 text-sky-300',
                            )}
                          >
                            {log.scope}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-[hsl(var(--text-primary))]">
                            {log.personName || log.scannedIdentifier}
                          </p>
                          <p className="text-[10px] font-mono text-[hsl(var(--text-tertiary))]">
                            {log.cardSerial || log.identifier || log.scannedIdentifier}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-semibold text-[hsl(var(--text-secondary))]">
                          {log.facilityName}
                        </td>
                        <td className="py-3 px-4 text-[11px]">
                          {log.flagReason ? (
                            <span className="text-rose-400 font-medium">{log.flagReason}</span>
                          ) : (
                            <span className="text-[hsl(var(--text-tertiary))]">Verified OK</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={cn(
                              'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase',
                              log.decision === 'granted'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400',
                            )}
                          >
                            {log.decision}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Report Missing / Stolen ID Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-card rounded-2xl border border-[hsl(var(--border))] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Log Missing / Stolen ID Complaint
              </h3>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleReportMissingSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                {(['student', 'staff'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setReportScope(s)}
                    className={cn(
                      'py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer',
                      reportScope === s
                        ? 'bg-[hsl(var(--accent))] text-white'
                        : 'text-[hsl(var(--text-secondary))]',
                    )}
                  >
                    {s} ID
                  </button>
                ))}
              </div>

              {reportScope === 'student' ? (
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Student
                  </label>
                  <select
                    value={reportStudentId}
                    onChange={(e) => setReportStudentId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  >
                    {studentChoices.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.fullName} ({st.admissionNumber})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Staff Member
                  </label>
                  <select
                    value={reportStaffId}
                    onChange={(e) => setReportStaffId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  >
                    {staffChoices.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeId})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Complaint Type
                </label>
                <select
                  value={reportType}
                  onChange={(e) =>
                    setReportType(e.target.value as 'lost_report' | 'stolen_report' | 'damaged_report')
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                >
                  <option value="lost_report">Lost Card (Auto-Revoke)</option>
                  <option value="stolen_report">Stolen Card (Auto-Revoke &amp; Security Hold)</option>
                  <option value="damaged_report">Damaged Card (Queue Replacement)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Reported / Last Seen Location
                </label>
                <select
                  value={reportLocation}
                  onChange={(e) => setReportLocation(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                >
                  {FACILITY_CHECKPOINT_NAMES.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Description
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Details reported by student, staff member, guardian, or duty officer..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {submittingReport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Log &amp; Flag Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
