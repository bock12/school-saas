'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Mail, Phone, Calendar, BookOpen, CalendarCheck,
  BarChart3, User, DollarSign, FileText, CheckCircle2,
  Award, Briefcase, Printer, Edit2, Building,
  MessageSquare, X, Loader2, AlertCircle, Shield
} from 'lucide-react';
import {
  getEmployeeDossier,
  updateEmployeeDossier,
  type EmployeeDossierData,
} from '@/lib/actions/staff-hcm';

export default function EmployeeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const tenant = (params?.tenant as string) || '';
  const staffIdParam = (params?.id as string) || '';

  const [activeTab, setActiveTab] = useState('overview');
  const [employee, setEmployee] = useState<EmployeeDossierData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editQualification, setEditQualification] = useState('');
  const [editScale, setEditScale] = useState('');
  const [editBaseSalary, setEditBaseSalary] = useState('');
  const [editBank, setEditBank] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant || !staffIdParam) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getEmployeeDossier(tenant, staffIdParam);
    if (!res.success || !res.data) {
      setErrorMsg(res.error || 'Employee record not found.');
      setEmployee(null);
    } else {
      setEmployee(res.data);
    }
    setLoading(false);
  }, [tenant, staffIdParam]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleOpenEdit = () => {
    if (!employee) return;
    setEditFirstName(employee.firstName);
    setEditLastName(employee.lastName);
    setEditEmail(employee.email === '—' ? '' : employee.email);
    setEditPhone(employee.phone === '—' ? '' : employee.phone);
    setEditPosition(employee.position);
    setEditQualification(employee.qualification === 'Not recorded' ? '' : employee.qualification);
    setEditScale(employee.payroll.scale === 'Unassigned' ? '' : employee.payroll.scale);
    setEditBaseSalary(employee.payroll.baseSalary === 'Not configured' ? '' : employee.payroll.baseSalary);
    setEditBank(employee.payroll.bank === 'Pending Setup' ? '' : employee.payroll.bank);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setSaving(true);
    const res = await updateEmployeeDossier(tenant, employee.id, {
      firstName: editFirstName,
      lastName: editLastName,
      email: editEmail,
      phone: editPhone,
      position: editPosition,
      qualification: editQualification,
      scale: editScale,
      baseSalary: editBaseSalary,
      bank: editBank,
    });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to update employee profile.');
      setSaving(false);
      return;
    }
    setIsEditModalOpen(false);
    setSaving(false);
    setToast('Profile updated in workforce registry.');
    setTimeout(() => setToast(null), 3500);
    await loadData();
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'employment', label: 'Employment & Academics', icon: Briefcase },
    { id: 'payroll', label: 'Payroll & Banking', icon: DollarSign },
    { id: 'attendance', label: 'Attendance & Leave', icon: CalendarCheck },
    { id: 'performance', label: 'Performance', icon: BarChart3 },
    { id: 'documents', label: 'Documents', icon: FileText },
  ];

  if (loading) {
    return (
      <div className="max-w-[1400px] py-20 flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
        <Loader2 className="w-7 h-7 animate-spin text-[hsl(var(--accent))]" />
        <p className="text-xs font-semibold">Loading 360° employee dossier...</p>
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 mx-auto text-rose-400" />
        <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Employee Not Found</h2>
        <p className="text-xs text-[hsl(var(--text-secondary))]">{errorMsg || 'Unable to locate this staff record.'}</p>
        <Link
          href={`/${tenant}/admin/staff/employees`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Staff Directory
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-16 relative">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-emerald-500 text-white shadow-2xl flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <p className="text-xs font-bold">{toast}</p>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push(`/${tenant}/admin/staff/employees`)}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors shrink-0 cursor-pointer print:hidden"
            title="Back to Staff Directory"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
              <Link href={`/${tenant}/admin/staff`} className="hover:text-[hsl(var(--text-secondary))]">HCM</Link>
              <span>/</span>
              <Link href={`/${tenant}/admin/staff/employees`} className="hover:text-[hsl(var(--text-secondary))]">Employees</Link>
              <span>/</span>
              <span className="text-[hsl(var(--text-secondary))] font-bold">{employee.firstName} {employee.lastName}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight mt-0.5">
              Employee 360° Profile
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap print:hidden">
          <Link
            href={`/${tenant}/admin/communication/internal`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-semibold transition-colors shadow-sm"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
            <span>Message</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-semibold transition-colors shadow-sm cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
            <span className="hidden sm:inline">Print Profile</span>
          </button>
          <button
            type="button"
            onClick={handleOpenEdit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Identity Sidebar */}
        <div className="lg:col-span-4 xl:col-span-3 space-y-5 lg:sticky lg:top-6">
          <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4 shadow-sm text-center">
            <div className="relative mx-auto w-20 h-20">
              <div className="w-20 h-20 rounded-2xl bg-[hsl(var(--accent)/0.1)] border border-[hsl(var(--accent)/0.25)] flex items-center justify-center text-[hsl(var(--accent))] text-2xl font-bold">
                {employee.avatarInitials}
              </div>
              <span className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[hsl(var(--bg-primary))] ${
                employee.status === 'Active' ? 'bg-emerald-500' : employee.status === 'On Leave' ? 'bg-amber-500' : 'bg-slate-400'
              }`} />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">
                {employee.firstName} {employee.lastName}
              </h2>
              <p className="text-xs font-medium text-[hsl(var(--accent))]">{employee.position}</p>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{employee.department}</p>
            </div>

            <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                {employee.status}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                {employee.category === 'teaching' ? 'Teaching' : 'Support'}
              </span>
            </div>

            <div className="pt-3 border-t border-[hsl(var(--border))] text-left space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Staff ID</span>
                <span className="font-mono font-bold text-[hsl(var(--text-primary))]">{employee.employeeId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Joined</span>
                <span className="font-semibold text-[hsl(var(--text-secondary))]">{employee.dateOfJoining || 'Not recorded'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Shift</span>
                <span className="font-semibold text-[hsl(var(--text-secondary))] truncate max-w-[140px]">{employee.shift}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Campus Zone</span>
                <span className="font-semibold text-[hsl(var(--text-secondary))] truncate max-w-[140px]">{employee.zone}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-[hsl(var(--border))] text-left space-y-2 text-xs">
              <div className="flex items-center gap-2 text-[hsl(var(--text-secondary))] truncate">
                <Mail className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                <span className="truncate">{employee.email}</span>
              </div>
              <div className="flex items-center gap-2 text-[hsl(var(--text-secondary))]">
                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{employee.phone}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Dossier Tabs */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-[hsl(var(--border))] pb-1 print:hidden">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
                  <p className="text-[11px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Attendance Rate (30d)</p>
                  <p className="text-2xl font-black text-emerald-400 mt-1">{employee.attendanceRate}%</p>
                  <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{employee.presentDays} present • {employee.lateArrivals} late</p>
                </div>
                <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
                  <p className="text-[11px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Course Allocations</p>
                  <p className="text-2xl font-black text-[hsl(var(--text-primary))] mt-1">{employee.subjects.length}</p>
                  <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{employee.classes.length} class sections</p>
                </div>
                <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
                  <p className="text-[11px] font-bold uppercase text-[hsl(var(--text-tertiary))]">Vault Documents</p>
                  <p className="text-2xl font-black text-[hsl(var(--accent))] mt-1">{employee.documents.length}</p>
                  <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{employee.appraisals.length} performance reviews</p>
                </div>
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-3">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <Building className="w-4 h-4 text-[hsl(var(--accent))]" /> Assignment & Credential Summary
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-[hsl(var(--text-tertiary))] block">Qualification</span>
                    <span className="font-semibold text-[hsl(var(--text-primary))]">{employee.qualification}</span>
                  </div>
                  <div>
                    <span className="text-[hsl(var(--text-tertiary))] block">Gender</span>
                    <span className="font-semibold text-[hsl(var(--text-primary))] capitalize">{employee.gender}</span>
                  </div>
                  <div>
                    <span className="text-[hsl(var(--text-tertiary))] block">Employment Type</span>
                    <span className="font-semibold text-[hsl(var(--text-primary))]">{employee.employmentType}</span>
                  </div>
                  <div>
                    <span className="text-[hsl(var(--text-tertiary))] block">Salary Scale</span>
                    <span className="font-semibold text-[hsl(var(--text-primary))]">{employee.payroll.scale}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'employment' && (
            <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <Award className="w-4 h-4 text-[hsl(var(--accent))]" /> Courses, Classes & Qualifications
              </h3>
              <div className="space-y-2 text-xs">
                <p><span className="text-[hsl(var(--text-tertiary))]">Qualification:</span> <strong>{employee.qualification}</strong></p>
                <p><span className="text-[hsl(var(--text-tertiary))]">Department:</span> <strong>{employee.department}</strong></p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[hsl(var(--border))]">
                <div>
                  <p className="text-xs font-bold text-[hsl(var(--text-secondary))] mb-2 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" /> Assigned Subjects
                  </p>
                  {employee.subjects.length === 0 ? (
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">No subjects assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {employee.subjects.map((sub) => (
                        <span key={sub} className="px-2.5 py-1 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold">
                          {sub}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-[hsl(var(--text-secondary))] mb-2 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" /> Assigned Sections
                  </p>
                  {employee.classes.length === 0 ? (
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">No class sections assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {employee.classes.map((cls) => (
                        <span key={cls} className="px-2.5 py-1 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold">
                          {cls}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'payroll' && (
            <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-400" /> Compensation & Payroll Setup
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block">Salary Scale</span>
                  <span className="font-bold text-sm text-[hsl(var(--text-primary))]">{employee.payroll.scale}</span>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block">Payroll Number</span>
                  <span className="font-mono font-bold text-sm text-[hsl(var(--accent))]">{employee.payroll.payrollNo}</span>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block">Base Monthly Salary</span>
                  <span className="font-bold text-sm text-emerald-400">{employee.payroll.baseSalary}</span>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block">Bank Destination</span>
                  <span className="font-semibold text-sm text-[hsl(var(--text-primary))]">{employee.payroll.bank}</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="space-y-4">
              <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-3">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <CalendarCheck className="w-4 h-4 text-emerald-400" /> Recent Attendance Logs
                </h3>
                {employee.attendanceLogs.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">No attendance logs recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border))] text-xs">
                    {employee.attendanceLogs.map((log) => (
                      <div key={log.date} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-[hsl(var(--text-primary))]">{log.date}</p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{log.device}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-[hsl(var(--text-secondary))]">
                            {log.checkIn || '—'} → {log.checkOut || '—'}
                          </p>
                          <p className="text-[11px] font-bold text-emerald-400">{log.status} • {log.punctuality}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-3">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-400" /> Leave History
                </h3>
                {employee.leaveRequests.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">No leave applications recorded.</p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border))] text-xs">
                    {employee.leaveRequests.map((lv) => (
                      <div key={lv.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold">{lv.type}</p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{lv.dates} — {lv.reason}</p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[10px] font-bold capitalize">
                          {lv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'performance' && (
            <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Performance Appraisals</h3>
              {employee.appraisals.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))]">No appraisals recorded for this employee yet.</p>
              ) : (
                <div className="space-y-3">
                  {employee.appraisals.map((rev) => (
                    <div key={rev.id} className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))] space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[hsl(var(--text-primary))]">{rev.cycle} ({rev.date})</p>
                        <span className="text-xs font-black text-emerald-400">{rev.score}% • {rev.rating}</span>
                      </div>
                      <p className="text-[11px] text-[hsl(var(--text-secondary))]">{rev.feedback || 'No written notes.'}</p>
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">Reviewer: {rev.reviewer}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Personnel Document Vault</h3>
                <Link href={`/${tenant}/admin/staff/documents`} className="text-xs font-bold text-[hsl(var(--accent))] hover:underline">
                  Manage in Vault
                </Link>
              </div>
              {employee.documents.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))]">No documents linked in school document vault.</p>
              ) : (
                <div className="divide-y divide-[hsl(var(--border))] text-xs">
                  {employee.documents.map((doc) => (
                    <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-[hsl(var(--text-primary))]">{doc.title}</p>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{doc.category} • Uploaded {doc.date}</p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold">
                        {doc.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden my-8">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Edit Employee Profile</h3>
              <button type="button" onClick={() => setIsEditModalOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">First Name</label>
                  <input required value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Last Name</label>
                  <input required value={editLastName} onChange={(e) => setEditLastName(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Email</label>
                  <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Phone</label>
                  <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Position / Title</label>
                  <input required value={editPosition} onChange={(e) => setEditPosition(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Qualification</label>
                  <input value={editQualification} onChange={(e) => setEditQualification(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[hsl(var(--border))]">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Salary Scale</label>
                  <input value={editScale} onChange={(e) => setEditScale(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Base Salary</label>
                  <input value={editBaseSalary} onChange={(e) => setEditBaseSalary(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Bank</label>
                  <input value={editBank} onChange={(e) => setEditBank(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsEditModalOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
