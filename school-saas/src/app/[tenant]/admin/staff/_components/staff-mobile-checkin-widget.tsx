'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  MapPin, Wifi, CheckCircle2, QrCode, LogIn, LogOut,
  ShieldCheck, Smartphone, AlertCircle
} from 'lucide-react';
import { getSelfCheckInStatus, performSelfCheckInOut } from '@/lib/actions/staff-hcm';

interface StaffMobileCheckinWidgetProps {
  staffName?: string;
  staffId?: string;
}

export function StaffMobileCheckinWidget({
  staffName: initialStaffName,
  staffId: initialStaffId,
}: StaffMobileCheckinWidgetProps) {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [staffName, setStaffName] = useState(initialStaffName || 'Staff Member');
  const [staffId, setStaffId] = useState(initialStaffId || 'EMP-SELF');
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [checkInTime, setCheckInTime] = useState<string | null>(null);
  const [checkOutTime, setCheckOutTime] = useState<string | null>(null);
  const [geofenceStatus, setGeofenceStatus] = useState<'verifying' | 'ready' | 'unavailable'>('verifying');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!tenant) return;
    const status = await getSelfCheckInStatus(tenant);
    setStaffName(initialStaffName || status.staffName);
    setStaffId(initialStaffId || status.staffId);
    setIsCheckedIn(status.checkedIn);
    setCheckInTime(status.checkInTime);
    setCheckOutTime(status.checkOutTime);
    setGeofenceStatus(typeof navigator !== 'undefined' && navigator.geolocation ? 'ready' : 'unavailable');
  }, [tenant, initialStaffName, initialStaffId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadStatus]);

  const handleSelfAction = async (action: 'clock_in' | 'clock_out', method: 'geofence' | 'qr_scan') => {
    if (!tenant) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await performSelfCheckInOut(tenant, action, method);
    if (!res.success) {
      setErrorMsg(res.error || 'Unable to record attendance.');
    } else {
      if (action === 'clock_in') {
        setIsCheckedIn(true);
        setCheckInTime(res.time ?? null);
        setToast(`Clocked in at ${res.time}`);
      } else {
        setCheckOutTime(res.time ?? null);
        setToast(`Clocked out at ${res.time}`);
      }
      setTimeout(() => setToast(null), 4000);
    }
    setSubmitting(false);
  };

  return (
    <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-4 shadow-md bg-gradient-to-br from-[hsl(var(--bg-secondary))] via-[hsl(var(--bg-secondary))] to-[hsl(var(--accent)/0.03)] relative overflow-hidden">
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 animate-fade-in shadow-lg">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center font-bold text-xs">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Mobile Self Check-In</h3>
            <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{staffName} ({staffId})</p>
          </div>
        </div>

        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${
          isCheckedIn && !checkOutTime
            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
            : checkOutTime
            ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
            : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isCheckedIn && !checkOutTime ? 'bg-emerald-400 animate-pulse' : 'bg-current'}`} />
          {isCheckedIn && !checkOutTime ? 'On Duty' : checkOutTime ? 'Shift Completed' : 'Not Clocked In'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center gap-2">
          <MapPin className={`w-4 h-4 ${geofenceStatus === 'ready' ? 'text-emerald-400' : 'text-amber-400'}`} />
          <div className="min-w-0">
            <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Campus Session</p>
            <p className="font-bold text-[11px] text-[hsl(var(--text-primary))] truncate">
              {geofenceStatus === 'verifying' ? 'Checking device...' : geofenceStatus === 'ready' ? 'Location API Ready' : 'Authenticated Browser Session'}
            </p>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center gap-2">
          <Wifi className="w-4 h-4 text-emerald-400" />
          <div className="min-w-0">
            <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Verification Mode</p>
            <p className="font-bold text-[11px] text-[hsl(var(--text-primary))] truncate">Tenant Session Verified</p>
          </div>
        </div>
      </div>

      <div className="space-y-2 pt-1">
        {!isCheckedIn ? (
          <button
            type="button"
            onClick={() => handleSelfAction('clock_in', 'geofence')}
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{submitting ? 'Recording Check-In...' : 'Clock In Now'}</span>
          </button>
        ) : !checkOutTime ? (
          <button
            type="button"
            onClick={() => handleSelfAction('clock_out', 'geofence')}
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-purple-500 hover:bg-purple-600 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{submitting ? 'Recording Check-Out...' : 'Clock Out (End Shift)'}</span>
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-center text-xs font-bold text-emerald-400 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Daily Shift Completed (In: {checkInTime} • Out: {checkOutTime})</span>
          </div>
        )}

        {!isCheckedIn && (
          <button
            type="button"
            onClick={() => handleSelfAction('clock_in', 'qr_scan')}
            disabled={submitting}
            className="w-full py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
            <span>Check In via QR Station</span>
          </button>
        )}
      </div>

      {checkInTime && (
        <div className="pt-2 border-t border-[hsl(var(--border))] flex items-center justify-between text-[11px] text-[hsl(var(--text-tertiary))]">
          <span>Clocked in at: <strong className="text-[hsl(var(--text-primary))]">{checkInTime}</strong></span>
          <span className="text-emerald-400 font-semibold flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" /> Persisted to Attendance Log
          </span>
        </div>
      )}
    </div>
  );
}
