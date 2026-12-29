'use client';

import { useState, useSyncExternalStore } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';

export interface CredentialCardItem {
  fullName: string;
  role: string;
  loginId: string;
  authEmail?: string;
  tempPassword: string | null;
  existingAccount?: boolean;
  mode?: 'created' | 'reset';
}

interface CredentialsRevealModalProps {
  items: CredentialCardItem[];
  tenantSlug: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  student: 'Student',
  parent: 'Parent',
  teacher: 'Teacher',
  exam_officer: 'Exam Officer',
  school_admin: 'School Admin',
  org_admin: 'Org Admin',
};

const ROLE_STYLES: Record<string, string> = {
  student: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  parent: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  teacher: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  exam_officer: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  school_admin: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  org_admin: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
};

const emptySubscribe = () => () => {};

function useClientOrigin(): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ''
  );
}

export function CredentialsRevealModal({
  items,
  tenantSlug,
  title = 'Portal Login Credentials Ready',
  subtitle = 'Share these login details securely. Temporary passwords are shown once and must be changed on first sign-in.',
  onClose,
}: CredentialsRevealModalProps) {
  const origin = useClientOrigin();
  const [revealedMap, setRevealedMap] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    items.forEach((_, idx) => {
      initial[idx] = false;
    });
    return initial;
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (items.length === 0) return null;

  const loginPath = `/${tenantSlug}/login`;
  const loginUrl = origin ? `${origin}${loginPath}` : loginPath;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const handleCopyAll = async () => {
    const lines = [
      `Portal Login URL: ${loginUrl}`,
      '',
      ...items.flatMap((item, idx) => {
        const roleName = ROLE_LABELS[item.role] || item.role;
        const block = [
          `${idx + 1}. ${item.fullName} (${roleName})`,
          `   Login ID: ${item.loginId}`,
          item.authEmail && item.authEmail.toLowerCase() !== item.loginId.toLowerCase()
            ? `   Portal Email: ${item.authEmail}`
            : null,
          item.existingAccount && !item.tempPassword
            ? '   Password: Existing portal password remains active'
            : `   Temporary Password: ${item.tempPassword || ''}`,
        ].filter((line): line is string => Boolean(line));
        return [...block, ''];
      }),
    ];
    await copyText('all', lines.join('\n').trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="credentials-reveal-title"
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[80] animate-fade-in"
    >
      <div className="printable-certificate bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="credentials-reveal-title"
                className="text-base sm:text-lg font-bold text-[hsl(var(--text-primary))]"
              >
                {title}
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close credentials modal"
            className="no-print min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4 flex-1">
          {/* One-time display security notice */}
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-amber-200">One-time reveal:</strong> Copy or print these credentials before closing. The user will be prompted to set a permanent password on their first login.
            </p>
          </div>

          {/* Login Portal Link */}
          <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.7)] border border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[hsl(var(--text-tertiary))]">
                School Login Portal
              </p>
              <p className="text-xs font-mono text-[hsl(var(--text-primary))] truncate mt-0.5">
                {loginUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('login-url', loginUrl)}
              className="no-print inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors shrink-0"
            >
              {copiedKey === 'login-url' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy URL
                </>
              )}
            </button>
          </div>

          {/* Credential cards */}
          <div className="space-y-3">
            {items.map((item, idx) => {
              const roleLabel = ROLE_LABELS[item.role] || item.role;
              const roleStyle =
                ROLE_STYLES[item.role] ||
                'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]';
              const isRevealed = Boolean(revealedMap[idx]);
              const showSeparateEmail =
                Boolean(item.authEmail) &&
                item.authEmail!.toLowerCase() !== item.loginId.toLowerCase();

              return (
                <div
                  key={`${item.role}-${item.loginId}-${idx}`}
                  className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                        {item.fullName}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        {item.mode === 'reset'
                          ? 'Credentials reset'
                          : item.existingAccount && !item.tempPassword
                            ? 'Existing account linked'
                            : 'New portal account provisioned'}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border uppercase tracking-wide ${roleStyle}`}
                    >
                      {roleLabel}
                    </span>
                  </div>

                  {/* Login ID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Login ID / Username
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <code className="text-xs font-mono font-semibold text-[hsl(var(--accent))] truncate">
                          {item.loginId}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyText(`id-${idx}`, item.loginId)}
                          className="no-print p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                          title="Copy login ID"
                        >
                          {copiedKey === `id-${idx}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Temporary Password */}
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Temporary Password
                      </p>
                      {item.existingAccount && !item.tempPassword ? (
                        <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                          Existing portal account keeps its current password.
                        </p>
                      ) : (
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <code className="text-xs font-mono font-semibold text-[hsl(var(--text-primary))] truncate">
                            {isRevealed ? item.tempPassword : '••••••••••••'}
                          </code>
                          <div className="no-print flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedMap((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                              aria-label={isRevealed ? 'Hide password' : 'Show password'}
                              className="p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(`pwd-${idx}`, item.tempPassword || '')
                              }
                              aria-label="Copy temporary password"
                              className="p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                            >
                              {copiedKey === `pwd-${idx}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {showSeparateEmail && (
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                      System portal email: <span className="font-mono">{item.authEmail}</span> (user can sign in directly using their Login ID above)
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="no-print flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 p-4 sm:p-5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAll()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              {copiedKey === 'all' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> All Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy All
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" /> Print Slip
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 transition-opacity"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
