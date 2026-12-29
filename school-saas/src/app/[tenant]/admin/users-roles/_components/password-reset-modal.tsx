'use client';

import { useState } from 'react';
import { X, Mail, Key, AlertCircle, Loader2, Check, Copy, CheckCircle2 } from 'lucide-react';
import { sendPasswordReset, resetUserPasswordManually } from '@/app/actions/users';

interface PasswordResetModalProps {
  user: {
    id: string;
    full_name: string;
    email: string;
  };
  tenantSlug: string;
  onClose: () => void;
}

export function PasswordResetModal({ user, tenantSlug, onClose }: PasswordResetModalProps) {
  const [mode, setMode] = useState<'email' | 'manual'>('manual');
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [manualPassword, setManualPassword] = useState('');
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSendEmail = async () => {
    if (!user.email) {
      setError('User has no email address configured.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);
    setGeneratedPassword(null);

    const res = await sendPasswordReset(user.email, tenantSlug);
    setIsSubmitting(false);

    if (res.success) {
      setSuccess('Password reset email sent successfully.');
    } else {
      setError(res.error || 'Failed to send reset email.');
    }
  };

  const handleManualReset = async () => {
    if (!autoGenerate && manualPassword.trim().length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);
    setGeneratedPassword(null);

    const res = await resetUserPasswordManually(
      user.id,
      autoGenerate ? undefined : manualPassword.trim()
    );
    setIsSubmitting(false);

    if (res.success) {
      setSuccess('Temporary password updated. The user must change it on next sign-in.');
      if ('tempPassword' in res && res.tempPassword) {
        setGeneratedPassword(res.tempPassword);
      }
      setManualPassword('');
    } else {
      setError(res.error || 'Failed to update password.');
    }
  };

  const handleCopy = async () => {
    if (!generatedPassword) return;
    try {
      await navigator.clipboard.writeText(generatedPassword);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-md rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-2xl p-6 space-y-5 animate-fade-in-scale">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Reset Password</h3>
          <button
            onClick={onClose}
            className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Reset password for{' '}
            <span className="font-bold text-[hsl(var(--text-primary))]">{user.full_name}</span>.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex gap-2 text-red-400 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {success && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-2 text-emerald-400 text-xs">
            <div className="flex gap-2 items-start">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <p className="font-medium">{success}</p>
            </div>
            {generatedPassword && (
              <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] flex items-center justify-between gap-2">
                <code className="font-mono text-sm font-bold text-[hsl(var(--text-primary))]">
                  {generatedPassword}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[hsl(var(--border))] text-[11px] font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex bg-[hsl(var(--bg-tertiary))] p-1 rounded-lg">
          <button
            onClick={() => {
              setMode('manual');
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-1.5 text-xs font-semibold rounded-md transition-all ${
              mode === 'manual'
                ? 'bg-[hsl(var(--bg-elevated))] text-[hsl(var(--text-primary))] shadow-sm'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
            }`}
          >
            <Key className="w-3.5 h-3.5" /> Temporary Password
          </button>
          <button
            onClick={() => {
              setMode('email');
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-1.5 text-xs font-semibold rounded-md transition-all ${
              mode === 'email'
                ? 'bg-[hsl(var(--bg-elevated))] text-[hsl(var(--text-primary))] shadow-sm'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> Send Link
          </button>
        </div>

        {mode === 'email' && (
          <div className="space-y-4">
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              This will send a secure link to{' '}
              <strong className="text-[hsl(var(--text-secondary))]">
                {user.email || 'no email provided'}
              </strong>{' '}
              allowing the user to choose a new password.
            </p>
            <button
              onClick={handleSendEmail}
              disabled={isSubmitting || !user.email}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold shadow-sm hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Send Reset Email
            </button>
          </div>
        )}

        {mode === 'manual' && (
          <div className="space-y-4">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerate}
                onChange={(e) => setAutoGenerate(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[hsl(var(--border))] text-[hsl(var(--accent))]"
              />
              <div>
                <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                  Auto-generate strong temporary password
                </p>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                  Generates a secure one-time password and requires the user to set a permanent password on next login.
                </p>
              </div>
            </label>

            {!autoGenerate && (
              <div>
                <label className="block text-[10px] font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider mb-1.5">
                  Custom Password
                </label>
                <input
                  type="text"
                  value={manualPassword}
                  onChange={(e) => setManualPassword(e.target.value)}
                  placeholder="Enter at least 8 characters"
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                />
              </div>
            )}

            <button
              onClick={handleManualReset}
              disabled={isSubmitting || (!autoGenerate && manualPassword.trim().length < 8)}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold shadow-sm hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {autoGenerate ? 'Generate New Temporary Password' : 'Save Temporary Password'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
