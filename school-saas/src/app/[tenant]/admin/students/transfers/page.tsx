'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Plus,
  Calendar,
  Search,
  CheckCircle2,
  Clock,
  FileDown,
  X,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  GraduationCap,
} from 'lucide-react';

type TransferType = 'Incoming' | 'Outgoing';
type TransferStatus = 'Verification' | 'Approved' | 'Completed';
type TransferFilter = 'All' | TransferType;

interface TransferRecord {
  id: string;
  studentCode: string;
  name: string;
  type: TransferType;
  school: string;
  date: string;
  status: TransferStatus;
  className: string;
  notes?: string;
}

const CLASS_OPTIONS = [
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
];

const INITIAL_TRANSFERS: TransferRecord[] = [
  {
    id: '1',
    studentCode: 'STU-2026-101',
    name: 'Oliver Twist',
    type: 'Incoming',
    school: 'London Grammar School',
    date: '2026-07-02',
    status: 'Approved',
    className: 'Grade 9',
    notes: 'Transcripts and clearance letter verified.',
  },
  {
    id: '2',
    studentCode: 'STU-2026-008',
    name: 'Emily Bronte',
    type: 'Outgoing',
    school: 'Yorkshire Academy',
    date: '2026-06-28',
    status: 'Completed',
    className: 'Grade 10',
    notes: 'Family relocation; library and fee clearance completed.',
  },
  {
    id: '3',
    studentCode: 'STU-2026-104',
    name: 'Charles Dickens',
    type: 'Incoming',
    school: 'Victorian Public School',
    date: '2026-06-20',
    status: 'Verification',
    className: 'Grade 8',
    notes: 'Awaiting signed transfer certificate from previous school.',
  },
];

function formatDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const STATUS_STYLE: Record<TransferStatus, string> = {
  Completed: 'bg-emerald-500/12 text-emerald-400 border border-emerald-500/20',
  Approved: 'bg-emerald-500/12 text-emerald-400 border border-emerald-500/20',
  Verification: 'bg-amber-500/12 text-amber-400 border border-amber-500/20',
};

export default function TransfersPage() {
  const [transfers, setTransfers] = useState<TransferRecord[]>(INITIAL_TRANSFERS);
  const [transferFilter, setTransferFilter] = useState<TransferFilter>('All');
  const [search, setSearch] = useState('');

  // Record Transfer modal state
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [formType, setFormType] = useState<TransferType>('Incoming');
  const [formName, setFormName] = useState('');
  const [formStudentCode, setFormStudentCode] = useState('');
  const [formClass, setFormClass] = useState('Grade 9');
  const [formSchool, setFormSchool] = useState('');
  const [formDate, setFormDate] = useState(getTodayIso);
  const [formStatus, setFormStatus] = useState<TransferStatus>('Verification');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Outgoing certificate form & preview state
  const [certStudentId, setCertStudentId] = useState<string>('2');
  const [certDestination, setCertDestination] = useState<string>('Yorkshire Academy');
  const [previewCert, setPreviewCert] = useState<{
    record: TransferRecord;
    destination: string;
    issuedOn: string;
  } | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!showRecordModal && !previewCert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewCert) setPreviewCert(null);
        else setShowRecordModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showRecordModal, previewCert]);

  const outgoingTransfers = useMemo(
    () => transfers.filter((t) => t.type === 'Outgoing'),
    [transfers]
  );

  const stats = useMemo(() => {
    const incoming = transfers.filter((t) => t.type === 'Incoming').length;
    const outgoing = transfers.filter((t) => t.type === 'Outgoing').length;
    const pending = transfers.filter((t) => t.status === 'Verification').length;
    return { incoming, outgoing, pending };
  }, [transfers]);

  const filteredTransfers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transfers.filter((t) => {
      if (transferFilter !== 'All' && t.type !== transferFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.studentCode.toLowerCase().includes(q) ||
        t.school.toLowerCase().includes(q) ||
        t.className.toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q)
      );
    });
  }, [transfers, transferFilter, search]);

  const openRecordModal = (presetType?: TransferType) => {
    setFormType(presetType ?? (transferFilter === 'Outgoing' ? 'Outgoing' : 'Incoming'));
    setFormName('');
    setFormStudentCode('');
    setFormClass('Grade 9');
    setFormSchool('');
    setFormDate(getTodayIso());
    setFormStatus('Verification');
    setFormNotes('');
    setFormError(null);
    setShowRecordModal(true);
  };

  const handleRecordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = formName.trim();
    const school = formSchool.trim();
    if (!name) {
      setFormError('Please enter the student full name.');
      return;
    }
    if (!school) {
      setFormError(
        formType === 'Incoming'
          ? 'Please enter the previous school name.'
          : 'Please enter the destination school name.'
      );
      return;
    }

    const nextId = `${Date.now()}`;
    const generatedCode =
      formStudentCode.trim() ||
      `STU-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`;

    const newRecord: TransferRecord = {
      id: nextId,
      studentCode: generatedCode,
      name,
      type: formType,
      school,
      date: formDate || getTodayIso(),
      status: formStatus,
      className: formClass,
      notes: formNotes.trim() || undefined,
    };

    setTransfers((prev) => [newRecord, ...prev]);
    if (transferFilter !== 'All' && transferFilter !== formType) {
      setTransferFilter(formType);
    }
    if (formType === 'Outgoing') {
      setCertStudentId(nextId);
      setCertDestination(school);
    }
    setShowRecordModal(false);
    setToast({
      type: 'success',
      message: `${formType} transfer recorded for ${name}.`,
    });
  };

  const handleStatusChange = (id: string, nextStatus: TransferStatus) => {
    setTransfers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: nextStatus } : item))
    );
    setToast({
      type: 'success',
      message: `Transfer status updated to ${nextStatus}.`,
    });
  };

  const handleCertStudentChange = (studentId: string) => {
    setCertStudentId(studentId);
    const match = outgoingTransfers.find((t) => t.id === studentId);
    if (match) setCertDestination(match.school);
  };

  const handleOpenCertPreview = (record?: TransferRecord) => {
    const target = record ?? outgoingTransfers.find((t) => t.id === certStudentId);
    if (!target) {
      setToast({ type: 'error', message: 'Please select an outgoing student first.' });
      return;
    }
    const destination = record ? record.school : certDestination.trim() || target.school;
    if (record) {
      setCertStudentId(record.id);
      setCertDestination(record.school);
    }
    setPreviewCert({
      record: target,
      destination,
      issuedOn: getTodayIso(),
    });
  };

  const handleDownloadCertificate = (override?: {
    record: TransferRecord;
    destination: string;
    issuedOn: string;
  }) => {
    const selected = override?.record ?? outgoingTransfers.find((t) => t.id === certStudentId);
    if (!selected) {
      setToast({ type: 'error', message: 'Please select an outgoing student first.' });
      return;
    }
    const destination = override?.destination ?? (certDestination.trim() || selected.school);
    const issuedOn = override?.issuedOn ?? getTodayIso();
    const content = [
      'OFFICIAL STUDENT TRANSFER CERTIFICATE',
      '======================================',
      `Certificate No.    : TC-${selected.studentCode}`,
      `Student Name       : ${selected.name}`,
      `Student ID         : ${selected.studentCode}`,
      `Class / Grade      : ${selected.className}`,
      `Destination School : ${destination}`,
      `Transfer Date      : ${formatDate(selected.date)}`,
      `Clearance Status   : ${selected.status}`,
      selected.notes ? `Notes              : ${selected.notes}` : null,
      '',
      `Issued On          : ${formatDate(issuedOn)}`,
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `transfer-certificate-${selected.studentCode.toLowerCase()}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setToast({
      type: 'success',
      message: `Transfer certificate downloaded for ${selected.name}.`,
    });
  };

  return (
    <>
      <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
              Transfers Management
            </h1>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
              Record and manage incoming transfers from other schools or outbound withdrawals and relocations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openRecordModal()}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-[40px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Record Transfer
          </button>
        </div>

        {/* Horizontal Summary Stat Cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="glass-card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))] truncate">
                Incoming
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {stats.incoming}
              </p>
            </div>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-[hsl(var(--accent)/0.12)] items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4 text-[hsl(var(--accent))]" />
            </div>
          </div>

          <div className="glass-card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))] truncate">
                Outgoing
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                {stats.outgoing}
              </p>
            </div>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-emerald-500/12 items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            </div>
          </div>

          <div className="glass-card p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[hsl(var(--text-tertiary))] truncate">
                Pending
              </p>
              <p className="text-xl sm:text-2xl font-bold text-amber-400 tabular-nums mt-0.5">
                {stats.pending}
              </p>
            </div>
            <div className="hidden sm:flex w-9 h-9 rounded-lg bg-amber-500/12 items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
          </div>
        </div>

        {/* Type filter tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter transfers by direction"
            className="glass-card p-1 grid grid-cols-3 sm:inline-flex sm:w-fit gap-1 w-full"
          >
            {(['All', 'Incoming', 'Outgoing'] as const).map((tab) => {
              const active = transferFilter === tab;
              const count =
                tab === 'All'
                  ? transfers.length
                  : tab === 'Incoming'
                  ? stats.incoming
                  : stats.outgoing;
              return (
                <button
                  key={tab}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setTransferFilter(tab)}
                  className={`min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 tabular-nums ${
                    active
                      ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                      : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-transparent'
                  }`}
                >
                  <span>{tab}</span>
                  <span className="opacity-75">({count})</span>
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
              placeholder="Search student, class, school..."
              aria-label="Search transfers"
              className="w-full h-10 sm:h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* Transfers list (cards on mobile/tablet, table on desktop) */}
          <div className="lg:col-span-2 glass-card overflow-hidden min-w-0">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                {transferFilter === 'All' ? 'All Transfers' : `${transferFilter} Transfers`}
              </h2>
              <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                {filteredTransfers.length} {filteredTransfers.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {/* Mobile & Tablet Card Grid */}
            <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3 sm:p-4">
              {filteredTransfers.length === 0 ? (
                <div className="col-span-full py-10 text-center space-y-3">
                  <p className="text-sm text-[hsl(var(--text-tertiary))]">
                    {search.trim()
                      ? 'No transfer records match your search.'
                      : 'No transfers recorded in this category yet.'}
                  </p>
                  {!search.trim() && (
                    <button
                      type="button"
                      onClick={() => openRecordModal()}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))]"
                    >
                      <Plus className="w-3.5 h-3.5" /> Record First Transfer
                    </button>
                  )}
                </div>
              ) : (
                filteredTransfers.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-3 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                          {t.name}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums mt-0.5">
                          {t.studentCode}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${STATUS_STYLE[t.status]}`}
                      >
                        {t.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-xs">
                      <div className="min-w-0">
                        <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Direction</p>
                        <p className="text-[hsl(var(--text-secondary))] font-medium inline-flex items-center gap-1">
                          {t.type === 'Incoming' ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          {t.type}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Class</p>
                        <p className="text-[hsl(var(--text-secondary))] font-medium truncate">
                          {t.className}
                        </p>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <p className="text-[hsl(var(--text-tertiary))] mb-0.5">
                          {t.type === 'Incoming' ? 'Previous School' : 'Destination School'}
                        </p>
                        <p className="text-[hsl(var(--text-primary))] font-medium truncate">
                          {t.school}
                        </p>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Transfer Date</p>
                        <p className="text-[hsl(var(--text-secondary))] tabular-nums inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                          {formatDate(t.date)}
                        </p>
                      </div>
                      {t.notes && (
                        <div className="col-span-2 min-w-0">
                          <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Notes</p>
                          <p className="text-[hsl(var(--text-secondary))] line-clamp-2 leading-relaxed">
                            {t.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-2.5 border-t border-[hsl(var(--border)/0.6)] flex items-center gap-2">
                      <label htmlFor={`transfer-status-m-${t.id}`} className="sr-only">
                        Update status for {t.name}
                      </label>
                      <select
                        id={`transfer-status-m-${t.id}`}
                        value={t.status}
                        onChange={(e) => handleStatusChange(t.id, e.target.value as TransferStatus)}
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))]"
                      >
                        <option value="Verification">Status: Verification</option>
                        <option value="Approved">Status: Approved</option>
                        <option value="Completed">Status: Completed</option>
                      </select>
                      {t.type === 'Outgoing' && (
                        <button
                          type="button"
                          onClick={() => handleOpenCertPreview(t)}
                          className="min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {[
                      'Student',
                      'Direction',
                      'Class',
                      'Associated School',
                      'Transfer Date',
                      'Status',
                    ].map((h) => (
                      <th
                        key={h}
                        className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] px-5 py-3 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTransfers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]"
                      >
                        {search.trim()
                          ? 'No transfer records match your search.'
                          : 'No transfers recorded in this category yet.'}
                      </td>
                    </tr>
                  ) : (
                    filteredTransfers.map((t) => (
                      <tr
                        key={t.id}
                        className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {t.name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                            {t.studentCode}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-medium text-[hsl(var(--text-secondary))] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {t.type === 'Incoming' ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            {t.type}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] whitespace-nowrap">
                          {t.className}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                          <p className="font-medium text-[hsl(var(--text-primary))]">{t.school}</p>
                          {t.notes && (
                            <p className="text-[hsl(var(--text-tertiary))] truncate max-w-[240px] mt-0.5">
                              {t.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatDate(t.date)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <label htmlFor={`transfer-status-d-${t.id}`} className="sr-only">
                              Update status for {t.name}
                            </label>
                            <select
                              id={`transfer-status-d-${t.id}`}
                              value={t.status}
                              onChange={(e) =>
                                handleStatusChange(t.id, e.target.value as TransferStatus)
                              }
                              className={`h-8 px-2.5 rounded-md text-xs font-semibold cursor-pointer focus:outline-none ${STATUS_STYLE[t.status]}`}
                            >
                              <option value="Verification">Verification</option>
                              <option value="Approved">Approved</option>
                              <option value="Completed">Completed</option>
                            </select>
                            {t.type === 'Outgoing' && (
                              <button
                                type="button"
                                onClick={() => handleOpenCertPreview(t)}
                                title={`Preview certificate for ${t.name}`}
                                aria-label={`Preview transfer certificate for ${t.name}`}
                                className="h-8 w-8 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors inline-flex items-center justify-center shrink-0"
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
          </div>

          {/* Generate Outgoing Certificate panel */}
          <div className="glass-card p-4 sm:p-5 space-y-4 h-fit min-w-0">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Generate Outgoing Certificate
            </h2>
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="cert-student"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Select Outgoing Student
                </label>
                <select
                  id="cert-student"
                  value={certStudentId}
                  onChange={(e) => handleCertStudentChange(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  {outgoingTransfers.length === 0 ? (
                    <option value="">No outgoing transfers available</option>
                  ) : (
                    outgoingTransfers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.studentCode})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label
                  htmlFor="cert-destination"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Destination School
                </label>
                <input
                  id="cert-destination"
                  type="text"
                  value={certDestination}
                  onChange={(e) => setCertDestination(e.target.value)}
                  placeholder="e.g. Yorkshire Academy"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={outgoingTransfers.length === 0}
                  onClick={() => handleOpenCertPreview()}
                  className="w-full min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] text-xs font-semibold hover:bg-[hsl(var(--border))] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Eye className="w-4 h-4" />
                  Preview Certificate
                </button>
                <button
                  type="button"
                  disabled={outgoingTransfers.length === 0}
                  onClick={() => handleDownloadCertificate()}
                  className="w-full min-h-[44px] sm:min-h-[40px] px-4 py-2.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-2"
                >
                  <FileDown className="w-4 h-4" />
                  Download Transfer Certificate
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
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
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
                <h2
                  id="record-transfer-title"
                  className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2"
                >
                  <ArrowRightLeft className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Record Student Transfer
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                  Log a new incoming transfer or outbound student withdrawal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Transfer Direction Toggle */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Transfer Type
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                {(['Incoming', 'Outgoing'] as const).map((type) => {
                  const active = formType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFormType(type)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm border border-[hsl(var(--border))]'
                          : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] border border-transparent'
                      }`}
                    >
                      {type === 'Incoming' ? (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      )}
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="rec-student-name"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Student Full Name *
                </label>
                <input
                  id="rec-student-name"
                  type="text"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Samuel Koroma"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-student-code"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Student ID (optional)
                </label>
                <input
                  id="rec-student-code"
                  type="text"
                  value={formStudentCode}
                  onChange={(e) => setFormStudentCode(e.target.value)}
                  placeholder="Auto-generated if blank"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-class"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  {formType === 'Incoming' ? 'Target Class' : 'Current Class'}
                </label>
                <select
                  id="rec-class"
                  value={formClass}
                  onChange={(e) => setFormClass(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  {CLASS_OPTIONS.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="rec-school"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  {formType === 'Incoming' ? 'Previous School *' : 'Destination School *'}
                </label>
                <input
                  id="rec-school"
                  type="text"
                  value={formSchool}
                  onChange={(e) => {
                    setFormSchool(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={
                    formType === 'Incoming'
                      ? 'e.g. St. Edwards High School'
                      : 'e.g. Greenfield Academy'
                  }
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-date"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Transfer Date
                </label>
                <input
                  id="rec-date"
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-status"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Initial Status
                </label>
                <select
                  id="rec-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TransferStatus)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="Verification">Verification</option>
                  <option value="Approved">Approved</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="rec-notes"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Reason / Clearance Notes (optional)
                </label>
                <textarea
                  id="rec-notes"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Add transcript status, relocation reason, or fee clearance notes..."
                  className="w-full min-h-[84px] p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Save Transfer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Certificate Preview Modal */}
      {previewCert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-preview-title"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 z-[60] animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewCert(null);
          }}
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2
                  id="cert-preview-title"
                  className="text-base font-semibold text-[hsl(var(--text-primary))] truncate"
                >
                  Transfer Certificate Preview
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums mt-0.5">
                  TC-{previewCert.record.studentCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                aria-label="Close certificate preview"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Paper Certificate Preview */}
            <div className="p-3 sm:p-6 overflow-y-auto flex-1 bg-[hsl(var(--bg-tertiary)/0.45)]">
              <div className="bg-white text-slate-900 rounded-xl shadow-md border border-slate-200 p-5 sm:p-8 space-y-6">
                {/* Certificate Top Banner */}
                <div className="text-center pb-5 border-b-2 border-slate-800 space-y-1.5">
                  <div className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center mx-auto mb-2">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                    Office of the Registrar
                  </p>
                  <h3 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
                    Official Student Transfer Certificate
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Certificate No. <span className="font-mono font-semibold text-slate-700">TC-{previewCert.record.studentCode}</span>
                    {' · '}
                    Issued {formatDate(previewCert.issuedOn)}
                  </p>
                </div>

                {/* Formal Attestation Statement */}
                <p className="text-sm text-slate-700 leading-relaxed text-center sm:text-left">
                  This is to certify that{' '}
                  <strong className="text-slate-900">{previewCert.record.name}</strong>{' '}
                  (Student ID:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {previewCert.record.studentCode}
                  </span>
                  ), enrolled in{' '}
                  <strong className="text-slate-900">{previewCert.record.className}</strong>,
                  is hereby cleared for transfer to{' '}
                  <strong className="text-slate-900">{previewCert.destination}</strong>.
                </p>

                {/* Details Grid */}
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 text-sm border-y border-slate-200 py-5">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Student Name
                    </dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {previewCert.record.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Student ID
                    </dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {previewCert.record.studentCode}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Class / Grade
                    </dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {previewCert.record.className}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Destination School
                    </dt>
                    <dd className="font-medium text-slate-800 mt-0.5">
                      {previewCert.destination}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Transfer Date
                    </dt>
                    <dd className="font-medium text-slate-800 tabular-nums mt-0.5">
                      {formatDate(previewCert.record.date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Clearance Status
                    </dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {previewCert.record.status}
                    </dd>
                  </div>
                  {previewCert.record.notes && (
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Remarks / Clearance Notes
                      </dt>
                      <dd className="text-slate-700 mt-0.5 leading-relaxed">
                        {previewCert.record.notes}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Signature Lines */}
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

            {/* Modal Footer */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[hsl(var(--border))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 shrink-0 bg-[hsl(var(--bg-secondary))]">
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadCertificate(previewCert);
                }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                Download Certificate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[70] sm:max-w-sm px-4 py-3 rounded-xl border shadow-xl text-xs font-medium flex items-center gap-3 animate-fade-in ${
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
