'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  X,
  Printer,
  CreditCard,
  RotateCcw,
  CheckCircle2,
  Download,
  SlidersHorizontal,
  RectangleVertical,
  RectangleHorizontal,
  Columns2,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Save,
  FileSpreadsheet,
  Eye,
  Palette,
  Upload,
  Sparkles,
  ArrowLeftRight,
  Ban,
  Copy,
  History,
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  PenTool,
} from 'lucide-react';
import DigitalSignatureModal from '@/components/shared/DigitalSignatureModal';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import {
  CARD_REVOCATION_REASONS,
  CR80_DIMENSIONS,
  buildDefaultStudentIdCardConfig,
  type StudentIdCardConfig,
  type StudentIdCardData,
  type StudentIdCardIssuanceRecord,
  type StudentIdCardOrientation,
  type StudentIdCardSchoolInfo,
  type StudentIdCardThemeMode,
} from '@/lib/types/student-id-card';
import {
  getStudentIdCardConfigAction,
  getStudentIdCardHistoryAction,
  issueStudentIdCardAction,
  revokeStudentIdCardAction,
  saveStudentIdCardConfigAction,
  setActiveStudentIdCardOrientationAction,
} from '@/lib/actions/student-id-card';
import { buildStudentVerifyUrl } from '@/components/shared/student-id-card/id-card-codes';
import { StudentCr80IdCard } from '@/components/shared/student-id-card/StudentCr80IdCard';
import {
  downloadCr80Pdf,
  downloadCr80Png,
} from '@/components/shared/student-id-card/cr80-export';
import {
  ID_CARD_THEME_PRESETS,
  extractThemeColorsFromFile,
  extractThemeColorsFromImageUrl,
  normalizeHexColor,
  resolveIdCardTheme,
} from '@/components/shared/student-id-card/id-card-theme';
import { cn } from '@/lib/utils';

export interface StudentForCard {
  id: string;
  first_name: string;
  last_name: string;
  admission_number: string;
  email: string | null;
  gender: string | null;
  className: string;
  sectionName: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_relationship?: string | null;
  address?: string | null;
  blood_group?: string | null;
  house_name?: string | null;
  avatar_url: string | null;
  admitted_at: string;
}

interface StudentIdCardModalProps {
  student: StudentForCard;
  orgName: string;
  orgLogoUrl?: string | null;
  tenantSlug?: string;
  schoolInfo?: Partial<StudentIdCardSchoolInfo>;
  initialConfig?: StudentIdCardConfig;
  onConfigUpdated?: (config: StudentIdCardConfig) => void;
  onClose: () => void;
}

type ViewMode = 'front' | 'back' | 'both';
type MobilePane = 'preview' | 'settings';

export function StudentIdCardModal({
  student,
  orgName,
  orgLogoUrl,
  tenantSlug,
  schoolInfo,
  initialConfig,
  onConfigUpdated,
  onClose,
}: StudentIdCardModalProps) {
  const effectiveSlug = tenantSlug || schoolInfo?.slug || orgName;
  const school: StudentIdCardSchoolInfo = useMemo(
    () => ({
      name: schoolInfo?.name || orgName,
      slug: effectiveSlug,
      logoUrl: schoolInfo?.logoUrl ?? orgLogoUrl ?? null,
      primaryColor: schoolInfo?.primaryColor ?? '#0D2C68',
      secondaryColor: schoolInfo?.secondaryColor ?? '#F4C129',
      location: schoolInfo?.location ?? null,
      contactEmail: schoolInfo?.contactEmail ?? null,
      contactPhone: schoolInfo?.contactPhone ?? null,
      domain: schoolInfo?.domain ?? null,
      address: schoolInfo?.address ?? null,
      city: schoolInfo?.city ?? null,
      country: schoolInfo?.country ?? null,
    }),
    [schoolInfo, orgName, effectiveSlug, orgLogoUrl],
  );

  const defaultConfig = useMemo(
    () => initialConfig || buildDefaultStudentIdCardConfig(school),
    [initialConfig, school],
  );

  const [config, setConfig] = useState<StudentIdCardConfig>(defaultConfig);
  const [draftConfig, setDraftConfig] = useState<StudentIdCardConfig>(defaultConfig);
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [previewOrientation, setPreviewOrientation] = useState<StudentIdCardOrientation>(
    defaultConfig.activeOrientation,
  );
  const [viewMode, setViewMode] = useState<ViewMode>('front');
  const [showSettings, setShowSettings] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('preview');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exporting, setExporting] = useState<'png' | 'a4' | 'pdf' | null>(null);
  const [extractingColors, setExtractingColors] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [swatchTarget, setSwatchTarget] = useState<'primary' | 'accent'>('primary');
  const [samplePreviewUrl, setSamplePreviewUrl] = useState<string | null>(null);
  const samplePreviewRef = useRef<string | null>(null);
  const colorFileInputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  // Issuance & Revocation Tracking State
  const [cardHistory, setCardHistory] = useState<StudentIdCardIssuanceRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [issuingCard, setIssuingCard] = useState(false);
  const [expiryDateInput, setExpiryDateInput] = useState('');
  const [showRevokeForm, setShowRevokeForm] = useState(false);
  const [revokeReason, setRevokeReason] = useState<string>(CARD_REVOCATION_REASONS[0]);
  const [revokeNotes, setRevokeNotes] = useState('');
  const [revokingCard, setRevokingCard] = useState(false);
  const [showHistoryList, setShowHistoryList] = useState(false);

  useEffect(() => {
    return () => {
      if (samplePreviewRef.current) {
        URL.revokeObjectURL(samplePreviewRef.current);
      }
    };
  }, []);

  // Fetch latest saved config if modal opened without initialConfig
  useEffect(() => {
    if (initialConfig) return;
    let active = true;
    void getStudentIdCardConfigAction(effectiveSlug).then((res) => {
      if (!active || !res.success) return;
      setConfig(res.config);
      setDraftConfig(res.config);
      setPreviewOrientation(res.config.activeOrientation);
    });
    return () => {
      active = false;
    };
  }, [effectiveSlug, initialConfig]);

  // Fetch card issuance & revocation history for this student
  useEffect(() => {
    let active = true;
    void getStudentIdCardHistoryAction(effectiveSlug, student.id).then((res) => {
      if (!active) return;
      if (res.success) {
        setCardHistory(res.records);
      }
      setLoadingHistory(false);
    });
    return () => {
      active = false;
    };
  }, [effectiveSlug, student.id]);

  // Close cleanly on Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const latestCard = cardHistory[0] || null;
  const activeCard =
    cardHistory.find((r) => r.effectiveStatus === 'active') || null;
  const displayCardRecord = activeCard || latestCard;

  const cardStudent: StudentIdCardData = useMemo(
    () => ({
      id: student.id,
      fullName: `${student.first_name} ${student.last_name}`.trim(),
      admissionNumber: student.admission_number || '—',
      className: student.className || 'Unassigned',
      sectionName: student.sectionName || null,
      houseName: student.house_name || null,
      bloodGroup: student.blood_group || null,
      avatarUrl: student.avatar_url || null,
      gender: student.gender,
      email: student.email,
      guardianName: student.guardian_name || null,
      guardianRelationship: student.guardian_relationship || 'Primary Guardian',
      guardianPhone: student.guardian_phone || null,
      address: student.address || null,
      admittedAt: student.admitted_at,
      qrToken: `${draftConfig.verifiedPrefix}:${student.admission_number || student.id}`,
      cardSerial: activeCard?.cardSerial || null,
      cardVersion: activeCard?.cardVersion || null,
      cardStatus: displayCardRecord?.effectiveStatus || null,
      cardExpiresAt: activeCard?.expiresAt || null,
    }),
    [student, draftConfig.verifiedPrefix, activeCard, displayCardRecord],
  );

  const dims = CR80_DIMENSIONS[previewOrientation];
  const isPreviewActive = config.activeOrientation === previewOrientation;
  const resolvedTheme = useMemo(
    () => resolveIdCardTheme(draftConfig, school),
    [draftConfig, school],
  );

  function showNotice(type: 'ok' | 'err', text: string) {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  }

  function handleSelectThemeMode(mode: StudentIdCardThemeMode) {
    setExtractError(null);
    setDraftConfig((prev) => {
      if (mode === 'branding') {
        return {
          ...prev,
          themeMode: 'branding',
          presetId: null,
          primaryColor: normalizeHexColor(school.primaryColor, '#0D2C68'),
          accentColor: normalizeHexColor(school.secondaryColor, '#F4C129'),
        };
      }
      if (mode === 'preset') {
        const preset =
          ID_CARD_THEME_PRESETS.find((p) => p.id === prev.presetId) ||
          ID_CARD_THEME_PRESETS[0];
        return {
          ...prev,
          themeMode: 'preset',
          presetId: preset.id,
          primaryColor: preset.primary,
          accentColor: preset.accent,
        };
      }
      return {
        ...prev,
        themeMode: mode,
        presetId: null,
      };
    });
  }

  async function handleExtractFromSchoolLogo() {
    if (!school.logoUrl || extractingColors) return;
    setExtractError(null);
    setExtractingColors(true);
    try {
      const colors = await extractThemeColorsFromImageUrl(school.logoUrl);
      if (samplePreviewRef.current) {
        URL.revokeObjectURL(samplePreviewRef.current);
        samplePreviewRef.current = null;
        setSamplePreviewUrl(null);
      }
      setDraftConfig((prev) => ({
        ...prev,
        themeMode: 'logo',
        presetId: null,
        primaryColor: colors.primary,
        accentColor: colors.accent,
        extractedSwatches: colors.swatches,
      }));
      showNotice('ok', 'Extracted theme colors from school logo.');
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Could not read colors from the school logo.',
      );
    } finally {
      setExtractingColors(false);
    }
  }

  async function handleExtractFromUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || extractingColors) return;
    setExtractError(null);
    setExtractingColors(true);
    try {
      const { colors, previewUrl } = await extractThemeColorsFromFile(file);
      if (samplePreviewRef.current) {
        URL.revokeObjectURL(samplePreviewRef.current);
      }
      samplePreviewRef.current = previewUrl;
      setSamplePreviewUrl(previewUrl);
      setDraftConfig((prev) => ({
        ...prev,
        themeMode: 'logo',
        presetId: null,
        primaryColor: colors.primary,
        accentColor: colors.accent,
        extractedSwatches: colors.swatches,
      }));
      showNotice('ok', `Detected ${colors.swatches.length} colors from "${file.name}".`);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Could not extract colors from that image.',
      );
    } finally {
      setExtractingColors(false);
    }
  }

  function handleColorFieldChange(slot: 'primary' | 'accent', value: string) {
    const normalized = value.toUpperCase();
    setDraftConfig((prev) => ({
      ...prev,
      themeMode: prev.themeMode === 'logo' ? 'logo' : 'custom',
      presetId: null,
      primaryColor: slot === 'primary' ? normalized : prev.primaryColor,
      accentColor: slot === 'accent' ? normalized : prev.accentColor,
    }));
  }

  function handleSwapThemeColors() {
    setDraftConfig((prev) => {
      const current = resolveIdCardTheme(prev, school);
      return {
        ...prev,
        themeMode: prev.themeMode === 'logo' ? 'logo' : 'custom',
        presetId: null,
        primaryColor: current.accent,
        accentColor: current.primary,
      };
    });
  }

  function handleActivateVersion(orientation: StudentIdCardOrientation) {
    setFeedback(null);
    startTransition(async () => {
      const res = await setActiveStudentIdCardOrientationAction(effectiveSlug, orientation);
      if (res.success && res.config) {
        setConfig(res.config);
        setDraftConfig(res.config);
        onConfigUpdated?.(res.config);
        showNotice('ok', res.message);
      } else {
        showNotice('err', res.message || 'Could not update active ID card version.');
      }
    });
  }

  function handleSaveTemplateSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveStudentIdCardConfigAction(effectiveSlug, {
        ...draftConfig,
        activeOrientation: config.activeOrientation,
      });
      if (res.success && res.config) {
        setConfig(res.config);
        setDraftConfig(res.config);
        onConfigUpdated?.(res.config);
        showNotice('ok', res.message);
      } else {
        showNotice('err', res.message || 'Could not save template settings.');
      }
    });
  }

  function handleToggleCardOption(
    key: 'showLanyardSlot' | 'showMagneticStripe' | 'showHouse' | 'showBloodGroup',
    label: string,
  ) {
    const nextValue = !draftConfig[key];
    setDraftConfig((prev) => ({ ...prev, [key]: nextValue }));
    if (key === 'showMagneticStripe' && viewMode === 'front') {
      setViewMode('back');
    } else if ((key === 'showHouse' || key === 'showBloodGroup') && viewMode === 'back') {
      setViewMode('front');
    }
    showNotice('ok', `${label} turned ${nextValue ? 'ON' : 'OFF'} in live preview.`);
  }

  async function handleIssueOrReissueCard() {
    if (issuingCard) return;
    setIssuingCard(true);
    setFeedback(null);
    try {
      const res = await issueStudentIdCardAction(effectiveSlug, {
        studentId: student.id,
        orientation: previewOrientation,
        expiresAt: expiryDateInput.trim() || null,
      });
      if (res.success) {
        if (res.records) setCardHistory(res.records);
        setShowRevokeForm(false);
        showNotice('ok', res.message);
      } else {
        showNotice('err', res.message);
      }
    } finally {
      setIssuingCard(false);
    }
  }

  async function handleRevokeActiveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCard || revokingCard) return;
    setRevokingCard(true);
    setFeedback(null);
    try {
      const res = await revokeStudentIdCardAction(effectiveSlug, {
        cardId: activeCard.id,
        reason: revokeReason,
        notes: revokeNotes.trim() || null,
      });
      if (res.success) {
        if (res.records) setCardHistory(res.records);
        setShowRevokeForm(false);
        setRevokeNotes('');
        showNotice('ok', res.message);
      } else {
        showNotice('err', res.message);
      }
    } finally {
      setRevokingCard(false);
    }
  }

  async function handleCopyVerifyUrl() {
    const url = buildStudentVerifyUrl(
      school,
      cardStudent.admissionNumber,
      cardStudent.qrToken,
      activeCard?.cardSerial || latestCard?.cardSerial || null,
    );
    try {
      await navigator.clipboard.writeText(url);
      showNotice('ok', 'Verification link copied to clipboard.');
    } catch {
      showNotice('err', 'Could not copy verification link.');
    }
  }

  async function handleExport(kind: 'png' | 'a4' | 'pdf') {
    if (exporting) return;
    setExporting(kind);
    setFeedback(null);
    try {
      if (kind === 'png') {
        const targetSide: 'front' | 'back' = viewMode === 'back' ? 'back' : 'front';
        await downloadCr80Png({
          student: cardStudent,
          school,
          config: draftConfig,
          orientation: previewOrientation,
          side: targetSide,
        });
        showNotice(
          'ok',
          `Downloaded ${previewOrientation} CR80 ${targetSide} card as PNG (300 DPI).`,
        );
      } else if (kind === 'a4') {
        await downloadCr80Pdf(
          {
            student: cardStudent,
            school,
            config: draftConfig,
            orientation: previewOrientation,
          },
          'a4',
        );
        showNotice(
          'ok',
          `Downloaded A4 print sheet PDF with front & back at exact CR80 scale.`,
        );
      } else {
        await downloadCr80Pdf(
          {
            student: cardStudent,
            school,
            config: draftConfig,
            orientation: previewOrientation,
          },
          'exact',
        );
        showNotice(
          'ok',
          `Downloaded 2-page exact-scale CR80 PDF (${dims.label}).`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to export ID card file.';
      showNotice('err', msg);
    } finally {
      setExporting(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="CR80 Student ID Card Generator"
    >
      {/* Full-screen native sheet on mobile; spacious studio dialog on desktop */}
      <div className="bg-[hsl(var(--bg-primary))] sm:border border-[hsl(var(--border))] rounded-none sm:rounded-2xl w-full max-w-[1440px] h-[100dvh] sm:h-[90vh] sm:max-h-[940px] shadow-2xl flex flex-col overflow-hidden">
        {/* Compact Responsive Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0D2C68] text-[#F4C129] flex items-center justify-center shrink-0">
                <CreditCard className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[hsl(var(--text-primary))] truncate leading-tight">
                  Student ID Card Generator
                </h2>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate mt-0.5">
                  {cardStudent.fullName} · {cardStudent.admissionNumber}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                <ShieldCheck className="w-3 h-3" />
                Active: {config.activeOrientation === 'landscape' ? 'Landscape' : 'Portrait'}
              </span>
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className={cn(
                  'hidden lg:inline-flex h-9 px-3 rounded-lg border text-xs font-semibold items-center gap-1.5 transition-colors',
                  showSettings
                    ? 'bg-[#0D2C68] text-white border-[#0D2C68]'
                    : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]',
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showSettings ? 'Hide Settings' : 'Template Settings'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] transition-colors"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Active Badge + Pane Switcher */}
          <div className="mt-2.5 flex lg:hidden items-center justify-between gap-2">
            <div className="grid grid-cols-2 flex-1 gap-1 p-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setMobilePane('preview')}
                className={cn(
                  'h-8 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors',
                  mobilePane === 'preview'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-xs'
                    : 'text-[hsl(var(--text-tertiary))]',
                )}
              >
                <Eye className="w-3.5 h-3.5" />
                Card Preview
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('settings')}
                className={cn(
                  'h-8 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors',
                  mobilePane === 'settings'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-xs'
                    : 'text-[hsl(var(--text-tertiary))]',
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Settings
              </button>
            </div>
            <span className="md:hidden inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
              <ShieldCheck className="w-3 h-3" />
              {config.activeOrientation === 'landscape' ? 'Landscape' : 'Portrait'}
            </span>
          </div>
        </div>

        {/* Scrollable Workspace Body — true split-pane studio on desktop */}
        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden flex flex-col lg:flex-row">
          {/* Main Preview Studio Column */}
          <div
            className={cn(
              'flex-1 min-w-0 lg:overflow-y-auto p-3.5 sm:p-5 lg:p-6 space-y-4 lg:space-y-5',
              mobilePane !== 'preview' && 'hidden lg:block',
            )}
          >
            {feedback && (
              <div
                className={cn(
                  'px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2',
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400',
                )}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Clean Single-Row Desktop Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {/* Left: Orientation Toggle */}
              <div className="grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] shrink-0">
                  {(['portrait', 'landscape'] as const).map((orient) => {
                    const isActiveVersion = config.activeOrientation === orient;
                    const isSelected = previewOrientation === orient;
                    return (
                      <button
                        key={orient}
                        type="button"
                        onClick={() => setPreviewOrientation(orient)}
                        className={cn(
                          'h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all',
                          isSelected
                            ? 'bg-[#0D2C68] text-white shadow-sm'
                            : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]',
                        )}
                      >
                        {orient === 'portrait' ? (
                          <RectangleVertical className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <RectangleHorizontal className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="capitalize">{orient}</span>
                        {isActiveVersion && (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                            title="Active for students"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Row 2 / Right: Side Switcher + Set Active */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="grid grid-cols-3 sm:inline-flex gap-1 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                    {(['front', 'back', 'both'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setViewMode(m)}
                        className={cn(
                          'h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap',
                          viewMode === m
                            ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-xs border border-[hsl(var(--border))]'
                            : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]',
                        )}
                      >
                        {m === 'both' && <Columns2 className="w-3 h-3 hidden sm:inline" />}
                        {m === 'both' ? 'Both' : m === 'front' ? 'Front' : 'Back'}
                      </button>
                    ))}
                  </div>

                  {isPreviewActive ? (
                    <span className="h-10 sm:h-10 px-3 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Active for Students
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleActivateVersion(previewOrientation)}
                      className="h-10 px-3.5 rounded-xl bg-[#F4C129] hover:bg-[#eab308] text-[#0D2C68] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      {isPending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      )}
                      Set {previewOrientation === 'landscape' ? 'Landscape' : 'Portrait'} Active
                    </button>
                  )}
                </div>
              </div>

              {/* Studio Card Presentation Stage */}
              <div className="rounded-2xl border border-[hsl(var(--border))] bg-slate-100/90 dark:bg-slate-900/75 p-4 sm:p-6 lg:p-8 xl:p-10 min-h-[380px] lg:min-h-[440px] flex flex-col items-center justify-center">
                <div
                  className={cn(
                    'w-full grid items-start justify-items-center gap-6 lg:gap-8',
                    viewMode === 'both'
                      ? previewOrientation === 'portrait'
                        ? showSettings
                          ? 'grid-cols-1 sm:grid-cols-2 max-w-[680px] xl:max-w-[740px]'
                          : 'grid-cols-1 sm:grid-cols-2 max-w-[780px]'
                        : showSettings
                          ? 'grid-cols-1 xl:grid-cols-2 max-w-[1000px]'
                          : 'grid-cols-1 lg:grid-cols-2 max-w-[1140px]'
                      : 'grid-cols-1',
                  )}
                >
                  {(viewMode === 'front' || viewMode === 'both') && (
                    <div
                      className={cn(
                        'w-full mx-auto',
                        previewOrientation === 'portrait'
                          ? viewMode === 'both'
                            ? 'max-w-[300px] sm:max-w-[320px] xl:max-w-[345px]'
                            : 'max-w-[320px] sm:max-w-[360px] xl:max-w-[380px]'
                          : viewMode === 'both'
                            ? 'max-w-[460px] xl:max-w-[490px]'
                            : 'max-w-[520px] lg:max-w-[620px]',
                      )}
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center mb-2.5 tracking-wide">
                        Front <span aria-hidden="true">·</span> CR80 {previewOrientation}
                      </p>
                      <StudentCr80IdCard
                        student={cardStudent}
                        school={school}
                        config={draftConfig}
                        orientation={previewOrientation}
                        side="front"
                      />
                    </div>
                  )}

                  {(viewMode === 'back' || viewMode === 'both') && (
                    <div
                      className={cn(
                        'w-full mx-auto',
                        previewOrientation === 'portrait'
                          ? viewMode === 'both'
                            ? 'max-w-[300px] sm:max-w-[320px] xl:max-w-[345px]'
                            : 'max-w-[320px] sm:max-w-[360px] xl:max-w-[380px]'
                          : viewMode === 'both'
                            ? 'max-w-[460px] xl:max-w-[490px]'
                            : 'max-w-[520px] lg:max-w-[620px]',
                      )}
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center mb-2.5 tracking-wide">
                        Back <span aria-hidden="true">·</span> CR80 {previewOrientation}
                      </p>
                      <StudentCr80IdCard
                        student={cardStudent}
                        school={school}
                        config={draftConfig}
                        orientation={previewOrientation}
                        side="back"
                      />
                    </div>
                  )}
                </div>

                <p className="mt-5 text-[11px] text-center text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed tabular-nums">
                  Physical size: <span className="font-semibold text-slate-800 dark:text-slate-200">{dims.label}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  Active student portal version:{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">{config.activeOrientation}</span>
                </p>
              </div>

              {/* Card Issuance & Revocation Registry Panel */}
              <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0D2C68]/10 text-[#0D2C68] dark:bg-amber-400/10 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <BadgeCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                          Card Issuance Registry
                        </p>
                        {loadingHistory ? (
                          <span className="text-[10px] text-[hsl(var(--text-tertiary))]">
                            Loading…
                          </span>
                        ) : activeCard ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-mono">
                            Active · {activeCard.cardSerial} (v{activeCard.cardVersion})
                          </span>
                        ) : latestCard ? (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border',
                              latestCard.effectiveStatus === 'revoked'
                                ? 'bg-rose-500/15 text-rose-500 border-rose-500/25'
                                : 'bg-amber-500/15 text-amber-500 border-amber-500/25',
                            )}
                          >
                            {latestCard.effectiveStatus === 'revoked' ? 'Revoked' : 'Expired'} ·{' '}
                            {latestCard.cardSerial} (v{latestCard.cardVersion})
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-500/10 text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))]">
                            Not Yet Issued
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                        {activeCard
                          ? `QR verifies serial ${activeCard.cardSerial}${activeCard.expiresAt ? ` · Expires ${activeCard.expiresAt}` : ''}.`
                          : latestCard?.effectiveStatus === 'revoked'
                            ? `Latest card revoked${latestCard.revocationReason ? ` (${latestCard.revocationReason})` : ''}. Issue a replacement to restore active QR verification.`
                            : 'Issue an official serial so scans validate version and revocation status.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <input
                      type="date"
                      value={expiryDateInput}
                      onChange={(e) => setExpiryDateInput(e.target.value)}
                      aria-label="Optional card expiry date"
                      title="Optional card expiry date"
                      className="h-8 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-[11px] text-[hsl(var(--text-primary))]"
                    />
                    <button
                      type="button"
                      disabled={issuingCard}
                      onClick={() => void handleIssueOrReissueCard()}
                      className="h-8 px-3 rounded-lg bg-[#0D2C68] hover:bg-[#103885] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                    >
                      {issuingCard ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : activeCard ? (
                        <RefreshCw className="w-3.5 h-3.5" />
                      ) : (
                        <BadgeCheck className="w-3.5 h-3.5" />
                      )}
                      {activeCard ? 'Reissue Replacement' : 'Issue Official Card'}
                    </button>

                    {activeCard && (
                      <button
                        type="button"
                        onClick={() => setShowRevokeForm((v) => !v)}
                        className="h-8 px-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-500 hover:bg-rose-500/15 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyVerifyUrl()}
                      title="Copy QR verification URL"
                      className="h-8 px-2.5 rounded-lg border border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Link
                    </button>
                  </div>
                </div>

                {showRevokeForm && activeCard && (
                  <form
                    onSubmit={(e) => void handleRevokeActiveCard(e)}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 space-y-2.5"
                  >
                    <p className="text-[11px] font-bold text-rose-400">
                      Revoke {activeCard.cardSerial} (v{activeCard.cardVersion})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={revokeReason}
                        onChange={(e) => setRevokeReason(e.target.value)}
                        className="h-8 px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-xs text-[hsl(var(--text-primary))]"
                      >
                        {CARD_REVOCATION_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={revokeNotes}
                        onChange={(e) => setRevokeNotes(e.target.value)}
                        maxLength={240}
                        placeholder="Optional registry note…"
                        className="h-8 px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-xs text-[hsl(var(--text-primary))]"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRevokeForm(false)}
                        className="h-7 px-2.5 rounded-lg border border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-secondary))]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={revokingCard}
                        className="h-7 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60"
                      >
                        {revokingCard && <Loader2 className="w-3 h-3 animate-spin" />}
                        Confirm Revoke
                      </button>
                    </div>
                  </form>
                )}

                {cardHistory.length > 0 && (
                  <div className="pt-1 border-t border-[hsl(var(--border))]">
                    <button
                      type="button"
                      onClick={() => setShowHistoryList((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] py-1"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5" />
                        Issuance History ({cardHistory.length})
                      </span>
                      {showHistoryList ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {showHistoryList && (
                      <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {cardHistory.map((rec) => (
                          <div
                            key={rec.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-[hsl(var(--text-primary))]">
                                {rec.cardSerial}
                              </span>{' '}
                              <span className="text-[hsl(var(--text-tertiary))]">
                                · v{rec.cardVersion} · {rec.orientation}
                              </span>
                              {rec.revocationReason && (
                                <p className="text-[10px] text-rose-400 truncate">
                                  Revoked: {rec.revocationReason}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[10px] text-[hsl(var(--text-tertiary))]">
                                {new Date(rec.issuedAt).toLocaleDateString()}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase',
                                  rec.effectiveStatus === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : rec.effectiveStatus === 'revoked'
                                      ? 'bg-rose-500/15 text-rose-500'
                                      : 'bg-amber-500/15 text-amber-500',
                                )}
                              >
                                {rec.effectiveStatus}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Template Settings Column — independently scrollable inspector on desktop */}
            <form
              onSubmit={handleSaveTemplateSettings}
              className={cn(
                'p-4 sm:p-5 bg-[hsl(var(--bg-secondary))] space-y-4 shrink-0 lg:overflow-y-auto lg:border-l lg:border-[hsl(var(--border))]',
                mobilePane !== 'settings' && 'hidden',
                showSettings ? 'lg:block lg:w-[370px] xl:w-[410px]' : 'lg:hidden',
              )}
            >
              <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-primary))]">
                  Template Settings
                </h3>
                <span className="text-[11px] text-[hsl(var(--text-tertiary))]">All students</span>
              </div>

              {/* Hybrid ID Card Color Theme Section */}
              <div className="space-y-2.5 p-3 rounded-xl bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Palette className="w-3.5 h-3.5 text-[#0D2C68] dark:text-[#F4C129] shrink-0" />
                    <span className="font-bold uppercase tracking-wider text-[10px] text-[hsl(var(--text-primary))] truncate">
                      Card Color Theme
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" aria-label="Active theme swatches">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: resolvedTheme.primary }}
                      title={`Primary: ${resolvedTheme.primary}`}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: resolvedTheme.accent }}
                      title={`Accent: ${resolvedTheme.accent}`}
                    />
                  </div>
                </div>

                {/* 4-Way Theme Source Mode Selector */}
                <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                  {(
                    [
                      ['branding', 'Branding'],
                      ['logo', 'Image'],
                      ['preset', 'Presets'],
                      ['custom', 'Custom'],
                    ] as const
                  ).map(([mode, label]) => {
                    const active = draftConfig.themeMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleSelectThemeMode(mode)}
                        className={cn(
                          'h-7 px-1 rounded-md text-[10px] font-bold transition-colors truncate',
                          active
                            ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-xs'
                            : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]',
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Branding Mode Info */}
                {draftConfig.themeMode === 'branding' && (
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] leading-snug">
                    Synced automatically with your school&apos;s Branding colors. Switch tabs to extract colors from an image or customize manually.
                  </p>
                )}

                {/* Image / Logo Color Detection Panel */}
                {draftConfig.themeMode === 'logo' && (
                  <div className="space-y-2.5">
                    <input
                      ref={colorFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      onChange={(e) => void handleExtractFromUpload(e)}
                      className="hidden"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={extractingColors}
                        onClick={() => colorFileInputRef.current?.click()}
                        className="h-9 px-2.5 rounded-lg bg-[#0D2C68] hover:bg-[#103885] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        {extractingColors ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">Upload Image</span>
                      </button>
                      <button
                        type="button"
                        disabled={extractingColors || !school.logoUrl}
                        onClick={() => void handleExtractFromSchoolLogo()}
                        className="h-9 px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                        title={
                          school.logoUrl
                            ? 'Extract palette from current school logo'
                            : 'No school logo uploaded yet'
                        }
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">School Logo</span>
                      </button>
                    </div>

                    {extractError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-snug bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1.5">
                        {extractError}
                      </p>
                    )}

                    {(draftConfig.extractedSwatches?.length || 0) > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold text-[hsl(var(--text-tertiary))]">
                            Detected Colors (tap to assign)
                          </span>
                          <div className="inline-flex rounded-md border border-[hsl(var(--border))] overflow-hidden text-[9px] font-bold">
                            <button
                              type="button"
                              onClick={() => setSwatchTarget('primary')}
                              className={cn(
                                'px-1.5 py-0.5 transition-colors',
                                swatchTarget === 'primary'
                                  ? 'bg-[#0D2C68] text-white'
                                  : 'text-[hsl(var(--text-tertiary))]',
                              )}
                            >
                              Primary
                            </button>
                            <button
                              type="button"
                              onClick={() => setSwatchTarget('accent')}
                              className={cn(
                                'px-1.5 py-0.5 transition-colors',
                                swatchTarget === 'accent'
                                  ? 'bg-[#0D2C68] text-white'
                                  : 'text-[hsl(var(--text-tertiary))]',
                              )}
                            >
                              Accent
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {samplePreviewUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={samplePreviewUrl}
                              alt="Uploaded color sample"
                              className="w-7 h-7 rounded-md object-contain bg-white border border-[hsl(var(--border))] shrink-0"
                            />
                          )}
                          {(draftConfig.extractedSwatches || []).map((swatch) => {
                            const isPrimary = resolvedTheme.primary === swatch;
                            const isAccent = resolvedTheme.accent === swatch;
                            return (
                              <button
                                key={swatch}
                                type="button"
                                onClick={() => handleColorFieldChange(swatchTarget, swatch)}
                                title={`Use ${swatch} as ${swatchTarget}`}
                                className={cn(
                                  'w-7 h-7 rounded-full border-2 transition-transform hover:scale-105 cursor-pointer',
                                  isPrimary || isAccent
                                    ? 'border-[hsl(var(--text-primary))] ring-2 ring-[#F4C129]/60'
                                    : 'border-black/15',
                                )}
                                style={{ backgroundColor: swatch }}
                                aria-label={`Assign ${swatch} as ${swatchTarget} color`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Curated Presets Grid */}
                {draftConfig.themeMode === 'preset' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {ID_CARD_THEME_PRESETS.map((preset) => {
                      const active =
                        draftConfig.presetId === preset.id ||
                        (resolvedTheme.primary === preset.primary &&
                          resolvedTheme.accent === preset.accent);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              themeMode: 'preset',
                              presetId: preset.id,
                              primaryColor: preset.primary,
                              accentColor: preset.accent,
                            }))
                          }
                          className={cn(
                            'flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left transition-all',
                            active
                              ? 'border-[#0D2C68] bg-[#0D2C68]/8 dark:border-[#F4C129] dark:bg-[#F4C129]/10'
                              : 'border-[hsl(var(--border))] hover:border-[hsl(var(--text-tertiary))]',
                          )}
                        >
                          <span className="inline-flex shrink-0 -space-x-1">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/80"
                              style={{ backgroundColor: preset.primary }}
                            />
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/80"
                              style={{ backgroundColor: preset.accent }}
                            />
                          </span>
                          <span className="text-[10px] font-semibold text-[hsl(var(--text-primary))] truncate">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Fine-Tune Primary & Accent Pickers (Always available for Image/Preset/Custom) */}
                {draftConfig.themeMode !== 'branding' && (
                  <div className="pt-1.5 border-t border-[hsl(var(--border))] space-y-2">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                      <label className="space-y-1 min-w-0">
                        <span className="block text-[10px] font-semibold text-[hsl(var(--text-secondary))]">
                          Primary
                        </span>
                        <div className="flex items-center gap-1.5 h-8 px-1.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]">
                          <input
                            type="color"
                            value={resolvedTheme.primary}
                            onChange={(e) => handleColorFieldChange('primary', e.target.value)}
                            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                            aria-label="Primary ID card color"
                          />
                          <input
                            type="text"
                            value={draftConfig.primaryColor}
                            onChange={(e) => handleColorFieldChange('primary', e.target.value)}
                            maxLength={7}
                            className="w-full min-w-0 bg-transparent text-[11px] font-mono uppercase text-[hsl(var(--text-primary))] focus:outline-none"
                          />
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={handleSwapThemeColors}
                        title="Swap Primary and Accent colors"
                        aria-label="Swap Primary and Accent colors"
                        className="h-8 w-8 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center text-[hsl(var(--text-secondary))] shrink-0"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>

                      <label className="space-y-1 min-w-0">
                        <span className="block text-[10px] font-semibold text-[hsl(var(--text-secondary))]">
                          Accent
                        </span>
                        <div className="flex items-center gap-1.5 h-8 px-1.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]">
                          <input
                            type="color"
                            value={resolvedTheme.accent}
                            onChange={(e) => handleColorFieldChange('accent', e.target.value)}
                            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                            aria-label="Accent ID card color"
                          />
                          <input
                            type="text"
                            value={draftConfig.accentColor}
                            onChange={(e) => handleColorFieldChange('accent', e.target.value)}
                            maxLength={7}
                            className="w-full min-w-0 bg-transparent text-[11px] font-mono uppercase text-[hsl(var(--text-primary))] focus:outline-none"
                          />
                        </div>
                      </label>
                    </div>

                    {resolvedTheme.headerTitleAutoWhite && (
                      <p className="text-[10px] text-amber-700 dark:text-amber-300 leading-snug">
                        School name auto-adjusted to {resolvedTheme.headerSubtitleColor === '#FFFFFF' ? 'white' : 'dark'} on the header for clear readability.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Academic Year</span>
                  <input
                    value={draftConfig.academicYear}
                    onChange={(e) => setDraftConfig({ ...draftConfig, academicYear: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Valid Thru</span>
                  <input
                    value={draftConfig.validThruLabel}
                    onChange={(e) => setDraftConfig({ ...draftConfig, validThruLabel: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Principal Name</span>
                  <input
                    value={draftConfig.principalName}
                    onChange={(e) => setDraftConfig({ ...draftConfig, principalName: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Title</span>
                  <input
                    value={draftConfig.principalTitle}
                    onChange={(e) => setDraftConfig({ ...draftConfig, principalTitle: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {sanitizeSignatureDataUrl(draftConfig.principalSignatureUrl) ? (
                      <div className="bg-white border border-slate-200 rounded px-2 py-1 shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={sanitizeSignatureDataUrl(draftConfig.principalSignatureUrl)!}
                          alt="Principal signature preview"
                          className="h-6 max-w-[110px] object-contain"
                        />
                      </div>
                    ) : (
                      <span className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        No signature image saved (uses typed script)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSigModalOpen(true)}
                      className="h-8 px-2.5 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.2)] text-[11px] font-bold inline-flex items-center gap-1.5"
                    >
                      <PenTool className="w-3 h-3" />
                      {draftConfig.principalSignatureUrl ? 'Update Signature' : 'Draw / Upload Signature'}
                    </button>
                    {draftConfig.principalSignatureUrl && (
                      <button
                        type="button"
                        onClick={() => setDraftConfig({ ...draftConfig, principalSignatureUrl: null })}
                        className="h-8 px-2.5 rounded-lg border border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Founded Year</span>
                  <input
                    value={draftConfig.foundedYear}
                    onChange={(e) => setDraftConfig({ ...draftConfig, foundedYear: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Verified Prefix</span>
                  <input
                    value={draftConfig.verifiedPrefix}
                    onChange={(e) => setDraftConfig({ ...draftConfig, verifiedPrefix: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="sm:col-span-2 lg:col-span-1 xl:col-span-2 space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">School Location</span>
                  <input
                    value={draftConfig.schoolLocation}
                    onChange={(e) => setDraftConfig({ ...draftConfig, schoolLocation: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="sm:col-span-2 lg:col-span-1 xl:col-span-2 space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">School Motto</span>
                  <input
                    value={draftConfig.motto}
                    onChange={(e) => setDraftConfig({ ...draftConfig, motto: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Contact Email</span>
                  <input
                    value={draftConfig.schoolEmail}
                    onChange={(e) => setDraftConfig({ ...draftConfig, schoolEmail: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Contact Phone</span>
                  <input
                    value={draftConfig.schoolPhone}
                    onChange={(e) => setDraftConfig({ ...draftConfig, schoolPhone: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="sm:col-span-2 lg:col-span-1 xl:col-span-2 space-y-1">
                  <span className="font-semibold text-[hsl(var(--text-secondary))]">Website</span>
                  <input
                    value={draftConfig.schoolWebsite}
                    onChange={(e) => setDraftConfig({ ...draftConfig, schoolWebsite: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Card Display Options
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
                  {(
                    [
                      ['showLanyardSlot', 'Lanyard Slot', 'Front & Back'],
                      ['showMagneticStripe', 'Mag Stripe', 'Back side'],
                      ['showHouse', 'Show House', 'Front side'],
                      ['showBloodGroup', 'Blood Group', 'Front side'],
                    ] as const
                  ).map(([key, label, sideHint]) => {
                    const checked = Boolean(draftConfig[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        aria-label={`Toggle ${label}`}
                        onClick={() => handleToggleCardOption(key, label)}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer select-none',
                          checked
                            ? 'bg-[#0D2C68]/8 border-[#0D2C68]/35 dark:bg-[#F4C129]/10 dark:border-[#F4C129]/35'
                            : 'bg-[hsl(var(--bg-primary))] border-[hsl(var(--border))] hover:border-[hsl(var(--text-tertiary))]',
                        )}
                      >
                        <div className="min-w-0">
                          <span className="block font-semibold text-[hsl(var(--text-primary))] truncate leading-tight">
                            {label}
                          </span>
                          <span className="block text-[10px] text-[hsl(var(--text-tertiary))] mt-0.5 leading-tight">
                            {sideHint}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none',
                              checked
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
                            )}
                          >
                            {checked ? 'On' : 'Off'}
                          </span>
                          <span
                            className={cn(
                              'relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors',
                              checked ? 'bg-[#0D2C68] dark:bg-[#F4C129]' : 'bg-slate-300 dark:bg-slate-600',
                            )}
                          >
                            <span
                              className={cn(
                                'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-0.5',
                                checked ? 'translate-x-4.5' : 'translate-x-0.5',
                              )}
                            />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full h-10 rounded-xl bg-[#0D2C68] hover:bg-[#103885] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Template Settings
              </button>
            </form>
        </div>

        {/* Sticky Responsive Action Footer */}
        <div className="shrink-0 px-3.5 sm:px-6 py-3 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setMobilePane('preview');
                setViewMode((v) => (v === 'front' ? 'back' : 'front'));
              }}
              className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{viewMode === 'front' ? 'Flip to Back' : 'Show Front'}</span>
            </button>

            <div className="contents sm:flex sm:items-center sm:gap-2">
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => void handleExport('png')}
                className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {exporting === 'png' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">Download PNG</span>
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => void handleExport('a4')}
                className="h-10 px-3.5 rounded-xl border border-[#0D2C68]/25 bg-[#0D2C68]/8 text-[#0D2C68] dark:text-amber-300 dark:border-amber-400/30 dark:bg-amber-400/10 hover:bg-[#0D2C68]/15 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {exporting === 'a4' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">A4 Sheet PDF</span>
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => void handleExport('pdf')}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#0D2C68] to-[#163a82] hover:opacity-95 text-[#F4C129] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition-opacity disabled:opacity-60"
              >
                {exporting === 'pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">Print CR80 PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <DigitalSignatureModal
        isOpen={sigModalOpen}
        onClose={() => setSigModalOpen(false)}
        title="Principal Official Signature"
        description="Draw, upload a PNG/JPEG/WebP signature scan, or type an official signature for CR80 Student ID cards."
        initialSignatureUrl={draftConfig.principalSignatureUrl}
        onSave={(dataUrl) => {
          setDraftConfig((prev) => ({
            ...prev,
            principalSignatureUrl: sanitizeSignatureDataUrl(dataUrl),
          }));
          setSigModalOpen(false);
        }}
      />
    </div>
  );
}
