'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ShieldCheck, Plus, X, Loader2 } from 'lucide-react';
import {
  createAutomationRule,
  getAutomationRulesWorkspace,
  toggleAutomationRule,
  type AutomationRuleItem,
  type CommAudience,
  type CommChannel,
} from '@/lib/actions/communication';

export default function AutomationRulesPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [eventType, setEventType] = useState('attendance_absent');
  const [conditionExpression, setConditionExpression] = useState('AttendanceStatus = Absent');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_parents');
  const [channels, setChannels] = useState<CommChannel[]>(['sms', 'in_app']);
  const [templateId, setTemplateId] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getAutomationRulesWorkspace(tenant);
    if (res.success) {
      setRules(res.rules);
      setTemplates(res.templates);
    } else {
      setErrorMsg(res.error ?? 'Failed to load automation rules.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const toggleChannel = (ch: CommChannel) => {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch],
    );
  };

  const handleToggleRule = async (rule: AutomationRuleItem) => {
    setBusyId(rule.id);
    setErrorMsg(null);
    const next = !rule.active;
    const res = await toggleAutomationRule(tenant, rule.id, next);
    setBusyId(null);
    if (res.success) {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, active: next } : r)));
    } else {
      setErrorMsg(res.error ?? 'Failed to toggle rule.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    const res = await createAutomationRule(tenant, {
      name,
      eventType,
      conditionExpression,
      audienceType,
      channels,
      templateId: templateId || undefined,
    });
    setSaving(false);
    if (res.success) {
      setModalOpen(false);
      setName('');
      setTemplateId('');
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to save automation rule.');
    }
  };

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Automated Notification Rules
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure event-driven trigger rules to automate attendance, invoice, and academic alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Add Rule
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="glass-card overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[hsl(var(--border)/0.5)]">
          {loading ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading automation rules...
            </div>
          ) : rules.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No automated notification rules configured yet.
            </div>
          ) : (
            rules.map((row) => (
              <div key={row.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] leading-snug">
                        {row.name}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{row.eventType}</p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold uppercase shrink-0 ${
                      row.active ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {row.active ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <p className="text-xs font-mono text-[hsl(var(--text-secondary))] break-words">
                  {row.conditionSummary}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs text-[hsl(var(--text-secondary))]">
                    <span className="font-semibold text-[hsl(var(--text-primary))]">{row.targetGroup}</span>
                    <span> · </span>
                    <span className="uppercase">{row.channels.join(', ')}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void handleToggleRule(row)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 ${
                      row.active
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}
                  >
                    {row.active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop & tablet table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Trigger Rule', 'Condition Constraints', 'Audience & Channels', 'Status', ''].map((h) => (
                  <th
                    key={h}
                    className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading automation rules...
                  </td>
                </tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No automated notification rules configured yet.
                  </td>
                </tr>
              ) : (
                rules.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <div>
                          <p>{row.name}</p>
                          <p className="text-[11px] font-normal text-[hsl(var(--text-tertiary))]">
                            {row.eventType}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs font-mono text-[hsl(var(--text-secondary))]">
                      {row.conditionSummary}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                      <span className="font-semibold text-[hsl(var(--text-primary))]">{row.targetGroup}</span>
                      <span className="block text-[11px] uppercase text-[hsl(var(--text-tertiary))]">
                        {row.channels.join(', ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          row.active ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {row.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => void handleToggleRule(row)}
                        className={`min-h-[36px] px-3 py-1.5 rounded text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 ${
                          row.active
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        }`}
                      >
                        {row.active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
          <div className="glass-card w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Create Automation Rule</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Rule Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Daily Student Absence SMS"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Trigger Event
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="attendance_absent">Student Marked Absent</option>
                    <option value="invoice_overdue">Invoice Overdue</option>
                    <option value="exam_published">Exam Results Published</option>
                    <option value="leave_approved">Staff Leave Decision</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Notify Audience
                  </label>
                  <select
                    value={audienceType}
                    onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="all_parents">Parents &amp; Guardians</option>
                    <option value="all_students">Students</option>
                    <option value="all_teachers">Teaching Faculty</option>
                    <option value="all_staff">Staff &amp; Admins</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Condition Expression
                </label>
                <input
                  type="text"
                  required
                  value={conditionExpression}
                  onChange={(e) => setConditionExpression(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              {templates.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Linked Template (Optional)
                  </label>
                  <select
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">-- Use default event message --</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Channels to Execute
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['in_app', 'email', 'sms', 'push'] as CommChannel[]).map((ch) => {
                    const active = channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          active
                            ? 'bg-[hsl(var(--accent)/0.15)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                            : 'bg-[hsl(var(--bg-tertiary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                        }`}
                      >
                        {ch === 'in_app' ? 'In-App Portal' : ch.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] w-full sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
