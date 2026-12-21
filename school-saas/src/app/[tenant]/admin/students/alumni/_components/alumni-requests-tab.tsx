'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { ClipboardList, ExternalLink, Plus } from 'lucide-react';
import {
  createAlumniRequest,
  updateAlumniRequestStatus,
  type AlumniProfileRecord,
  type AlumniRequestRecord,
} from '@/lib/actions/alumni';
import {
  formatEnumLabel,
  sanitizeSafeHttpUrl,
  type AlumniRequestStatus,
  type AlumniRequestType,
} from '@/lib/alumni/validation';
import {
  AlumniModal,
  AlumniStatusBadge,
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  INPUT_CLS,
  LABEL_CLS,
} from './alumni-shared';

interface Props {
  tenantSlug: string;
  profiles: AlumniProfileRecord[];
  requests: AlumniRequestRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

export function AlumniRequestsTab({
  tenantSlug,
  profiles,
  requests,
  onRefresh,
  onFeedback,
}: Props) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<{
    req: AlumniRequestRecord;
    nextStatus: AlumniRequestStatus;
  } | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    alumni_id: '',
    request_type: 'transcript' as AlumniRequestType,
    subject: '',
    details: '',
    recipient_name: '',
    recipient_email: '',
    delivery_method: 'email' as 'email' | 'pickup' | 'postal' | 'digital_portal',
    priority: 'normal' as 'low' | 'normal' | 'high' | 'urgent',
    due_date: '',
  });

  const activeProfiles = useMemo(() => profiles.filter((p) => p.is_active), [profiles]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createAlumniRequest(tenantSlug, {
      ...form,
      details: form.details || null,
      recipient_name: form.recipient_name || null,
      recipient_email: form.recipient_email || null,
      due_date: form.due_date || null,
    });
    setSaving(false);
    if (res.success) {
      setCreateOpen(false);
      setForm({
        alumni_id: '',
        request_type: 'transcript',
        subject: '',
        details: '',
        recipient_name: '',
        recipient_email: '',
        delivery_method: 'email',
        priority: 'normal',
        due_date: '',
      });
      onFeedback('success', 'Alumni request logged.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not create request.');
    }
  };

  const openTransition = (req: AlumniRequestRecord, nextStatus: AlumniRequestStatus) => {
    setResolutionNotes(req.resolution_notes ?? '');
    setDocumentUrl(req.document_url ?? '');
    setActionTarget({ req, nextStatus });
  };

  const handleConfirmTransition = async (e: FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    setSaving(true);
    const res = await updateAlumniRequestStatus(tenantSlug, actionTarget.req.id, {
      status: actionTarget.nextStatus,
      resolution_notes: resolutionNotes || null,
      document_url: documentUrl || null,
    });
    setSaving(false);
    if (res.success) {
      setActionTarget(null);
      onFeedback(
        'success',
        `Request updated to ${formatEnumLabel(actionTarget.nextStatus)}.`,
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update request status.');
    }
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2.5">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Alumni Requests Queue
          </h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="ready">Ready</option>
            <option value="fulfilled">Fulfilled</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          disabled={activeProfiles.length === 0}
          className={BTN_PRIMARY_CLS}
        >
          <Plus className="w-3.5 h-3.5" /> New Request
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <ClipboardList className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No alumni requests found
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Track transcript requests, recommendation letters, certificate reissues, and verifications here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px]">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Request', 'Alumnus', 'Priority', 'Delivery', 'Status', 'Actions'].map((h) => (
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
              {filtered.map((req) => {
                const safeDocUrl = sanitizeSafeHttpUrl(req.document_url);
                const isOpen = !['fulfilled', 'rejected', 'cancelled'].includes(req.status);
                return (
                  <tr
                    key={req.id}
                    className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                  >
                    <td className="px-3 py-3 max-w-[260px]">
                      <div className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {req.subject}
                      </div>
                      <div className="text-[11px] text-[hsl(var(--text-tertiary))] capitalize">
                        {formatEnumLabel(req.request_type)}
                        {req.due_date ? ` · Due ${req.due_date}` : ''}
                      </div>
                      {safeDocUrl && (
                        <a
                          href={safeDocUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 mt-0.5 text-[11px] text-[hsl(var(--accent))] hover:underline"
                        >
                          Document <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                        {req.alumni_name || 'Alumnus'}
                      </div>
                      {req.recipient_email && (
                        <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          To: {req.recipient_email}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <AlumniStatusBadge value={req.priority} />
                    </td>
                    <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] capitalize">
                      {formatEnumLabel(req.delivery_method)}
                    </td>
                    <td className="px-3 py-3">
                      <AlumniStatusBadge value={req.status} />
                    </td>
                    <td className="px-3 py-3">
                      {isOpen ? (
                        <div className="flex flex-wrap gap-1.5">
                          {req.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => openTransition(req, 'in_progress')}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                            >
                              Start
                            </button>
                          )}
                          {(req.status === 'pending' || req.status === 'in_progress') && (
                            <button
                              type="button"
                              onClick={() => openTransition(req, 'ready')}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25"
                            >
                              Ready
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openTransition(req, 'fulfilled')}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          >
                            Fulfill
                          </button>
                          <button
                            type="button"
                            onClick={() => openTransition(req, 'rejected')}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Closed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {createOpen && (
        <AlumniModal
          title="New Alumni Request"
          subtitle="Log an official transcript, recommendation letter, or verification request."
          onClose={() => setCreateOpen(false)}
        >
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Alumnus *</label>
              <select
                required
                value={form.alumni_id}
                onChange={(e) => setForm({ ...form, alumni_id: e.target.value })}
                className={INPUT_CLS}
              >
                <option value="">Select alumnus…</option>
                {activeProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} {p.graduation_year ? `(${p.graduation_year})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Request Type</label>
                <select
                  value={form.request_type}
                  onChange={(e) => setForm({ ...form, request_type: e.target.value as AlumniRequestType })}
                  className={INPUT_CLS}
                >
                  <option value="transcript">Official Transcript</option>
                  <option value="recommendation_letter">Recommendation Letter</option>
                  <option value="certificate_reissue">Certificate Reissue</option>
                  <option value="enrollment_verification">Enrollment Verification</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as 'low' | 'normal' | 'high' | 'urgent' })}
                  className={INPUT_CLS}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Subject *</label>
              <input
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className={INPUT_CLS}
                placeholder="e.g., Official Transcript for University Application"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Delivery Method</label>
                <select
                  value={form.delivery_method}
                  onChange={(e) => setForm({ ...form, delivery_method: e.target.value as 'email' | 'pickup' | 'postal' | 'digital_portal' })}
                  className={INPUT_CLS}
                >
                  <option value="email">Email</option>
                  <option value="pickup">In-Person Pickup</option>
                  <option value="postal">Postal Mail</option>
                  <option value="digital_portal">Digital Portal</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Due Date</label>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Recipient Name</label>
                <input
                  value={form.recipient_name}
                  onChange={(e) => setForm({ ...form, recipient_name: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Recipient Email</label>
                <input
                  type="email"
                  value={form.recipient_email}
                  onChange={(e) => setForm({ ...form, recipient_email: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Details</label>
              <textarea
                rows={2}
                value={form.details}
                onChange={(e) => setForm({ ...form, details: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setCreateOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Creating…' : 'Create Request'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}

      {actionTarget && (
        <AlumniModal
          title={`Mark Request as ${formatEnumLabel(actionTarget.nextStatus)}`}
          subtitle={actionTarget.req.subject}
          onClose={() => setActionTarget(null)}
        >
          <form onSubmit={(e) => void handleConfirmTransition(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Resolution Notes</label>
              <textarea
                rows={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                className={INPUT_CLS}
                placeholder="Add processing notes, tracking details, or rejection reason…"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Document URL (optional)</label>
              <input
                type="url"
                value={documentUrl}
                onChange={(e) => setDocumentUrl(e.target.value)}
                className={INPUT_CLS}
                placeholder="https://..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setActionTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Updating…' : 'Confirm Update'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}
    </div>
  );
}
