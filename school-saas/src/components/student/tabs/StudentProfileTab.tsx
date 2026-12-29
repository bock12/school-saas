'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import {
  Download,
  Pencil,
  Shield,
  ChevronRight,
  Smartphone,
  Lock,
  CheckCircle2,
  X,
  Loader2,
  HeartPulse,
  GraduationCap,
  Users,
  Phone,
  Mail,
  AlertCircle,
  RotateCcw,
  Printer,
  ShieldAlert,
  Ban,
} from 'lucide-react';
import {
  changeStudentPasswordAction,
  updateStudentProfileAction,
} from '@/lib/actions/student-portal';
import { reportMissingStudentIdCardAction } from '@/lib/actions/student-id-card';
import {
  CR80_DIMENSIONS,
  FACILITY_CHECKPOINT_NAMES,
  buildDefaultStudentIdCardConfig,
  type IdCardIncidentRecord,
  type StudentIdCardData,
  type StudentIdCardSchoolInfo,
  type StudentIdCardSummary,
} from '@/lib/types/student-id-card';
import { StudentCr80IdCard } from '@/components/shared/student-id-card/StudentCr80IdCard';
import {
  downloadCr80Pdf,
  downloadCr80Png,
} from '@/components/shared/student-id-card/cr80-export';
import type { StudentPortalBundle } from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface StudentProfileTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type ProfileSubTab = 'personal' | 'academic' | 'guardians' | 'medical' | 'security';

const PROFILE_PREFS_KEY = 'student_portal_profile_prefs_v1';

export function StudentProfileTab({
  bundle,
}: StudentProfileTabProps) {
  const [subTab, setSubTab] = useState<ProfileSubTab>('personal');
  const [idCardSide, setIdCardSide] = useState<'front' | 'back'>('front');
  const [phone, setPhone] = useState(bundle.student.phone);
  const [address, setAddress] = useState(bundle.student.address);
  const [primaryLanguage, setPrimaryLanguage] = useState(
    bundle.student.primaryLanguage,
  );
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [portalLang, setPortalLang] = useState<
    'English (UK)' | 'English (US)' | 'French'
  >('English (UK)');

  const [showEditModal, setShowEditModal] = useState(false);
  const [editPhone, setEditPhone] = useState(bundle.student.phone);
  const [editAddress, setEditAddress] = useState(bundle.student.address);
  const [editLang, setEditLang] = useState(bundle.student.primaryLanguage);
  const [editError, setEditError] = useState<string | null>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [exportingCard, setExportingCard] = useState<'pdf' | 'png' | null>(null);
  const [cardSummaryState, setCardSummaryState] = useState<StudentIdCardSummary | null>(
    bundle.idCardSummary || null,
  );
  const [openIncidentState, setOpenIncidentState] = useState<IdCardIncidentRecord | null>(
    bundle.openIdCardIncident || null,
  );
  const [showMissingIdModal, setShowMissingIdModal] = useState(false);
  const [missingType, setMissingType] = useState<'lost_report' | 'stolen_report' | 'damaged_report'>('lost_report');
  const [missingLocation, setMissingLocation] = useState<string>(FACILITY_CHECKPOINT_NAMES[0]);
  const [missingDescription, setMissingDescription] = useState('');
  const [missingError, setMissingError] = useState<string | null>(null);
  const [submittingMissing, setSubmittingMissing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const toastTimerRef = useRef<number | null>(null);

  const idCardSchool: StudentIdCardSchoolInfo = {
    name: bundle.school.name,
    slug: bundle.school.slug,
    logoUrl: bundle.school.logoUrl,
    primaryColor: bundle.school.primaryColor,
    secondaryColor: bundle.school.secondaryColor,
    location: bundle.school.location,
    contactEmail: bundle.school.bursarEmail,
    contactPhone: bundle.school.bursarPhone,
  };
  const activeIdCardConfig =
    bundle.idCardConfig ||
    buildDefaultStudentIdCardConfig(idCardSchool, bundle.student.academicYear);
  const activeOrientation = activeIdCardConfig.activeOrientation;
  const activeCardDims = CR80_DIMENSIONS[activeOrientation];
  const primaryGuardian = bundle.guardians[0];
  const altGuardian = bundle.guardians[1];
  const idCardSummary = cardSummaryState;
  const idCardStudent: StudentIdCardData = {
    id: bundle.student.studentId,
    fullName: bundle.student.fullName,
    admissionNumber: bundle.student.admissionNumber,
    className: bundle.student.className,
    sectionName: bundle.student.sectionName,
    houseName: bundle.student.houseName,
    bloodGroup: bundle.medical.bloodGroup || bundle.student.bloodGroup,
    avatarUrl: bundle.student.avatarUrl,
    gender: bundle.student.gender,
    email: bundle.student.email,
    guardianName: primaryGuardian?.name || null,
    guardianRelationship: primaryGuardian?.relationship || 'Primary Guardian',
    guardianPhone: primaryGuardian?.phone || null,
    altContactName: altGuardian?.relationship || altGuardian?.name || null,
    altContactPhone: altGuardian?.phone || null,
    address,
    admittedAt: bundle.student.admissionDate,
    qrToken: bundle.student.qrToken,
    cardSerial:
      idCardSummary?.effectiveStatus === 'active' ? idCardSummary.cardSerial : null,
    cardVersion:
      idCardSummary?.effectiveStatus === 'active' ? idCardSummary.cardVersion : null,
    cardStatus: idCardSummary?.effectiveStatus || null,
    cardExpiresAt: idCardSummary?.expiresAt || null,
  };

  const initials = bundle.student.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setFeedback(null), 3200);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(PROFILE_PREFS_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<{
          twoFactorEnabled: boolean;
          alertsEnabled: boolean;
          portalLang: 'English (UK)' | 'English (US)' | 'French';
        }>;
        if (typeof parsed.twoFactorEnabled === 'boolean') {
          setTwoFactorEnabled(parsed.twoFactorEnabled);
        }
        if (typeof parsed.alertsEnabled === 'boolean') {
          setAlertsEnabled(parsed.alertsEnabled);
        }
        if (
          parsed.portalLang === 'English (UK)' ||
          parsed.portalLang === 'English (US)' ||
          parsed.portalLang === 'French'
        ) {
          setPortalLang(parsed.portalLang);
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  function saveAccountPrefs(
    patch: Partial<{
      twoFactorEnabled: boolean;
      alertsEnabled: boolean;
      portalLang: 'English (UK)' | 'English (US)' | 'French';
    }>,
  ) {
    try {
      const next = {
        twoFactorEnabled,
        alertsEnabled,
        portalLang,
        ...patch,
      };
      window.localStorage.setItem(PROFILE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleOpenEdit() {
    setEditPhone(phone);
    setEditAddress(address);
    setEditLang(primaryLanguage);
    setEditError(null);
    setShowEditModal(true);
  }

  async function handleDownloadIdCard(mode: 'pdf' | 'png') {
    if (exportingCard) return;
    setExportingCard(mode);
    try {
      if (mode === 'png') {
        await downloadCr80Png({
          student: idCardStudent,
          school: idCardSchool,
          config: activeIdCardConfig,
          orientation: activeOrientation,
          side: idCardSide,
        });
        showToast(
          'ok',
          `Downloaded your active ${activeOrientation} CR80 Digital ID (${idCardSide}) as PNG.`,
        );
      } else {
        await downloadCr80Pdf(
          {
            student: idCardStudent,
            school: idCardSchool,
            config: activeIdCardConfig,
            orientation: activeOrientation,
          },
          'exact',
        );
        showToast(
          'ok',
          `Downloaded your active ${activeOrientation} CR80 ID card as PDF (${activeCardDims.label}).`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not download Digital ID card.';
      showToast('err', msg);
    } finally {
      setExportingCard(null);
    }
  }

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setEditError(null);
    if (!editPhone.trim() || !editAddress.trim()) {
      setEditError('Phone number and home address are required.');
      return;
    }
    startTransition(async () => {
      const res = await updateStudentProfileAction(bundle.school.slug, {
        phone: editPhone.trim(),
        address: editAddress.trim(),
        primaryLanguage: editLang.trim(),
      });
      if (res.success) {
        setPhone(editPhone.trim());
        setAddress(editAddress.trim());
        if (editLang.trim()) setPrimaryLanguage(editLang.trim());
        setShowEditModal(false);
        showToast('ok', res.message);
      } else {
        setEditError(res.message);
      }
    });
  }

  function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    startTransition(async () => {
      const res = await changeStudentPasswordAction(
        bundle.school.slug,
        currentPassword,
        newPassword,
      );
      if (res.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setShowPasswordModal(false);
        showToast('ok', res.message);
      } else {
        setPasswordError(res.message);
      }
    });
  }

  async function handleSubmitMissingId(e: React.FormEvent) {
    e.preventDefault();
    setMissingError(null);
    if (missingDescription.trim().length < 5) {
      setMissingError('Please describe where/when the ID card went missing or was damaged.');
      return;
    }
    setSubmittingMissing(true);
    try {
      const res = await reportMissingStudentIdCardAction(bundle.school.slug, {
        studentId: bundle.student.studentId,
        incidentType: missingType,
        lastSeenLocation: missingLocation,
        description: missingDescription.trim(),
      });
      if (res.success) {
        if (res.incident) setOpenIncidentState(res.incident);
        if (res.autoRevokedCardSerial || missingType === 'lost_report' || missingType === 'stolen_report') {
          setCardSummaryState((current) =>
            current ? { ...current, status: 'revoked', effectiveStatus: 'revoked' } : current,
          );
        }
        setShowMissingIdModal(false);
        setMissingDescription('');
        showToast('ok', res.message);
      } else {
        setMissingError(res.message);
      }
    } finally {
      setSubmittingMissing(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Floating bounded toast */}
      {feedback && (
        <div
          className={cn(
            'fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-xl flex items-center justify-between gap-2.5 no-print',
            feedback.type === 'ok'
              ? 'bg-[#0B2253] border-amber-400/30 text-white'
              : 'bg-rose-700 border-rose-500 text-white',
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#F5B700] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-white shrink-0" />
            )}
            <span className="min-w-0">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 rounded hover:bg-white/10 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Breadcrumb + Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Student Portal /{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Student Profile
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-1">
            Student Profile
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage your personal information, guardian contacts, digital ID card, academic records, and portal preferences
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto shrink-0 no-print">
          <button
            type="button"
            disabled={exportingCard !== null}
            onClick={() => void handleDownloadIdCard('pdf')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {exportingCard === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="sm:hidden">ID PDF</span>
            <span className="hidden sm:inline">Download ID PDF</span>
          </button>
          <button
            type="button"
            onClick={handleOpenEdit}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors shadow-xs whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            Edit Profile
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1">
        {(
          [
            { id: 'personal', label: 'Personal Info' },
            { id: 'academic', label: 'Academic Profile' },
            { id: 'guardians', label: 'Guardians' },
            { id: 'medical', label: 'Medical & Emergency' },
            { id: 'security', label: 'Account & Security' },
          ] as Array<{ id: ProfileSubTab; label: string }>
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors',
                active
                  ? 'border-[#F5B700] text-slate-900 dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Main Content (8 cols) */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* Student Hero Identity Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
            <div className="h-20 sm:h-24 bg-[#0B2253] relative overflow-hidden">
              <svg
                viewBox="0 0 800 100"
                className="w-full h-full opacity-25"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <polygon points="560,0 640,0 640,100 560,100" fill="#1D4ED8" />
                <polygon points="640,0 720,0 720,100" fill="#F5B700" />
                <polygon points="720,0 800,0 800,100 720,100" fill="#1E3A8A" />
                <circle cx="680" cy="50" r="36" fill="#F5B700" fillOpacity="0.4" />
              </svg>
            </div>

            <div className="px-4 sm:px-6 pb-5 sm:pb-6 -mt-10 sm:-mt-12 relative flex flex-col sm:flex-row sm:items-end gap-3.5 sm:gap-5">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#0B2253] text-white border-4 border-white dark:border-slate-900 shadow-md flex items-center justify-center text-xl sm:text-2xl font-bold overflow-hidden shrink-0">
                {bundle.student.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={bundle.student.avatarUrl}
                    alt={bundle.student.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </div>

              <div className="flex-1 min-w-0 sm:pt-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                      {bundle.student.fullName}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F5B700] text-[#0B2253] text-[11px] sm:text-xs font-bold">
                        {bundle.student.streamName}
                      </span>
                      <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        ID: {bundle.student.admissionNumber}
                      </span>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold shrink-0">
                    {bundle.student.statusLabel}
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0 col-span-2 sm:col-span-1">
                    <span className="w-5 h-5 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                      <Shield className="w-3 h-3" />
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      House: {bundle.student.houseName}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">Admission Date</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {bundle.student.admissionDate}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">Current Term</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {bundle.student.currentTerm}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* PERSONAL INFORMATION */}
          {(subTab === 'personal' || subTab === 'guardians') && (
            <>
              {subTab === 'personal' && (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6">
                  <div className="flex items-center justify-between gap-2 mb-4 sm:mb-5">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Personal &amp; Contact Details
                    </h3>
                    <button
                      type="button"
                      onClick={handleOpenEdit}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B2253] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      aria-label="Edit personal details"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-4 sm:gap-y-5 gap-x-8 text-xs sm:text-sm">
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Full Name</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                        {bundle.student.fullName}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Date of Birth</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{bundle.student.dateOfBirth}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {bundle.student.ageLabel}
                        </span>
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Gender</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {bundle.student.gender}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Nationality</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {bundle.student.nationality}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Student Email</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-all">
                        {bundle.student.email}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Phone Number</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {phone}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Home Address</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                        {address}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Blood Group</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {bundle.student.bloodGroup}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Primary Language</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {primaryLanguage}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs text-slate-400">Religion</p>
                      <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                        {bundle.student.religion}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Parent / Guardian Information */}
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Parent / Guardian Information
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    {bundle.guardians.length}{' '}
                    {bundle.guardians.length === 1 ? 'Contact' : 'Contacts'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                  {bundle.guardians.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3 min-w-0 bg-slate-50/40 dark:bg-slate-800/30"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {g.name}
                          </p>
                          <span
                            className={cn(
                              'inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold',
                              g.tone === 'navy'
                                ? 'bg-[#0B2253] text-white'
                                : 'bg-[#F5B700] text-[#0B2253]',
                            )}
                          >
                            {g.badge}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Occupation:</span>
                          <span className="font-semibold text-right break-words min-w-0">
                            {g.occupation}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Phone:</span>
                          <span className="font-semibold tabular-nums text-right truncate">
                            {g.phone}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Email:</span>
                          <span className="font-semibold text-right break-all min-w-0">
                            {g.email}
                          </span>
                        </p>
                        <p className="flex justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Address:</span>
                          <span className="font-semibold text-right break-words min-w-0">
                            {g.address}
                          </span>
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-cols-2 gap-2">
                        <a
                          href={
                            g.phone && g.phone !== 'Not provided'
                              ? `tel:${g.phone.replace(/\s+/g, '')}`
                              : undefined
                          }
                          className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Phone className="w-3 h-3" />
                          Call
                        </a>
                        <a
                          href={
                            g.email && g.email.includes('@')
                              ? `mailto:${g.email}`
                              : undefined
                          }
                          className="inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Mail className="w-3 h-3" />
                          Email
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ACADEMIC PROFILE SUB-TAB */}
          {subTab === 'academic' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <GraduationCap className="w-5 h-5 text-[#0B2253] dark:text-amber-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Academic Stream &amp; Standing
                </h3>
              </div>

              {/* 4 KPI cards aligned 2-col on mobile/tablet, 4-col on desktop */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 min-w-0">
                  <p className="text-[11px] text-slate-500 truncate">Class &amp; Stream</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">
                    {bundle.student.streamName}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 min-w-0">
                  <p className="text-[11px] text-slate-500 truncate">Cumulative GPA</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 tabular-nums truncate">
                    {bundle.kpis.gpa} / 4.0
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 min-w-0">
                  <p className="text-[11px] text-slate-500 truncate">Class Standing</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">
                    {bundle.kpis.classRank}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 min-w-0">
                  <p className="text-[11px] text-slate-500 truncate">Attendance</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 tabular-nums truncate">
                    {bundle.kpis.attendanceRatePct}% · {bundle.student.housePoints} pts
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Enrolled Subjects ({bundle.courses.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {bundle.courses.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs min-w-0"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {c.subjectName}
                      </span>
                      <span className="text-slate-500 font-mono shrink-0">
                        {c.courseCode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* MEDICAL & EMERGENCY SUB-TAB */}
          {subTab === 'medical' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <HeartPulse className="w-5 h-5 text-rose-500 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Campus Clinic &amp; Emergency Medical Record
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Blood Group &amp; Genotype
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {bundle.medical.bloodGroup} · Genotype {bundle.medical.genotype}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Preferred Emergency Clinic
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                    {bundle.medical.emergencyHospital}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Designated Family Physician
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                    {bundle.medical.emergencyDoctor}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Known Allergies
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {bundle.medical.allergies.map((item) => (
                      <span
                        key={item}
                        className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-xs font-semibold"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Medications / Dietary Notes
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {bundle.medical.medications.map((item) => (
                      <span
                        key={item}
                        className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-xs font-semibold"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs text-slate-400">
                    Chronic Conditions
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {bundle.medical.conditions.map((item) => (
                      <span
                        key={item}
                        className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-xs font-semibold"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-800 dark:text-white">
                  Clinic Notes:{' '}
                </span>
                {bundle.medical.medicalNotes}
              </div>
            </div>
          )}

          {/* ACCOUNT & SECURITY SUB-TAB */}
          {subTab === 'security' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <Lock className="w-5 h-5 text-[#0B2253] dark:text-amber-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Portal Security &amp; Login Sessions
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Password
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Keep your student account secured with a strong password
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordError(null);
                      setShowPasswordModal(true);
                    }}
                    className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#0B2253] hover:bg-[#133273] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    Change Password
                  </button>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Two-Factor Authentication
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Extra verification for grade &amp; transcript downloads
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !twoFactorEnabled;
                      setTwoFactorEnabled(next);
                      saveAccountPrefs({ twoFactorEnabled: next });
                      showToast(
                        'ok',
                        next
                          ? 'Two-factor authentication enabled.'
                          : 'Two-factor authentication paused.',
                      );
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-xs font-bold shrink-0 transition-colors',
                      twoFactorEnabled
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                    )}
                  >
                    {twoFactorEnabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Last Active Session
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {bundle.student.lastLoginLabel}
                    </p>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column (4 cols): side-by-side 2-col on tablets, stacked on desktop */}
        <div className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-5 items-start">
          {/* Digital Student ID Card — Strictly shows the admin-activated CR80 version */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Digital Student ID Card
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Valid for {activeIdCardConfig.academicYear} · {activeCardDims.label}
                </p>
                {idCardSummary && (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    Serial: {idCardSummary.cardSerial}
                    {idCardSummary.expiresAt ? ` · Exp ${idCardSummary.expiresAt}` : ''}
                  </p>
                )}
              </div>
              {idCardSummary?.effectiveStatus === 'revoked' ? (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800">
                  <Ban className="w-3 h-3" />
                  Revoked
                </span>
              ) : idCardSummary?.effectiveStatus === 'expired' ? (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                  <ShieldAlert className="w-3 h-3" />
                  Expired
                </span>
              ) : idCardSummary ? (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                  Active · v{idCardSummary.cardVersion}
                </span>
              ) : (
                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                  Pending Issuance
                </span>
              )}
            </div>

            {idCardSummary?.effectiveStatus === 'revoked' && (
              <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                This card ({idCardSummary.cardSerial}) was revoked
                {idCardSummary.revocationReason ? `: ${idCardSummary.revocationReason}` : ''}. Any scan at campus gates or facilities will be flagged immediately. Please visit the school office for a replacement card.
              </div>
            )}

            {openIncidentState && (
              <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <p className="font-bold">
                  Open Complaint: {openIncidentState.incidentType.replace(/_/g, ' ')} ({openIncidentState.status})
                </p>
                <p className="text-[11px] mt-0.5 opacity-90">{openIncidentState.description}</p>
              </div>
            )}

            <div className="mt-4 rounded-xl bg-slate-100/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex items-center justify-center">
              <div
                className={cn(
                  'mx-auto w-full',
                  activeOrientation === 'portrait' ? 'max-w-[290px] xl:max-w-[305px]' : 'max-w-[460px]',
                )}
              >
                <StudentCr80IdCard
                  student={idCardStudent}
                  school={idCardSchool}
                  config={activeIdCardConfig}
                  orientation={activeOrientation}
                  side={idCardSide}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIdCardSide((s) => (s === 'front' ? 'back' : 'front'))}
                className="py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{idCardSide === 'front' ? 'View Back' : 'View Front'}</span>
              </button>
              <button
                type="button"
                disabled={exportingCard !== null}
                onClick={() => void handleDownloadIdCard('pdf')}
                className="py-2.5 px-3 rounded-lg bg-[#0B2559] hover:bg-[#103070] text-[#F5C518] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {exportingCard === 'pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">CR80 PDF</span>
              </button>
            </div>

            <button
              type="button"
              disabled={exportingCard !== null}
              onClick={() => void handleDownloadIdCard('png')}
              className="mt-2 w-full py-2.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {exportingCard === 'png' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">Download Active ID (PNG)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMissingError(null);
                setShowMissingIdModal(true);
              }}
              className="mt-2 w-full py-2.5 px-3 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/50 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {openIncidentState ? 'Report Another / Update Missing ID' : 'Report Missing or Stolen ID Card'}
              </span>
            </button>
          </div>

          {/* Quick Account Settings */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
              Quick Account Settings
            </h3>

            <div className="space-y-3.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPasswordError(null);
                  setShowPasswordModal(true);
                }}
                className="w-full flex items-center justify-between text-left py-1 text-slate-700 dark:text-slate-200 hover:text-[#0B2253] dark:hover:text-amber-400"
              >
                <span className="font-medium">Change Password</span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <div className="flex items-center justify-between gap-2 py-1">
                <span className="font-medium text-slate-700 dark:text-slate-200 min-w-0">
                  Two-Factor Auth
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold',
                      twoFactorEnabled
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                    )}
                  >
                    {twoFactorEnabled ? 'On' : 'Off'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={twoFactorEnabled}
                    aria-label="Toggle two-factor authentication"
                    onClick={() => {
                      const next = !twoFactorEnabled;
                      setTwoFactorEnabled(next);
                      saveAccountPrefs({ twoFactorEnabled: next });
                    }}
                    className={cn(
                      'w-9 h-5 rounded-full p-0.5 transition-colors',
                      twoFactorEnabled
                        ? 'bg-[#0B2253]'
                        : 'bg-slate-300 dark:bg-slate-700',
                    )}
                  >
                    <span
                      className={cn(
                        'block w-4 h-4 rounded-full bg-white transition-transform',
                        twoFactorEnabled ? 'translate-x-4' : 'translate-x-0',
                      )}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 py-1">
                <span className="font-medium text-slate-700 dark:text-slate-200 min-w-0">
                  Email &amp; SMS Alerts
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {alertsEnabled ? 'On' : 'Paused'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={alertsEnabled}
                    aria-label="Toggle email and SMS alerts"
                    onClick={() => {
                      const next = !alertsEnabled;
                      setAlertsEnabled(next);
                      saveAccountPrefs({ alertsEnabled: next });
                    }}
                    className={cn(
                      'w-9 h-5 rounded-full p-0.5 transition-colors',
                      alertsEnabled
                        ? 'bg-[#0B2253]'
                        : 'bg-slate-300 dark:bg-slate-700',
                    )}
                  >
                    <span
                      className={cn(
                        'block w-4 h-4 rounded-full bg-white transition-transform',
                        alertsEnabled ? 'translate-x-4' : 'translate-x-0',
                      )}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 py-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Linked Devices
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  2 Devices Active
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Portal Language
                </span>
                <select
                  value={portalLang}
                  onChange={(e) => {
                    const next = e.target.value as
                      | 'English (UK)'
                      | 'English (US)'
                      | 'French';
                    setPortalLang(next);
                    saveAccountPrefs({ portalLang: next });
                    showToast('ok', `Portal language set to ${next}.`);
                  }}
                  className="bg-transparent font-semibold text-slate-900 dark:text-white text-right focus:outline-none"
                >
                  <option value="English (UK)">English (UK)</option>
                  <option value="English (US)">English (US)</option>
                  <option value="French">French</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 py-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-medium text-slate-500 shrink-0">
                  Last Login
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 text-right truncate">
                  {bundle.student.lastLoginLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">
                Update Contact Information
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close edit profile modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSaveProfile}
              className="p-4 sm:p-6 space-y-4 overflow-y-auto"
            >
              {editError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {editError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Home Address
                </label>
                <input
                  type="text"
                  required
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Primary Language
                </label>
                <input
                  type="text"
                  value={editLang}
                  onChange={(e) => setEditLang(e.target.value)}
                  placeholder="e.g., English, Krio"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold disabled:opacity-60"
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">
                Change Student Portal Password
              </h3>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close change password modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSavePassword}
              className="p-4 sm:p-6 space-y-4 overflow-y-auto"
            >
              {passwordError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {passwordError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold disabled:opacity-60"
                >
                  {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Missing / Stolen / Damaged ID Card Modal */}
      {showMissingIdModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-rose-700 text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">
                Report Missing or Damaged Student ID Card
              </h3>
              <button
                type="button"
                onClick={() => setShowMissingIdModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close report modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMissingError(null);
                setSubmittingMissing(true);
                const res = await reportMissingStudentIdCardAction(bundle.school.slug, {
                  studentId: bundle.student.studentId,
                  incidentType: missingType,
                  lastSeenLocation: missingLocation,
                  description: missingDescription,
                });
                setSubmittingMissing(false);
                if (!res.success) {
                  setMissingError(res.message);
                  return;
                }
                if (res.incident) {
                  setOpenIncidentState(res.incident);
                }
                if (res.autoRevokedCardSerial && cardSummaryState) {
                  setCardSummaryState({
                    ...cardSummaryState,
                    status: 'revoked',
                    effectiveStatus: 'revoked',
                    revocationReason:
                      missingType === 'stolen_report'
                        ? 'Stolen (Reported Missing)'
                        : 'Lost / Stolen (Self-Reported)',
                    revokedAt: new Date().toISOString(),
                  });
                }
                setShowMissingIdModal(false);
                setMissingDescription('');
                setFeedback({ type: 'ok', text: res.message });
              }}
              className="p-4 sm:p-6 space-y-4 overflow-y-auto"
            >
              {missingError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {missingError}
                </div>
              )}
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                Reporting your card as <strong>Lost</strong> or <strong>Stolen</strong> immediately revokes the active card serial so security gates flag it if anyone attempts to enter campus with it.
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  What Happened?
                </label>
                <select
                  value={missingType}
                  onChange={(e) =>
                    setMissingType(
                      e.target.value as 'lost_report' | 'stolen_report' | 'damaged_report',
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="lost_report">Lost Card (Auto-Revoke &amp; Flag)</option>
                  <option value="stolen_report">Stolen Card (Auto-Revoke &amp; Flag)</option>
                  <option value="damaged_report">Damaged / Unreadable</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Last Seen Location
                </label>
                <select
                  value={missingLocation}
                  onChange={(e) => setMissingLocation(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {FACILITY_CHECKPOINT_NAMES.map((fac) => (
                    <option key={fac} value={fac}>
                      {fac}
                    </option>
                  ))}
                  <option value="Classroom / Off-Campus">Classroom / Off-Campus</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Details *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={missingDescription}
                  onChange={(e) => setMissingDescription(e.target.value)}
                  placeholder="Describe where and when the card went missing…"
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm resize-none"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMissingIdModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingMissing}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
                >
                  {submittingMissing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Complaint &amp; Lock Card
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
