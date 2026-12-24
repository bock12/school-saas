'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Search, Clock, CheckCircle2, AlertTriangle, UserCheck,
  QrCode, LogIn, LogOut, X, Edit2, Loader2, AlertCircle
} from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffAttendanceWorkspace,
  recordStaffAttendanceEvent,
  overrideStaffAttendanceRecord,
  markRemainingStaffPresent,
  type StaffAttendanceViewRecord,
} from '@/lib/actions/staff-hcm';

export default function StaffAttendancePage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [attendanceList, setAttendanceList] = useState<StaffAttendanceViewRecord[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [activeTab, setActiveTab] = useState<'roster' | 'kiosk'>('roster');

  const [kioskInputId, setKioskInputId] = useState('');
  const [kioskFeedback, setKioskFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [editingRecord, setEditingRecord] = useState<StaffAttendanceViewRecord | null>(null);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editStatus, setEditStatus] = useState<StaffAttendanceViewRecord['status']>('Present');
  const [editPunctuality, setEditPunctuality] = useState<StaffAttendanceViewRecord['punctuality']>('On Time');
  const [editNotes, setEditNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffAttendanceWorkspace(tenant, selectedDate);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load staff attendance.');
    } else {
      setAttendanceList(res.records);
      setDepartments(res.departments);
    }
    setLoading(false);
  }, [tenant, selectedDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleClockAction = async (staffId: string, action: 'clock_in' | 'clock_out' | 'toggle') => {
    setSubmittingId(staffId);
    setKioskFeedback(null);
    const res = await recordStaffAttendanceEvent(tenant, {
      identifier: staffId,
      action,
      date: selectedDate,
      method: activeTab === 'kiosk' ? 'qr_scan' : 'manual',
    });
    if (!res.success || !res.event) {
      setKioskFeedback({ type: 'error', message: res.error || 'Unable to record attendance.' });
    } else {
      setKioskFeedback({
        type: 'success',
        message: `${res.event.staffName} (${res.event.staffId}) ${res.event.action === 'check_in' ? 'clocked in' : 'clocked out'} at ${res.event.time} • ${res.event.punctuality}`,
      });
      await loadData();
    }
    setSubmittingId(null);
  };

  const handleKioskScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = kioskInputId.trim();
    if (!query) return;
    await handleClockAction(query, 'toggle');
    setKioskInputId('');
  };

  const openEditModal = (record: StaffAttendanceViewRecord) => {
    setEditingRecord(record);
    setEditCheckIn(record.checkIn || '08:00 AM');
    setEditCheckOut(record.checkOut || '');
    setEditStatus(record.status);
    setEditPunctuality(record.punctuality);
    setEditNotes(record.notes || '');
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSubmittingId(editingRecord.staffId);
    const res = await overrideStaffAttendanceRecord(tenant, {
      staffId: editingRecord.staffId,
      staffName: editingRecord.name,
      department: editingRecord.department,
      date: selectedDate,
      checkInTime: editCheckIn,
      checkOutTime: editCheckOut,
      status: editStatus,
      punctuality: editPunctuality,
      notes: editNotes,
    });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to save override.');
    } else {
      setEditingRecord(null);
      await loadData();
    }
    setSubmittingId(null);
  };

  const handleMarkAllRemainingPresent = async () => {
    setSubmittingId('bulk');
    const res = await markRemainingStaffPresent(tenant, selectedDate);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to mark remaining present.');
    } else {
      await loadData();
    }
    setSubmittingId(null);
  };

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendanceList.filter((row) => {
      const matchDept = departmentFilter === 'All' || row.department === departmentFilter;
      const matchStatus = statusFilter === 'All' || row.status === statusFilter;
      const matchSearch =
        !q ||
        row.name.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q) ||
        row.staffId.toLowerCase().includes(q) ||
        row.department.toLowerCase().includes(q);
      return matchDept && matchStatus && matchSearch;
    });
  }, [attendanceList, departmentFilter, statusFilter, search]);

  const presentCount = attendanceList.filter((s) => s.status === 'Present').length;
  const onLeaveCount = attendanceList.filter((s) => s.status === 'On Leave').length;
  const lateCount = attendanceList.filter((s) => s.punctuality === 'Late').length;
  const checkedOutCount = attendanceList.filter((s) => Boolean(s.checkOut)).length;
  const attendanceRate = attendanceList.length > 0 ? ((presentCount / attendanceList.length) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-16">
      <HCMHeader
        title="Staff Attendance & Check-In / Check-Out"
        subtitle="Real-time check-in terminals, attendance registers, and administrative overrides."
        badge={`${attendanceRate}% Present`}
        actionButton={
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href={`/${tenant}/admin/staff/attendance/kiosk`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold text-[hsl(var(--text-primary))] transition-colors shadow-sm"
            >
              <QrCode className="w-4 h-4 text-[hsl(var(--accent))]" />
              <span className="hidden sm:inline">Launch Kiosk Mode</span>
            </Link>
            <button
              type="button"
              onClick={handleMarkAllRemainingPresent}
              disabled={submittingId === 'bulk'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 text-xs font-bold text-[hsl(var(--text-primary))] transition-colors shadow-sm cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Mark All Present</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'kiosk' ? 'roster' : 'kiosk')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.25)] transition-all cursor-pointer shrink-0"
            >
              <UserCheck className="w-4 h-4" />
              <span>{activeTab === 'kiosk' ? 'View Daily Roster' : 'Quick Clock Terminal'}</span>
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">Present</span>
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-400">{presentCount} Staff</p>
          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{attendanceRate}% of total roster</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">Late Arrivals</span>
            <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-amber-400">{lateCount} Staff</p>
          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">After 08:00 AM threshold</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">Clocked Out</span>
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <LogOut className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-purple-400">{checkedOutCount} Staff</p>
          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Shift completed</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">Approved Leave</span>
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-blue-400">{onLeaveCount} Staff</p>
          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Excused absence</p>
        </div>
      </div>

      {activeTab === 'kiosk' && (
        <div className="glass-card p-6 sm:p-8 rounded-3xl border border-[hsl(var(--border))] shadow-lg space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[hsl(var(--border))] pb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[hsl(var(--accent))]" />
                Live Clock-In &amp; Clock-Out Terminal
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Enter Staff ID or name, or tap any employee below to toggle clock status
              </p>
            </div>
          </div>

          <form onSubmit={handleKioskScan} className="max-w-xl mx-auto space-y-3">
            <div className="relative">
              <input
                type="text"
                placeholder="Enter Staff ID or Name..."
                value={kioskInputId}
                onChange={(e) => setKioskInputId(e.target.value)}
                className="w-full h-14 pl-12 pr-28 rounded-2xl bg-[hsl(var(--bg-tertiary))] border-2 border-[hsl(var(--accent)/0.4)] focus:border-[hsl(var(--accent))] text-base font-bold text-[hsl(var(--text-primary))] text-center focus:outline-none"
              />
              <QrCode className="absolute left-4 top-1/2 -translate-y-1/2 w-6 h-6 text-[hsl(var(--accent))]" />
              <button
                type="submit"
                disabled={Boolean(submittingId)}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold cursor-pointer"
              >
                Verify &amp; Clock
              </button>
            </div>
          </form>

          {kioskFeedback && (
            <div className={`p-4 rounded-2xl border text-center text-xs font-bold max-w-lg mx-auto ${
              kioskFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}>
              {kioskFeedback.message}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-4 border-t border-[hsl(var(--border))]">
            {attendanceList.map((item) => (
              <div
                key={item.staffRecordId}
                className="p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center font-bold text-xs shrink-0">
                    {item.avatarInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))] truncate">{item.name}</p>
                    <p className="text-[10px] text-[hsl(var(--text-tertiary))] truncate font-mono">{item.staffId} • {item.department}</p>
                  </div>
                </div>
                <div className="shrink-0">
                  {!item.checkIn ? (
                    <button
                      type="button"
                      onClick={() => handleClockAction(item.staffId, 'clock_in')}
                      disabled={submittingId === item.staffId}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Clock In</span>
                    </button>
                  ) : !item.checkOut ? (
                    <button
                      type="button"
                      onClick={() => handleClockAction(item.staffId, 'clock_out')}
                      disabled={submittingId === item.staffId}
                      className="px-3 py-1.5 rounded-xl bg-purple-500 hover:bg-purple-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Clock Out</span>
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
                      Completed
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'roster' && (
        <div className="space-y-4">
          <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-sm">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                placeholder="Search attendance by staff name, role, department, or staff ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
              />

              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
              >
                <option value="All">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
              >
                <option value="All">All Statuses</option>
                <option value="Present">Present</option>
                <option value="On Leave">On Leave</option>
                <option value="Absent">Absent</option>
                <option value="Half Day">Half Day</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
              <p className="text-xs font-semibold">Loading attendance roster...</p>
            </div>
          ) : (
            <div className="glass-card overflow-hidden rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                      {['Staff Member', 'Department', 'Clock In', 'Clock Out', 'Punctuality', 'Status', 'Device', 'Action'].map((h) => (
                        <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))]">
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-10 text-center text-xs text-[hsl(var(--text-tertiary))]">
                          No staff attendance records found for this date.
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.map((row) => (
                        <tr key={row.staffRecordId} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-xl bg-[hsl(var(--accent)/0.1)] border border-[hsl(var(--accent)/0.2)] flex items-center justify-center font-bold text-[hsl(var(--accent))] text-xs shrink-0">
                                {row.avatarInitials}
                              </div>
                              <div>
                                <p className="font-bold text-sm text-[hsl(var(--text-primary))]">{row.name}</p>
                                <p className="text-[10px] text-[hsl(var(--text-tertiary))] font-mono">{row.staffId}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <p className="font-semibold text-[hsl(var(--text-primary))]">{row.department}</p>
                            <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{row.role}</p>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {row.checkIn ? (
                              <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-md border border-emerald-500/20">
                                {row.checkIn}
                              </span>
                            ) : (
                              <span className="text-[hsl(var(--text-tertiary))] font-mono">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {row.checkOut ? (
                              <span className="font-mono font-bold text-purple-400 bg-purple-500/10 px-2 py-1 rounded-md border border-purple-500/20">
                                {row.checkOut}
                              </span>
                            ) : (
                              <span className="text-[hsl(var(--text-tertiary))] font-mono">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              row.punctuality === 'Early' || row.punctuality === 'On Time'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : row.punctuality === 'Late'
                                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                  : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                            }`}>
                              {row.punctuality} {row.lateMinutes > 0 && `(${row.lateMinutes}m)`}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                              row.status === 'Present'
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                                : row.status === 'On Leave'
                                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/20'
                                  : 'bg-rose-500/15 text-rose-400 border-rose-500/20'
                            }`}>
                              {row.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] whitespace-nowrap">
                            {row.device}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {!row.checkIn ? (
                                <button
                                  type="button"
                                  disabled={submittingId === row.staffId}
                                  onClick={() => handleClockAction(row.staffId, 'clock_in')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Clock In
                                </button>
                              ) : !row.checkOut ? (
                                <button
                                  type="button"
                                  disabled={submittingId === row.staffId}
                                  onClick={() => handleClockAction(row.staffId, 'clock_out')}
                                  className="px-2.5 py-1 rounded-lg bg-purple-500 hover:bg-purple-600 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Clock Out
                                </button>
                              ) : (
                                <span className="text-[10px] text-emerald-400 font-bold">Completed</span>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(row)}
                                className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                                title="Edit / Override Record"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden my-8">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center font-bold">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Override Attendance Log</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">{editingRecord.name} ({editingRecord.staffId})</p>
                </div>
              </div>
              <button type="button" onClick={() => setEditingRecord(null)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOverride} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Clock In Time</label>
                  <input
                    type="text"
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    placeholder="e.g. 07:45 AM"
                    className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Clock Out Time</label>
                  <input
                    type="text"
                    value={editCheckOut}
                    onChange={(e) => setEditCheckOut(e.target.value)}
                    placeholder="e.g. 04:30 PM"
                    className="w-full h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as StaffAttendanceViewRecord['status'])}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="Present">Present</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Absent">Absent</option>
                    <option value="Half Day">Half Day</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Punctuality</label>
                  <select
                    value={editPunctuality}
                    onChange={(e) => setEditPunctuality(e.target.value as StaffAttendanceViewRecord['punctuality'])}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="On Time">On Time</option>
                    <option value="Early">Early</option>
                    <option value="Late">Late</option>
                    <option value="Excused">Excused</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Reason / Notes</label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  rows={3}
                  className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setEditingRecord(null)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={Boolean(submittingId)} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
