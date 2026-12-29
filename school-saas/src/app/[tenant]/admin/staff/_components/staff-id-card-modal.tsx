'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  Download,
  FileDown,
  Palette,
  PenTool,
  ShieldCheck,
  ShieldAlert,
  History,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Upload,
  RotateCcw,
  Ban,
  Printer,
  Trash2,
} from 'lucide-react';
import type { StaffDirectoryEntry } from '@/lib/actions/staff-hcm';
import {
  STAFF_CARD_REVOCATION_REASONS,
  buildDefaultStaffIdCardConfig,
  type StaffIdCardConfig,
  type StaffIdCardData,
  type StaffIdCardIssuanceRecord,
  type StaffIdCardOrientation,
  type StaffIdCardSchoolInfo,
  type StaffIdCardSummary,
} from '@/lib/types/staff-id-card';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import {
  getStaffIdCardConfigAction,
  getStaffIdCardHistoryAction,
  issueStaffIdCardAction,
  revokeStaffIdCardAction,
  saveStaffIdCardConfigAction,
} from '@/lib/actions/staff-id-card';
import { StaffCr80IdCard } from '@/components/shared/staff-id-card/StaffCr80IdCard';
import {
  downloadStaffCr80Pdf,
  downloadStaffCr80Png,
} from '@/components/shared/staff-id-card/staff-cr80-export';
import {
  ID_CARD_THEME_PRESETS,
  extractThemeColorsFromFile,
  extractThemeColorsFromImageUrl,
  normalizeHexColor,
} from '@/components/shared/student-id-card/id-card-theme';
import DigitalSignatureModal from '@/components/shared/DigitalSignatureModal';

export function staffEntryToIdCardData(
  entry: StaffDirectoryEntry,
  summary?: StaffIdCardSummary | null,
): StaffIdCardData {
  return {
    id: entry.id,
    source: entry.source,
    fullName: entry.name,
    employeeId: entry.employeeId || `EMP-${entry.id.slice(0, 6).toUpperCase()}`,
    category: entry.category,
    position: entry.position,
    department: entry.department,
    email: entry.email,
    phone: entry.phone,
    qualification: entry.qualification,
    dateOfJoining: entry.dateOfJoining,
    employmentType: entry.employmentType,
    shift: entry.shift,
    zone: entry.zone,
    avatarUrl: entry.avatarUrl ?? null,
    cardSerial: summary?.cardSerial ?? null,
    cardVersion: summary?.cardVersion ?? null,
    cardStatus: summary?.effectiveStatus ?? null,
    cardExpiresAt: summary?.expiresAt ?? null,
  };
}

interface StaffIdCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantSlug: string;
  staff: StaffIdCardData | null;
  initialSchool?: StaffIdCardSchoolInfo | null;
  initialConfig?: StaffIdCardConfig | null;
  onIssuedOrUpdated?: (staffId: string, summary: StaffIdCardSummary | null) => void;
}

export function StaffIdCardModal({
  isOpen,
  onClose,
  tenantSlug,
  staff,
  initialSchool,
  initialConfig,
  onIssuedOrUpdated,
}: StaffIdCardModalProps) {
  const [school, setSchool] = useState<StaffIdCardSchoolInfo>(
    initialSchool || {
      name: tenantSlug.replace(/-/g, ' ').toUpperCase(),
      slug: tenantSlug,
    },
  );
  const [config, setConfig] = useState<StaffIdCardConfig>(
    initialConfig || buildDefaultStaffIdCardConfig(initialSchool),
  );
  const [orientation, setOrientation] = useState<StaffIdCardOrientation>(
    initialConfig?.activeOrientation || 'landscape',
  );
  const [viewMode, setViewMode] = useState<'both' | 'front' | 'back'>('both');
  const [activeTab, setActiveTab] = useState<'preview' | 'design' | 'security'>('preview');

  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [history, setHistory] = useState<StaffIdCardIssuanceRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [issueNotes, setIssueNotes] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<StaffIdCardIssuanceRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState<string>(STAFF_CARD_REVOCATION_REASONS[0]);
  const [revoking, setRevoking] = useState(false);

  const [isSigOpen, setIsSigOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!isOpen || !staff || !tenantSlug) return;
    setLoadingConfig(!initialConfig);
    setLoadingHistory(true);
    setBanner(null);

    const [cfgRes, histRes] = await Promise.all([
      initialConfig && initialSchool
        ? Promise.resolve({ success: true, config: initialConfig, school: initialSchool })
        : getStaffIdCardConfigAction(tenantSlug),
      getStaffIdCardHistoryAction(tenantSlug, staff.id),
    ]);

    if (cfgRes.success && cfgRes.config) {
      setConfig(cfgRes.config);
      setOrientation(cfgRes.config.activeOrientation);
    }
    if (cfgRes.success && cfgRes.school) {
      setSchool(cfgRes.school);
    }
    if (histRes.success) {
      setHistory(histRes.cards);
    }
    setLoadingConfig(false);
    setLoadingHistory(false);
  }, [isOpen, staff, tenantSlug, initialConfig, initialSchool]);

  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(t);
  }, [isOpen, loadWorkspace]);

  if (!isOpen || !staff) return null;

  const latestCard = history[0] ?? null;
  const activeCard = history.find((c) => c.effectiveStatus === 'active') ?? null;

  const previewStaff: StaffIdCardData = latestCard
    ? {
        ...staff,
        cardSerial: latestCard.cardSerial,
        cardVersion: latestCard.cardVersion,
        cardStatus: latestCard.effectiveStatus,
        cardExpiresAt: latestCard.expiresAt,
      }
    : staff;

  const handleSaveTemplate = async () => {
    setSavingTemplate(true);
    setBanner(null);
    const nextCfg: StaffIdCardConfig = { ...config, activeOrientation: orientation };
    const res = await saveStaffIdCardConfigAction(tenantSlug, nextCfg);
    if (res.success && res.config) {
      setConfig(res.config);
      setBanner({ type: 'ok', text: 'Staff ID card template saved as school default.' });
    } else {
      setBanner({ type: 'err', text: res.error || 'Could not save template.' });
    }
    setSavingTemplate(false);
  };

  const handleIssueCard = async () => {
    setIssuing(true);
    setBanner(null);
    const res = await issueStaffIdCardAction(tenantSlug, {
      staffRecordId: staff.id,
      staffSource: staff.source,
      employeeId: staff.employeeId,
      orientation,
      expiresAt: expiresAtInput || null,
      notes: issueNotes || null,
    });
    if (res.success && res.card) {
      const card = res.card;
      const histRes = await getStaffIdCardHistoryAction(tenantSlug, staff.id);
      if (histRes.success) setHistory(histRes.cards);
      setIssueNotes('');
      onIssuedOrUpdated?.(staff.id, {
        cardId: card.id,
        cardSerial: card.cardSerial,
        cardVersion: card.cardVersion,
        orientation: card.orientation,
        status: card.status,
        effectiveStatus: card.effectiveStatus,
        issuedAt: card.issuedAt,
        expiresAt: card.expiresAt,
        revokedAt: card.revokedAt,
        revocationReason: card.revocationReason,
      });
      setBanner({
        type: 'ok',
        text: `Issued ${card.cardSerial} (v${card.cardVersion}).`,
      });
    } else {
      setBanner({ type: 'err', text: res.error || 'Failed to issue card.' });
    }
    setIssuing(false);
  };

  const handleRevokeCard = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setBanner(null);
    const res = await revokeStaffIdCardAction(tenantSlug, {
      cardId: revokeTarget.id,
      reason: revokeReason,
    });
    if (res.success && res.card) {
      const histRes = await getStaffIdCardHistoryAction(tenantSlug, staff.id);
      if (histRes.success) {
        setHistory(histRes.cards);
        const top = histRes.cards[0];
        onIssuedOrUpdated?.(
          staff.id,
          top
            ? {
                cardId: top.id,
                cardSerial: top.cardSerial,
                cardVersion: top.cardVersion,
                orientation: top.orientation,
                status: top.status,
                effectiveStatus: top.effectiveStatus,
                issuedAt: top.issuedAt,
                expiresAt: top.expiresAt,
                revokedAt: top.revokedAt,
                revocationReason: top.revocationReason,
              }
            : null,
        );
      }
      setBanner({ type: 'ok', text: `Revoked ${revokeTarget.cardSerial}.` });
      setRevokeTarget(null);
    } else {
      setBanner({ type: 'err', text: res.error || 'Failed to revoke card.' });
    }
    setRevoking(false);
  };

  const handleExportPng = async (side: 'front' | 'back') => {
    setExporting(`png-${side}`);
    setBanner(null);
    try {
      await downloadStaffCr80Png({ staff: previewStaff, school, config, orientation, side });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'PNG export failed.' });
    }
    setExporting(null);
  };

  const handleExportPdf = async (sheet: 'exact' | 'a4') => {
    setExporting(`pdf-${sheet}`);
    setBanner(null);
    try {
      await downloadStaffCr80Pdf({ staff: previewStaff, school, config, orientation }, sheet);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'PDF export failed.' });
    }
    setExporting(null);
  };

  const handleExtractLogoColors = async () => {
    if (!school.logoUrl) return;
    setExtracting(true);
    setBanner(null);
    try {
      const colors = await extractThemeColorsFromImageUrl(school.logoUrl);
      setConfig((prev) => ({
        ...prev,
        themeMode: 'logo',
        primaryColor: colors.primary,
        accentColor: colors.accent,
        extractedSwatches: colors.swatches,
      }));
      setBanner({ type: 'ok', text: 'Extracted brand colors from school crest.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Color extraction failed.' });
    }
    setExtracting(false);
  };

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    setBanner(null);
    try {
      const { colors, previewUrl } = await extractThemeColorsFromFile(file);
      URL.revokeObjectURL(previewUrl);
      setConfig((prev) => ({
        ...prev,
        themeMode: 'logo',
        primaryColor: colors.primary,
        accentColor: colors.accent,
        extractedSwatches: colors.swatches,
      }));
      setBanner({ type: 'ok', text: 'Extracted theme colors from uploaded logo.' });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed.' });
    }
    setExtracting(false);
    e.target.value = '';
  };

  const sanitizedSig = sanitizeSignatureDataUrl(config.authorizedSignatureUrl);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-[1440px] h-[92vh] sm:h-[90vh] sm:max-h-[940px] rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.7)]">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[hsl(var(--text-primary))] truncate leading-tight">
              Staff CR80 ID Card — {staff.fullName}
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 truncate tabular-nums">
              {staff.category === 'teaching' ? 'Teaching Faculty' : 'Support Staff'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {staff.position}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {staff.department}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">{staff.employeeId}</span>
              {activeCard && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    Active {activeCard.cardSerial}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] p-1">
              {(['preview', 'design', 'security'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTab(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeTab === t
                      ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  {t === 'security' ? 'Issue & History' : t === 'design' ? 'Template & Sign' : 'Preview & Export'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`mx-5 mt-3 px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              banner.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {loadingConfig ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-[hsl(var(--text-secondary))]">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
              <p className="text-xs font-semibold">Loading staff ID template...</p>
            </div>
          ) : activeTab === 'preview' ? (
            <div className="space-y-5">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-1">
                    {(['landscape', 'portrait'] as const).map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => setOrientation(o)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                          orientation === o
                            ? 'bg-[hsl(var(--accent))] text-white'
                            : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                        }`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-1">
                    {(['both', 'front', 'back'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setViewMode(v)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                          viewMode === v
                            ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                            : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                        }`}
                      >
                        {v === 'both' ? 'Front & Back' : v}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={Boolean(exporting)}
                    onClick={() => void handleExportPng('front')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 cursor-pointer"
                  >
                    {exporting === 'png-front' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    PNG Front
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exporting)}
                    onClick={() => void handleExportPng('back')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 cursor-pointer"
                  >
                    {exporting === 'png-back' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    PNG Back
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exporting)}
                    onClick={() => void handleExportPdf('exact')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 cursor-pointer"
                  >
                    {exporting === 'pdf-exact' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                    CR80 PDF
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exporting)}
                    onClick={() => void handleExportPdf('a4')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 shadow-sm cursor-pointer"
                  >
                    {exporting === 'pdf-a4' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
                    A4 Cut-Sheet
                  </button>
                </div>
              </div>

              {/* Card Previews — Studio Mat Stage */}
              <div className="rounded-2xl border border-[hsl(var(--border))] bg-slate-100/90 dark:bg-slate-900/75 p-5 sm:p-8 lg:p-10 min-h-[420px] lg:min-h-[500px] flex flex-col items-center justify-center">
                <div
                  className={`w-full grid gap-6 lg:gap-10 items-start justify-items-center ${
                    viewMode === 'both'
                      ? orientation === 'portrait'
                        ? 'grid-cols-1 sm:grid-cols-2 max-w-[780px]'
                        : 'grid-cols-1 lg:grid-cols-2 max-w-[1160px]'
                      : orientation === 'portrait'
                        ? 'grid-cols-1 max-w-[360px] xl:max-w-[390px]'
                        : 'grid-cols-1 max-w-[580px] xl:max-w-[650px]'
                  }`}
                >
                  {(viewMode === 'both' || viewMode === 'front') && (
                    <div
                      className={`w-full space-y-2.5 ${
                        orientation === 'portrait' ? 'max-w-[350px]' : 'max-w-[560px]'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center tracking-wide">
                        Front <span aria-hidden="true">·</span> CR80 {orientation}
                      </p>
                      <StaffCr80IdCard
                        staff={previewStaff}
                        school={school}
                        config={config}
                        orientation={orientation}
                        side="front"
                      />
                    </div>
                  )}
                  {(viewMode === 'both' || viewMode === 'back') && (
                    <div
                      className={`w-full space-y-2.5 ${
                        orientation === 'portrait' ? 'max-w-[350px]' : 'max-w-[560px]'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center tracking-wide">
                        Back <span aria-hidden="true">·</span> CR80 {orientation}
                      </p>
                      <StaffCr80IdCard
                        staff={previewStaff}
                        school={school}
                        config={config}
                        orientation={orientation}
                        side="back"
                      />
                    </div>
                  )}
                </div>
                <p className="mt-6 text-[11px] text-slate-600 dark:text-slate-400 text-center tabular-nums">
                  {orientation === 'portrait' ? '53.98 × 85.6 mm' : '85.6 × 53.98 mm'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  ISO/IEC 7810 ID-1 CR80
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  300 DPI print-ready export
                </p>
              </div>
            </div>
          ) : activeTab === 'design' ? (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1fr)_520px] gap-6 items-start">
              <div className="space-y-4 min-w-0">
                {/* Theme presets */}
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.5)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                      Color Theme &amp; Crest Palette
                    </h3>
                    <div className="flex items-center gap-1.5">
                      {school.logoUrl && (
                        <button
                          type="button"
                          disabled={extracting}
                          onClick={() => void handleExtractLogoColors()}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                        >
                          {extracting ? 'Reading...' : 'From Logo'}
                        </button>
                      )}
                      <label className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        Upload
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleLogoFileUpload(e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ID_CARD_THEME_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            themeMode: 'preset',
                            presetId: preset.id,
                            primaryColor: preset.primary,
                            accentColor: preset.accent,
                          }))
                        }
                        className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          config.themeMode === 'preset' && config.presetId === preset.id
                            ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)]'
                            : 'border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))]'
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: preset.primary }} />
                          <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: preset.accent }} />
                        </div>
                        <p className="text-[10px] font-bold text-[hsl(var(--text-primary))] truncate">{preset.label}</p>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Primary Color</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={config.primaryColor}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              themeMode: 'custom',
                              primaryColor: normalizeHexColor(e.target.value, prev.primaryColor),
                            }))
                          }
                          className="w-8 h-8 rounded cursor-pointer"
                        />
                        <input
                          type="text"
                          value={config.primaryColor}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              themeMode: 'custom',
                              primaryColor: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Accent Color</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={config.accentColor}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              themeMode: 'custom',
                              accentColor: normalizeHexColor(e.target.value, prev.accentColor),
                            }))
                          }
                          className="w-8 h-8 rounded cursor-pointer"
                        />
                        <input
                          type="text"
                          value={config.accentColor}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              themeMode: 'custom',
                              accentColor: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </label>
                  </div>
                </div>

                {/* Metadata & Toggles */}
                <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.5)] p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Academic Year</span>
                      <input
                        type="text"
                        value={config.academicYear}
                        onChange={(e) => setConfig((p) => ({ ...p, academicYear: e.target.value }))}
                        className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Valid Thru Label</span>
                      <input
                        type="text"
                        value={config.validThruLabel}
                        onChange={(e) => setConfig((p) => ({ ...p, validThruLabel: e.target.value }))}
                        className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Authorized Officer</span>
                      <input
                        type="text"
                        value={config.authorizedByName}
                        onChange={(e) => setConfig((p) => ({ ...p, authorizedByName: e.target.value }))}
                        className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Officer Title</span>
                      <input
                        type="text"
                        value={config.authorizedByTitle}
                        onChange={(e) => setConfig((p) => ({ ...p, authorizedByTitle: e.target.value }))}
                        className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                      />
                    </label>
                  </div>

                  {/* Authorized Signature */}
                  <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[hsl(var(--text-primary))]">Authorized Signature</p>
                      {sanitizedSig ? (
                        <img src={sanitizedSig} alt="Authorized signature" className="h-9 mt-1 object-contain bg-white rounded px-2 py-1" />
                      ) : (
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Using typed script fallback until set.</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsSigOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-bold cursor-pointer"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        {sanitizedSig ? 'Update' : 'Draw / Upload'}
                      </button>
                      {sanitizedSig && (
                        <button
                          type="button"
                          onClick={() => setConfig((p) => ({ ...p, authorizedSignatureUrl: null }))}
                          className="p-1.5 rounded-lg border border-[hsl(var(--border))] text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Clear signature"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                    {[
                      ['showLanyardSlot', 'Lanyard Slot'] as const,
                      ['showMagneticStripe', 'Magnetic Stripe'] as const,
                      ['showDepartment', 'Show Department'] as const,
                      ['showEmergencyContact', 'HR Contact on Back'] as const,
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 p-2 rounded-xl border border-[hsl(var(--border))] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config[key]}
                          onChange={(e) => setConfig((p) => ({ ...p, [key]: e.target.checked }))}
                          className="rounded"
                        />
                        <span className="font-semibold text-[hsl(var(--text-primary))]">{label}</span>
                      </label>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={savingTemplate}
                    onClick={() => void handleSaveTemplate()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {savingTemplate ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Save as Default Staff ID Template
                  </button>
                </div>
              </div>

              {/* Sticky Live Studio Preview on Desktop */}
              <div className="lg:sticky lg:top-0 space-y-3.5 rounded-2xl border border-[hsl(var(--border))] bg-slate-100/90 dark:bg-slate-900/75 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))]">
                    {(['front', 'back', 'both'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setViewMode(v)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize whitespace-nowrap cursor-pointer ${
                          viewMode === v
                            ? 'bg-[hsl(var(--accent))] text-white'
                            : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))]">
                      {(['landscape', 'portrait'] as const).map((o) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => setOrientation(o)}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold capitalize whitespace-nowrap cursor-pointer ${
                            orientation === o
                              ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))]'
                              : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfig(buildDefaultStaffIdCardConfig(school, config.academicYear))}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                  </div>
                </div>

                <div
                  className={`grid gap-4 justify-items-center items-start ${
                    viewMode === 'both' && orientation === 'portrait'
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1'
                  }`}
                >
                  {(viewMode === 'both' || viewMode === 'front') && (
                    <div className={`w-full ${orientation === 'portrait' ? 'max-w-[260px]' : 'max-w-[460px]'}`}>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 text-center mb-1.5">
                        Front
                      </p>
                      <StaffCr80IdCard staff={previewStaff} school={school} config={config} orientation={orientation} side="front" />
                    </div>
                  )}
                  {(viewMode === 'both' || viewMode === 'back') && (
                    <div className={`w-full ${orientation === 'portrait' ? 'max-w-[260px]' : 'max-w-[460px]'}`}>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 text-center mb-1.5">
                        Back
                      </p>
                      <StaffCr80IdCard staff={previewStaff} school={school} config={config} orientation={orientation} side="back" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Issue / Reissue Panel */}
              <div className="lg:col-span-5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.5)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[hsl(var(--text-primary))] flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      {activeCard ? 'Reissue Replacement Staff ID' : 'Issue Official Staff ID Card'}
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                      Generates a unique <code className="font-mono">STF-YYYY-XXXXXX-Vn</code> serial and automatically supersedes any prior active badge.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Expiry Date (optional)</span>
                    <input
                      type="date"
                      value={expiresAtInput}
                      onChange={(e) => setExpiresAtInput(e.target.value)}
                      className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))]">Issuance Notes</span>
                    <input
                      type="text"
                      value={issueNotes}
                      onChange={(e) => setIssueNotes(e.target.value)}
                      placeholder="e.g. Initial onboarding badge or replacement after promotion"
                      className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={issuing}
                  onClick={() => void handleIssueCard()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {issuing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {activeCard ? 'Reissue New Version' : 'Issue Official Card'}
                </button>
              </div>

              {/* Revoke Confirmation */}
              {revokeTarget && (
                <div className="lg:col-span-12 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 space-y-3">
                  <p className="text-xs font-bold text-rose-300">
                    Revoke card <span className="font-mono">{revokeTarget.cardSerial}</span>? This immediately invalidates it on QR scans and campus gates.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={revokeReason}
                      onChange={(e) => setRevokeReason(e.target.value)}
                      className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-3 py-2 text-xs"
                    >
                      {STAFF_CARD_REVOCATION_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={revoking}
                      onClick={() => void handleRevokeCard()}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {revoking ? 'Revoking...' : 'Confirm Revoke'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevokeTarget(null)}
                      className="px-3.5 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Issuance History */}
              <div className="lg:col-span-7 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.5)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[hsl(var(--border))] flex items-center gap-2">
                  <History className="w-4 h-4 text-[hsl(var(--accent))]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[hsl(var(--text-primary))]">
                    Issuance &amp; Revocation History ({history.length})
                  </h3>
                </div>
                {loadingHistory ? (
                  <div className="p-8 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--accent))]" />
                  </div>
                ) : history.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
                    No official card serials issued yet for this staff member.
                  </p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border))]">
                    {history.map((c) => (
                      <div key={c.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-[hsl(var(--text-primary))]">{c.cardSerial}</span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))]">
                              v{c.cardVersion} · {c.orientation}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                c.effectiveStatus === 'active'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : c.effectiveStatus === 'revoked'
                                    ? 'bg-rose-500/15 text-rose-400'
                                    : 'bg-amber-500/15 text-amber-400'
                              }`}
                            >
                              {c.effectiveStatus}
                            </span>
                          </div>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            Issued {new Date(c.issuedAt).toLocaleDateString()}
                            {c.expiresAt ? ` · Expires ${c.expiresAt}` : ''}
                            {c.revocationReason ? ` · Reason: ${c.revocationReason}` : ''}
                          </p>
                        </div>
                        {c.effectiveStatus === 'active' && (
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-[11px] font-bold hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" /> Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <DigitalSignatureModal
        isOpen={isSigOpen}
        onClose={() => setIsSigOpen(false)}
        initialSignatureUrl={sanitizedSig}
        title="Authorized Staff ID Signature"
        description="Draw, upload a PNG/JPEG/WebP scan, or type the authorized signature printed on Staff ID cards."
        onSave={(dataUrl) => {
          setConfig((prev) => ({ ...prev, authorizedSignatureUrl: dataUrl }));
          setIsSigOpen(false);
        }}
      />
    </div>
  );
}
