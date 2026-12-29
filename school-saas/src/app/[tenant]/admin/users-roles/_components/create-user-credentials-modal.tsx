'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  UserPlus,
  X,
} from 'lucide-react';
import { provisionSchoolUserAccount, type AppRole } from '@/app/actions/users';
import type { CredentialCardItem } from '@/components/shared/credentials-reveal-modal';
import { OfficerSignatureCapture } from '@/components/shared/OfficerSignatureCapture';
import {
  inferOfficerSignatureRole,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';

interface CreateUserCredentialsModalProps {
  tenantSlug: string;
  isOrgAdmin: boolean;
  onClose: () => void;
  onCredentialCreated: (credential: CredentialCardItem) => void;
  onInviteSent: (email: string) => void;
}

const ROLE_OPTIONS: { value: AppRole; label: string; orgOnly?: boolean }[] = [
  { value: 'student', label: 'Student' },
  { value: 'parent', label: 'Parent / Guardian' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'exam_officer', label: 'Exam Officer' },
  { value: 'school_admin', label: 'School Admin', orgOnly: true },
  { value: 'org_admin', label: 'Organization Admin', orgOnly: true },
];

const inputCls =
  'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const labelCls = 'block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1.5';

export function CreateUserCredentialsModal({
  tenantSlug,
  isOrgAdmin,
  onClose,
  onCredentialCreated,
  onInviteSent,
}: CreateUserCredentialsModalProps) {
  const [role, setRole] = useState<AppRole>('student');
  const [method, setMethod] = useState<'password' | 'invite'>('password');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [sigRole, setSigRole] = useState<OfficerSignatureRole | ''>('');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigMethod, setSigMethod] = useState<SignatureCaptureMethod>('drawn');
  const [autoGeneratePassword, setAutoGeneratePassword] = useState(true);
  const [customPassword, setCustomPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleRoles = ROLE_OPTIONS.filter((opt) => !opt.orgOnly || isOrgAdmin);
  const emailRequired =
    method === 'invite' || (role !== 'student' && role !== 'parent');
  const isStaffRole =
    role === 'teacher' ||
    role === 'exam_officer' ||
    role === 'school_admin' ||
    role === 'org_admin';
  const inferredSigRole = isStaffRole ? inferOfficerSignatureRole(jobTitle, role) : null;
  const effectiveSigRole: OfficerSignatureRole = sigRole || inferredSigRole || 'school_admin';

  const syncInferredSignatureRole = (nextTitle: string, nextRole: AppRole) => {
    const inferred = inferOfficerSignatureRole(nextTitle, nextRole);
    if (inferred) {
      setSigRole(inferred);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }

    if (method === 'password' && !autoGeneratePassword && customPassword.trim().length < 8) {
      setError('Custom temporary password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    const res = await provisionSchoolUserAccount(tenantSlug, {
      role,
      fullName: fullName.trim(),
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      identifier: identifier.trim() || undefined,
      jobTitle: jobTitle.trim() || undefined,
      method,
      password:
        method === 'password' && !autoGeneratePassword
          ? customPassword.trim()
          : undefined,
      officialSignature:
        isStaffRole && sigDataUrl
          ? {
              roleDesignation: effectiveSigRole,
              signatureDataUrl: sigDataUrl,
              captureMethod: sigMethod,
              customTitle: jobTitle.trim() || undefined,
            }
          : undefined,
    });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to create portal account.');
      return;
    }

    if (res.method === 'invite') {
      onInviteSent(res.email || email.trim());
      return;
    }

    if (res.credential) {
      onCredentialCreated(res.credential);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-lg rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.25)] flex items-center justify-center text-[hsl(var(--accent))]">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Create User &amp; Login Credentials
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Provision a student, parent, teacher, or staff portal account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2 text-xs text-rose-400 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Delivery Method */}
          <div>
            <label className={labelCls}>Credential Method</label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setMethod('password')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  method === 'password'
                    ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" /> Temporary Password
              </button>
              <button
                type="button"
                onClick={() => setMethod('invite')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  method === 'invite'
                    ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" /> Email Invite Link
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Portal Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AppRole)}
                className={inputCls}
              >
                {visibleRoles.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aminata Kamara"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>
                Email {emailRequired ? '*' : '(optional)'}
              </label>
              <input
                type="email"
                required={emailRequired}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  role === 'student'
                    ? 'Optional if admission # is set'
                    : 'user@school.edu'
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>
                Phone {role === 'parent' ? '(recommended)' : '(optional)'}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+232 76 000 001"
                className={inputCls}
              />
            </div>
          </div>

          {role === 'student' && (
            <div>
              <label className={labelCls}>
                Admission Number (auto-generated if blank)
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. ADM-2026-042"
                className={`${inputCls} font-mono`}
              />
              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1">
                If a matching student record exists, their portal login will be linked automatically.
              </p>
            </div>
          )}

          {(role === 'teacher' || role === 'exam_officer') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Staff / Employee ID</label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. STF-104"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>Job Title</label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setJobTitle(nextTitle);
                    syncInferredSignatureRole(nextTitle, role);
                  }}
                  placeholder="e.g. HOD Science, Form Master, Exam Officer"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {(role === 'school_admin' || role === 'org_admin') && (
            <div>
              <label className={labelCls}>Job Title</label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setJobTitle(nextTitle);
                  syncInferredSignatureRole(nextTitle, role);
                }}
                placeholder="e.g. Principal, Vice Principal, Registrar"
                className={inputCls}
              />
            </div>
          )}

          {isStaffRole && (
            <OfficerSignatureCapture
              compact
              roleDesignation={effectiveSigRole}
              onRoleDesignationChange={(next) => setSigRole(next)}
              value={sigDataUrl}
              captureMethod={sigMethod}
              onChange={(url, m) => {
                setSigDataUrl(url);
                setSigMethod(m);
              }}
              requiredForRole={Boolean(inferredSigRole)}
            />
          )}

          {method === 'password' ? (
            <div className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoGeneratePassword}
                  onChange={(e) => setAutoGeneratePassword(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-[hsl(var(--border))] text-[hsl(var(--accent))]"
                />
                <div>
                  <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                    Auto-generate strong temporary password
                  </p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                    Creates a secure 12-character temporary password and requires a password change on first login.
                  </p>
                </div>
              </label>

              {!autoGeneratePassword && (
                <div>
                  <label className={labelCls}>Custom Temporary Password *</label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={customPassword}
                    onChange={(e) => setCustomPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] flex items-start gap-2.5 text-xs text-[hsl(var(--text-secondary))]">
              <CheckCircle2 className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
              <p>
                An invitation link will be emailed to the user so they can verify their email and choose their own password directly.
              </p>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Provisioning...
                </>
              ) : method === 'invite' ? (
                <>
                  <Mail className="w-3.5 h-3.5" /> Send Portal Invite
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5" /> Create &amp; Reveal Login
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
