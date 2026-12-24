'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileDown,
  GraduationCap,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  createTransferRecord,
  getTransfersWorkspace,
  issueTransferCertificate,
  updateTransferRecord,
  type TransferRecordRow,
  type TransfersWorkspaceData,
} from '@/lib/actions/transfers';
import {
  csvEscapeCell,
  validateTransferCompletion,
  type ClearanceState,
  type TransferDirection,
  type TransferStatus,
} from '@/lib/allocations/engine';

type TransferFilter = 'all' | TransferDirection | 'cancelled';

const STATUS_LABELS: Record<TransferStatus, string> = {
  verification: 'Verification',
  approved: 'Approved',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const STATUS_TEXT_CLASS: Record<TransferStatus, string> = {
  completed: 'text-emerald-400',
  approved: 'text-sky-400',
  verification: 'text-amber-400',
  cancelled: 'text-rose-400',
};

const INPUT_CLS =
  'w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]';
const LABEL_CLS = 'block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5';

function formatDate(isoDate: string): string {
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function TransfersPage() {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = params?.tenant ?? '';

  const [workspace, setWorkspace] = useState<TransfersWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [transferFilter, setTransferFilter] = useState<TransferFilter>('all');
  const [search, setSearch] = useState('');

  // Record Transfer modal state
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [formDirection, setFormDirection] = useState<TransferDirection>('incoming');
  const [formStudentId, setFormStudentId] = useState('');
  const [formName, setFormName] = useState('');
  const [formStudentCode, setFormStudentCode] = useState('');
  const [formGender, setFormGender] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formGuardianName, setFormGuardianName] = useState('');
  const [formGuardianPhone, setFormGuardianPhone] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formSectionId, setFormSectionId] = useState('');
  const [formYearId, setFormYearId] = useState('');
  const [formSchool, setFormSchool] = useState('');
  const [formDate, setFormDate] = useState(getTodayIso);
  const [formReason, setFormReason] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<TransferStatus>('verification');
  const [formPrevVerified, setFormPrevVerified] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Manage Clearances & Transition modal
  const [managingRecord, setManagingRecord] = useState<TransferRecordRow | null>(null);
  const [editFees, setEditFees] = useState<ClearanceState>('pending');
  const [editLibrary, setEditLibrary] = useState<ClearanceState>('pending');
  const [editDocs, setEditDocs] = useState<ClearanceState>('pending');
  const [editPrevVerified, setEditPrevVerified] = useState(false);
  const [editClassId, setEditClassId] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editStatus, setEditStatus] = useState<TransferStatus>('verification');
  const [editNotes, setEditNotes] = useState('');

  // Outgoing Certificate generator & preview state
  const [certTransferId, setCertTransferId] = useState('');
  const [certDestination, setCertDestination] = useState('');
  const [previewCert, setPreviewCert] = useState<{
    record: TransferRecordRow;
    destination: string;
    certificateNumber: string;
    issuedOn: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadData = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    setLoadError(null);
    const res = await getTransfersWorkspace(tenantSlug);
    if (!res.success) {
      setLoadError(res.error || 'Failed to load transfers workspace.');
    } else {
      setWorkspace(res.data);
      const currentYear =
        res.data.academicYears.find((y) => y.is_current)?.id ?? res.data.academicYears[0]?.id ?? '';
      if (currentYear) setFormYearId(currentYear);
      const firstOutgoing = res.data.transfers.find(
        (t) => t.direction === 'outgoing' && t.status !== 'cancelled',
      );
      if (firstOutgoing && !certTransferId) {
        setCertTransferId(firstOutgoing.id);
        setCertDestination(firstOutgoing.associatedSchool);
      }
    }
    setLoading(false);
  }, [tenantSlug, certTransferId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => { active = false; };
  }, [loadData]);

  useEffect(() => {
    if (!showRecordModal && !managingRecord && !previewCert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewCert) setPreviewCert(null);
        else if (managingRecord) setManagingRecord(null);
        else setShowRecordModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showRecordModal, managingRecord, previewCert]);

  const outgoingTransfers = useMemo(
    () => (workspace?.transfers ?? []).filter((t) => t.direction === 'outgoing' && t.status !== 'cancelled'),
    [workspace],
  );

  const stats = useMemo(() => {
    const all = workspace?.transfers ?? [];
    return {
      incoming: all.filter((t) => t.direction === 'incoming' && t.status !== 'cancelled').length,
      outgoing: all.filter((t) => t.direction === 'outgoing' && t.status !== 'cancelled').length,
      pending: all.filter((t) => t.status === 'verification' || t.status === 'approved').length,
      completed: all.filter((t) => t.status === 'completed').length,
    };
  }, [workspace]);

  const filteredTransfers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (workspace?.transfers ?? []).filter((t) => {
      if (transferFilter === 'cancelled' && t.status !== 'cancelled') return false;
      if (transferFilter === 'incoming' && (t.direction !== 'incoming' || t.status === 'cancelled')) return false;
      if (transferFilter === 'outgoing' && (t.direction !== 'outgoing' || t.status === 'cancelled')) return false;
      if (!q) return true;
      return (
        t.studentName.toLowerCase().includes(q) ||
        (t.studentCode ?? '').toLowerCase().includes(q) ||
        t.transferNumber.toLowerCase().includes(q) ||
        t.associatedSchool.toLowerCase().includes(q) ||
        t.classLabel.toLowerCase().includes(q)
      );
    });
  }, [workspace, transferFilter, search]);

  const selectedOutgoingStudent = useMemo(
    () => (workspace?.students ?? []).find((s) => s.id === formStudentId) ?? null,
    [workspace, formStudentId],
  );

  const openRecordModal = (preset?: TransferDirection) => {
    setFormDirection(preset ?? (transferFilter === 'outgoing' ? 'outgoing' : 'incoming'));
    setFormStudentId('');
    setFormName('');
    setFormStudentCode('');
    setFormGender('');
    setFormDob('');
    setFormGuardianName('');
    setFormGuardianPhone('');
    setFormClassId(workspace?.classes[0]?.id ?? '');
    setFormSectionId('');
    setFormSchool('');
    setFormDate(getTodayIso());
    setFormReason('');
    setFormNotes('');
    setFormStatus('verification');
    setFormPrevVerified(false);
    setFormError(null);
    setShowRecordModal(true);
  };

  const handleRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (formDirection === 'outgoing' && !formStudentId) {
      setFormError('Select an enrolled student for an outgoing transfer.');
      return;
    }
    if (formDirection === 'incoming' && !formName.trim()) {
      setFormError('Please enter the student full name.');
      return;
    }
    if (!formSchool.trim()) {
      setFormError(
        formDirection === 'incoming'
          ? 'Please enter the previous school name.'
          : 'Please enter the destination school name.',
      );
      return;
    }

    setSubmitting(true);
    const res = await createTransferRecord(tenantSlug, {
      direction: formDirection,
      studentId: formDirection === 'outgoing' ? formStudentId : null,
      studentName: formDirection === 'incoming' ? formName.trim() : undefined,
      studentCode: formDirection === 'incoming' ? formStudentCode.trim() || null : undefined,
      gender: formDirection === 'incoming' ? formGender || null : undefined,
      dateOfBirth: formDirection === 'incoming' ? formDob || null : undefined,
      guardianName: formDirection === 'incoming' ? formGuardianName.trim() || null : undefined,
      guardianPhone: formDirection === 'incoming' ? formGuardianPhone.trim() || null : undefined,
      targetClassId: formDirection === 'incoming' ? formClassId || null : undefined,
      targetSectionId: formDirection === 'incoming' ? formSectionId || null : undefined,
      academicYearId: formYearId || null,
      associatedSchool: formSchool.trim(),
      transferDate: formDate || getTodayIso(),
      reason: formReason.trim() || null,
      notes: formNotes.trim() || null,
      status: formStatus,
      previousRecordsVerified: formPrevVerified,
    });
    setSubmitting(false);

    if (!res.success) {
      setFormError(res.error || 'Failed to save transfer.');
      return;
    }

    setShowRecordModal(false);
    setToast({
      type: 'success',
      message: `${formDirection === 'incoming' ? 'Incoming' : 'Outgoing'} transfer recorded.`,
    });
    await loadData();
  };

  const openManageModal = (rec: TransferRecordRow) => {
    setManagingRecord(rec);
    setEditFees(rec.clearanceFees);
    setEditLibrary(rec.clearanceLibrary);
    setEditDocs(rec.clearanceDocuments);
    setEditPrevVerified(rec.previousRecordsVerified);
    setEditClassId(rec.targetClassId || '');
    setEditSectionId(rec.targetSectionId || '');
    setEditStatus(rec.status);
    setEditNotes(rec.notes || '');
  };

  const handleUpdateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingRecord) return;

    const check = validateTransferCompletion({
      direction: managingRecord.direction,
      nextStatus: editStatus,
      clearanceFees: editFees,
      clearanceLibrary: editLibrary,
      clearanceDocuments: editDocs,
      previousRecordsVerified: editPrevVerified,
    });
    if (!check.ok) {
      setToast({ type: 'error', message: check.error || 'Clearance requirements not met.' });
      return;
    }

    setSubmitting(true);
    const res = await updateTransferRecord(tenantSlug, {
      transferId: managingRecord.id,
      status: editStatus,
      clearanceFees: editFees,
      clearanceLibrary: editLibrary,
      clearanceDocuments: editDocs,
      previousRecordsVerified: editPrevVerified,
      targetClassId: managingRecord.direction === 'incoming' ? editClassId || null : undefined,
      targetSectionId: managingRecord.direction === 'incoming' ? editSectionId || null : undefined,
      notes: editNotes,
    });
    setSubmitting(false);

    if (!res.success) {
      setToast({ type: 'error', message: res.error || 'Failed to update transfer.' });
      return;
    }

    setManagingRecord(null);
    setToast({ type: 'success', message: 'Transfer record updated.' });
    await loadData();
  };

  const handleOpenCertPreview = async (recordOverride?: TransferRecordRow) => {
    const target =
      recordOverride ?? outgoingTransfers.find((t) => t.id === certTransferId);
    if (!target) {
      setToast({ type: 'error', message: 'Please select an outgoing transfer first.' });
      return;
    }

    const destination = recordOverride
      ? recordOverride.associatedSchool
      : certDestination.trim() || target.associatedSchool;

    setSubmitting(true);
    const certRes = await issueTransferCertificate(tenantSlug, target.id, destination);
    setSubmitting(false);

    if (!certRes.success || !certRes.certificateNumber) {
      setToast({ type: 'error', message: certRes.error || 'Unable to generate certificate.' });
      return;
    }

    setCertTransferId(target.id);
    setCertDestination(destination);
    setPreviewCert({
      record: target,
      destination,
      certificateNumber: certRes.certificateNumber,
      issuedOn: getTodayIso(),
    });
    await loadData();
  };

  const handleDownloadCertificateText = (override?: {
    record: TransferRecordRow;
    destination: string;
    certificateNumber: string;
    issuedOn: string;
  }) => {
    const target = override?.record ?? outgoingTransfers.find((t) => t.id === certTransferId);
    if (!target) {
      setToast({ type: 'error', message: 'Select an outgoing transfer first.' });
      return;
    }
    const certNo = override?.certificateNumber ?? target.certificateNumber ?? `TC-${target.studentCode || target.transferNumber}`;
    const destination = override?.destination ?? (certDestination.trim() || target.associatedSchool);
    const issuedOn = override?.issuedOn ?? getTodayIso();

    const content = [
      `${(workspace?.tenantName || tenantSlug).toUpperCase()} — OFFICIAL STUDENT TRANSFER CERTIFICATE`,
      '========================================================================',
      `Certificate No.    : ${certNo}`,
      `Transfer Ref       : ${target.transferNumber}`,
      `Student Name       : ${target.studentName}`,
      `Admission No.      : ${target.studentCode || 'N/A'}`,
      `Class / Grade      : ${target.classLabel}`,
      `Destination School : ${destination}`,
      `Transfer Date      : ${formatDate(target.transferDate)}`,
      `Status             : ${STATUS_LABELS[target.status]}`,
      `Clearances         : Fees=${target.clearanceFees}, Library=${target.clearanceLibrary}, Docs=${target.clearanceDocuments}`,
      target.notes ? `Notes              : ${target.notes}` : null,
      '',
      `Issued On          : ${formatDate(issuedOn)}`,
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `transfer-certificate-${certNo.toLowerCase()}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setToast({ type: 'success', message: `Certificate ${certNo} downloaded.` });
  };

  const handleExportTransfersCsv = () => {
    const header = [
      'Transfer No.',
      'Direction',
      'Student Name',
      'Student ID',
      'Class',
      'Associated School',
      'Transfer Date',
      'Status',
      'Fees Clearance',
      'Library Clearance',
      'Documents Clearance',
      'Certificate No.',
    ];
    const lines = [header.join(',')];
    for (const t of filteredTransfers) {
      lines.push(
        [
          csvEscapeCell(t.transferNumber),
          csvEscapeCell(t.direction),
          csvEscapeCell(t.studentName),
          csvEscapeCell(t.studentCode || ''),
          csvEscapeCell(t.classLabel),
          csvEscapeCell(t.associatedSchool),
          csvEscapeCell(t.transferDate),
          csvEscapeCell(STATUS_LABELS[t.status]),
          csvEscapeCell(t.clearanceFees),
          csvEscapeCell(t.clearanceLibrary),
          csvEscapeCell(t.clearanceDocuments),
          csvEscapeCell(t.certificateNumber || ''),
        ].join(','),
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `student-transfers-${tenantSlug || 'school'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const canManage = workspace?.permissions.canManage ?? false;

  return (
    <>
      <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in no-print">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
              Transfers Management
            </h1>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
              Manage incoming student admissions, outgoing withdrawals, fee/library clearances, and official transfer certificates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportTransfersCsv}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => loadData()}
              disabled={loading}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => openRecordModal()}
                className="min-h-[40px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" /> Record Transfer
              </button>
            )}
          </div>
        </div>

        {workspace?.migrationNotice && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{workspace.migrationNotice}</span>
          </div>
        )}

        {loadError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Horizontal Summary Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div className="glass-card p-3.5 sm:p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Incoming</p>
              <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {stats.incoming}
              </p>
            </div>
            <ArrowDownLeft className="w-5 h-5 text-[hsl(var(--accent))] hidden sm:block" />
          </div>
          <div className="glass-card p-3.5 sm:p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Outgoing</p>
              <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {stats.outgoing}
              </p>
            </div>
            <ArrowUpRight className="w-5 h-5 text-emerald-400 hidden sm:block" />
          </div>
          <div className="glass-card p-3.5 sm:p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">In Progress</p>
              <p className="text-xl sm:text-2xl font-bold text-amber-400 tabular-nums mt-0.5">
                {stats.pending}
              </p>
            </div>
            <Clock className="w-5 h-5 text-amber-400 hidden sm:block" />
          </div>
          <div className="glass-card p-3.5 sm:p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Completed</p>
              <p className="text-xl sm:text-2xl font-bold text-emerald-400 tabular-nums mt-0.5">
                {stats.completed}
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-400 hidden sm:block" />
          </div>
        </div>

        {/* Type filter tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter transfers"
            className="glass-card p-1 grid grid-cols-4 sm:inline-flex sm:w-fit gap-1 w-full"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'incoming', label: 'Incoming' },
                { id: 'outgoing', label: 'Outgoing' },
                { id: 'cancelled', label: 'Cancelled' },
              ] as const
            ).map((tab) => {
              const active = transferFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setTransferFilter(tab.id)}
                  className={`min-h-[38px] px-2.5 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center ${
                    active
                      ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                      : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, ref #, school..."
              aria-label="Search transfers"
              className="w-full h-10 sm:h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* Transfers Table / Cards */}
          <div className="lg:col-span-2 glass-card overflow-hidden min-w-0">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                Transfer Register
              </h2>
              <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                {filteredTransfers.length} {filteredTransfers.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {loading && !workspace ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-[hsl(var(--text-secondary))]">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading transfers...
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 sm:p-4">
                  {filteredTransfers.length === 0 ? (
                    <div className="col-span-full py-10 text-center space-y-3">
                      <p className="text-sm text-[hsl(var(--text-tertiary))]">
                        {search.trim()
                          ? 'No transfer records match your search.'
                          : 'No transfers recorded yet.'}
                      </p>
                      {canManage && !search.trim() && (
                        <button
                          type="button"
                          onClick={() => openRecordModal()}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                        >
                          <Plus className="w-3.5 h-3.5" /> Record First Transfer
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredTransfers.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-2.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                              {t.studentName}
                            </p>
                            <p className="text-xs font-mono tabular-nums text-[hsl(var(--text-tertiary))]">
                              {t.transferNumber} · {t.studentCode || 'New'}
                            </p>
                          </div>
                          <span className={`text-xs font-semibold shrink-0 ${STATUS_TEXT_CLASS[t.status]}`}>
                            {STATUS_LABELS[t.status]}
                          </span>
                        </div>
                        <div className="text-xs text-[hsl(var(--text-secondary))] space-y-1 pt-2 border-t border-[hsl(var(--border)/0.5)]">
                          <p>
                            {t.direction === 'incoming' ? 'From: ' : 'To: '}
                            <strong className="text-[hsl(var(--text-primary))]">{t.associatedSchool}</strong>
                          </p>
                          <p className="tabular-nums">
                            {t.classLabel} · {formatDate(t.transferDate)}
                          </p>
                          <p className="text-[hsl(var(--text-tertiary))]">
                            Clearance: Fees {t.clearanceFees} · Lib {t.clearanceLibrary} · Docs {t.clearanceDocuments}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openManageModal(t)}
                              className="flex-1 min-h-[38px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                            >
                              Manage
                            </button>
                          )}
                          {t.direction === 'outgoing' && t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleOpenCertPreview(t)}
                              className="min-h-[38px] px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" /> Cert
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
                        <th className="text-left px-4 py-3 font-medium">Student / Ref</th>
                        <th className="text-left px-4 py-3 font-medium">Direction</th>
                        <th className="text-left px-4 py-3 font-medium">Class</th>
                        <th className="text-left px-4 py-3 font-medium">School &amp; Clearances</th>
                        <th className="text-left px-4 py-3 font-medium">Date</th>
                        <th className="text-left px-4 py-3 font-medium">Status</th>
                        <th className="text-right px-4 py-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTransfers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                            {search.trim()
                              ? 'No transfer records match your search.'
                              : 'No transfers recorded in this filter yet.'}
                          </td>
                        </tr>
                      ) : (
                        filteredTransfers.map((t) => (
                          <tr
                            key={t.id}
                            className="border-b border-[hsl(var(--border)/0.45)] table-row-hover"
                          >
                            <td className="px-4 py-3.5">
                              <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                                {t.studentName}
                              </p>
                              <p className="font-mono tabular-nums text-[hsl(var(--text-tertiary))]">
                                {t.transferNumber} · {t.studentCode || 'Pending ID'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 font-medium text-[hsl(var(--text-secondary))]">
                                {t.direction === 'incoming' ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                                {t.direction === 'incoming' ? 'Incoming' : 'Outgoing'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-[hsl(var(--text-secondary))]">
                              {t.classLabel}
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-medium text-[hsl(var(--text-primary))]">{t.associatedSchool}</p>
                              <p className="text-[hsl(var(--text-tertiary))] mt-0.5">
                                {t.direction === 'outgoing'
                                  ? `Fees: ${t.clearanceFees} · Lib: ${t.clearanceLibrary} · Docs: ${t.clearanceDocuments}`
                                  : t.previousRecordsVerified
                                  ? 'Previous records verified'
                                  : 'Awaiting record verification'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-[hsl(var(--text-tertiary))]">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5" />
                                {formatDate(t.transferDate)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className={`font-semibold ${STATUS_TEXT_CLASS[t.status]}`}>
                                {STATUS_LABELS[t.status]}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() => openManageModal(t)}
                                    className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] font-semibold hover:bg-[hsl(var(--border))]"
                                  >
                                    Manage
                                  </button>
                                )}
                                {t.direction === 'outgoing' && t.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCertPreview(t)}
                                    title={`Preview transfer certificate for ${t.studentName}`}
                                    aria-label={`Preview transfer certificate for ${t.studentName}`}
                                    className="h-8 w-8 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] inline-flex items-center justify-center"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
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

          {/* Outgoing Transfer Certificate Panel */}
          <div className="glass-card p-4 sm:p-5 space-y-4 h-fit min-w-0">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Outgoing Transfer Certificate
            </h2>
            <div className="space-y-3">
              <div>
                <label htmlFor="cert-student" className={LABEL_CLS}>
                  Select Outgoing Student
                </label>
                <select
                  id="cert-student"
                  value={certTransferId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCertTransferId(id);
                    const m = outgoingTransfers.find((t) => t.id === id);
                    if (m) setCertDestination(m.associatedSchool);
                  }}
                  className={INPUT_CLS}
                >
                  {outgoingTransfers.length === 0 ? (
                    <option value="">No outgoing transfers available</option>
                  ) : (
                    outgoingTransfers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.studentName} ({t.studentCode || t.transferNumber})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="cert-destination" className={LABEL_CLS}>
                  Destination School
                </label>
                <input
                  id="cert-destination"
                  type="text"
                  value={certDestination}
                  onChange={(e) => setCertDestination(e.target.value)}
                  placeholder="Destination school name"
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canManage || submitting || outgoingTransfers.length === 0}
                  onClick={() => handleOpenCertPreview()}
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] text-xs font-semibold hover:bg-[hsl(var(--border))] disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <Eye className="w-4 h-4" /> Issue &amp; Preview Certificate
                </button>
                <button
                  type="button"
                  disabled={outgoingTransfers.length === 0}
                  onClick={() => handleDownloadCertificateText()}
                  className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <FileDown className="w-4 h-4" /> Download Text Copy
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Record Transfer Modal */}
      {showRecordModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-transfer-title"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRecordModal(false);
          }}
        >
          <form
            onSubmit={handleRecordSubmit}
            className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="record-transfer-title" className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Record Student Transfer
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                  Log an incoming admission transfer or an outgoing withdrawal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
              {(['incoming', 'outgoing'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => {
                    setFormDirection(dir);
                    setFormError(null);
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    formDirection === dir
                      ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] border border-[hsl(var(--border))]'
                      : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {dir === 'incoming' ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                  {dir === 'incoming' ? 'Incoming Transfer' : 'Outgoing Transfer'}
                </button>
              ))}
            </div>

            {formDirection === 'outgoing' ? (
              <div className="space-y-3.5">
                <div>
                  <label htmlFor="out-student" className={LABEL_CLS}>
                    Select Enrolled Student *
                  </label>
                  <select
                    id="out-student"
                    value={formStudentId}
                    onChange={(e) => setFormStudentId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    <option value="">Choose student...</option>
                    {(workspace?.students ?? [])
                      .filter((s) => s.isActive)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} {s.admissionNumber ? `(${s.admissionNumber})` : ''}{' '}
                          {s.className ? `· ${s.className}` : ''}
                        </option>
                      ))}
                  </select>
                </div>

                {selectedOutgoingStudent && selectedOutgoingStudent.outstandingBalance > 0 && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300">
                    Outstanding fee balance detected:{' '}
                    <strong className="tabular-nums">
                      {selectedOutgoingStudent.outstandingBalance.toLocaleString()}
                    </strong>
                    . Fee clearance will start on Hold until settled or waived.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label htmlFor="rec-student-name" className={LABEL_CLS}>
                    Student Full Name *
                  </label>
                  <input
                    id="rec-student-name"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Samuel Koroma"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="rec-student-code" className={LABEL_CLS}>
                    Admission No. (optional)
                  </label>
                  <input
                    id="rec-student-code"
                    type="text"
                    value={formStudentCode}
                    onChange={(e) => setFormStudentCode(e.target.value)}
                    placeholder="Auto-generated on completion"
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="rec-gender" className={LABEL_CLS}>
                    Gender
                  </label>
                  <select
                    id="rec-gender"
                    value={formGender}
                    onChange={(e) => setFormGender(e.target.value)}
                    className={INPUT_CLS}
                  >
                    <option value="">Unspecified</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rec-class" className={LABEL_CLS}>
                    Target Class
                  </label>
                  <select
                    id="rec-class"
                    value={formClassId}
                    onChange={(e) => {
                      setFormClassId(e.target.value);
                      setFormSectionId('');
                    }}
                    className={INPUT_CLS}
                  >
                    <option value="">Pending Placement</option>
                    {(workspace?.classes ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="rec-section" className={LABEL_CLS}>
                    Target Section (optional)
                  </label>
                  <select
                    id="rec-section"
                    value={formSectionId}
                    onChange={(e) => setFormSectionId(e.target.value)}
                    className={INPUT_CLS}
                  >
                    <option value="">Assign later</option>
                    {(workspace?.sections ?? [])
                      .filter((s) => !formClassId || s.class_id === formClassId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          Section {s.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="rec-guardian" className={LABEL_CLS}>
                    Guardian Name
                  </label>
                  <input
                    id="rec-guardian"
                    type="text"
                    value={formGuardianName}
                    onChange={(e) => setFormGuardianName(e.target.value)}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label htmlFor="rec-guardian-phone" className={LABEL_CLS}>
                    Guardian Phone
                  </label>
                  <input
                    id="rec-guardian-phone"
                    type="text"
                    value={formGuardianPhone}
                    onChange={(e) => setFormGuardianPhone(e.target.value)}
                    className={INPUT_CLS}
                  />
                </div>
                <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formPrevVerified}
                    onChange={(e) => setFormPrevVerified(e.target.checked)}
                    className="w-4 h-4 accent-[hsl(var(--accent))]"
                  />
                  <span>Previous school transcript &amp; transfer records verified</span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="rec-school" className={LABEL_CLS}>
                  {formDirection === 'incoming' ? 'Previous School *' : 'Destination School *'}
                </label>
                <input
                  id="rec-school"
                  type="text"
                  value={formSchool}
                  onChange={(e) => setFormSchool(e.target.value)}
                  placeholder={formDirection === 'incoming' ? 'Previous school name' : 'Destination school name'}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label htmlFor="rec-date" className={LABEL_CLS}>
                  Transfer Date
                </label>
                <input
                  id="rec-date"
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </div>
              <div>
                <label htmlFor="rec-status" className={LABEL_CLS}>
                  Initial Stage
                </label>
                <select
                  id="rec-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TransferStatus)}
                  className={INPUT_CLS}
                >
                  <option value="verification">Verification</option>
                  <option value="approved">Approved</option>
                  {formDirection === 'incoming' && formPrevVerified && (
                    <option value="completed">Completed (Enroll Now)</option>
                  )}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rec-reason" className={LABEL_CLS}>
                  Reason (optional)
                </label>
                <input
                  id="rec-reason"
                  type="text"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="e.g. Family relocation"
                  className={INPUT_CLS}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rec-notes" className={LABEL_CLS}>
                  Notes (optional)
                </label>
                <textarea
                  id="rec-notes"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full min-h-[76px] p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                className="min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Transfer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Clearances & Status Modal */}
      {managingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setManagingRecord(null);
          }}
        >
          <form
            onSubmit={handleUpdateTransfer}
            className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Manage Transfer Clearances &amp; Stage
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                  {managingRecord.studentName} · {managingRecord.transferNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagingRecord(null)}
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {managingRecord.direction === 'outgoing' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={LABEL_CLS}>Fees Clearance</label>
                  <select
                    value={editFees}
                    onChange={(e) => setEditFees(e.target.value as ClearanceState)}
                    className={INPUT_CLS}
                  >
                    <option value="pending">Pending</option>
                    <option value="cleared">Cleared</option>
                    <option value="hold">On Hold</option>
                    <option value="waived">Waived</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Library Clearance</label>
                  <select
                    value={editLibrary}
                    onChange={(e) => setEditLibrary(e.target.value as ClearanceState)}
                    className={INPUT_CLS}
                  >
                    <option value="pending">Pending</option>
                    <option value="cleared">Cleared</option>
                    <option value="hold">On Hold</option>
                    <option value="waived">Waived</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLS}>Documents Clearance</label>
                  <select
                    value={editDocs}
                    onChange={(e) => setEditDocs(e.target.value as ClearanceState)}
                    className={INPUT_CLS}
                  >
                    <option value="pending">Pending</option>
                    <option value="cleared">Cleared</option>
                    <option value="hold">On Hold</option>
                    <option value="waived">Waived</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Target Class</label>
                    <select
                      value={editClassId}
                      onChange={(e) => {
                        setEditClassId(e.target.value);
                        setEditSectionId('');
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">Pending Placement</option>
                      {(workspace?.classes ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Target Section</label>
                    <select
                      value={editSectionId}
                      onChange={(e) => setEditSectionId(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Assign later</option>
                      {(workspace?.sections ?? [])
                        .filter((s) => !editClassId || s.class_id === editClassId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            Section {s.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editPrevVerified}
                    onChange={(e) => setEditPrevVerified(e.target.checked)}
                    className="w-4 h-4 accent-[hsl(var(--accent))]"
                  />
                  <span>Previous school transcripts &amp; records verified</span>
                </label>
              </div>
            )}

            <div>
              <label className={LABEL_CLS}>Transfer Stage</label>
              <select
                value={editStatus}
                disabled={managingRecord.status === 'completed'}
                onChange={(e) => setEditStatus(e.target.value as TransferStatus)}
                className={INPUT_CLS}
              >
                <option value="verification">Verification</option>
                <option value="approved">Approved</option>
                <option value="completed">
                  {managingRecord.direction === 'outgoing'
                    ? 'Completed (Deactivate & Archive Enrollment)'
                    : 'Completed (Create & Enroll Student)'}
                </option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Notes</label>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full min-h-[76px] p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManagingRecord(null)}
                className="min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Transfer Certificate Modal */}
      {previewCert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-preview-title"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 z-[60]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewCert(null);
          }}
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between gap-3 shrink-0 no-print">
              <div className="min-w-0">
                <h2 id="cert-preview-title" className="text-base font-semibold text-[hsl(var(--text-primary))] truncate">
                  Transfer Certificate Preview
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums mt-0.5">
                  {previewCert.certificateNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                aria-label="Close certificate preview"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-6 overflow-y-auto flex-1 bg-[hsl(var(--bg-tertiary)/0.45)]">
              <div className="printable-certificate bg-white text-slate-900 rounded-xl shadow-md border border-slate-200 p-6 sm:p-8 space-y-6">
                <div className="text-center pb-5 border-b-2 border-slate-800 space-y-1.5">
                  <div className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center mx-auto mb-2">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    {workspace?.tenantName || tenantSlug} · Office of the Registrar
                  </p>
                  <h3 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
                    Official Student Transfer Certificate
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Certificate No.{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {previewCert.certificateNumber}
                    </span>
                    {' · '}
                    Issued {formatDate(previewCert.issuedOn)}
                  </p>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">
                  This is to certify that{' '}
                  <strong className="text-slate-900">{previewCert.record.studentName}</strong> (Admission ID:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {previewCert.record.studentCode || previewCert.record.transferNumber}
                  </span>
                  ), enrolled in{' '}
                  <strong className="text-slate-900">{previewCert.record.classLabel}</strong>, is cleared for transfer to{' '}
                  <strong className="text-slate-900">{previewCert.destination}</strong>.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 text-sm border-y border-slate-200 py-5">
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Student Name</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">{previewCert.record.studentName}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Admission ID</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {previewCert.record.studentCode || previewCert.record.transferNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Class / Grade</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">{previewCert.record.classLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Destination School</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">{previewCert.destination}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Transfer Date</dt>
                    <dd className="font-medium text-slate-800 tabular-nums mt-0.5">
                      {formatDate(previewCert.record.transferDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">Clearance Summary</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      Fees: {previewCert.record.clearanceFees} · Library: {previewCert.record.clearanceLibrary} · Docs:{' '}
                      {previewCert.record.clearanceDocuments}
                    </dd>
                  </div>
                  {previewCert.record.notes && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-semibold text-slate-500">Remarks</dt>
                      <dd className="text-slate-700 mt-0.5">{previewCert.record.notes}</dd>
                    </div>
                  )}
                </dl>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 text-center text-xs text-slate-600">
                  <div>
                    <div className="border-b border-slate-400 h-10 mb-2" />
                    <p className="font-semibold text-slate-800">Registrar / Admissions Officer</p>
                    <p className="text-slate-500 mt-0.5">Signature &amp; Date</p>
                  </div>
                  <div>
                    <div className="border-b border-slate-400 h-10 mb-2" />
                    <p className="font-semibold text-slate-800">Principal / Head of School</p>
                    <p className="text-slate-500 mt-0.5">Official Stamp &amp; Signature</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[hsl(var(--border))] flex flex-wrap justify-end gap-2 shrink-0 bg-[hsl(var(--bg-secondary))] no-print">
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                className="min-h-[38px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCertificateText(previewCert)}
                className="min-h-[38px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] inline-flex items-center gap-1.5"
              >
                <FileDown className="w-4 h-4" /> Download Text
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[38px] px-5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[70] sm:max-w-sm px-4 py-3 rounded-xl border shadow-xl text-xs font-medium flex items-center gap-3 no-print ${
            toast.type === 'success'
              ? 'bg-[hsl(var(--bg-secondary))] border-emerald-500/40 text-emerald-400'
              : 'bg-[hsl(var(--bg-secondary))] border-rose-500/40 text-rose-400'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1 text-[hsl(var(--text-primary))]">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
