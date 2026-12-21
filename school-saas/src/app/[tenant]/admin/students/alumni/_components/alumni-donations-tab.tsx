'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  Download,
  HeartHandshake,
  Plus,
  Printer,
  Receipt,
} from 'lucide-react';
import {
  recordAlumniDonation,
  updateAlumniDonationStatus,
  type AlumniDonationRecord,
  type AlumniProfileRecord,
} from '@/lib/actions/alumni';
import {
  csvEscapeCell,
  formatCurrencyAmount,
  formatEnumLabel,
  groupDonationsByCurrency,
  type AlumniDonationStatus,
  type AlumniPaymentMethod,
} from '@/lib/alumni/validation';
import {
  AlumniModal,
  AlumniStatusBadge,
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  INPUT_CLS,
  LABEL_CLS,
  triggerCsvDownload,
} from './alumni-shared';

interface Props {
  tenantSlug: string;
  profiles: AlumniProfileRecord[];
  donations: AlumniDonationRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_DONATION_FORM = {
  alumni_id: '',
  donor_name: '',
  is_anonymous: false,
  campaign_name: '',
  purpose: '',
  amount: '',
  currency: 'USD',
  payment_method: 'bank_transfer' as AlumniPaymentMethod,
  reference_number: '',
  status: 'completed' as AlumniDonationStatus,
  donated_at: new Date().toISOString().slice(0, 10),
  notes: '',
};

export function AlumniDonationsTab({
  tenantSlug,
  profiles,
  donations,
  onRefresh,
  onFeedback,
}: Props) {
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AlumniDonationStatus>('all');
  const [recordOpen, setRecordOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_DONATION_FORM);
  const [receiptTarget, setReceiptTarget] = useState<AlumniDonationRecord | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<{
    donation: AlumniDonationRecord;
    nextStatus: AlumniDonationStatus;
  } | null>(null);
  const [transitionNotes, setTransitionNotes] = useState('');

  const activeProfiles = useMemo(() => profiles.filter((p) => p.is_active), [profiles]);

  const campaigns = useMemo(() => {
    const names = new Set<string>();
    for (const d of donations) {
      if (d.campaign_name?.trim()) names.add(d.campaign_name.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [donations]);

  const filtered = useMemo(() => {
    return donations.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (campaignFilter !== 'all' && (d.campaign_name?.trim() || '') !== campaignFilter) {
        return false;
      }
      return true;
    });
  }, [donations, campaignFilter, statusFilter]);

  const filteredTotals = useMemo(() => groupDonationsByCurrency(filtered), [filtered]);

  const handleSelectAlumnus = (alumniId: string) => {
    const match = activeProfiles.find((p) => p.id === alumniId);
    setForm((prev) => ({
      ...prev,
      alumni_id: alumniId,
      donor_name: match ? match.full_name : prev.donor_name,
    }));
  };

  const handleRecordDonation = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await recordAlumniDonation(tenantSlug, {
      alumni_id: form.alumni_id || null,
      donor_name: form.is_anonymous ? 'Anonymous Donor' : form.donor_name,
      is_anonymous: form.is_anonymous,
      campaign_name: form.campaign_name || null,
      purpose: form.purpose || null,
      amount: Number(form.amount),
      currency: form.currency || 'USD',
      payment_method: form.payment_method,
      reference_number: form.reference_number || null,
      status: form.status,
      donated_at: form.donated_at ? new Date(form.donated_at).toISOString() : undefined,
      notes: form.notes || null,
    });
    setSaving(false);
    if (res.success) {
      setRecordOpen(false);
      setForm({
        ...DEFAULT_DONATION_FORM,
        donated_at: new Date().toISOString().slice(0, 10),
      });
      onFeedback(
        'success',
        res.data?.receipt_number
          ? `Donation recorded (Receipt ${res.data.receipt_number}).`
          : 'Donation recorded.',
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not record donation.');
    }
  };

  const handleConfirmTransition = async (e: FormEvent) => {
    e.preventDefault();
    if (!transitionTarget) return;
    setSaving(true);
    const res = await updateAlumniDonationStatus(
      tenantSlug,
      transitionTarget.donation.id,
      transitionTarget.nextStatus,
      transitionNotes || undefined,
    );
    setSaving(false);
    if (res.success) {
      setTransitionTarget(null);
      setTransitionNotes('');
      onFeedback(
        'success',
        `Donation marked as ${formatEnumLabel(transitionTarget.nextStatus)}.`,
      );
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update donation status.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Receipt Number',
      'Donor',
      'Anonymous',
      'Campaign',
      'Purpose',
      'Amount',
      'Currency',
      'Payment Method',
      'Reference Number',
      'Status',
      'Donated At',
    ];
    const rows = filtered.map((d) => [
      csvEscapeCell(d.receipt_number),
      csvEscapeCell(d.is_anonymous ? 'Anonymous Donor' : d.donor_name),
      csvEscapeCell(d.is_anonymous ? 'Yes' : 'No'),
      csvEscapeCell(d.campaign_name || ''),
      csvEscapeCell(d.purpose || ''),
      csvEscapeCell(d.amount.toFixed(2)),
      csvEscapeCell(d.currency),
      csvEscapeCell(formatEnumLabel(d.payment_method)),
      csvEscapeCell(d.reference_number || ''),
      csvEscapeCell(formatEnumLabel(d.status)),
      csvEscapeCell(d.donated_at),
    ]);
    const csv = [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    triggerCsvDownload(`alumni-donations-${tenantSlug}.csv`, csv);
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Donations &amp; Receipts
          </h3>
          <select
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Campaigns</option>
            {campaigns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AlumniDonationStatus)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="pledged">Pledged</option>
            <option value="refunded">Refunded</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className={BTN_SECONDARY_CLS}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setRecordOpen(true)}
            className={BTN_PRIMARY_CLS}
          >
            <Plus className="w-3.5 h-3.5" /> Record Donation
          </button>
        </div>
      </div>

      {filteredTotals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border)/0.6)] text-xs">
          <span className="text-[hsl(var(--text-tertiary))] font-medium">
            Completed Total ({filtered.filter((d) => d.status === 'completed').length}):
          </span>
          {filteredTotals.map((t) => (
            <span
              key={t.currency}
              className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-bold"
            >
              {formatCurrencyAmount(t.total, t.currency)}
            </span>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <HeartHandshake className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No donations recorded
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Log pledges or completed gifts with campaign attribution and printable receipt numbers.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px]">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Receipt #', 'Donor', 'Campaign / Purpose', 'Amount', 'Method', 'Date', 'Status', 'Actions'].map((h) => (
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
              {filtered.map((d) => {
                const displayDonor = d.is_anonymous ? 'Anonymous Donor' : d.donor_name;
                const donatedDate = new Date(d.donated_at);
                const dateLabel = Number.isNaN(donatedDate.getTime())
                  ? d.donated_at
                  : donatedDate.toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    });

                return (
                  <tr
                    key={d.id}
                    className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.25)]"
                  >
                    <td className="px-3 py-3 text-xs font-mono font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap">
                      {d.receipt_number}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                        {displayDonor}
                      </div>
                      {!d.is_anonymous && d.alumni_name && d.alumni_name !== d.donor_name && (
                        <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          Linked: {d.alumni_name}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 max-w-[200px]">
                      <div className="text-xs text-[hsl(var(--text-primary))] truncate">
                        {d.campaign_name || 'General Fund'}
                      </div>
                      {d.purpose && (
                        <div className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                          {d.purpose}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs font-bold text-emerald-400 whitespace-nowrap">
                      {formatCurrencyAmount(d.amount, d.currency)}
                    </td>
                    <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] capitalize whitespace-nowrap">
                      {formatEnumLabel(d.payment_method)}
                    </td>
                    <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      {dateLabel}
                    </td>
                    <td className="px-3 py-3">
                      <AlumniStatusBadge value={d.status} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptTarget(d)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-secondary))]"
                        >
                          <Receipt className="w-3 h-3" /> Receipt
                        </button>
                        {d.status === 'pledged' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setTransitionNotes(d.notes ?? '');
                                setTransitionTarget({ donation: d, nextStatus: 'completed' });
                              }}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                            >
                              Mark Completed
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTransitionNotes(d.notes ?? '');
                                setTransitionTarget({ donation: d, nextStatus: 'cancelled' });
                              }}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {d.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransitionNotes(d.notes ?? '');
                              setTransitionTarget({ donation: d, nextStatus: 'refunded' });
                            }}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          >
                            Refund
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

      {/* Record Donation Modal */}
      {recordOpen && (
        <AlumniModal
          title="Record Alumni Donation"
          subtitle="A unique receipt number is generated automatically when saved."
          onClose={() => setRecordOpen(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={(e) => void handleRecordDonation(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Linked Alumnus (optional)</label>
              <select
                value={form.alumni_id}
                onChange={(e) => handleSelectAlumnus(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">External / Unlinked Donor</option>
                {activeProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} {p.graduation_year ? `(${p.graduation_year})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_anonymous}
                  onChange={(e) => setForm({ ...form, is_anonymous: e.target.checked })}
                  className="rounded border-[hsl(var(--border))]"
                />
                Anonymous Gift (hide donor name on listings &amp; receipts)
              </label>

              {!form.is_anonymous && (
                <div>
                  <label className={LABEL_CLS}>Donor Name *</label>
                  <input
                    required
                    value={form.donor_name}
                    onChange={(e) => setForm({ ...form, donor_name: e.target.value })}
                    className={INPUT_CLS}
                    placeholder="Full name or organization"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Campaign Name</label>
                <input
                  value={form.campaign_name}
                  onChange={(e) => setForm({ ...form, campaign_name: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="e.g., Science Lab Fund 2026"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Purpose</label>
                <input
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Scholarships, Library, etc."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Amount *</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Currency</label>
                <input
                  maxLength={6}
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  className={INPUT_CLS}
                  placeholder="USD"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as AlumniDonationStatus })}
                  className={INPUT_CLS}
                >
                  <option value="completed">Completed</option>
                  <option value="pledged">Pledged</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Payment Method</label>
                <select
                  value={form.payment_method}
                  onChange={(e) =>
                    setForm({ ...form, payment_method: e.target.value as AlumniPaymentMethod })
                  }
                  className={INPUT_CLS}
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Reference #</label>
                <input
                  value={form.reference_number}
                  onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Bank / txn ref"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Donation Date</label>
                <input
                  type="date"
                  value={form.donated_at}
                  onChange={(e) => setForm({ ...form, donated_at: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className={BTN_SECONDARY_CLS}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Recording…' : 'Record Donation'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}

      {/* Status Transition Modal */}
      {transitionTarget && (
        <AlumniModal
          title={`Mark Donation as ${formatEnumLabel(transitionTarget.nextStatus)}`}
          subtitle={`${transitionTarget.donation.receipt_number} · ${formatCurrencyAmount(
            transitionTarget.donation.amount,
            transitionTarget.donation.currency,
          )}`}
          onClose={() => setTransitionTarget(null)}
          maxWidth="max-w-md"
        >
          <form onSubmit={(e) => void handleConfirmTransition(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Audit Notes</label>
              <textarea
                rows={3}
                value={transitionNotes}
                onChange={(e) => setTransitionNotes(e.target.value)}
                className={INPUT_CLS}
                placeholder="Record reason or settlement reference…"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setTransitionTarget(null)}
                className={BTN_SECONDARY_CLS}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Updating…' : 'Confirm Update'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}

      {/* Printable Receipt Preview Modal (Pure React JSX, no raw HTML injection) */}
      {receiptTarget && (
        <AlumniModal
          title="Donation Receipt"
          subtitle={`Receipt ${receiptTarget.receipt_number}`}
          onClose={() => setReceiptTarget(null)}
          maxWidth="max-w-lg"
        >
          <div className="space-y-5">
            <div className="p-5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-4 print:border-slate-300 print:bg-white print:text-slate-900">
              <div className="flex items-start justify-between gap-4 border-b border-[hsl(var(--border))] pb-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Official Acknowledgement
                  </div>
                  <div className="text-lg font-bold text-[hsl(var(--text-primary))] mt-0.5 capitalize">
                    {tenantSlug.replace(/-/g, ' ')}
                  </div>
                </div>
                <AlumniStatusBadge value={receiptTarget.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Receipt Number
                  </div>
                  <div className="font-mono font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                    {receiptTarget.receipt_number}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Date
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                    {new Date(receiptTarget.donated_at).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Donor
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                    {receiptTarget.is_anonymous ? 'Anonymous Donor' : receiptTarget.donor_name}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Payment Method
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))] mt-0.5 capitalize">
                    {formatEnumLabel(receiptTarget.payment_method)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Campaign
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                    {receiptTarget.campaign_name || 'General Fund'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Reference
                  </div>
                  <div className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                    {receiptTarget.reference_number || '—'}
                  </div>
                </div>
              </div>

              {receiptTarget.purpose && (
                <div className="text-xs">
                  <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Purpose
                  </div>
                  <div className="text-[hsl(var(--text-primary))] mt-0.5">
                    {receiptTarget.purpose}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[hsl(var(--border))]">
                <span className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Amount
                </span>
                <span className="text-xl font-bold text-emerald-400">
                  {formatCurrencyAmount(receiptTarget.amount, receiptTarget.currency)}
                </span>
              </div>

              {receiptTarget.notes && (
                <p className="text-[11px] text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  Notes: {receiptTarget.notes}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptTarget(null)}
                className={BTN_SECONDARY_CLS}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={BTN_PRIMARY_CLS}
              >
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
            </div>
          </div>
        </AlumniModal>
      )}
    </div>
  );
}
