'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  createDocumentRecord,
  getDocumentDownloadLink,
  getDocumentsOverview,
  transitionDocumentStatus,
  updateDocumentMetadata,
  uploadDocumentFile,
  type DocumentOwnerOption,
  type DocumentsOverviewData,
  type SchoolDocumentRecord,
} from '@/lib/actions/documents';
import {
  CATEGORIES_BY_ENTITY,
  csvEscapeCell,
  formatEnumLabel,
  formatFileSize,
  isDateExpired,
  isDateExpiringSoon,
  sanitizeSafeHttpUrl,
  VALID_DOCUMENT_VISIBILITIES,
  validateUploadFileMetadata,
  type DocumentCategory,
  type DocumentEntityType,
  type DocumentStatus,
  type DocumentVisibility,
} from '@/lib/documents/validation';

const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg text-sm bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]';
const LABEL_CLS =
  'block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1';
const BTN_PRIMARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white hover:opacity-90 disabled:opacity-50 transition-opacity';
const BTN_SECONDARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors';

const STATUS_STYLES: Record<string, string> = {
  verified: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  pending_review: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
  rejected: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
  expired: 'bg-orange-500/15 text-orange-400 border-orange-500/25',
  archived: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border-[hsl(var(--border))]',
  uploaded: 'bg-sky-500/15 text-sky-400 border-sky-500/25',
  downloaded: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
  viewed: 'bg-purple-500/15 text-purple-300 border-purple-500/25',
  restored: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  updated: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]',
};

const EMPTY_OVERVIEW: DocumentsOverviewData = {
  documents: [],
  accessLogs: [],
  students: [],
  teachers: [],
  parents: [],
  permissions: {
    canManage: false,
    canVerify: false,
    canArchive: false,
  },
};

function StatusBadge({ value }: { value: string }) {
  const cls = STATUS_STYLES[value] ?? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold capitalize whitespace-nowrap ${cls}`}>
      {formatEnumLabel(value)}
    </span>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="glass-card w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col border border-[hsl(var(--border))] rounded-2xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-[hsl(var(--border))] shrink-0 bg-[hsl(var(--bg-secondary)/0.95)]">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[hsl(var(--text-primary))] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {children}
        </div>
      </div>
    </div>
  );
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function triggerSafeExternalOpen(url: string): void {
  const safe = sanitizeSafeHttpUrl(url);
  if (!safe) return;
  const link = document.createElement('a');
  link.href = safe;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface DocumentVaultViewProps {
  defaultEntityType: DocumentEntityType | 'all';
  title: string;
  subtitle: string;
}

export function DocumentVaultView({
  defaultEntityType,
  title,
  subtitle,
}: DocumentVaultViewProps) {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [viewMode, setViewMode] = useState<'vault' | 'logs'>('vault');
  const [entityFilter, setEntityFilter] = useState<DocumentEntityType | 'all'>(defaultEntityType);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [search, setSearch] = useState('');

  const [data, setData] = useState<DocumentsOverviewData>(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add / Upload modal state
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<'upload' | 'link'>('upload');
  const [saving, setSaving] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    entity_type: (defaultEntityType === 'all' ? 'student' : defaultEntityType) as DocumentEntityType,
    owner_id: '',
    category: (defaultEntityType === 'staff'
      ? 'contract'
      : defaultEntityType === 'parent'
        ? 'id_card'
        : defaultEntityType === 'school'
          ? 'policy'
          : 'admission') as DocumentCategory,
    file_name: '',
    file_url: '',
    visibility: 'admin_only' as DocumentVisibility,
    is_confidential: false,
    issued_on: '',
    expires_on: '',
    tags: '',
  });

  // Edit metadata modal state
  const [editTarget, setEditTarget] = useState<SchoolDocumentRecord | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    category: 'other' as DocumentCategory,
    file_url: '',
    visibility: 'admin_only' as DocumentVisibility,
    is_confidential: false,
    issued_on: '',
    expires_on: '',
    tags: '',
  });

  // Reject reason modal state
  const [rejectTarget, setRejectTarget] = useState<SchoolDocumentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadOverview = useCallback(
    async (isBackground = false) => {
      if (!tenantSlug) return;
      if (isBackground) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      const res = await getDocumentsOverview(tenantSlug);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setLoadError(res.error || 'Unable to load Document Vault.');
      }
      setLoading(false);
      setRefreshing(false);
    },
    [tenantSlug],
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const ownerOptions: DocumentOwnerOption[] = useMemo(() => {
    if (form.entity_type === 'student') return data.students;
    if (form.entity_type === 'staff') return data.teachers;
    if (form.entity_type === 'parent') return data.parents;
    return [];
  }, [form.entity_type, data.students, data.teachers, data.parents]);

  const categoryChoices = useMemo(() => {
    if (entityFilter === 'all') {
      const unique = new Set<DocumentCategory>();
      for (const list of Object.values(CATEGORIES_BY_ENTITY)) {
        for (const c of list) unique.add(c);
      }
      return [...unique];
    }
    return [...CATEGORIES_BY_ENTITY[entityFilter]];
  }, [entityFilter]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.documents.filter((doc) => {
      if (entityFilter !== 'all' && doc.entity_type !== entityFilter) return false;
      if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.document_number.toLowerCase().includes(q) ||
        doc.owner_name.toLowerCase().includes(q) ||
        (doc.file_name ?? '').toLowerCase().includes(q) ||
        doc.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [data.documents, entityFilter, categoryFilter, statusFilter, search]);

  const metrics = useMemo(() => {
    const scoped =
      entityFilter === 'all'
        ? data.documents
        : data.documents.filter((d) => d.entity_type === entityFilter);
    return {
      total: scoped.length,
      verified: scoped.filter((d) => d.status === 'verified').length,
      pending: scoped.filter((d) => d.status === 'pending_review').length,
      expiringOrExpired: scoped.filter(
        (d) =>
          d.status !== 'archived' &&
          (d.status === 'expired' || isDateExpired(d.expires_on) || isDateExpiringSoon(d.expires_on, 30)),
      ).length,
    };
  }, [data.documents, entityFilter]);

  const isReadOnly =
    !loading &&
    !loadError &&
    !data.permissions.canManage &&
    !data.permissions.canVerify &&
    !data.permissions.canArchive;

  const openAddModal = () => {
    const targetType: DocumentEntityType =
      entityFilter === 'all'
        ? defaultEntityType === 'all'
          ? 'student'
          : defaultEntityType
        : entityFilter;
    setForm({
      title: '',
      description: '',
      entity_type: targetType,
      owner_id: '',
      category: CATEGORIES_BY_ENTITY[targetType][0],
      file_name: '',
      file_url: '',
      visibility: 'admin_only',
      is_confidential: false,
      issued_on: '',
      expires_on: '',
      tags: '',
    });
    setSelectedFile(null);
    setModalError(null);
    setDragActive(false);
    setAddMode('upload');
    setAddOpen(true);
  };

  const applySelectedFile = (file: File | null) => {
    setModalError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const check = validateUploadFileMetadata({
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.ok) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setModalError(check.error);
      return;
    }
    setSelectedFile(file);
    if (!form.title.trim()) {
      const baseTitle = check.safeName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (baseTitle) setForm((prev) => ({ ...prev, title: baseTitle }));
    }
  };

  const handleFileDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    applySelectedFile(dropped);
  };

  const handleSaveNew = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setFeedback(null);

    if (form.entity_type !== 'school' && !form.owner_id) {
      setModalError(`Please select a ${formatEnumLabel(form.entity_type).toLowerCase()} record.`);
      return;
    }

    if (addMode === 'upload') {
      if (!selectedFile) {
        setModalError('Please choose a file to upload, or switch to External Link mode.');
        return;
      }
    } else if (form.file_url.trim() && !sanitizeSafeHttpUrl(form.file_url)) {
      setModalError('Document URL must start with http:// or https://.');
      return;
    }

    setSaving(true);
    try {
      let res: { success: boolean; error?: string };
      if (addMode === 'upload' && selectedFile) {
        const fd = new FormData();
        fd.set('file', selectedFile);
        fd.set('title', form.title);
        fd.set('description', form.description);
        fd.set('entity_type', form.entity_type);
        fd.set('owner_id', form.owner_id);
        fd.set('category', form.category);
        fd.set('visibility', form.visibility);
        fd.set('is_confidential', String(form.is_confidential));
        fd.set('issued_on', form.issued_on);
        fd.set('expires_on', form.expires_on);
        fd.set('tags', form.tags);
        res = await uploadDocumentFile(tenantSlug, fd);
      } else {
        res = await createDocumentRecord(tenantSlug, {
          title: form.title,
          description: form.description || null,
          entity_type: form.entity_type,
          owner_id: form.entity_type === 'school' ? null : form.owner_id || null,
          category: form.category,
          file_name: form.file_name || null,
          file_url: form.file_url || null,
          visibility: form.visibility,
          is_confidential: form.is_confidential,
          issued_on: form.issued_on || null,
          expires_on: form.expires_on || null,
          tags: form.tags,
        });
      }

      if (res.success) {
        setAddOpen(false);
        setSelectedFile(null);
        setModalError(null);
        setFeedback({ type: 'success', message: 'Document saved to the vault.' });
        await loadOverview(true);
      } else {
        setModalError(res.error || 'Could not save document.');
      }
    } catch (err: unknown) {
      setModalError(
        err instanceof Error
          ? err.message
          : 'Upload failed unexpectedly. Please check file size (max 10 MB) and connection.',
      );
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (doc: SchoolDocumentRecord) => {
    setModalError(null);
    setEditTarget(doc);
    setEditForm({
      title: doc.title,
      description: doc.description || '',
      category: doc.category,
      file_url: doc.file_url || '',
      visibility: doc.visibility,
      is_confidential: doc.is_confidential,
      issued_on: doc.issued_on || '',
      expires_on: doc.expires_on || '',
      tags: doc.tags.join(', '),
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await updateDocumentMetadata(tenantSlug, editTarget.id, {
        title: editForm.title,
        description: editForm.description || null,
        category: editForm.category,
        file_url: editForm.file_url || null,
        visibility: editForm.visibility,
        is_confidential: editForm.is_confidential,
        issued_on: editForm.issued_on || null,
        expires_on: editForm.expires_on || null,
        tags: editForm.tags,
      });
      if (res.success) {
        setEditTarget(null);
        setFeedback({ type: 'success', message: 'Document metadata updated.' });
        await loadOverview(true);
      } else {
        setModalError(res.error || 'Could not update document.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Could not update document.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (doc: SchoolDocumentRecord, nextStatus: DocumentStatus, notes?: string) => {
    setBusyId(doc.id);
    const res = await transitionDocumentStatus(tenantSlug, doc.id, nextStatus, notes);
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `${doc.document_number} updated to ${formatEnumLabel(nextStatus)}.` });
      await loadOverview(true);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not update document status.' });
    }
  };

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await transitionDocumentStatus(tenantSlug, rejectTarget.id, 'rejected', trimmed);
      if (res.success) {
        setRejectTarget(null);
        setRejectReason('');
        setModalError(null);
        setFeedback({ type: 'success', message: 'Document marked rejected.' });
        await loadOverview(true);
      } else {
        setModalError(res.error || 'Could not reject document.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Could not reject document.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDocument = async (doc: SchoolDocumentRecord) => {
    setBusyId(doc.id);
    const res = await getDocumentDownloadLink(tenantSlug, doc.id);
    setBusyId(null);
    if (res.success && res.url) {
      triggerSafeExternalOpen(res.url);
      await loadOverview(true);
    } else {
      setFeedback({ type: 'error', message: res.error || 'No downloadable file or link is attached.' });
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Document #',
      'Title',
      'Owner Type',
      'Owner',
      'Category',
      'Status',
      'Visibility',
      'Confidential',
      'File Name',
      'Size',
      'Issued On',
      'Expires On',
    ];
    const rows = filteredDocs.map((d) => [
      csvEscapeCell(d.document_number),
      csvEscapeCell(d.title),
      csvEscapeCell(formatEnumLabel(d.entity_type)),
      csvEscapeCell(d.owner_name),
      csvEscapeCell(formatEnumLabel(d.category)),
      csvEscapeCell(formatEnumLabel(d.status)),
      csvEscapeCell(formatEnumLabel(d.visibility)),
      csvEscapeCell(d.is_confidential ? 'Yes' : 'No'),
      csvEscapeCell(d.file_name || ''),
      csvEscapeCell(formatFileSize(d.file_size_bytes)),
      csvEscapeCell(d.issued_on || ''),
      csvEscapeCell(d.expires_on || ''),
    ]);
    const csv = [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerCsvDownload(`documents-${entityFilter}-${tenantSlug}.csv`, csv);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">{title}</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
            className={BTN_SECONDARY_CLS}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredDocs.length === 0}
            className={BTN_SECONDARY_CLS}
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {data.permissions.canManage && (
            <button type="button" onClick={openAddModal} className={BTN_PRIMARY_CLS}>
              <Upload className="w-3.5 h-3.5" />
              Add Document
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notification">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Read-Only Banner */}
      {isReadOnly && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            You have <strong>view-only</strong> access to the Document Vault. Uploading, verifying, or archiving requires document management permissions.
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Total Documents
            </span>
            <FileText className="w-4 h-4 text-[hsl(var(--accent))]" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.total}
          </div>
        </div>
        <div className="glass-card p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Verified
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.verified}
          </div>
        </div>
        <div className="glass-card p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Pending Review
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.pending}
          </div>
        </div>
        <div className="glass-card p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
              Expiring / Expired
            </span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.expiringOrExpired}
          </div>
        </div>
      </div>

      {/* View Switcher & Entity Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(['all', 'student', 'staff', 'parent', 'school'] as const).map((et) => (
            <button
              key={et}
              type="button"
              onClick={() => {
                setViewMode('vault');
                setEntityFilter(et);
                setCategoryFilter('all');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                viewMode === 'vault' && entityFilter === et
                  ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              {et === 'all' ? 'All Records' : et === 'school' ? 'School-Wide' : `${formatEnumLabel(et)}s`}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'logs' ? 'vault' : 'logs')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
            viewMode === 'logs'
              ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)]'
              : 'border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          Access &amp; Audit Log ({data.accessLogs.length})
        </button>
      </div>

      {/* Body */}
      {loading ? (
        <div className="glass-card p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 mx-auto animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs text-[hsl(var(--text-secondary))]">Loading Document Vault…</p>
        </div>
      ) : loadError ? (
        <div className="glass-card p-8 text-center space-y-3 border border-rose-500/30">
          <AlertCircle className="w-8 h-8 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
            Could not load Document Vault
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">{loadError}</p>
          <button type="button" onClick={() => void loadOverview(false)} className={BTN_SECONDARY_CLS}>
            Try Again
          </button>
        </div>
      ) : viewMode === 'logs' ? (
        <div className="glass-card p-5 space-y-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Immutable Access &amp; Lifecycle Log
          </h3>
          {data.accessLogs.length === 0 ? (
            <p className="text-xs text-[hsl(var(--text-secondary))] py-8 text-center">
              No document activity recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['When', 'Document', 'Action', 'Actor', 'Notes'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.accessLogs.map((log) => (
                    <tr key={log.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-2.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[hsl(var(--text-primary))]">
                        <div className="font-semibold">{log.document_title || 'Document'}</div>
                        <div className="text-[10px] font-mono text-[hsl(var(--text-tertiary))]">
                          {log.document_number || log.document_id}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge value={log.action} />
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[hsl(var(--text-secondary))]">
                        {log.actor_name || 'System'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[hsl(var(--text-tertiary))]">
                        {log.notes || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="glass-card p-5 space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col md:flex-row md:items-center gap-3 pb-3 border-b border-[hsl(var(--border))]">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, document #, owner, filename, or tag…"
                className={`${INPUT_CLS} pl-9 py-1.5 text-xs`}
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
            >
              <option value="all">All Categories</option>
              {categoryChoices.map((c) => (
                <option key={c} value={c}>
                  {formatEnumLabel(c)}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DocumentStatus)}
              className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
            >
              <option value="all">All Statuses</option>
              <option value="pending_review">Pending Review</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <FileText className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No documents match the current filters
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Upload verified files to private storage or register safe external document links.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Document', 'Owner', 'Category', 'File / Dates', 'Status', 'Actions'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredDocs.map((doc) => {
                    const expired = isDateExpired(doc.expires_on);
                    const expiringSoon = !expired && isDateExpiringSoon(doc.expires_on, 30);
                    const hasDownload = Boolean(doc.storage_path || doc.file_url);
                    const isBusy = busyId === doc.id;
                    return (
                      <tr
                        key={doc.id}
                        className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                      >
                        <td className="px-3 py-3 max-w-[260px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                              {doc.title}
                            </span>
                            {doc.is_confidential && (
                              <span title="Confidential document" className="text-rose-400 shrink-0">
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-[hsl(var(--text-tertiary))]">
                            {doc.document_number}
                          </div>
                          {doc.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {doc.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={tag}
                                  className="px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[9px] text-[hsl(var(--text-secondary))]"
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-xs font-medium text-[hsl(var(--text-primary))]">
                            {doc.owner_name}
                          </div>
                          <div className="text-[10px] text-[hsl(var(--text-tertiary))] capitalize">
                            {formatEnumLabel(doc.entity_type)}
                            {doc.owner_meta ? ` · ${doc.owner_meta}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[10px] font-semibold text-[hsl(var(--text-secondary))] whitespace-nowrap">
                            {formatEnumLabel(doc.category)}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-[11px] text-[hsl(var(--text-secondary))]">
                          <div className="truncate max-w-[180px]">
                            {doc.file_name || (doc.file_url ? 'External link' : 'Metadata only')}
                          </div>
                          <div className="text-[10px] text-[hsl(var(--text-tertiary))] space-x-2">
                            {doc.file_size_bytes !== null && <span>{formatFileSize(doc.file_size_bytes)}</span>}
                            {doc.expires_on && (
                              <span
                                className={
                                  expired
                                    ? 'text-rose-400 font-semibold'
                                    : expiringSoon
                                      ? 'text-amber-400 font-semibold'
                                      : ''
                                }
                              >
                                {expired ? 'Expired' : expiringSoon ? 'Exp soon' : 'Exp'}: {doc.expires_on}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge value={doc.status} />
                          {doc.rejection_reason && (
                            <div className="text-[10px] text-rose-400 mt-1 max-w-[160px] truncate" title={doc.rejection_reason}>
                              {doc.rejection_reason}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {hasDownload && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleOpenDocument(doc)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent)/0.25)] disabled:opacity-50"
                              >
                                {doc.storage_path ? (
                                  <Download className="w-3 h-3" />
                                ) : (
                                  <ExternalLink className="w-3 h-3" />
                                )}
                                Open
                              </button>
                            )}
                            {data.permissions.canManage && doc.status !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => openEdit(doc)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                              >
                                <Pencil className="w-3 h-3" /> Edit
                              </button>
                            )}
                            {data.permissions.canVerify && doc.status === 'pending_review' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTransition(doc, 'verified')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Verify
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRejectReason('');
                                    setRejectTarget(doc);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                                >
                                  <XCircle className="w-3 h-3" /> Reject
                                </button>
                              </>
                            )}
                            {data.permissions.canArchive && doc.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleTransition(doc, 'archived', 'Archived via vault')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                              >
                                <Archive className="w-3 h-3" /> Archive
                              </button>
                            )}
                            {data.permissions.canArchive && doc.status === 'archived' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleTransition(doc, 'pending_review', 'Restored from archive')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                              >
                                <RotateCcw className="w-3 h-3" /> Restore
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Upload Document Modal */}
      {addOpen && (
        <Modal
          title="Add Document to Vault"
          subtitle="Upload a file to private storage (max 10 MB) or register a verified https:// link."
          onClose={() => {
            if (!saving) {
              setAddOpen(false);
              setModalError(null);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAddMode('upload');
                setModalError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                addMode === 'upload'
                  ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))]'
                  : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Upload File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMode('link');
                setModalError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                addMode === 'link'
                  ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))]'
                  : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">External Link</span>
            </button>
          </div>

          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{modalError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSaveNew(e)} className="space-y-4">
            {addMode === 'upload' ? (
              <div className="space-y-1.5">
                <label className={LABEL_CLS}>
                  File (PDF, PNG, JPG, WEBP, DOC/X, XLS/X, TXT, CSV — max 10 MB) *
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv"
                  onChange={(e) => applySelectedFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleFileDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
                    dragActive
                      ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)]'
                      : selectedFile
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] hover:border-[hsl(var(--accent)/0.6)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        selectedFile
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
                      }`}
                    >
                      {selectedFile ? (
                        <FileText className="w-5 h-5" />
                      ) : (
                        <Upload className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      {selectedFile ? (
                        <>
                          <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                            {selectedFile.name}
                          </p>
                          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                            {formatFileSize(selectedFile.size)} · Ready to upload
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                            Click to choose a file or drag and drop
                          </p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            Max size 10 MB · Stored privately
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedFile && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          applySelectedFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                      >
                        Remove
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      className={BTN_SECONDARY_CLS}
                    >
                      {selectedFile ? 'Replace File' : 'Choose File'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Document URL (http/https)</label>
                  <input
                    type="url"
                    value={form.file_url}
                    onChange={(e) => setForm({ ...form, file_url: e.target.value })}
                    className={INPUT_CLS}
                    placeholder="https://..."
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Display File Name</label>
                  <input
                    value={form.file_name}
                    onChange={(e) => setForm({ ...form, file_name: e.target.value })}
                    className={INPUT_CLS}
                    placeholder="e.g., certificate.pdf"
                  />
                </div>
              </div>
            )}

            <div>
              <label className={LABEL_CLS}>Document Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={INPUT_CLS}
                placeholder="e.g., Birth Certificate, Employment Contract"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Owner Type *</label>
                <select
                  value={form.entity_type}
                  onChange={(e) => {
                    const nextType = e.target.value as DocumentEntityType;
                    setForm({
                      ...form,
                      entity_type: nextType,
                      owner_id: '',
                      category: CATEGORIES_BY_ENTITY[nextType][0],
                    });
                  }}
                  className={INPUT_CLS}
                >
                  <option value="student">Student</option>
                  <option value="staff">Staff / Teacher</option>
                  <option value="parent">Parent / Guardian</option>
                  <option value="school">School-Wide</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as DocumentCategory })}
                  className={INPUT_CLS}
                >
                  {CATEGORIES_BY_ENTITY[form.entity_type].map((c) => (
                    <option key={c} value={c}>
                      {formatEnumLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {form.entity_type !== 'school' && (
              <div>
                <label className={LABEL_CLS}>Select {formatEnumLabel(form.entity_type)} *</label>
                <select
                  required
                  value={form.owner_id}
                  onChange={(e) => setForm({ ...form, owner_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Choose record…</option>
                  {ownerOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                      {o.meta ? ` (${o.meta})` : ''}
                    </option>
                  ))}
                </select>
                {ownerOptions.length === 0 && (
                  <p className="text-[11px] text-amber-400 mt-1">
                    No {form.entity_type} records found yet — add a {form.entity_type} first or switch Owner Type to School-Wide.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Visibility</label>
                <select
                  value={form.visibility}
                  onChange={(e) => setForm({ ...form, visibility: e.target.value as DocumentVisibility })}
                  className={INPUT_CLS}
                >
                  {VALID_DOCUMENT_VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {formatEnumLabel(v)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Tags (comma-separated)</label>
                <input
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., onboarding, verified, 2026"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Issued On</label>
                <input
                  type="date"
                  value={form.issued_on}
                  onChange={(e) => setForm({ ...form, issued_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Expires On</label>
                <input
                  type="date"
                  value={form.expires_on}
                  onChange={(e) => setForm({ ...form, expires_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Notes / Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_confidential}
                onChange={(e) => setForm({ ...form, is_confidential: e.target.checked })}
              />
              Mark as confidential
            </label>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setAddOpen(false);
                  setModalError(null);
                }}
                className={`${BTN_SECONDARY_CLS} w-full sm:w-auto`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`${BTN_PRIMARY_CLS} w-full sm:w-auto`}
              >
                {addMode === 'upload' ? (
                  <Upload className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                {saving ? 'Uploading…' : addMode === 'upload' ? 'Upload & Save' : 'Save Record'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Metadata Modal */}
      {editTarget && (
        <Modal
          title={`Edit Document — ${editTarget.document_number}`}
          onClose={() => {
            setEditTarget(null);
            setModalError(null);
          }}
        >
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{modalError}</span>
            </div>
          )}
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Document Title *</label>
              <input
                required
                value={editForm.title}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Category</label>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value as DocumentCategory })}
                  className={INPUT_CLS}
                >
                  {CATEGORIES_BY_ENTITY[editTarget.entity_type].map((c) => (
                    <option key={c} value={c}>
                      {formatEnumLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Visibility</label>
                <select
                  value={editForm.visibility}
                  onChange={(e) => setEditForm({ ...editForm, visibility: e.target.value as DocumentVisibility })}
                  className={INPUT_CLS}
                >
                  {VALID_DOCUMENT_VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {formatEnumLabel(v)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>External Link (optional http/https)</label>
              <input
                type="url"
                value={editForm.file_url}
                onChange={(e) => setEditForm({ ...editForm, file_url: e.target.value })}
                className={INPUT_CLS}
                placeholder="https://..."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Issued On</label>
                <input
                  type="date"
                  value={editForm.issued_on}
                  onChange={(e) => setEditForm({ ...editForm, issued_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Expires On</label>
                <input
                  type="date"
                  value={editForm.expires_on}
                  onChange={(e) => setEditForm({ ...editForm, expires_on: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Tags (comma-separated)</label>
              <input
                value={editForm.tags}
                onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Description</label>
              <textarea
                rows={2}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.is_confidential}
                onChange={(e) => setEditForm({ ...editForm, is_confidential: e.target.checked })}
              />
              Mark as confidential
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <Modal
          title={`Reject Document — ${rejectTarget.document_number}`}
          subtitle="Provide a clear reason so the document can be resubmitted."
          onClose={() => {
            setRejectTarget(null);
            setModalError(null);
          }}
        >
          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{modalError}</span>
            </div>
          )}
          <form onSubmit={(e) => void handleConfirmReject(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Rejection Reason *</label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className={INPUT_CLS}
                placeholder="e.g., Document scan is illegible or expired."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRejectTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !rejectReason.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
