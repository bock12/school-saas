'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  QrCode,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Hash,
  AlertCircle,
  Loader2,
  ScanLine,
  Ban,
} from 'lucide-react';
import {
  getStaffAttendanceWorkspace,
  recordStaffAttendanceEvent,
  type StaffAttendanceViewRecord,
} from '@/lib/actions/staff-hcm';
import { scanStudentIdForFacilityAccessAction } from '@/lib/actions/student-id-card';
import { scanStaffIdForFacilityAccessAction } from '@/lib/actions/staff-id-card';
import { FACILITY_CHECKPOINT_NAMES } from '@/lib/types/student-id-card';

type KioskMode = 'scan' | 'pin' | 'gate';

export default function SecurityCheckInKioskPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [currentTime, setCurrentTime] = useState('');
  const [currentDate, setCurrentDate] = useState('');
  const [inputVal, setInputVal] = useState('');
  const [pinBuffer, setPinBuffer] = useState('');
  const [activeMode, setActiveMode] = useState<KioskMode>('scan');
  const [gateAudience, setGateAudience] = useState<'student' | 'staff'>('student');
  const [checkpoint, setCheckpoint] = useState<string>(FACILITY_CHECKPOINT_NAMES[0]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [confirmedStaff, setConfirmedStaff] = useState<{
    staffName: string;
    staffId: string;
    position: string;
    initials: string;
    action: 'clock_in' | 'clock_out';
    time: string;
    punctuality: 'Early' | 'On Time' | 'Late';
  } | null>(null);

  const [gateResult, setGateResult] = useState<{
    decision: 'granted' | 'flagged';
    headline: string;
    reason: string;
    personLabel?: string;
  } | null>(null);

  const [staffList, setStaffList] = useState<StaffAttendanceViewRecord[]>([]);
  const scanInputRef = useRef<HTMLInputElement>(null);

  const loadRoster = useCallback(async () => {
    if (!tenant) return;
    const res = await getStaffAttendanceWorkspace(tenant);
    if (res.success) {
      setStaffList(res.records);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRoster();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadRoster]);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
      );
      setCurrentDate(
        now.toLocaleDateString([], {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if ((activeMode === 'scan' || activeMode === 'gate') && !confirmedStaff && !gateResult) {
      scanInputRef.current?.focus();
    }
  }, [activeMode, confirmedStaff, gateResult]);

  useEffect(() => {
    if (confirmedStaff || gateResult) {
      const timer = setTimeout(() => {
        setConfirmedStaff(null);
        setGateResult(null);
        setInputVal('');
        setPinBuffer('');
      }, 3800);
      return () => clearTimeout(timer);
    }
  }, [confirmedStaff, gateResult]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  const handleProcessVerification = async (identifier: string) => {
    const cleanId = identifier.trim();
    if (!cleanId || submitting) return;
    setErrorBanner(null);
    setSubmitting(true);

    try {
      const res = await recordStaffAttendanceEvent(tenant, {
        identifier: cleanId,
        action: 'toggle',
        method: 'qr_scan',
        deviceNode: `Security Check-In Kiosk (${checkpoint})`,
      });

      if (!res.success || !res.event) {
        setErrorBanner(res.error || `No employee record found matching "${cleanId}".`);
        setInputVal('');
        setPinBuffer('');
        return;
      }

      const parts = res.event.staffName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
          : res.event.staffName.slice(0, 2).toUpperCase();

      setConfirmedStaff({
        staffName: res.event.staffName,
        staffId: res.event.staffId,
        position: res.event.position,
        initials,
        action: res.event.action === 'check_in' ? 'clock_in' : 'clock_out',
        time: res.event.time,
        punctuality: res.event.punctuality,
      });
      await loadRoster();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGateVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = inputVal.trim();
    if (!cleanId || submitting) return;
    setErrorBanner(null);
    setSubmitting(true);

    try {
      if (gateAudience === 'staff') {
        const res = await scanStaffIdForFacilityAccessAction(tenant, {
          identifier: cleanId,
          facilityName: checkpoint,
        });
        if (!res.success || !res.scan) {
          setErrorBanner(res.message || 'Gate verification failed.');
          return;
        }
        setGateResult({
          decision: res.scan.decision,
          headline: res.scan.headline,
          reason: res.scan.reason,
          personLabel: res.scan.staff
            ? `${res.scan.staff.fullName} · ${res.scan.staff.employeeId}`
            : undefined,
        });
      } else {
        const res = await scanStudentIdForFacilityAccessAction(tenant, {
          identifier: cleanId,
          facilityName: checkpoint,
        });
        if (!res.success || !res.scan) {
          setErrorBanner(res.message || 'Gate verification failed.');
          return;
        }
        setGateResult({
          decision: res.scan.decision,
          headline: res.scan.headline,
          reason: res.scan.reason,
          personLabel: res.scan.student
            ? `${res.scan.student.fullName} · ${res.scan.student.admissionNumber}`
            : undefined,
        });
      }
      setInputVal('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleProcessVerification(inputVal);
  };

  const handlePinDigit = (digit: string) => {
    if (pinBuffer.length < 4) {
      const newPin = pinBuffer + digit;
      setPinBuffer(newPin);
      if (newPin.length === 4) {
        void handleProcessVerification(newPin);
      }
    }
  };

  const handlePinBackspace = () => {
    setPinBuffer((prev) => prev.slice(0, -1));
  };

  const presentCount = staffList.filter((s) => s.status === 'Present' && !s.checkOut).length;
  const awaitingCount = staffList.filter((s) => !s.checkIn).length;

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] flex flex-col justify-between p-4 sm:p-8 select-none relative overflow-hidden">
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4 z-10">
        <div className="flex items-center gap-3">
          <Link
            href={`/${tenant}/admin/security`}
            className="w-10 h-10 rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center transition-colors shadow-sm"
            title="Back to Security Dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <h1 className="text-base sm:text-lg font-black tracking-tight uppercase">
                Security Check-In &amp; Gate Kiosk
              </h1>
            </div>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">{checkpoint} Station</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-xl sm:text-2xl font-mono font-black text-[hsl(var(--accent))] tracking-wider">
              {currentTime}
            </p>
            <p className="text-xs text-[hsl(var(--text-tertiary))] font-medium">{currentDate}</p>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2.5 rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] transition-colors shadow-sm cursor-pointer"
            title="Toggle Fullscreen Mode"
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="my-auto py-8 max-w-2xl mx-auto w-full z-10 space-y-4">
        {errorBanner && (
          <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button type="button" onClick={() => setErrorBanner(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {confirmedStaff ? (
          <div className="glass-card p-8 rounded-3xl border-2 border-emerald-500/40 bg-gradient-to-b from-emerald-500/15 via-[hsl(var(--bg-secondary))] to-[hsl(var(--bg-secondary))] shadow-2xl text-center space-y-5">
            <div className="w-20 h-20 rounded-3xl bg-emerald-500 text-white flex items-center justify-center text-3xl font-black mx-auto shadow-lg">
              {confirmedStaff.initials}
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                <h2 className="text-2xl sm:text-3xl font-black">
                  {confirmedStaff.action === 'clock_in' ? 'Welcome & Clocked In!' : 'Clocked Out!'}
                </h2>
              </div>
              <p className="text-lg font-bold text-[hsl(var(--accent))]">{confirmedStaff.staffName}</p>
              <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono">
                {confirmedStaff.staffId} • {confirmedStaff.position}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] flex items-center justify-around text-xs max-w-md mx-auto">
              <div>
                <span className="text-[hsl(var(--text-tertiary))] uppercase text-[10px] font-bold block">
                  Timestamp
                </span>
                <span className="font-mono font-bold text-sm">{confirmedStaff.time}</span>
              </div>
              <div className="h-8 w-px bg-[hsl(var(--border))]" />
              <div>
                <span className="text-[hsl(var(--text-tertiary))] uppercase text-[10px] font-bold block">
                  Punctuality
                </span>
                <span
                  className={`font-bold text-sm ${
                    confirmedStaff.punctuality === 'Late' ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {confirmedStaff.punctuality}
                </span>
              </div>
            </div>
          </div>
        ) : gateResult ? (
          <div
            className={`glass-card p-8 rounded-3xl border-2 shadow-2xl text-center space-y-4 ${
              gateResult.decision === 'granted'
                ? 'border-emerald-500/50 bg-emerald-500/10'
                : 'border-rose-500 bg-rose-500/15'
            }`}
          >
            {gateResult.decision === 'granted' ? (
              <ShieldCheck className="w-16 h-16 text-emerald-400 mx-auto" />
            ) : (
              <Ban className="w-16 h-16 text-rose-400 mx-auto" />
            )}
            <h2
              className={`text-2xl font-black uppercase ${
                gateResult.decision === 'granted' ? 'text-emerald-300' : 'text-rose-200'
              }`}
            >
              {gateResult.headline}
            </h2>
            <p className="text-sm text-[hsl(var(--text-primary))]">{gateResult.reason}</p>
            {gateResult.personLabel && (
              <p className="text-xs font-mono text-[hsl(var(--text-secondary))]">
                {gateResult.personLabel}
              </p>
            )}
          </div>
        ) : (
          <div className="glass-card p-6 sm:p-10 rounded-3xl border border-[hsl(var(--border))] shadow-2xl space-y-6">
            <div className="flex items-center justify-center gap-1 p-1 bg-[hsl(var(--bg-tertiary))] rounded-2xl border border-[hsl(var(--border))] max-w-md mx-auto">
              {[
                { id: 'scan' as KioskMode, label: 'Staff Clock', icon: QrCode },
                { id: 'pin' as KioskMode, label: '4-Digit PIN', icon: Hash },
                { id: 'gate' as KioskMode, label: 'Gate ID Check', icon: ScanLine },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveMode(m.id);
                    setErrorBanner(null);
                  }}
                  className={`flex-1 py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    activeMode === m.id
                      ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                      : 'text-[hsl(var(--text-secondary))]'
                  }`}
                >
                  <m.icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {activeMode === 'scan' && (
              <div className="space-y-6 text-center">
                <div className="w-24 h-24 rounded-3xl bg-[hsl(var(--accent)/0.1)] border-2 border-dashed border-[hsl(var(--accent)/0.5)] flex items-center justify-center text-[hsl(var(--accent))] mx-auto">
                  <QrCode className="w-12 h-12" />
                </div>
                <div>
                  <h3 className="text-xl font-black">Scan Staff Badge or Enter ID</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">
                    Enter your employee ID or full name to record check-in / check-out
                  </p>
                </div>
                <form onSubmit={handleScanSubmit} className="max-w-md mx-auto relative">
                  <input
                    ref={scanInputRef}
                    type="text"
                    placeholder="Scan Badge or Type Staff ID..."
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    className="w-full h-14 pl-12 pr-28 rounded-2xl bg-[hsl(var(--bg-tertiary))] border-2 border-[hsl(var(--accent)/0.3)] focus:border-[hsl(var(--accent))] text-center text-base font-mono font-bold focus:outline-none"
                  />
                  <QrCode className="absolute left-4 top-1/2 -translate-y-1/2 w-6 h-6 text-[hsl(var(--accent))]" />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Enter
                  </button>
                </form>
              </div>
            )}

            {activeMode === 'pin' && (
              <div className="space-y-6 text-center max-w-sm mx-auto">
                <div className="space-y-1">
                  <h3 className="text-lg font-black">Enter Last 4 Digits of Staff ID</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Quick keypad attendance verification
                  </p>
                </div>
                <div className="flex items-center justify-center gap-4 py-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`w-4 h-4 rounded-full border-2 ${
                        pinBuffer.length > idx
                          ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] scale-110'
                          : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))]'
                      }`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        if (k === 'C') setPinBuffer('');
                        else if (k === '⌫') handlePinBackspace();
                        else handlePinDigit(k);
                      }}
                      className="h-14 rounded-2xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--accent))] hover:text-white border border-[hsl(var(--border))] text-lg font-black transition-all cursor-pointer"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeMode === 'gate' && (
              <div className="space-y-5 text-center">
                <div className="space-y-1">
                  <h3 className="text-xl font-black">Verify Campus Gate ID Card</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Checks active card status and flags lost, stolen, or revoked IDs immediately
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md mx-auto text-left">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                      Checkpoint
                    </span>
                    <select
                      value={checkpoint}
                      onChange={(e) => setCheckpoint(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
                    >
                      {FACILITY_CHECKPOINT_NAMES.map((cp) => (
                        <option key={cp} value={cp}>
                          {cp}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                      ID Type
                    </span>
                    <select
                      value={gateAudience}
                      onChange={(e) => setGateAudience(e.target.value as 'student' | 'staff')}
                      className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold"
                    >
                      <option value="student">Student ID Card</option>
                      <option value="staff">Staff ID Card</option>
                    </select>
                  </label>
                </div>
                <form onSubmit={handleGateVerify} className="max-w-md mx-auto relative">
                  <input
                    ref={scanInputRef}
                    type="text"
                    placeholder={
                      gateAudience === 'staff'
                        ? 'Scan STF-... or Employee ID'
                        : 'Scan CID-... or Admission #'
                    }
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    className="w-full h-14 pl-12 pr-28 rounded-2xl bg-[hsl(var(--bg-tertiary))] border-2 border-[hsl(var(--accent)/0.3)] focus:border-[hsl(var(--accent))] text-center text-base font-mono font-bold focus:outline-none"
                  />
                  <ScanLine className="absolute left-4 top-1/2 -translate-y-1/2 w-6 h-6 text-[hsl(var(--accent))]" />
                  <button
                    type="submit"
                    disabled={submitting || !inputVal.trim()}
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Verify
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-[hsl(var(--border))] pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[hsl(var(--text-tertiary))] z-10">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>{loading ? 'Syncing campus roster...' : 'Live Security Check-In Terminal'}</span>
        </div>
        <div className="flex items-center gap-4 font-mono">
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <span>
                Staff On Campus: <strong className="text-emerald-400">{presentCount}</strong>
              </span>
              <span>•</span>
              <span>
                Awaiting: <strong className="text-[hsl(var(--text-primary))]">{awaitingCount}</strong>
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
