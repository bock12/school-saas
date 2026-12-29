'use client';

import { useState, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Mail, Phone, MapPin, Calendar, BookOpen, Users, CalendarCheck,
  BarChart3, User, Heart, Shield, DollarSign, FileText, CheckCircle2, ChevronRight,
  GraduationCap, Edit, Trash2, Save, X, Loader2, AlertCircle, Download,
  UserX, UserCheck, CreditCard, Camera, Upload, KeyRound
} from 'lucide-react';
import Link from 'next/link';
import { updateStudent, deleteStudent, toggleStudentActive, generateStudentPortalCredentials } from '../../actions';
import { StudentIdCardModal } from '../../_components/student-id-card-modal';
import type { StudentIdCardConfig, StudentIdCardSchoolInfo } from '@/lib/types/student-id-card';
import { CredentialsRevealModal, type CredentialCardItem } from '@/components/shared/credentials-reveal-modal';
import type { StudentDisciplineSummaryData } from '@/lib/actions/discipline';
import AvatarCropModal from '@/components/shared/AvatarCropModal';
import { readProfileImageFileAsDataUrl } from '@/lib/utils/avatar-crop';

interface StudentData {
  id: string;
  first_name: string;
  last_name: string;
  admission_number: string;
  email: string | null;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  blood_group: string | null;
  address: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  guardian_relationship: string | null;
  medical_notes: string | null;
  avatar_url: string | null;
  is_active: boolean;
  admitted_at: string;
  hasPortalAccount?: boolean;
  className: string;
  sectionName: string;
  house_name?: string | null;
  academicYearName: string;
  enrollmentHistory: Array<{ year: string; grade: string; stream: string; status: string; academicYearId: string; sectionId: string }>;
  attendance: {
    present: number;
    absent: number;
    late: number;
    rate: number;
    recent: Array<{ date: string; status: string }>;
  };
  grades: Array<{
    termId: string;
    termName: string;
    isCurrent: boolean;
    subjects: Array<{
      subjectName: string;
      teacherName: string;
      grade: string;
      score: number | null;
      maxScore: number | null;
      remarks: string | null;
    }>;
  }>;
  finance: {
    balance: number;
    totalPaid: number;
    totalInvoiced: number;
    history: Array<{ date: string; desc: string; amount: number; method: string }>;
    invoices: Array<{
      id: string;
      term: string;
      total: number;
      paid: number;
      balance: number;
      status: string;
      dueDate: string;
      payments: Array<{ amount: number; method: string; reference: string; date: string }>;
    }>;
  };
}

interface ClassOption {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

interface StudentDetailClientProps {
  student: StudentData;
  classOptions: ClassOption[];
  tenant: string;
  schoolInfo?: Partial<StudentIdCardSchoolInfo>;
  initialIdCardConfig?: StudentIdCardConfig;
  disciplineSummary?: StudentDisciplineSummaryData;
}

export function StudentDetailClient({
  student,
  classOptions,
  tenant,
  schoolInfo,
  initialIdCardConfig,
  disciplineSummary,
}: StudentDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState('overview');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showIdCard, setShowIdCard] = useState(false);
  const [idCardConfig, setIdCardConfig] = useState<StudentIdCardConfig | undefined>(initialIdCardConfig);
  const [hasPortalAccount, setHasPortalAccount] = useState(Boolean(student.hasPortalAccount));
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const avatarFileRef = useRef<HTMLInputElement>(null);

  // Edit modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    first_name: student.first_name,
    last_name: student.last_name,
    email: student.email || '',
    phone: student.phone || '',
    gender: student.gender || '',
    date_of_birth: student.date_of_birth || '',
    guardian_name: student.guardian_name || '',
    guardian_phone: student.guardian_phone || '',
    guardian_email: student.guardian_email || '',
    guardian_relationship: student.guardian_relationship || '',
    address: student.address || '',
    blood_group: student.blood_group || '',
    medical_notes: student.medical_notes || '',
    avatar: student.avatar_url || '',
  });

  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null);
  const [lastRawPhotoUrl, setLastRawPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savedAvatarOverride, setSavedAvatarOverride] = useState<string | null>(null);
  const effectiveAvatarUrl = savedAvatarOverride ?? student.avatar_url;

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPhotoError(null);
      const dataUrl = await readProfileImageFileAsDataUrl(file);
      setLastRawPhotoUrl(dataUrl);
      setCropSourceUrl(dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to read selected image.');
    }
  };

  const handleEdit = () => setEditModalOpen(true);

  const handleUpdate = async () => {
    setEditError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', student.id);
      fd.append('first_name', formData.first_name);
      fd.append('last_name', formData.last_name);
      fd.append('email', formData.email);
      fd.append('phone', formData.phone);
      fd.append('gender', formData.gender);
      fd.append('date_of_birth', formData.date_of_birth);
      fd.append('guardian_name', formData.guardian_name);
      fd.append('guardian_phone', formData.guardian_phone);
      fd.append('guardian_email', formData.guardian_email);
      fd.append('guardian_relationship', formData.guardian_relationship);
      fd.append('address', formData.address);
      fd.append('blood_group', formData.blood_group);
      fd.append('medical_notes', formData.medical_notes);
      fd.append('avatar_url', formData.avatar);

      const res = await updateStudent(fd);
      if (res.success) {
        setSavedAvatarOverride(formData.avatar || '');
        setEditModalOpen(false);
        router.refresh();
      } else {
        setEditError(res.error || 'Could not save student profile changes.');
        console.error(res.error);
      }
    });
  };

  const handleDelete = async () => {
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', student.id);
      const res = await deleteStudent(fd);
      if (res.success) {
        router.push(`/${tenant}/admin/students`);
      } else {
        console.error(res.error);
        setShowDeleteModal(false);
      }
    });
  };

  const handleToggleActive = async () => {
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', student.id);
      fd.append('is_active', (!student.is_active).toString());
      const res = await toggleStudentActive(fd);
      if (res.success) {
        router.refresh();
      } else {
        console.error(res.error);
      }
    });
  };

  const handleGeneratePortalCredentials = async () => {
    setCredentialBusy(true);
    setCredentialError(null);
    const res = await generateStudentPortalCredentials(tenant, student.id);
    setCredentialBusy(false);
    if (res.success && res.credential) {
      setHasPortalAccount(true);
      setRevealedCredentials([res.credential]);
      router.refresh();
    } else {
      setCredentialError(res.error || 'Failed to generate student portal credentials.');
    }
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'personal', label: 'Personal Info', icon: BookOpen },
    { id: 'family', label: 'Family & Guard', icon: Users },
    { id: 'academic', label: 'Academic', icon: GraduationCap },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'medical', label: 'Medical', icon: Heart },
    { id: 'discipline', label: 'Discipline', icon: Shield },
    { id: 'finance', label: 'Finance', icon: DollarSign },
    { id: 'documents', label: 'Documents', icon: FileText },
  ];

  const totalGradeSubjects = student.grades.reduce((sum, t) => sum + t.subjects.length, 0);
  const gpaDisplay = totalGradeSubjects > 0
    ? (student.grades.reduce((sum, t) => sum + t.subjects.reduce((s, sub) => s + (sub.score || 0), 0), 0) / totalGradeSubjects).toFixed(1)
    : '—';

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
      {/* Top toolbar: Back + Action buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 min-h-[40px] w-fit text-sm text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" /> Back
        </button>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2">
          <button
            onClick={() => void handleGeneratePortalCredentials()}
            disabled={credentialBusy || isPending}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.25)] text-xs sm:text-sm font-semibold text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {credentialBusy ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <KeyRound className="w-4 h-4 shrink-0" />}
            {hasPortalAccount ? 'Reset Login' : 'Generate Login'}
          </button>
          <button
            onClick={handleToggleActive}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs sm:text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isPending ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : student.is_active ? <UserX className="w-4 h-4 shrink-0" /> : <UserCheck className="w-4 h-4 shrink-0" />}
            {student.is_active ? 'Deactivate' : 'Activate'}
          </button>
          <button
            onClick={handleEdit}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs sm:text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Edit className="w-4 h-4 shrink-0" /> Edit Student
          </button>
          <button
            onClick={() => setShowIdCard(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs sm:text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4 shrink-0" /> Print ID Card
          </button>
          <button
            onClick={() => setShowDeleteModal(true)}
            disabled={isPending}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-xl border border-red-500/30 text-xs sm:text-sm font-medium text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4 shrink-0" /> Delete Student
          </button>
        </div>
      </div>

      {credentialError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {credentialError}</span>
          <button type="button" onClick={() => setCredentialError(null)}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Hero Header */}
      <div className="glass-card p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-pink-500/20 to-purple-500/20 border border-[hsl(var(--border))] flex items-center justify-center text-pink-400 text-xl sm:text-2xl font-bold flex-shrink-0 overflow-hidden">
            {effectiveAvatarUrl ? (
              <img src={effectiveAvatarUrl} alt={`${student.first_name} ${student.last_name}`} className="w-full h-full object-cover" />
            ) : (
              `${student.first_name[0]}${student.last_name[0]}`
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] break-words">{student.first_name} {student.last_name}</h1>
              <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                student.is_active ? 'text-emerald-400' : 'text-gray-400'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${student.is_active ? 'bg-emerald-400' : 'bg-gray-400'}`} />
                {student.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 flex flex-wrap items-center gap-1.5">
              <span>Admission:</span>
              <code className="font-mono tabular-nums text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)] px-1.5 py-0.5 rounded">{student.admission_number}</code>
            </p>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1 truncate">
              {student.className
                ? `${student.className}${student.sectionName ? ` — Section ${student.sectionName}` : ''}`
                : 'Unassigned'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-6 border-t md:border-t-0 pt-4 md:pt-0 border-[hsl(var(--border))] md:shrink-0">
          <div className="min-w-0 text-left md:text-right">
            <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] truncate">Attendance</p>
            <p className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums">{student.attendance.rate}%</p>
          </div>
          <div className="min-w-0 text-left md:text-right">
            <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] truncate">GPA</p>
            <p className="text-base sm:text-lg font-bold text-[hsl(var(--accent))] tabular-nums">{gpaDisplay}</p>
          </div>
          <div className="min-w-0 text-left md:text-right">
            <p className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] truncate">Fee Balance</p>
            <p className="text-base sm:text-lg font-bold text-amber-400 tabular-nums truncate">${student.finance.balance.toFixed(2)}</p>
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div role="tablist" aria-label="Student profile sections" className="glass-card p-1 flex gap-1 overflow-x-auto whitespace-nowrap scrollbar-none">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-1.5 sm:gap-2 min-h-[40px] px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold transition-all shrink-0 ${
              activeTab === tab.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.15)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5 shrink-0" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      <div className="space-y-4 sm:space-y-6">
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            <div className="lg:col-span-2 space-y-4 sm:space-y-6 animate-fade-in">
              {/* Core Details */}
              <div className="glass-card p-4 sm:p-5 space-y-4">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Lifecycle Overview</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="min-w-0">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Enrollment Status</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 break-words">{student.is_active ? 'Active Enrollment' : 'Suspended'}</p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Date Admitted</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums break-words">
                      {new Date(student.admitted_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Current Class</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 truncate">{student.className || '—'}</p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Total Balance</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">${student.finance.balance.toFixed(2)}</p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Portal Access</span>
                    <p className={`text-sm font-semibold mt-0.5 ${hasPortalAccount ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {hasPortalAccount ? 'Active Login Linked' : 'Not Provisioned'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Enrollment History */}
              <div className="glass-card p-4 sm:p-5">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))] mb-4">Enrollment History</h3>
                {student.enrollmentHistory.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">No enrollment records found.</p>
                ) : (
                  <div className="space-y-3">
                    {student.enrollmentHistory.map((eh, idx) => (
                      <div key={idx} className="flex items-start sm:items-center justify-between gap-3 p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)]">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">{eh.year}</p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">{eh.grade} • {eh.stream}</p>
                        </div>
                        <span className={`text-[11px] font-semibold shrink-0 whitespace-nowrap ${
                          eh.status === 'Current' ? 'text-emerald-400' : 'text-zinc-400'
                        }`}>{eh.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Activity Panel */}
            <div className="glass-card p-4 sm:p-5 space-y-4 animate-fade-in">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Academic Activity</h3>
              <div className="space-y-4">
                <div className="text-center py-4">
                  <GraduationCap className="w-8 h-8 text-[hsl(var(--accent))] mx-auto mb-2" />
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">Student profile loaded from database</p>
                </div>
                {student.finance.history.slice(0, 3).map((tx, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[hsl(var(--text-secondary))] truncate min-w-0">{tx.desc}</span>
                    <span className="font-medium text-emerald-400 tabular-nums shrink-0">+${tx.amount}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* PERSONAL INFO TAB */}
        {activeTab === 'personal' && (
          <div className="glass-card p-4 sm:p-5 max-w-4xl animate-fade-in space-y-4 sm:space-y-6">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Personal Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Full Legal Name</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 break-words">{student.first_name} {student.last_name}</p>
              </div>
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Gender</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">{student.gender?.toUpperCase() || '—'}</p>
              </div>
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Date of Birth</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">{student.date_of_birth || '—'}</p>
              </div>
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Blood Group</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">{student.blood_group || '—'}</p>
              </div>
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Email</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 break-all">{student.email || '—'}</p>
              </div>
              <div className="min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Phone</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">{student.phone || '—'}</p>
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Address</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 break-words">{student.address || '—'}</p>
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Medical Notes</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 break-words">{student.medical_notes || '—'}</p>
              </div>
            </div>
          </div>
        )}

        {/* FAMILY TAB */}
        {activeTab === 'family' && (
          <div className="space-y-4 sm:space-y-6 animate-fade-in max-w-4xl">
            {/* Guardians cards */}
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Parents & Guardians</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {student.guardian_name ? (
                  <div className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-2 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] break-words min-w-0">{student.guardian_name}</p>
                      <span className="text-[11px] font-semibold text-blue-400 shrink-0 whitespace-nowrap">
                        {student.guardian_relationship || 'Guardian'}
                      </span>
                    </div>
                    <div className="space-y-1.5 pt-2 text-xs text-[hsl(var(--text-secondary))]">
                      {student.guardian_phone && (
                        <p className="flex items-center gap-1.5 tabular-nums"><Phone className="w-3.5 h-3.5 shrink-0" /><span>{student.guardian_phone}</span></p>
                      )}
                      {student.guardian_email && (
                        <p className="flex items-center gap-1.5 min-w-0"><Mail className="w-3.5 h-3.5 shrink-0" /><span className="break-all">{student.guardian_email}</span></p>
                      )}
                      {student.address && (
                        <p className="flex items-start gap-1.5 min-w-0"><MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" /><span className="break-words">{student.address}</span></p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">No guardian information available.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ACADEMIC TAB */}
        {activeTab === 'academic' && (
          <div className="glass-card animate-fade-in">
            <div className="px-4 sm:px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">Academic Records</h3>
            </div>
            {student.grades.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs text-[hsl(var(--text-tertiary))]">No academic records found.</p>
              </div>
            ) : (
              <>
                {/* Mobile & Tablet Grid */}
                <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 sm:p-4">
                  {student.grades.map((term, ti) =>
                    term.subjects.map((sub, si) => (
                      <div
                        key={`${ti}-${si}-card`}
                        className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-3.5 flex items-center justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">{sub.subjectName}</p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 truncate">{term.termName}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-[hsl(var(--accent))]">{sub.grade || '—'}</p>
                          <p className="text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                            {sub.score !== null ? `${sub.score}/${sub.maxScore || 100}` : '—'}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))]">
                        {['Subject', 'Grade', 'Score', 'Term'].map(h => (
                          <th key={h} className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {student.grades.map((term, ti) =>
                        term.subjects.map((sub, si) => (
                          <tr key={`${ti}-${si}-row`} className="border-b border-[hsl(var(--border)/0.5)]">
                            <td className="px-5 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">{sub.subjectName}</td>
                            <td className="px-5 py-3">
                              <span className="text-xs font-bold text-[hsl(var(--accent))]">
                                {sub.grade || '—'}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-sm tabular-nums">
                              {sub.score !== null ? `${sub.score}/${sub.maxScore || 100}` : '—'}
                            </td>
                            <td className="px-5 py-3 text-xs text-[hsl(var(--text-tertiary))]">
                              {term.termName}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* ATTENDANCE TAB */}
        {activeTab === 'attendance' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 animate-fade-in">
            {/* Quick Summary stats */}
            <div className="glass-card p-4 sm:p-5 space-y-3 sm:space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Attendance Summary</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 sm:p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 min-w-0">
                  <p className="text-base font-bold text-emerald-400 tabular-nums">{student.attendance.rate}%</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">Rate</p>
                </div>
                <div className="p-2.5 sm:p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 min-w-0">
                  <p className="text-base font-bold text-emerald-400 tabular-nums">{student.attendance.present}</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">Present</p>
                </div>
                <div className="p-2.5 sm:p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 min-w-0">
                  <p className="text-base font-bold text-amber-400 tabular-nums">{student.attendance.late}</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">Late</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2.5 sm:p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 min-w-0">
                  <p className="text-base font-bold text-rose-400 tabular-nums">{student.attendance.absent}</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">Absent</p>
                </div>
                <div className="p-2.5 sm:p-3 rounded-lg bg-gray-500/10 border border-gray-500/20 min-w-0">
                  <p className="text-base font-bold text-gray-400 tabular-nums">{student.attendance.present + student.attendance.absent + student.attendance.late}</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">Total</p>
                </div>
              </div>
            </div>

            {/* Recent logs list */}
            <div className="lg:col-span-2 glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Recent Attendance</h3>
              <div className="divide-y divide-[hsl(var(--border)/0.5)]">
                {student.attendance.recent.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">No attendance records found.</p>
                ) : (
                  student.attendance.recent.map((log, k) => (
                    <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-sm text-[hsl(var(--text-primary))] tabular-nums">{log.date}</span>
                      <span className={`text-xs font-semibold whitespace-nowrap ${
                        log.status === 'Present' ? 'text-emerald-400' :
                        log.status === 'Late' ? 'text-amber-400' :
                        'text-rose-400'
                      }`}>{log.status}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* MEDICAL TAB */}
        {activeTab === 'medical' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 animate-fade-in">
            {/* Quick Overview */}
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Clinical Info</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-xs text-[hsl(var(--text-tertiary))] block">Blood Group</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))]">{student.blood_group || '—'}</span>
                </div>
                <div>
                  <span className="text-xs text-[hsl(var(--text-tertiary))] block">Medical Notes</span>
                  <p className="font-medium text-[hsl(var(--text-primary))] break-words">{student.medical_notes || '—'}</p>
                </div>
              </div>
            </div>

            {/* Clinical Notes */}
            <div className="lg:col-span-2 glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Health Information</h3>
              <div className="text-center py-8">
                <Heart className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto mb-2" />
                <p className="text-xs text-[hsl(var(--text-tertiary))]">Medical records will appear here.</p>
              </div>
            </div>
          </div>
        )}

        {/* DISCIPLINE TAB */}
        {activeTab === 'discipline' && (
          <div className="space-y-4 animate-fade-in">
            <div className="glass-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">Conduct &amp; Discipline Record</h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                  Merit and demerit balance, open behavioral cases, and administrative sanctions.
                </p>
              </div>
              <Link
                href={`/${tenant}/admin/students/discipline`}
                className="px-3.5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 self-start sm:self-auto"
              >
                <Shield className="w-3.5 h-3.5" /> Open Discipline Console
              </Link>
            </div>

            {disciplineSummary?.migrationNotice && (
              <div className="glass-card p-4 border border-amber-500/30 bg-amber-500/10 text-xs text-amber-500">
                {disciplineSummary.migrationNotice}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="glass-card p-4">
                <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Standing Tier</span>
                <span className="text-sm font-bold text-[hsl(var(--text-primary))] mt-1 block">
                  {disciplineSummary?.standing.tier || 'Good Standing'}
                </span>
              </div>
              <div className="glass-card p-4">
                <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Net Score</span>
                <span className="text-lg font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5 block">
                  {(disciplineSummary?.standing.netScore ?? 0) >= 0
                    ? `+${disciplineSummary?.standing.netScore ?? 0}`
                    : disciplineSummary?.standing.netScore}
                </span>
              </div>
              <div className="glass-card p-4">
                <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Merits / Demerits</span>
                <span className="text-sm font-semibold tabular-nums mt-1 block">
                  <span className="text-emerald-500">+{disciplineSummary?.standing.meritPoints ?? 0}</span>
                  {' / '}
                  <span className="text-rose-500">-{disciplineSummary?.standing.demeritPoints ?? 0}</span>
                </span>
              </div>
              <div className="glass-card p-4">
                <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Open Cases</span>
                <span className="text-lg font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5 block">
                  {disciplineSummary?.standing.openCases ?? 0}
                </span>
              </div>
            </div>

            <div className="glass-card p-4 sm:p-5 space-y-3">
              {!disciplineSummary || disciplineSummary.incidents.length === 0 ? (
                <div className="text-center py-8">
                  <Shield className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto mb-2" />
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">No discipline or commendation records logged for this student.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {disciplineSummary.incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.35)] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[hsl(var(--text-tertiary))]">{inc.case_number}</span>
                          <span className="font-semibold text-[hsl(var(--text-primary))]">{inc.title}</span>
                          <span className="px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] capitalize text-[10px] font-semibold">
                            {inc.record_type} · {inc.severity}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-[hsl(var(--text-tertiary))]">
                          {inc.incident_date} · {inc.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[hsl(var(--text-secondary))]">{inc.description}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))] pt-1 border-t border-[hsl(var(--border)/0.5)]">
                        <span>
                          Sanction: <strong className="text-[hsl(var(--text-primary))] capitalize">{inc.sanction_type.replace(/_/g, ' ')}</strong>
                          {inc.action_taken ? ` · ${inc.action_taken}` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          {inc.merit_points > 0 ? `+${inc.merit_points} merits` : ''}
                          {inc.demerit_points > 0 ? `-${inc.demerit_points} demerits` : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* FINANCE TAB */}
        {activeTab === 'finance' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 animate-fade-in">
            {/* Quick Balance */}
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Fee Overview</h3>
              <div className="grid grid-cols-3 lg:grid-cols-1 gap-3 text-sm">
                <div className="min-w-0">
                  <span className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] block truncate">Invoiced</span>
                  <span className="text-sm sm:text-lg font-bold text-[hsl(var(--text-primary))] tabular-nums block truncate">${student.finance.totalInvoiced.toFixed(2)}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] block truncate">Paid</span>
                  <span className="text-sm sm:text-lg font-bold text-emerald-400 tabular-nums block truncate">${student.finance.totalPaid.toFixed(2)}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] sm:text-xs text-[hsl(var(--text-tertiary))] block truncate">Balance</span>
                  <span className="text-sm sm:text-lg font-bold text-amber-400 tabular-nums block truncate">${student.finance.balance.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Invoice List */}
            <div className="lg:col-span-2 glass-card p-4 sm:p-5 space-y-4">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Invoices</h3>
              {student.finance.invoices.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">No invoices found.</p>
              ) : (
                <div className="space-y-3">
                  {student.finance.invoices.map(inv => (
                    <div key={inv.id} className="p-3.5 sm:p-4 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">{inv.term}</p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                            Due: {inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '—'}
                          </p>
                        </div>
                        <span className={`text-[11px] font-semibold capitalize shrink-0 whitespace-nowrap ${
                          inv.status === 'paid' ? 'text-emerald-400' :
                          inv.status === 'partial' ? 'text-amber-400' :
                          'text-rose-400'
                        }`}>
                          {inv.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:gap-4 pt-2 border-t border-[hsl(var(--border)/0.5)] text-xs">
                        <div className="min-w-0">
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Total</span>
                          <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">${inv.total}</span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Paid</span>
                          <span className="font-semibold text-emerald-400 tabular-nums">${inv.paid}</span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))] block">Balance</span>
                          <span className="font-semibold text-amber-400 tabular-nums">${inv.balance}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* DOCUMENTS TAB */}
        {activeTab === 'documents' && (
          <div className="glass-card p-4 sm:p-5 animate-fade-in space-y-4">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">Documents</h3>
            <div className="text-center py-8">
              <FileText className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto mb-2" />
              <p className="text-xs text-[hsl(var(--text-tertiary))]">Document storage is pending implementation.</p>
            </div>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 z-50 animate-fade-in">
          <div className="glass-card max-w-2xl w-full flex flex-col max-h-[90vh] overflow-hidden">
            <div className="flex-shrink-0 flex items-center justify-between border-b border-[hsl(var(--border))] p-4 sm:p-5 bg-[hsl(var(--bg-secondary))]">
              <div className="flex items-center gap-2">
                <Edit className="w-5 h-5 text-[hsl(var(--accent))]" />
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Edit Student</h3>
              </div>
              <button
                onClick={() => setEditModalOpen(false)}
                disabled={isPending}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5 flex-1">
              <form onSubmit={(e) => { e.preventDefault(); handleUpdate(); }} className="space-y-4">
                {editError && (
                  <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                    {editError}
                  </div>
                )}
                {/* Avatar Upload */}
                <div>
                  <label className="text-xs text-[hsl(var(--text-tertiary))]">Profile Picture</label>
                  <div className="flex items-center gap-3 mt-1">
                    <div className="w-14 h-14 rounded-xl overflow-hidden border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] flex items-center justify-center flex-shrink-0">
                      {formData.avatar ? (
                        <img src={formData.avatar} alt="preview" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-6 h-6 text-[hsl(var(--text-tertiary))]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <input ref={avatarFileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleAvatarFile} className="hidden" />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => avatarFileRef.current?.click()}
                          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3 py-1.5 rounded-lg border border-dashed border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent)/0.4)] transition-all"
                        >
                          <Upload className="w-3.5 h-3.5" /> Upload Photo
                        </button>
                        {formData.avatar && (
                          <button
                            type="button"
                            onClick={() => setCropSourceUrl(lastRawPhotoUrl || formData.avatar)}
                            className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                          >
                            Adjust crop
                          </button>
                        )}
                      </div>
                      {photoError && (
                        <p className="text-[11px] text-red-500">{photoError}</p>
                      )}
                      {!formData.avatar && (
                        <input
                          type="url"
                          value={formData.avatar}
                          onChange={e => setFormData({ ...formData, avatar: e.target.value })}
                          placeholder="Or paste image URL…"
                          className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))]"
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">First Name</label>
                    <input
                      type="text"
                      value={formData.first_name}
                      onChange={e => setFormData({ ...formData, first_name: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Last Name</label>
                    <input
                      type="text"
                      value={formData.last_name}
                      onChange={e => setFormData({ ...formData, last_name: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Email</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Gender</label>
                    <select
                      value={formData.gender}
                      onChange={e => setFormData({ ...formData, gender: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    >
                      <option value="">— Select —</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Phone</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Date of Birth</label>
                    <input
                      type="date"
                      value={formData.date_of_birth}
                      onChange={e => setFormData({ ...formData, date_of_birth: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Blood Group</label>
                    <input
                      type="text"
                      value={formData.blood_group}
                      onChange={e => setFormData({ ...formData, blood_group: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Address</label>
                    <input
                      type="text"
                      value={formData.address}
                      onChange={e => setFormData({ ...formData, address: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Guardian Name</label>
                    <input
                      type="text"
                      value={formData.guardian_name}
                      onChange={e => setFormData({ ...formData, guardian_name: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Guardian Phone</label>
                    <input
                      type="text"
                      value={formData.guardian_phone}
                      onChange={e => setFormData({ ...formData, guardian_phone: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Guardian Email</label>
                    <input
                      type="email"
                      value={formData.guardian_email}
                      onChange={e => setFormData({ ...formData, guardian_email: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Guardian Relationship</label>
                    <input
                      type="text"
                      value={formData.guardian_relationship}
                      onChange={e => setFormData({ ...formData, guardian_relationship: e.target.value })}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs text-[hsl(var(--text-tertiary))]">Medical Notes</label>
                    <textarea
                      value={formData.medical_notes}
                      onChange={e => setFormData({ ...formData, medical_notes: e.target.value })}
                      rows={2}
                      className="mt-1 w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm text-[hsl(var(--text-primary))]"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 pt-3 border-t border-[hsl(var(--border))]">
                  <button
                    type="button"
                    onClick={() => setEditModalOpen(false)}
                    disabled={isPending}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-lg border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {isPending ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...</> : <><Save className="w-3.5 h-3.5" /> Save Changes</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="glass-card p-5 sm:p-6 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Delete Student</h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">This action cannot be undone.</p>
              </div>
            </div>
            <p className="text-sm text-[hsl(var(--text-secondary))] mb-6">
              Are you sure you want to permanently delete <strong>{student.first_name} {student.last_name}</strong>?
              All associated data (enrollments, attendance, grades, invoices) will be removed.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sm:justify-end">
              <button
                onClick={() => setShowDeleteModal(false)}
                disabled={isPending}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={isPending}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-sm font-bold text-red-400 hover:bg-red-500/15 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Delete Student
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ID Card Modal */}
      {showIdCard && (
        <StudentIdCardModal
          student={{
            id: student.id,
            first_name: student.first_name,
            last_name: student.last_name,
            admission_number: student.admission_number,
            email: student.email,
            gender: student.gender,
            className: student.className,
            sectionName: student.sectionName,
            house_name: student.house_name || null,
            guardian_name: student.guardian_name,
            guardian_phone: student.guardian_phone,
            guardian_relationship: student.guardian_relationship,
            address: student.address,
            blood_group: student.blood_group,
            avatar_url: effectiveAvatarUrl,
            admitted_at: student.admitted_at,
          }}
          orgName={schoolInfo?.name || tenant}
          orgLogoUrl={schoolInfo?.logoUrl}
          tenantSlug={tenant}
          schoolInfo={schoolInfo}
          initialConfig={idCardConfig}
          onConfigUpdated={setIdCardConfig}
          onClose={() => setShowIdCard(false)}
        />
      )}

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenant}
          title="Student Portal Login Credentials"
          subtitle="Share these one-time credentials with the student. They can sign in using their Admission Number."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
      <AvatarCropModal
        isOpen={Boolean(cropSourceUrl)}
        imageSrc={cropSourceUrl}
        onCancel={() => setCropSourceUrl(null)}
        onApply={({ avatarDataUrl }) => {
          setAvatarPreview(avatarDataUrl);
          setFormData(prev => ({ ...prev, avatar: avatarDataUrl }));
          setCropSourceUrl(null);
        }}
        title="Crop Student Profile Photo"
      />
    </div>
  );
}