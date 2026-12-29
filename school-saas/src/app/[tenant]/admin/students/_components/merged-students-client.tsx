'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Users, Search, Mail, Phone, BookOpen, Eye, Plus, Filter,
  UserCheck, UserX, GraduationCap, ChevronLeft, ChevronRight,
  MoreHorizontal, Trash2, Camera, CreditCard, Loader2, CheckCircle2, Edit, Shield, X, Save, AlertCircle, KeyRound,
} from 'lucide-react';
import { addStudent, updateStudent, deleteStudent, toggleStudentActive, generateStudentPortalCredentials } from '../actions';
import { StudentIdCardModal } from './student-id-card-modal';
import type { StudentIdCardConfig, StudentIdCardSchoolInfo } from '@/lib/types/student-id-card';
import { CredentialsRevealModal, type CredentialCardItem } from '@/components/shared/credentials-reveal-modal';
import AvatarCropModal from '@/components/shared/AvatarCropModal';
import { readProfileImageFileAsDataUrl } from '@/lib/utils/avatar-crop';

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  admission_number: string;
  email: string | null;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  guardian_relationship: string | null;
  address: string | null;
  blood_group: string | null;
  medical_notes: string | null;
  is_active: boolean;
  admitted_at: string;
  avatar_url: string | null;
  className: string;
  sectionName: string;
  house_name?: string | null;
  isEnrolled: boolean;
  hasPortalAccount?: boolean;
}

interface ClassOption {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

type Tab = 'active' | 'enrolled' | 'inactive';

const inputCls = 'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const selectCls = 'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const labelCls = 'block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1.5';

const PAGE_SIZE = 15;

export function MergedStudentsClient({
  initialStudents,
  classOptions,
  tenant,
  schoolInfo,
  initialIdCardConfig,
}: {
  initialStudents: Student[];
  classOptions: ClassOption[];
  tenant: string;
  schoolInfo?: Partial<StudentIdCardSchoolInfo>;
  initialIdCardConfig?: StudentIdCardConfig;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [students, setStudents] = useState<Student[]>(initialStudents);
  const [idCardConfig, setIdCardConfig] = useState<StudentIdCardConfig | undefined>(initialIdCardConfig);
  const [activeTab, setActiveTab] = useState<Tab>('active');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [idCardStudent, setIdCardStudent] = useState<Student | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [credentialBusyId, setCredentialBusyId] = useState<string | null>(null);
  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editModalStudent, setEditModalStudent] = useState<Student | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [editFormData, setEditFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    gender: '',
    date_of_birth: '',
    guardian_name: '',
    guardian_phone: '',
    guardian_email: '',
    guardian_relationship: '',
    address: '',
    blood_group: '',
    medical_notes: '',
  });

  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null);
  const [lastRawPhotoUrl, setLastRawPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const availableSections = classOptions.find(c => c.id === selectedClassId)?.sections || [];

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setStudents(initialStudents);
    });
    return () => { active = false; };
  }, [initialStudents]);

  useEffect(() => {
    if (!activeMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-student-menu-container]')) {
        setActiveMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenu(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenu]);

  // Tab-filtered students
  const tabFiltered = students.filter(s => {
    if (activeTab === 'active') return s.is_active;
    if (activeTab === 'enrolled') return s.is_active && s.isEnrolled;
    if (activeTab === 'inactive') return !s.is_active;
    return true;
  });

  // Search + class filter
  const filtered = tabFiltered.filter(s => {
    const q = search.toLowerCase();
    const matchSearch = !q || `${s.first_name} ${s.last_name}`.toLowerCase().includes(q)
      || s.admission_number.toLowerCase().includes(q)
      || (s.email || '').toLowerCase().includes(q);
    const matchClass = classFilter === 'all' || s.className === classFilter;
    return matchSearch && matchClass;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const counts = {
    active: students.filter(s => s.is_active).length,
    enrolled: students.filter(s => s.is_active && s.isEnrolled).length,
    inactive: students.filter(s => !s.is_active).length,
  };

  const handleAddStudent = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setWarningMsg(null);
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    fd.append('tenant', tenant);
    if (avatarUrl) fd.append('avatar_url', avatarUrl);

    startTransition(async () => {
      const res = await addStudent(fd);
      if (res.success) {
        setShowAddModal(false);
        setAvatarUrl(null);
        setSelectedClassId('');
        formEl.reset();
        setSuccessMsg('Student admitted successfully!');
        setTimeout(() => setSuccessMsg(null), 4000);
        if (res.credentials && res.credentials.length > 0) {
          setRevealedCredentials(res.credentials);
        }
        if (res.credentialWarning) {
          setWarningMsg(res.credentialWarning);
        }
        router.refresh();
      } else {
        setFormError(res.error || 'Failed to add student.');
      }
    });
  };

  const handleGenerateStudentLogin = async (student: Student) => {
    setCredentialBusyId(student.id);
    setWarningMsg(null);
    const res = await generateStudentPortalCredentials(tenant, student.id);
    setCredentialBusyId(null);
    if (res.success && res.credential) {
      setStudents(prev => prev.map(s => (s.id === student.id ? { ...s, hasPortalAccount: true } : s)));
      setRevealedCredentials([res.credential]);
      router.refresh();
    } else {
      setWarningMsg(res.error || 'Failed to generate student portal login credentials.');
    }
  };

  // Edit handlers
  const openEditModal = (student: Student) => {
    setEditModalStudent(student);
    setEditFormData({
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
    });
    setEditModalOpen(true);
  };

  const handleUpdateStudent = async () => {
    if (!editModalStudent) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', editModalStudent.id);
      fd.append('first_name', editFormData.first_name);
      fd.append('last_name', editFormData.last_name);
      fd.append('email', editFormData.email);
      fd.append('phone', editFormData.phone);
      fd.append('gender', editFormData.gender);
      fd.append('date_of_birth', editFormData.date_of_birth);
      fd.append('guardian_name', editFormData.guardian_name);
      fd.append('guardian_phone', editFormData.guardian_phone);
      fd.append('guardian_email', editFormData.guardian_email);
      fd.append('guardian_relationship', editFormData.guardian_relationship);
      fd.append('address', editFormData.address);
      fd.append('blood_group', editFormData.blood_group);
      fd.append('medical_notes', editFormData.medical_notes);

      const res = await updateStudent(fd);
      if (res.success) {
        setEditModalOpen(false);
        setEditModalStudent(null);
        router.refresh();
      } else {
        setFormError(res.error || 'Failed to update student.');
      }
    });
  };

  const openDeleteConfirm = (student: Student) => {
    setStudentToDelete(student);
    setDeleteConfirmOpen(true);
  };

  const handleDeleteStudent = async () => {
    if (!studentToDelete) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', studentToDelete.id);
      const res = await deleteStudent(fd);
      if (res.success) {
        setDeleteConfirmOpen(false);
        setStudentToDelete(null);
        router.refresh();
      } else {
        setFormError(res.error || 'Failed to delete student.');
        setDeleteConfirmOpen(false);
      }
    });
  };

  const handleToggleActive = async (student: Student) => {
    startTransition(async () => {
      const fd = new FormData();
      fd.append('tenant', tenant);
      fd.append('student_id', student.id);
      fd.append('is_active', (!student.is_active).toString());
      const res = await toggleStudentActive(fd);
      if (res.success) {
        router.refresh();
      } else {
        setFormError(res.error || 'Failed to update status.');
      }
    });
  };

  const TABS: { id: Tab; label: string; shortLabel: string; icon: typeof Users; count: number; color: string }[] = [
    { id: 'active', label: 'Active Students', shortLabel: 'Active', icon: Users, count: counts.active, color: 'text-emerald-400' },
    { id: 'enrolled', label: 'Enrolled (Current Year)', shortLabel: 'Enrolled', icon: GraduationCap, count: counts.enrolled, color: 'text-blue-400' },
    { id: 'inactive', label: 'Inactive / Alumni', shortLabel: 'Inactive', icon: UserX, count: counts.inactive, color: 'text-gray-400' },
  ];

  return (
    <>
      <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Students</h1>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
              All students across active, enrolled, and inactive states.
            </p>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity shadow-lg shadow-[hsl(var(--accent)/0.2)]"
          >
            <Plus className="w-4 h-4 shrink-0" /> Admit Student
          </button>
        </div>

        {/* Success Banner */}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
          </div>
        )}

        {warningMsg && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {warningMsg}
            </span>
            <button type="button" onClick={() => setWarningMsg(null)} className="text-amber-300 hover:text-amber-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {TABS.map(tab => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id); setPage(1); }}
                className={`glass-card min-w-0 p-2.5 sm:p-4 text-left flex flex-col justify-between gap-1 transition-all ${isSelected ? 'ring-2 ring-[hsl(var(--accent)/0.5)] bg-[hsl(var(--accent)/0.05)]' : 'hover:border-[hsl(var(--accent)/0.3)]'}`}
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${tab.color}`} />
                  <span className="text-[11px] sm:text-xs text-[hsl(var(--text-secondary))] font-medium truncate">
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </span>
                </div>
                <p className={`text-lg sm:text-2xl font-black tabular-nums leading-tight ${isSelected ? 'text-[hsl(var(--accent))]' : 'text-[hsl(var(--text-primary))]'}`}>
                  {tab.count}
                </p>
              </button>
            );
          })}
        </div>

        {/* Tab bar + Filters */}
        <div className="glass-card p-3 sm:p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="flex w-full lg:w-auto overflow-x-auto bg-[hsl(var(--bg-tertiary))] p-1 rounded-lg border border-[hsl(var(--border))] gap-1">
            {TABS.map(tab => (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id); setPage(1); }}
                className={`flex-1 lg:flex-initial min-h-[40px] lg:min-h-0 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all flex items-center justify-center gap-1.5 ${activeTab === tab.id ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm' : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'}`}
              >
                {tab.label}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${activeTab === tab.id ? 'bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))]' : 'bg-[hsl(var(--bg-tertiary))]'}`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-64 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text" placeholder="Search name, ID, email..."
                value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <select
              value={classFilter} onChange={e => { setClassFilter(e.target.value); setPage(1); }}
              className="w-full sm:w-auto sm:min-w-[160px] h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              <option value="all">All Classes</option>
              {classOptions.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
        </div>

        {/* Students Grid (mobile & tablet) + Table (desktop) */}
        <div className="glass-card">
          {/* Mobile & Tablet Card Grid */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3 sm:p-4">
            {paginated.length === 0 ? (
              <div className="col-span-full py-10 px-4 text-center space-y-3">
                <Users className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto opacity-60" />
                <p className="text-sm text-[hsl(var(--text-tertiary))]">
                  {search || classFilter !== 'all'
                    ? 'No students match your current filters.'
                    : `No ${activeTab} students found.`}
                </p>
                {!search && classFilter === 'all' && activeTab === 'active' && (
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    <Plus className="w-3.5 h-3.5" /> Admit Student
                  </button>
                )}
              </div>
            ) : (
              paginated.map((student, idx) => {
                const openUpward = paginated.length > 2 && idx >= paginated.length - 2;
                return (
                  <article
                    key={student.id}
                    className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-3 min-w-0 transition-colors hover:border-[hsl(var(--accent)/0.35)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {student.avatar_url ? (
                          <img
                            src={student.avatar_url}
                            alt={`${student.first_name} ${student.last_name}`}
                            className="w-10 h-10 rounded-full object-cover border border-[hsl(var(--border))] flex-shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[hsl(var(--accent)/0.12)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-bold flex-shrink-0">
                            {student.first_name[0]}{student.last_name[0]}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                            {student.first_name} {student.last_name}
                          </p>
                          {student.email && (
                            <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1 min-w-0 mt-0.5">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate">{student.email}</span>
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0 text-[11px] leading-tight">
                        <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${student.is_active ? 'text-emerald-400' : 'text-gray-400'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${student.is_active ? 'bg-emerald-400' : 'bg-gray-400'}`} />
                          {student.is_active ? 'Active' : 'Inactive'}
                        </span>
                        {student.isEnrolled && (
                          <span className="font-medium text-blue-400 whitespace-nowrap">
                            Enrolled
                          </span>
                        )}
                        <span className={`text-[10px] font-medium whitespace-nowrap ${student.hasPortalAccount ? 'text-emerald-400/90' : 'text-[hsl(var(--text-tertiary))]'}`}>
                          {student.hasPortalAccount ? 'Portal Active' : 'No Portal Login'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-xs">
                      <div className="min-w-0">
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] mb-0.5">Admission #</p>
                        <code className="font-mono tabular-nums text-[hsl(var(--accent))] block truncate">
                          {student.admission_number}
                        </code>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] mb-0.5">Class / Section</p>
                        {student.className ? (
                          <p className="text-[hsl(var(--text-secondary))] font-medium flex items-center gap-1 min-w-0">
                            <BookOpen className="w-3 h-3 shrink-0 text-[hsl(var(--text-tertiary))]" />
                            <span className="truncate">
                              {student.className}{student.sectionName ? ` — ${student.sectionName}` : ''}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[hsl(var(--text-tertiary))] italic">Unassigned</p>
                        )}
                      </div>
                      {(student.guardian_name || student.guardian_phone) && (
                        <div className="col-span-2 min-w-0 pt-0.5">
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))] mb-0.5">Guardian</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[hsl(var(--text-secondary))]">
                            {student.guardian_name && (
                              <span className="font-medium truncate max-w-full">{student.guardian_name}</span>
                            )}
                            {student.guardian_phone && (
                              <span className="text-[hsl(var(--text-tertiary))] flex items-center gap-1 tabular-nums whitespace-nowrap">
                                <Phone className="w-3 h-3 shrink-0" />
                                {student.guardian_phone}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-3 border-t border-[hsl(var(--border)/0.6)] flex items-center gap-2">
                      <Link
                        href={`/${tenant}/admin/students/${student.id}`}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-[hsl(var(--accent)/0.1)] hover:bg-[hsl(var(--accent)/0.18)] text-[hsl(var(--accent))] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" /> View Profile
                      </Link>
                      <button
                        onClick={() => setIdCardStudent(student)}
                        className="min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-amber-400 hover:bg-amber-500/10 hover:border-amber-500/30 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                        title="Print ID Card"
                      >
                        <CreditCard className="w-3.5 h-3.5 shrink-0" /> ID Card
                      </button>
                      <div className="relative shrink-0" data-student-menu-container>
                        <button
                          onClick={() => setActiveMenu(activeMenu === student.id ? null : student.id)}
                          aria-label={`More actions for ${student.first_name} ${student.last_name}`}
                          aria-expanded={activeMenu === student.id}
                          className="min-h-[40px] min-w-[40px] rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {activeMenu === student.id && (
                          <div className={`absolute right-0 z-30 w-44 glass-card p-1 shadow-xl animate-fade-in ${openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}>
                            <Link
                              href={`/${tenant}/admin/students/${student.id}`}
                              onClick={() => setActiveMenu(null)}
                              className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--text-primary))] transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" /> View Profile
                            </Link>
                            <button
                              onClick={() => { openEditModal(student); setActiveMenu(null); }}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-blue-400 hover:bg-blue-500/10 transition-colors"
                            >
                              <Edit className="w-3.5 h-3.5" /> Edit Student
                            </button>
                            <button
                              disabled={credentialBusyId === student.id}
                              onClick={() => { void handleGenerateStudentLogin(student); setActiveMenu(null); }}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                            >
                              <KeyRound className="w-3.5 h-3.5" /> {student.hasPortalAccount ? 'Reset Login' : 'Generate Login'}
                            </button>
                            {student.is_active && (
                              <button
                                onClick={() => { handleToggleActive(student); setActiveMenu(null); }}
                                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-amber-400 hover:bg-amber-500/10 transition-colors"
                              >
                                <Shield className="w-3.5 h-3.5" /> Deactivate
                              </button>
                            )}
                            <button
                              onClick={() => { openDeleteConfirm(student); setActiveMenu(null); }}
                              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete Student
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto rounded-t-[inherit]">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  {['Student', 'Admission #', 'Class / Section', 'Guardian', 'Status', ''].map(h => (
                    <th key={h} className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
                      {search || classFilter !== 'all' ? 'No students match your current filters.' : `No ${activeTab} students found.`}
                    </td>
                  </tr>
                ) : (
                  paginated.map((student, idx) => {
                    const openUpward = paginated.length > 3 && idx >= paginated.length - 2;
                    return (
                      <tr key={student.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            {student.avatar_url ? (
                              <img src={student.avatar_url} alt={student.first_name} className="w-9 h-9 rounded-full object-cover border border-[hsl(var(--border))] flex-shrink-0" />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-[hsl(var(--accent)/0.12)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-bold flex-shrink-0">
                                {student.first_name[0]}{student.last_name[0]}
                              </div>
                            )}
                            <div>
                              <p className="text-sm font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap">{student.first_name} {student.last_name}</p>
                              {student.email && <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1 whitespace-nowrap"><Mail className="w-3 h-3" />{student.email}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <code className="text-xs font-mono tabular-nums text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.08)] px-1.5 py-0.5 rounded">
                            {student.admission_number}
                          </code>
                        </td>
                        <td className="px-5 py-3.5">
                          {student.className ? (
                            <div className="flex items-center gap-1.5 text-sm text-[hsl(var(--text-secondary))]">
                              <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                              {student.className}{student.sectionName ? ` — ${student.sectionName}` : ''}
                            </div>
                          ) : (
                            <span className="text-xs text-[hsl(var(--text-tertiary))] italic">Unassigned</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {student.guardian_name && <p className="text-sm text-[hsl(var(--text-secondary))]">{student.guardian_name}</p>}
                          {student.guardian_phone && <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1 tabular-nums"><Phone className="w-3 h-3" />{student.guardian_phone}</p>}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-col gap-0.5 text-xs leading-tight">
                            <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${student.is_active ? 'text-emerald-400' : 'text-gray-400'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${student.is_active ? 'bg-emerald-400' : 'bg-gray-400'}`} />
                              {student.is_active ? 'Active' : 'Inactive'}
                            </span>
                            {student.isEnrolled && (
                              <span className="font-medium text-blue-400 whitespace-nowrap">
                                Enrolled
                              </span>
                            )}
                            <span className={`text-[10px] font-medium whitespace-nowrap ${student.hasPortalAccount ? 'text-emerald-400/90' : 'text-[hsl(var(--text-tertiary))]'}`}>
                              {student.hasPortalAccount ? 'Portal Active' : 'No Portal Login'}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/${tenant}/admin/students/${student.id}`}
                              className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.1)] transition-all"
                              title="View Profile"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                            <button
                              onClick={() => setIdCardStudent(student)}
                              className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-amber-400 hover:bg-amber-500/10 transition-all"
                              title="Print ID Card"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                            <div className="relative" data-student-menu-container>
                              <button
                                onClick={() => setActiveMenu(activeMenu === student.id ? null : student.id)}
                                aria-label={`More actions for ${student.first_name} ${student.last_name}`}
                                aria-expanded={activeMenu === student.id}
                                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                              {activeMenu === student.id && (
                                <div className={`absolute right-0 z-30 w-44 glass-card p-1 shadow-xl animate-fade-in ${openUpward ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
                                  <Link href={`/${tenant}/admin/students/${student.id}`} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--text-primary))] transition-colors">
                                    <Eye className="w-3.5 h-3.5" /> View Profile
                                  </Link>
                                  <button onClick={() => { openEditModal(student); setActiveMenu(null); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-blue-400 hover:bg-blue-500/10 transition-colors">
                                    <Edit className="w-3.5 h-3.5" /> Edit Student
                                  </button>
                                  <button
                                    disabled={credentialBusyId === student.id}
                                    onClick={() => { void handleGenerateStudentLogin(student); setActiveMenu(null); }}
                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" /> {student.hasPortalAccount ? 'Reset Login' : 'Generate Login'}
                                  </button>
                                  {student.is_active && (
                                    <button
                                      onClick={() => { handleToggleActive(student); setActiveMenu(null); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-amber-400 hover:bg-amber-500/10 transition-colors"
                                    >
                                      <Shield className="w-3.5 h-3.5" /> Deactivate
                                    </button>
                                  )}
                                  <button
                                    onClick={() => { openDeleteConfirm(student); setActiveMenu(null); }}
                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete Student
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-4 sm:px-5 py-3 border-t border-[hsl(var(--border))] flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Previous page"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] disabled:opacity-40 hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs font-medium text-[hsl(var(--text-secondary))] tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  aria-label="Next page"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] disabled:opacity-40 hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ID Card Modal */}
      {idCardStudent && (
      <StudentIdCardModal
          student={{
            id: idCardStudent.id,
            first_name: idCardStudent.first_name,
            last_name: idCardStudent.last_name,
            admission_number: idCardStudent.admission_number,
            email: idCardStudent.email,
            gender: idCardStudent.gender,
            className: idCardStudent.className,
            sectionName: idCardStudent.sectionName,
            house_name: idCardStudent.house_name || null,
            guardian_name: idCardStudent.guardian_name,
            guardian_phone: idCardStudent.guardian_phone,
            guardian_relationship: idCardStudent.guardian_relationship,
            address: idCardStudent.address,
            blood_group: idCardStudent.blood_group,
            avatar_url: idCardStudent.avatar_url,
            admitted_at: idCardStudent.admitted_at,
          }}
          orgName={schoolInfo?.name || tenant}
          orgLogoUrl={schoolInfo?.logoUrl}
          tenantSlug={tenant}
          schoolInfo={schoolInfo}
          initialConfig={idCardConfig}
          onConfigUpdated={setIdCardConfig}
          onClose={() => setIdCardStudent(null)}
        />
      )}

      {/* Quick Add Student Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 z-50 animate-fade-in">
          <div className="glass-card max-w-2xl w-full flex flex-col max-h-[90vh] overflow-hidden">
            <div className="flex-shrink-0 flex items-center justify-between border-b border-[hsl(var(--border))] p-4 sm:p-5 bg-[hsl(var(--bg-secondary))]">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-[hsl(var(--accent))]" />
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Quick Admit Student</h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 sm:p-5 flex-1">
              <form onSubmit={handleAddStudent} className="space-y-4">
                {/* Photo */}
                <div className="flex items-center gap-4 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <div className="relative w-16 h-16 rounded-full bg-[hsl(var(--bg-tertiary))] border-2 border-dashed border-[hsl(var(--border))] flex flex-col items-center justify-center overflow-hidden flex-shrink-0">
                    {avatarUrl ? <img src={avatarUrl} alt="Preview" className="w-full h-full object-cover" /> : <Camera className="w-5 h-5 text-[hsl(var(--text-tertiary))]" />}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handlePhotoUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))]">Upload Photo (optional)</p>
                    <p className="text-[10px] text-[hsl(var(--text-tertiary))] mt-0.5">PNG, JPG, WebP or GIF. Max 8MB. Auto-framed for ID cards.</p>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setCropSourceUrl(lastRawPhotoUrl || avatarUrl)}
                        className="mt-1 text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
                      >
                        Adjust crop &amp; position
                      </button>
                    )}
                    {photoError && (
                      <p className="mt-1 text-[11px] text-red-500">{photoError}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className={labelCls}>First Name *</label><input name="first_name" required className={inputCls} placeholder="e.g. Sarah" /></div>
                  <div><label className={labelCls}>Last Name *</label><input name="last_name" required className={inputCls} placeholder="e.g. Johnson" /></div>
                  <div><label className={labelCls}>Email</label><input name="email" type="email" className={inputCls} placeholder="e.g. sarah@mail.com" /></div>
                  <div><label className={labelCls}>Phone</label><input name="phone" type="tel" className={inputCls} placeholder="e.g. +232 76 000 001" /></div>
                  <div>
                    <label className={labelCls}>Gender</label>
                    <select name="gender" className={selectCls}><option value="">— Select —</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select>
                  </div>
                  <div><label className={labelCls}>Date of Birth</label><input name="date_of_birth" type="date" className={inputCls} /></div>
                  <div><label className={labelCls}>Guardian Name</label><input name="guardian_name" className={inputCls} placeholder="e.g. Patricia Johnson" /></div>
                  <div><label className={labelCls}>Guardian Phone</label><input name="guardian_phone" className={inputCls} placeholder="e.g. +232 76 000 001" /></div>
                  <div>
                    <label className={labelCls}>Class</label>
                    <select className={selectCls} value={selectedClassId} onChange={e => setSelectedClassId(e.target.value)}>
                      <option value="">— No class —</option>
                      {classOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Section</label>
                    <select name="section_id" className={selectCls} disabled={!selectedClassId}>
                      <option value="">— No section —</option>
                      {availableSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer">
                  <input
                    type="checkbox"
                    name="generate_credentials"
                    value="true"
                    defaultChecked
                    className="mt-0.5 w-4 h-4 rounded border-[hsl(var(--border))] text-[hsl(var(--accent))]"
                  />
                  <div>
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                      Generate student portal login credentials
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                      Creates a portal account immediately so the student can sign in using their Admission Number and temporary password.
                    </p>
                  </div>
                </label>

                {formError && <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 px-3 py-2 rounded-lg">{formError}</p>}

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 pt-3 border-t border-[hsl(var(--border))]">
                  <button type="button" onClick={() => setShowAddModal(false)} disabled={isPending}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-lg border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors">Cancel</button>
                  <button type="submit" disabled={isPending}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 py-2.5 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold hover:opacity-90 flex items-center justify-center gap-2 whitespace-nowrap">
                    {isPending ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Admitting...</> : '+ Admit Student'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Student Modal */}
      {editModalOpen && editModalStudent && (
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
              <form onSubmit={(e) => { e.preventDefault(); handleUpdateStudent(); }} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>First Name</label>
                    <input
                      type="text"
                      value={editFormData.first_name}
                      onChange={e => setEditFormData({ ...editFormData, first_name: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Last Name</label>
                    <input
                      type="text"
                      value={editFormData.last_name}
                      onChange={e => setEditFormData({ ...editFormData, last_name: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Email</label>
                    <input
                      type="email"
                      value={editFormData.email}
                      onChange={e => setEditFormData({ ...editFormData, email: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Gender</label>
                    <select
                      value={editFormData.gender}
                      onChange={e => setEditFormData({ ...editFormData, gender: e.target.value })}
                      className={selectCls}
                    >
                      <option value="">— Select —</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Phone</label>
                    <input
                      type="tel"
                      value={editFormData.phone}
                      onChange={e => setEditFormData({ ...editFormData, phone: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Date of Birth</label>
                    <input
                      type="date"
                      value={editFormData.date_of_birth}
                      onChange={e => setEditFormData({ ...editFormData, date_of_birth: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Blood Group</label>
                    <input
                      type="text"
                      value={editFormData.blood_group}
                      onChange={e => setEditFormData({ ...editFormData, blood_group: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Guardian Name</label>
                    <input
                      type="text"
                      value={editFormData.guardian_name}
                      onChange={e => setEditFormData({ ...editFormData, guardian_name: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Guardian Phone</label>
                    <input
                      type="text"
                      value={editFormData.guardian_phone}
                      onChange={e => setEditFormData({ ...editFormData, guardian_phone: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Guardian Email</label>
                    <input
                      type="email"
                      value={editFormData.guardian_email}
                      onChange={e => setEditFormData({ ...editFormData, guardian_email: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Guardian Relationship</label>
                    <input
                      type="text"
                      value={editFormData.guardian_relationship}
                      onChange={e => setEditFormData({ ...editFormData, guardian_relationship: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Address</label>
                    <input
                      type="text"
                      value={editFormData.address}
                      onChange={e => setEditFormData({ ...editFormData, address: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Medical Notes</label>
                    <textarea
                      value={editFormData.medical_notes}
                      onChange={e => setEditFormData({ ...editFormData, medical_notes: e.target.value })}
                      rows={2}
                      className="w-full min-h-[72px] px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                    />
                  </div>
                </div>

                {formError && <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 px-3 py-2 rounded-lg">{formError}</p>}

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
                    {isPending ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" /> Save Changes
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirmOpen && studentToDelete && (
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
              Are you sure you want to permanently delete <strong>{studentToDelete.first_name} {studentToDelete.last_name}</strong>?
              All associated data (enrollments, attendance, grades, invoices) will be removed.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sm:justify-end">
              <button
                onClick={() => setDeleteConfirmOpen(false)}
                disabled={isPending}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteStudent}
                disabled={isPending}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-sm font-bold text-red-400 hover:bg-red-500/15 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Delete Student
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenant}
          title="Student Portal Login Credentials"
          subtitle="Copy or print these one-time credentials. The student can sign in with their Admission Number."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
      <AvatarCropModal
        isOpen={Boolean(cropSourceUrl)}
        imageSrc={cropSourceUrl}
        onCancel={() => setCropSourceUrl(null)}
        onApply={({ avatarDataUrl }) => {
          setAvatarUrl(avatarDataUrl);
          setCropSourceUrl(null);
        }}
        title="Crop Student Profile Photo"
      />
    </>
  );
}
