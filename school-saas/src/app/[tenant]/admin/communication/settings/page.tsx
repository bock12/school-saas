'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Save, Loader2, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  getCommunicationGatewaySettings,
  saveCommunicationGatewaySettings,
} from '@/lib/actions/communication';

export default function CommunicationSettingsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [smsSenderId, setSmsSenderId] = useState('');
  const [smsUnitCostUsd, setSmsUnitCostUsd] = useState('0.02');
  const [emailSenderName, setEmailSenderName] = useState('');
  const [emailReplyTo, setEmailReplyTo] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('21:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('07:00');
  const [hasTwilioEnv, setHasTwilioEnv] = useState(false);
  const [hasSmtpEnv, setHasSmtpEnv] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getCommunicationGatewaySettings(tenant);
    if (res.success) {
      const s = res.settings;
      setSmsSenderId(s.smsSenderId);
      setSmsUnitCostUsd(String(s.smsUnitCostUsd));
      setEmailSenderName(s.emailSenderName);
      setEmailReplyTo(s.emailReplyTo);
      setSmtpHost(s.smtpHost);
      setSmtpPort(String(s.smtpPort));
      setQuietHoursEnabled(s.quietHoursEnabled);
      setQuietHoursStart(s.quietHoursStart);
      setQuietHoursEnd(s.quietHoursEnd);
      setHasTwilioEnv(s.hasTwilioEnvConfigured);
      setHasSmtpEnv(s.hasSmtpEnvConfigured);
    } else {
      setErrorMsg(res.error ?? 'Failed to load gateway settings.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadSettings();
    });
    return () => {
      active = false;
    };
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    const res = await saveCommunicationGatewaySettings(tenant, {
      smsSenderId,
      smsUnitCostUsd: Number(smsUnitCostUsd) || 0.02,
      emailSenderName,
      emailReplyTo,
      smtpHost,
      smtpPort: Number(smtpPort) || 587,
      quietHoursEnabled,
      quietHoursStart,
      quietHoursEnd,
    });
    setSaving(false);
    if (res.success) {
      setSavedMsg('Communication gateway preferences saved.');
    } else {
      setErrorMsg(res.error ?? 'Failed to save settings.');
    }
  };

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <form onSubmit={handleSave} className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
              Communication Gateway Settings
            </h1>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
              Configure school sender identity, SMS cost rate tracking, SMTP relay host, and quiet hours policy.
            </p>
          </div>
          <button
            type="submit"
            disabled={loading || saving}
            className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Settings
          </button>
        </div>

        {savedMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            {errorMsg}
          </div>
        )}

        <div className="glass-card p-4 sm:p-6 space-y-6 w-full max-w-3xl">
          <div className="p-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] flex items-start gap-3 text-xs text-[hsl(var(--text-secondary))]">
            <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[hsl(var(--text-primary))]">Server Environment Credential Policy</p>
              <p className="mt-0.5">
                API secrets (Twilio Auth Token, SMTP Password) are managed strictly on the server via environment configuration.
                Status — SMS Env: {hasTwilioEnv ? 'Configured' : 'Default Portal Relay'} · SMTP Env:{' '}
                {hasSmtpEnv ? 'Configured' : 'Default Portal Relay'}.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              SMS Gateway Configuration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Alphanumeric Sender ID
                </label>
                <input
                  type="text"
                  value={smsSenderId}
                  onChange={(e) => setSmsSenderId(e.target.value)}
                  placeholder="SCHOOLNAME"
                  maxLength={15}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Estimated Cost per SMS (USD)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={smsUnitCostUsd}
                  onChange={(e) => setSmsUnitCostUsd(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Outbound Email Identity &amp; SMTP Relay
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Email Sender Display Name
                </label>
                <input
                  type="text"
                  value={emailSenderName}
                  onChange={(e) => setEmailSenderName(e.target.value)}
                  placeholder="School Administration"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Verified Reply-To Email
                </label>
                <input
                  type="email"
                  value={emailReplyTo}
                  onChange={(e) => setEmailReplyTo(e.target.value)}
                  placeholder="office@school.edu"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  SMTP Host
                </label>
                <input
                  type="text"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.provider.org"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  SMTP Port
                </label>
                <input
                  type="number"
                  min="1"
                  max="65535"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">School-Wide Quiet Hours</h3>
              <label className="inline-flex items-center gap-2 min-h-[40px] text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={quietHoursEnabled}
                  onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                  className="rounded border-[hsl(var(--border))] w-4 h-4"
                />
                Enforce Quiet Hours
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Quiet Hours Start
                </label>
                <input
                  type="time"
                  value={quietHoursStart}
                  onChange={(e) => setQuietHoursStart(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Quiet Hours End
                </label>
                <input
                  type="time"
                  value={quietHoursEnd}
                  onChange={(e) => setQuietHoursEnd(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
