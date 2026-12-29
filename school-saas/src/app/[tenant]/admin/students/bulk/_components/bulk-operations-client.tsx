'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
  Printer,
  QrCode,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Search,
  Upload,
  BadgeCheck,
  RefreshCw,
} from 'lucide-react';
import {
  CR80_DIMENSIONS,
  type StudentIdCardConfig,
  type StudentIdCardData,
  type StudentIdCardOrientation,
  type StudentIdCardSchoolInfo,
  type StudentIdCardSummary,
} from '@/lib/types/student-id-card';
import { bulkIssueStudentIdCardsAction } from '@/lib/actions/student-id-card';
import { StudentCr80IdCard } from '@/components/shared/student-id-card/StudentCr80IdCard';
import {
  downloadBulkCr80Pdf,
  type BulkCr80SheetLayout,
} from '@/components/shared/student-id-card/cr80-export';
import { cn } from '@/lib/utils';

export interface BulkStudentRecord {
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
  guardian_relationship: string | null;
  address: string | null;
  blood_group: string | null;
  is_active: boolean;
  admitted_at: string;
  avatar_url: string | null;
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  houseName: string | null;
  cardSummary?: StudentIdCardSummary | null;
}

export interface BulkClassOption {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

type BulkTab = 'import' | 'export' | 'ids';

function toCardData(
  s: BulkStudentRecord,
  verifiedPrefix: string,
  summary?: StudentIdCardSummary | null,
): StudentIdCardData {
  const effectiveSummary = summary !== undefined ? summary : s.cardSummary;
  const activeSummary =
    effectiveSummary?.effectiveStatus === 'active' ? effectiveSummary : null;
  return {
    id: s.id,
    fullName: `${s.first_name} ${s.last_name}`.trim() || 'Student',
    admissionNumber: s.admission_number || '—',
    className: s.className || 'Unassigned',
    sectionName: s.sectionName || null,
    houseName: s.houseName || null,
    bloodGroup: s.blood_group || null,
    avatarUrl: s.avatar_url || null,
    gender: s.gender,
    email: s.email,
    guardianName: s.guardian_name || null,
    guardianRelationship: s.guardian_relationship || 'Primary Guardian',
    guardianPhone: s.guardian_phone || null,
    address: s.address || null,
    admittedAt: s.admitted_at,
    qrToken: `${verifiedPrefix}:${s.admission_number || s.id}`,
    cardSerial: activeSummary?.cardSerial || null,
    cardVersion: activeSummary?.cardVersion || null,
    cardStatus: effectiveSummary?.effectiveStatus || null,
    cardExpiresAt: activeSummary?.expiresAt || null,
  };
}

function getInitials(firstName: string, lastName: string): string {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || 'ST';
}

function csvEscapeCell(value: string | null | undefined): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function estimatePdfPages(
  count: number,
  orientation: StudentIdCardOrientation,
  layout: BulkCr80SheetLayout,
): number {
  if (count <= 0) return 0;
  if (layout === 'exact') return count * 2;
  if (layout === 'a4-pairs') return Math.ceil(count / 4);
  const perSheet = orientation === 'portrait' ? 9 : 8;
  return Math.ceil(count / perSheet) * 2;
}

export function BulkOperationsClient({
  tenant,
  schoolInfo,
  initialIdCardConfig,
  students,
  classOptions,
  initialTab = 'import',
}: {
  tenant: string;
  schoolInfo: StudentIdCardSchoolInfo;
  initialIdCardConfig: StudentIdCardConfig;
  students: BulkStudentRecord[];
  classOptions: BulkClassOption[];
  initialTab?: BulkTab;
}) {
  const [selectedOperation, setSelectedOperation] = useState<BulkTab>(initialTab);

  // Export roster controls
  const [exportCohort, setExportCohort] = useState<string>('active');

  // Bulk ID card generator state
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const active = students.filter((s) => s.is_active);
    return new Set(active.slice(0, 12).map((s) => s.id));
  });
  const [orientation, setOrientation] = useState<StudentIdCardOrientation>(
    initialIdCardConfig.activeOrientation,
  );
  const [layout, setLayout] = useState<BulkCr80SheetLayout>('a4-pairs');
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [generating, setGenerating] = useState(false);
  const [issuingBatch, setIssuingBatch] = useState(false);
  const [issueSerialsOnExport, setIssueSerialsOnExport] = useState(true);
  const [batchExpiryDate, setBatchExpiryDate] = useState('');
  const [cardSummaryMap, setCardSummaryMap] = useState<Record<string, StudentIdCardSummary>>(() => {
    const initial: Record<string, StudentIdCardSummary> = {};
    for (const s of students) {
      if (s.cardSummary) initial[s.id] = s.cardSummary;
    }
    return initial;
  });
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedClassObj = useMemo(
    () => classOptions.find((c) => c.id === classFilter) || null,
    [classOptions, classFilter],
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'active' && !s.is_active) return false;
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (sectionFilter !== 'all' && s.sectionId !== sectionFilter) return false;
      if (!q) return true;
      const fullName = `${s.first_name} ${s.last_name}`.toLowerCase();
      const serial = (cardSummaryMap[s.id]?.cardSerial || '').toLowerCase();
      return (
        fullName.includes(q) ||
        (s.admission_number || '').toLowerCase().includes(q) ||
        (s.className || '').toLowerCase().includes(q) ||
        (s.houseName || '').toLowerCase().includes(q) ||
        serial.includes(q)
      );
    });
  }, [students, statusFilter, classFilter, sectionFilter, search, cardSummaryMap]);

  const selectedStudents = useMemo(
    () => students.filter((s) => selectedIds.has(s.id)),
    [students, selectedIds],
  );

  const missingPhotosCount = useMemo(
    () => selectedStudents.filter((s) => !s.avatar_url).length,
    [selectedStudents],
  );

  const previewRecord = selectedStudents[0] || filteredStudents[0] || students[0] || null;
  const previewSummary = previewRecord ? cardSummaryMap[previewRecord.id] || null : null;
  const previewCardData = useMemo(
    () =>
      previewRecord
        ? toCardData(previewRecord, initialIdCardConfig.verifiedPrefix, previewSummary)
        : null,
    [previewRecord, initialIdCardConfig.verifiedPrefix, previewSummary],
  );

  const estimatedPages = estimatePdfPages(selectedStudents.length, orientation, layout);
  const dims = CR80_DIMENSIONS[orientation];

  function toggleStudent(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSelectFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of filteredStudents) next.add(s.id);
      return next;
    });
  }

  function handleClearSelection() {
    setSelectedIds(new Set());
  }

  async function handleBatchIssueOrReissue(reissueExisting: boolean) {
    if (selectedStudents.length === 0 || issuingBatch || generating) return;
    setNotice(null);
    setIssuingBatch(true);
    try {
      const res = await bulkIssueStudentIdCardsAction(tenant, {
        studentIds: selectedStudents.map((s) => s.id),
        orientation,
        expiresAt: batchExpiryDate.trim() || null,
        reissueExisting,
      });
      if (res.success) {
        setCardSummaryMap((prev) => ({ ...prev, ...res.issuedByStudentId }));
        setNotice({ type: 'ok', text: res.message });
      } else {
        setNotice({ type: 'err', text: res.message });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update batch card registry.',
      });
    } finally {
      setIssuingBatch(false);
    }
  }

  async function handleGenerateBulkPdf() {
    if (selectedStudents.length === 0 || generating || issuingBatch) return;
    setNotice(null);
    setGenerating(true);
    setProgress({
      done: 0,
      total: selectedStudents.length,
      label: issueSerialsOnExport ? 'Assigning official card serials…' : 'Preparing cards…',
    });

    try {
      let latestMap = cardSummaryMap;
      if (issueSerialsOnExport) {
        const res = await bulkIssueStudentIdCardsAction(tenant, {
          studentIds: selectedStudents.map((s) => s.id),
          orientation,
          expiresAt: batchExpiryDate.trim() || null,
          reissueExisting: false,
        });
        if (!res.success) {
          throw new Error(res.message || 'Unable to assign official card serials.');
        }
        latestMap = { ...cardSummaryMap, ...res.issuedByStudentId };
        setCardSummaryMap(latestMap);
      }

      await downloadBulkCr80Pdf({
        students: selectedStudents.map((s) =>
          toCardData(s, initialIdCardConfig.verifiedPrefix, latestMap[s.id] || null),
        ),
        school: schoolInfo,
        config: initialIdCardConfig,
        orientation,
        layout,
        onProgress: (done, total, currentName) => {
          setProgress({ done, total, label: currentName });
        },
      });
      setNotice({
        type: 'ok',
        text: `Downloaded bulk ${
          layout === 'a4-pairs'
            ? 'A4 cut-sheet PDF'
            : layout === 'a4-duplex'
              ? 'A4 duplex PDF'
              : 'CR80 printer deck PDF'
        } for ${selectedStudents.length} student${selectedStudents.length === 1 ? '' : 's'} (${estimatedPages} page${estimatedPages === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to generate bulk ID card PDF right now.',
      });
    } finally {
      setGenerating(false);
      setProgress(null);
    }
  }

  function handleDownloadCsvExport() {
    const cohort = students.filter((s) => {
      if (exportCohort === 'active') return s.is_active;
      if (exportCohort === 'all') return true;
      return s.classId === exportCohort;
    });
    const headers = [
      'Admission Number',
      'First Name',
      'Last Name',
      'Class',
      'Section',
      'House',
      'Status',
      'Email',
      'Phone',
      'Guardian Name',
      'Guardian Phone',
      'Address',
      'Blood Group',
    ];
    const rows = cohort.map((s) =>
      [
        s.admission_number,
        s.first_name,
        s.last_name,
        s.className,
        s.sectionName,
        s.houseName || '',
        s.is_active ? 'Active' : 'Inactive',
        s.email || '',
        s.phone || '',
        s.guardian_name || '',
        s.guardian_phone || '',
        s.address || '',
        s.blood_group || '',
      ]
        .map(csvEscapeCell)
        .join(','),
    );
    const csv = [headers.map(csvEscapeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant}-students-${exportCohort}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  const allFilteredSelected =
    filteredStudents.length > 0 && filteredStudents.every((s) => selectedIds.has(s.id));

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            href={`/${tenant}/admin/students`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Students Directory
          </Link>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Bulk Operations Center
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Generate printable CR80 ID card batches, export student rosters, or prepare CSV imports.
          </p>
        </div>
      </div>

      <div className="glass-card p-1 flex flex-wrap gap-1 w-fit">
        {(
          [
            { id: 'import', label: 'Bulk Import CSV' },
            { id: 'export', label: 'Export Batches' },
            { id: 'ids', label: 'Bulk ID Cards Generation' },
          ] as const
        ).map((op) => (
          <button
            key={op.id}
            type="button"
            onClick={() => setSelectedOperation(op.id)}
            className={cn(
              'px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all',
              selectedOperation === op.id
                ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]',
            )}
          >
            {op.label}
          </button>
        ))}
      </div>

      {selectedOperation === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-card p-5 space-y-4">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Import Student Rosters
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Upload a student CSV sheet to populate the lifecycle system database. Ensure columns
              match the required template fields.
            </p>

            <div className="border border-dashed border-[hsl(var(--border))] p-8 rounded-xl text-center space-y-3">
              <Upload className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
              <p className="text-xs text-[hsl(var(--text-secondary))] font-medium">
                Drag &amp; drop roster CSV file here
              </p>
              <button
                type="button"
                className="px-4 py-2 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Browse Files
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
              <div className="text-xs text-[hsl(var(--text-secondary))]">
                <p className="font-semibold text-[hsl(var(--text-primary))]">
                  Required format template
                </p>
                <p className="text-[10px] text-[hsl(var(--text-tertiary))]">
                  Includes header fields for DOB, name, parent phone, blood group.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadCsvExport}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Download Sample CSV
              </button>
            </div>
          </div>

          <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))]">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              File Validation Checks
            </h3>
            <div className="space-y-3">
              <div className="flex gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <div>
                  <p className="font-semibold text-[hsl(var(--text-primary))]">Duplicate Check</p>
                  <p className="text-[10px] text-[hsl(var(--text-tertiary))]">
                    Admission numbers will auto-generate if blank to avoid collisions.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <ClipboardCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="font-semibold text-[hsl(var(--text-primary))]">Status Mapping</p>
                  <p className="text-[10px] text-[hsl(var(--text-tertiary))]">
                    By default, imported candidates are placed into &quot;Admission
                    Application&quot; status.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedOperation === 'export' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-card p-5 space-y-4">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Export Batch Roster
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Roster Cohort
                </label>
                <select
                  value={exportCohort}
                  onChange={(e) => setExportCohort(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                >
                  <option value="active">All Active Students ({students.filter((s) => s.is_active).length})</option>
                  <option value="all">All Students ({students.length})</option>
                  {classOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  File Format
                </label>
                <div className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  Comma Separated (.csv)
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadCsvExport}
              className="w-full py-2.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 transition-opacity inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Generate &amp; Download CSV Batch
            </button>
          </div>
          <div className="glass-card p-5 space-y-2 h-fit text-xs text-[hsl(var(--text-secondary))]">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Export Details
            </h3>
            <p>
              Includes admission number, full name, class, section, assigned house, guardian contact,
              address, and blood group.
            </p>
          </div>
        </div>
      )}

      {selectedOperation === 'ids' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7/8 cols: Filters, Student Selection List, and Export Settings */}
          <div className="xl:col-span-8 space-y-4">
            {/* Batch Print Controls */}
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[hsl(var(--border))] pb-3">
                <div className="flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[hsl(var(--accent))]" />
                  <div>
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                      Bulk CR80 Student ID Card Generator
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      Uses your saved school theme, house names, guilloche waves, and scannable QR
                      verification codes.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] px-2.5 py-1 text-[11px] font-semibold text-[hsl(var(--text-secondary))] self-start sm:self-center">
                  Active portal:{' '}
                  <strong className="text-[hsl(var(--text-primary))] capitalize">
                    {initialIdCardConfig.activeOrientation}
                  </strong>
                </span>
              </div>

              {/* Orientation + Sheet Layout */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    Card Orientation
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOrientation('portrait')}
                      className={cn(
                        'min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors',
                        orientation === 'portrait'
                          ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
                          : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]',
                      )}
                    >
                      <RectangleVertical className="w-4 h-4" />
                      Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrientation('landscape')}
                      className={cn(
                        'min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors',
                        orientation === 'landscape'
                          ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
                          : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]',
                      )}
                    >
                      <RectangleHorizontal className="w-4 h-4" />
                      Landscape
                    </button>
                  </div>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    CR80 exact scale: {dims.widthMm} × {dims.heightMm} mm
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                    PDF Sheet Layout
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'a4-pairs',
                          label: 'A4 Pairs',
                          sub: '4 students / sheet',
                        },
                        {
                          id: 'a4-duplex',
                          label: 'A4 Duplex',
                          sub: orientation === 'portrait' ? '9 / sheet mirrored' : '8 / sheet mirrored',
                        },
                        {
                          id: 'exact',
                          label: 'CR80 Deck',
                          sub: 'PVC card printer',
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayout(opt.id)}
                        className={cn(
                          'min-h-[42px] px-2.5 py-2 rounded-xl border text-left transition-colors',
                          layout === opt.id
                            ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
                            : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]',
                        )}
                      >
                        <p className="text-xs font-bold leading-tight">{opt.label}</p>
                        <p className="text-[10px] opacity-80 leading-tight mt-0.5">{opt.sub}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Issuance Registry & Action Bar */}
              <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] p-3.5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={issueSerialsOnExport}
                      onChange={(e) => setIssueSerialsOnExport(e.target.checked)}
                      className="w-4 h-4 rounded accent-[hsl(var(--accent))]"
                    />
                    <span>
                      Record official serials for unissued cards when exporting PDF (keeps active serials)
                    </span>
                  </label>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Expiry:</span>
                    <input
                      type="date"
                      value={batchExpiryDate}
                      onChange={(e) => setBatchExpiryDate(e.target.value)}
                      aria-label="Optional batch expiry date"
                      className="h-8 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-[11px] text-[hsl(var(--text-primary))]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))] flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                        {selectedStudents.length} student
                        {selectedStudents.length === 1 ? '' : 's'} selected
                      </span>
                      <span className="text-[hsl(var(--text-tertiary))] font-normal">
                        • {estimatedPages} PDF page{estimatedPages === 1 ? '' : 's'}
                      </span>
                    </p>
                    {missingPhotosCount > 0 && (
                      <p className="text-[11px] text-amber-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        {missingPhotosCount} selected student
                        {missingPhotosCount === 1 ? '' : 's'} without photo (initials will print).
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={selectedStudents.length === 0 || issuingBatch || generating}
                      onClick={() => void handleBatchIssueOrReissue(true)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      {issuingBatch ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      Reissue Selected
                    </button>

                    <button
                      type="button"
                      disabled={selectedStudents.length === 0 || generating || issuingBatch}
                      onClick={() => void handleGenerateBulkPdf()}
                      className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity inline-flex items-center justify-center gap-2"
                    >
                      {generating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Generating…
                        </>
                      ) : (
                        <>
                          <Printer className="w-4 h-4" />
                          Generate Bulk PDF
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {generating && progress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[hsl(var(--text-secondary))]">
                    <span className="truncate pr-2">
                      Rendering card {Math.min(progress.done + 1, progress.total)} of {progress.total}:{' '}
                      <strong className="text-[hsl(var(--text-primary))]">{progress.label}</strong>
                    </span>
                    <span className="tabular-nums font-semibold shrink-0">
                      {Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                    <div
                      className="h-full bg-[hsl(var(--accent))] transition-all duration-150"
                      style={{
                        width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {notice && (
                <div
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2',
                    notice.type === 'ok'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
                  )}
                >
                  {notice.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <p>{notice.text}</p>
                </div>
              )}
            </div>

            {/* Filter & Student Picker */}
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, ID, house…"
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value);
                    setSectionFilter('all');
                  }}
                  aria-label="Filter by class"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="all">All Classes</option>
                  {classOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  disabled={!selectedClassObj || selectedClassObj.sections.length === 0}
                  aria-label="Filter by section"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))] disabled:opacity-50 focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="all">All Sections</option>
                  {(selectedClassObj?.sections || []).map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all')}
                  aria-label="Filter by status"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="active">Active Students Only</option>
                  <option value="all">All Students</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[hsl(var(--text-tertiary))]">
                  Showing <strong className="text-[hsl(var(--text-primary))]">{filteredStudents.length}</strong>{' '}
                  of {students.length} students
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectFiltered}
                    disabled={filteredStudents.length === 0 || allFilteredSelected}
                    className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-40"
                  >
                    Select Filtered ({filteredStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    disabled={selectedIds.size === 0}
                    className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-40"
                  >
                    Clear Selection
                  </button>
                </div>
              </div>

              <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[hsl(var(--border))] divide-y divide-[hsl(var(--border))]">
                {filteredStudents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
                    No students match the current filters.
                  </div>
                ) : (
                  filteredStudents.map((s) => {
                    const checked = selectedIds.has(s.id);
                    const classLabel = s.className
                      ? s.sectionName
                        ? `${s.className} (${s.sectionName})`
                        : s.className
                      : 'Unassigned';
                    return (
                      <label
                        key={s.id}
                        className={cn(
                          'flex items-center gap-3 px-3.5 py-2.5 cursor-pointer transition-colors',
                          checked
                            ? 'bg-[hsl(var(--accent)/0.07)]'
                            : 'hover:bg-[hsl(var(--bg-tertiary)/0.6)]',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                          className="w-4 h-4 rounded accent-[hsl(var(--accent))] shrink-0"
                        />
                        <div className="w-9 h-9 rounded-lg overflow-hidden bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] shrink-0 flex items-center justify-center">
                          {s.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={s.avatar_url}
                              alt={`${s.first_name} ${s.last_name}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <span className="text-[11px] font-bold text-[hsl(var(--text-tertiary))]">
                              {getInitials(s.first_name, s.last_name)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                            {s.first_name} {s.last_name}
                          </p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                            <span className="font-mono">{s.admission_number}</span> • {classLabel}
                            {s.houseName ? ` • ${s.houseName}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {cardSummaryMap[s.id] ? (
                            <span
                              className={cn(
                                'hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border',
                                cardSummaryMap[s.id].effectiveStatus === 'active'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : cardSummaryMap[s.id].effectiveStatus === 'revoked'
                                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                              )}
                            >
                              <BadgeCheck className="w-3 h-3" />
                              {cardSummaryMap[s.id].effectiveStatus === 'active'
                                ? `${cardSummaryMap[s.id].cardSerial} · v${cardSummaryMap[s.id].cardVersion}`
                                : `${cardSummaryMap[s.id].effectiveStatus.toUpperCase()} · ${cardSummaryMap[s.id].cardSerial}`}
                            </span>
                          ) : (
                            <span className="hidden md:inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-500/10 text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))]">
                              Unissued
                            </span>
                          )}
                          {!s.avatar_url && (
                            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              No photo
                            </span>
                          )}
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                              s.is_active
                                ? 'bg-emerald-500/10 text-emerald-400'
                                : 'bg-rose-500/10 text-rose-400',
                            )}
                          >
                            {s.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right 4 cols: Live Sample CR80 Preview */}
          <div className="xl:col-span-4 glass-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Live Sample Preview
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                  {previewCardData ? previewCardData.fullName : 'No student available'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSide((prev) => (prev === 'front' ? 'back' : 'front'))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {previewSide === 'front' ? 'Show Back' : 'Show Front'}
              </button>
            </div>

            {previewCardData ? (
              <div
                className={cn(
                  'mx-auto w-full',
                  orientation === 'portrait' ? 'max-w-[260px]' : 'max-w-[380px]',
                )}
              >
                <StudentCr80IdCard
                  student={previewCardData}
                  school={schoolInfo}
                  config={initialIdCardConfig}
                  orientation={orientation}
                  side={previewSide}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
                Add students to preview CR80 ID cards.
              </div>
            )}

            <div className="rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] p-3 text-[11px] text-[hsl(var(--text-secondary))] space-y-1.5">
              <p className="font-semibold text-[hsl(var(--text-primary))]">Printing tip</p>
              <p>
                Set your printer dialog to <strong>Actual Size / 100% scale</strong> (do not &quot;Fit
                to Page&quot;) so cards cut to exact CR80 dimensions ({dims.widthMm} ×{' '}
                {dims.heightMm} mm).
              </p>
              <p className="text-[hsl(var(--text-tertiary))]">
                For duplex sheets, print odd pages first, flip along the <strong>long edge</strong>,
                and print even pages.
              </p>
            </div>

            <Link
              href={`/${tenant}/admin/students`}
              className="w-full py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors flex items-center justify-center gap-1.5"
            >
              Customize Theme &amp; Settings in Directory
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
