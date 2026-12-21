'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  Users,
  Video,
} from 'lucide-react';
import {
  createAlumniEvent,
  getEventRsvps,
  updateAlumniEventStatus,
  upsertAlumniEventRsvp,
  type AlumniEventRecord,
  type AlumniEventRsvpRecord,
  type AlumniProfileRecord,
} from '@/lib/actions/alumni';
import {
  formatCurrencyAmount,
  formatEnumLabel,
  sanitizeSafeHttpUrl,
  type AlumniEventStatus,
  type AlumniEventType,
  type AlumniRsvpStatus,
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
  events: AlumniEventRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

const DEFAULT_EVENT_FORM = {
  title: '',
  description: '',
  event_type: 'reunion' as AlumniEventType,
  starts_at: '',
  ends_at: '',
  location: '',
  is_virtual: false,
  virtual_url: '',
  capacity: '',
  ticket_price: '0',
  currency: 'USD',
  status: 'draft' as AlumniEventStatus,
};

function formatDateTimeRange(startsAt: string, endsAt?: string | null): string {
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return startsAt;
  const startStr = start.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  if (!endsAt) return startStr;
  const end = new Date(endsAt);
  if (Number.isNaN(end.getTime())) return startStr;
  const sameDay = start.toDateString() === end.toDateString();
  const endStr = sameDay
    ? end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : end.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
  return `${startStr} – ${endStr}`;
}

export function AlumniEventsTab({
  tenantSlug,
  profiles,
  events,
  onRefresh,
  onFeedback,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<'all' | AlumniEventStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_EVENT_FORM);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AlumniEventRecord | null>(null);

  // RSVP modal state
  const [rsvpEvent, setRsvpEvent] = useState<AlumniEventRecord | null>(null);
  const [rsvps, setRsvps] = useState<AlumniEventRsvpRecord[]>([]);
  const [loadingRsvps, setLoadingRsvps] = useState(false);
  const [savingRsvpId, setSavingRsvpId] = useState<string | null>(null);
  const [addRsvpForm, setAddRsvpForm] = useState({
    alumni_id: '',
    rsvp_status: 'attending' as AlumniRsvpStatus,
    guest_count: '0',
    amount_paid: '0',
    notes: '',
  });

  const activeProfiles = useMemo(() => profiles.filter((p) => p.is_active), [profiles]);

  const filteredEvents = useMemo(() => {
    if (statusFilter === 'all') return events;
    return events.filter((ev) => ev.status === statusFilter);
  }, [events, statusFilter]);

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const parsedCapacity = form.capacity.trim() ? Number(form.capacity) : null;
    const parsedPrice = form.ticket_price.trim() ? Number(form.ticket_price) : 0;
    const res = await createAlumniEvent(tenantSlug, {
      title: form.title,
      description: form.description || null,
      event_type: form.event_type,
      location: form.location || null,
      is_virtual: form.is_virtual,
      virtual_url: form.virtual_url || null,
      starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : '',
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
      capacity: parsedCapacity,
      ticket_price: parsedPrice,
      currency: form.currency || 'USD',
      status: form.status === 'published' ? 'published' : 'draft',
    });
    setSaving(false);
    if (res.success) {
      setCreateOpen(false);
      setForm(DEFAULT_EVENT_FORM);
      onFeedback('success', 'Alumni event created.');
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not create alumni event.');
    }
  };

  const handleStatusChange = async (event: AlumniEventRecord, nextStatus: AlumniEventStatus) => {
    setTransitioningId(event.id);
    const res = await updateAlumniEventStatus(tenantSlug, event.id, nextStatus);
    setTransitioningId(null);
    if (res.success) {
      setCancelTarget(null);
      onFeedback('success', `Event marked as ${formatEnumLabel(nextStatus)}.`);
      await onRefresh();
    } else {
      onFeedback('error', res.error || 'Could not update event status.');
    }
  };

  const loadRsvps = async (event: AlumniEventRecord) => {
    setLoadingRsvps(true);
    const res = await getEventRsvps(tenantSlug, event.id);
    setLoadingRsvps(false);
    if (res.success) {
      setRsvps(res.data);
    } else {
      setRsvps([]);
      onFeedback('error', res.error || 'Could not load event RSVPs.');
    }
  };

  const openRsvpModal = (event: AlumniEventRecord) => {
    setRsvpEvent(event);
    setAddRsvpForm({
      alumni_id: '',
      rsvp_status: 'attending',
      guest_count: '0',
      amount_paid: String(event.ticket_price || 0),
      notes: '',
    });
    void loadRsvps(event);
  };

  const handleAddRsvp = async (e: FormEvent) => {
    e.preventDefault();
    if (!rsvpEvent || !addRsvpForm.alumni_id) return;
    setSaving(true);
    const res = await upsertAlumniEventRsvp(tenantSlug, {
      event_id: rsvpEvent.id,
      alumni_id: addRsvpForm.alumni_id,
      rsvp_status: addRsvpForm.rsvp_status,
      guest_count: Number(addRsvpForm.guest_count || 0),
      amount_paid: Number(addRsvpForm.amount_paid || 0),
      notes: addRsvpForm.notes || null,
    });
    setSaving(false);
    if (res.success) {
      setAddRsvpForm((prev) => ({
        ...prev,
        alumni_id: '',
        guest_count: '0',
        notes: '',
      }));
      onFeedback('success', 'RSVP saved.');
      await Promise.all([loadRsvps(rsvpEvent), onRefresh()]);
    } else {
      onFeedback('error', res.error || 'Could not save RSVP.');
    }
  };

  const handleUpdateExistingRsvp = async (
    rsvp: AlumniEventRsvpRecord,
    nextStatus: AlumniRsvpStatus,
  ) => {
    if (!rsvpEvent) return;
    setSavingRsvpId(rsvp.id);
    const res = await upsertAlumniEventRsvp(tenantSlug, {
      event_id: rsvpEvent.id,
      alumni_id: rsvp.alumni_id,
      rsvp_status: nextStatus,
      guest_count: rsvp.guest_count,
      amount_paid: rsvp.amount_paid,
      notes: rsvp.notes,
    });
    setSavingRsvpId(null);
    if (res.success) {
      onFeedback('success', `RSVP updated to ${formatEnumLabel(nextStatus)}.`);
      await Promise.all([loadRsvps(rsvpEvent), onRefresh()]);
    } else {
      onFeedback('error', res.error || 'Could not update RSVP.');
    }
  };

  const availableToInvite = useMemo(() => {
    const existingIds = new Set(rsvps.map((r) => r.alumni_id));
    return activeProfiles.filter((p) => !existingIds.has(p.id));
  }, [activeProfiles, rsvps]);

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Events &amp; Reunions
          </h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AlumniEventStatus)}
            className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className={BTN_PRIMARY_CLS}
        >
          <Plus className="w-3.5 h-3.5" /> Create Event
        </button>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <Calendar className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No alumni events found
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Schedule reunions, networking mixers, webinars, or fundraisers and track RSVPs and check-ins.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredEvents.map((ev) => {
            const safeVirtualUrl = sanitizeSafeHttpUrl(ev.virtual_url);
            const busy = transitioningId === ev.id;
            const rsvpCount = ev.rsvp_count ?? 0;
            const attendingCount = ev.attending_count ?? 0;
            const checkedInCount = ev.checked_in_count ?? 0;

            return (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                        {ev.title}
                      </h4>
                      <p className="text-[11px] font-medium text-[hsl(var(--accent))] capitalize mt-0.5">
                        {formatEnumLabel(ev.event_type)}
                      </p>
                    </div>
                    <AlumniStatusBadge value={ev.status} />
                  </div>

                  {ev.description && (
                    <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">
                      {ev.description}
                    </p>
                  )}

                  <div className="space-y-1 text-xs text-[hsl(var(--text-secondary))]">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                      <span>{formatDateTimeRange(ev.starts_at, ev.ends_at)}</span>
                    </div>
                    {(ev.location || ev.is_virtual) && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {ev.is_virtual ? (
                          <Video className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        ) : (
                          <MapPin className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                        )}
                        <span>{ev.location || (ev.is_virtual ? 'Online Event' : '')}</span>
                        {safeVirtualUrl && (
                          <a
                            href={safeVirtualUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
                          >
                            Join Link <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[hsl(var(--border)/0.6)] text-center">
                    <div className="p-2 rounded-lg bg-[hsl(var(--bg-secondary)/0.7)]">
                      <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        RSVPs
                      </div>
                      <div className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {rsvpCount}
                        {ev.capacity ? (
                          <span className="text-[10px] font-normal text-[hsl(var(--text-tertiary))]">
                            /{ev.capacity}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[hsl(var(--bg-secondary)/0.7)]">
                      <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Attending
                      </div>
                      <div className="text-sm font-bold text-emerald-400">{attendingCount}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[hsl(var(--bg-secondary)/0.7)]">
                      <div className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Checked In
                      </div>
                      <div className="text-sm font-bold text-indigo-300">{checkedInCount}</div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  <span className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                    {ev.ticket_price > 0
                      ? formatCurrencyAmount(ev.ticket_price, ev.currency)
                      : 'Free Entry'}
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openRsvpModal(ev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                    >
                      <Users className="w-3 h-3" /> Manage RSVPs
                    </button>
                    {ev.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange(ev, 'published')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        Publish
                      </button>
                    )}
                    {ev.status === 'published' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange(ev, 'completed')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
                      >
                        Complete
                      </button>
                    )}
                    {(ev.status === 'draft' || ev.status === 'published') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setCancelTarget(ev)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Event Modal */}
      {createOpen && (
        <AlumniModal
          title="Create Alumni Event"
          subtitle="Publish immediately or save as a draft while finalizing venue details."
          onClose={() => setCreateOpen(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-4">
            <div>
              <label className={LABEL_CLS}>Event Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={INPUT_CLS}
                placeholder="e.g., Annual Homecoming Reunion"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Event Type</label>
                <select
                  value={form.event_type}
                  onChange={(e) => setForm({ ...form, event_type: e.target.value as AlumniEventType })}
                  className={INPUT_CLS}
                >
                  <option value="reunion">Reunion</option>
                  <option value="networking">Networking</option>
                  <option value="prize_giving">Prize Giving</option>
                  <option value="fundraiser">Fundraiser</option>
                  <option value="webinar">Webinar</option>
                  <option value="workshop">Workshop</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Initial Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as AlumniEventStatus })}
                  className={INPUT_CLS}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Starts At *</label>
                <input
                  required
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Ends At</label>
                <input
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_virtual}
                  onChange={(e) => setForm({ ...form, is_virtual: e.target.checked })}
                  className="rounded border-[hsl(var(--border))]"
                />
                Virtual / Hybrid Event
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Location / Venue</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Main Assembly Hall"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Virtual Meeting URL</label>
                <input
                  type="url"
                  value={form.virtual_url}
                  onChange={(e) => setForm({ ...form, virtual_url: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="https://..."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Capacity</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Unlimited"
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Ticket Price</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.ticket_price}
                  onChange={(e) => setForm({ ...form, ticket_price: e.target.value })}
                  className={INPUT_CLS}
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
            </div>

            <div>
              <label className={LABEL_CLS}>Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className={INPUT_CLS}
                placeholder="Share agenda, dress code, or special guests…"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={BTN_SECONDARY_CLS}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Creating…' : 'Create Event'}
              </button>
            </div>
          </form>
        </AlumniModal>
      )}

      {/* Cancel Event Confirmation Modal */}
      {cancelTarget && (
        <AlumniModal
          title="Cancel Event"
          subtitle={cancelTarget.title}
          onClose={() => setCancelTarget(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Cancelling this event stops further status transitions while keeping RSVP history intact for records.
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className={BTN_SECONDARY_CLS}
              >
                Keep Event
              </button>
              <button
                type="button"
                disabled={transitioningId === cancelTarget.id}
                onClick={() => void handleStatusChange(cancelTarget, 'cancelled')}
                className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 transition-colors disabled:opacity-50"
              >
                {transitioningId === cancelTarget.id ? 'Cancelling…' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </AlumniModal>
      )}

      {/* Manage RSVPs Modal */}
      {rsvpEvent && (
        <AlumniModal
          title={`Manage RSVPs — ${rsvpEvent.title}`}
          subtitle={formatDateTimeRange(rsvpEvent.starts_at, rsvpEvent.ends_at)}
          onClose={() => {
            setRsvpEvent(null);
            setRsvps([]);
          }}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-5">
            {/* Quick-add RSVP form */}
            <form
              onSubmit={(e) => void handleAddRsvp(e)}
              className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] space-y-3"
            >
              <div className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                Invite or Record Alumnus RSVP
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <select
                  required
                  value={addRsvpForm.alumni_id}
                  onChange={(e) => setAddRsvpForm({ ...addRsvpForm, alumni_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select alumnus…</option>
                  {availableToInvite.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} {p.graduation_year ? `(${p.graduation_year})` : ''}
                    </option>
                  ))}
                </select>
                <select
                  value={addRsvpForm.rsvp_status}
                  onChange={(e) =>
                    setAddRsvpForm({
                      ...addRsvpForm,
                      rsvp_status: e.target.value as AlumniRsvpStatus,
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="invited">Invited</option>
                  <option value="attending">Attending</option>
                  <option value="checked_in">Checked In</option>
                  <option value="declined">Declined</option>
                  <option value="no_show">No Show</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={addRsvpForm.guest_count}
                  onChange={(e) => setAddRsvpForm({ ...addRsvpForm, guest_count: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Guests"
                  title="Additional guest count"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={addRsvpForm.amount_paid}
                  onChange={(e) => setAddRsvpForm({ ...addRsvpForm, amount_paid: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Amount paid"
                  title={`Amount paid (${rsvpEvent.currency})`}
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <input
                  value={addRsvpForm.notes}
                  onChange={(e) => setAddRsvpForm({ ...addRsvpForm, notes: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Optional dietary or seating notes…"
                />
                <button
                  type="submit"
                  disabled={saving || !addRsvpForm.alumni_id}
                  className={BTN_PRIMARY_CLS}
                >
                  <Plus className="w-3.5 h-3.5" /> Save RSVP
                </button>
              </div>
            </form>

            {/* Attendee list */}
            {loadingRsvps ? (
              <div className="py-8 text-center text-xs text-[hsl(var(--text-secondary))]">
                Loading attendees…
              </div>
            ) : rsvps.length === 0 ? (
              <div className="py-8 text-center text-xs text-[hsl(var(--text-secondary))]">
                No RSVPs recorded for this event yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px]">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {['Alumnus', 'Guests', 'Paid', 'Status', 'Check-In'].map((h) => (
                        <th
                          key={h}
                          className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-2.5 py-2"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rsvps.map((r) => {
                      const busy = savingRsvpId === r.id;
                      return (
                        <tr
                          key={r.id}
                          className="border-b border-[hsl(var(--border)/0.5)] last:border-0"
                        >
                          <td className="px-2.5 py-2.5">
                            <div className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                              {r.alumni_name || 'Alumnus'}
                              {r.graduation_year ? ` (${r.graduation_year})` : ''}
                            </div>
                            {r.alumni_email && (
                              <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                {r.alumni_email}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 text-xs text-[hsl(var(--text-secondary))]">
                            {r.guest_count}
                          </td>
                          <td className="px-2.5 py-2.5 text-xs text-[hsl(var(--text-primary))]">
                            {formatCurrencyAmount(r.amount_paid, rsvpEvent.currency)}
                          </td>
                          <td className="px-2.5 py-2.5">
                            <select
                              disabled={busy}
                              value={r.rsvp_status}
                              onChange={(e) =>
                                void handleUpdateExistingRsvp(
                                  r,
                                  e.target.value as AlumniRsvpStatus,
                                )
                              }
                              className="px-2 py-1 rounded-md text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] disabled:opacity-50"
                            >
                              <option value="invited">Invited</option>
                              <option value="attending">Attending</option>
                              <option value="declined">Declined</option>
                              <option value="checked_in">Checked In</option>
                              <option value="no_show">No Show</option>
                            </select>
                          </td>
                          <td className="px-2.5 py-2.5">
                            {r.rsvp_status === 'checked_in' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Checked In
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateExistingRsvp(r, 'checked_in')}
                                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
                              >
                                Check In
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </AlumniModal>
      )}
    </div>
  );
}
