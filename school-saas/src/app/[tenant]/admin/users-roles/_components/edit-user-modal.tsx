'use client';

import { useState } from 'react';
import { Shield, Briefcase, Loader2, X } from 'lucide-react';
import { updateUserRole, AppRole } from '@/app/actions/users';
import { OfficerSignatureCapture } from '@/components/shared/OfficerSignatureCapture';
import {
  inferOfficerSignatureRole,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';

interface Profile {
  id: string;
  full_name: string;
  role: string;
  job_title: string | null;
}

interface EditUserModalProps {
  user: Profile;
  onClose: () => void;
  isOrgAdmin: boolean;
}

export function EditUserModal({ user, onClose, isOrgAdmin }: EditUserModalProps) {
  const [role, setRole] = useState<AppRole>(user.role as AppRole);
  const [jobTitle, setJobTitle] = useState(user.job_title || '');
  const [sigRole, setSigRole] = useState<OfficerSignatureRole | ''>('');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigMethod, setSigMethod] = useState<SignatureCaptureMethod>('drawn');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableRoles: { value: AppRole; label: string }[] = [
    { value: 'student', label: 'Student' },
    { value: 'parent', label: 'Parent' },
    { value: 'teacher', label: 'Teacher' },
    { value: 'exam_officer', label: 'Exam Officer' },
    { value: 'school_admin', label: 'School Admin' },
  ];

  if (isOrgAdmin) {
    availableRoles.push({ value: 'org_admin', label: 'Org Admin' });
  }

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
    setLoading(true);
    setError(null);

    const res = await updateUserRole(
      user.id,
      role,
      jobTitle.trim() || undefined,
      isStaffRole && sigDataUrl
        ? {
            roleDesignation: effectiveSigRole,
            signatureDataUrl: sigDataUrl,
            captureMethod: sigMethod,
            customTitle: jobTitle.trim() || undefined,
          }
        : undefined,
    );

    if (res.success) {
      window.location.reload();
    } else {
      setError(res.error || 'Failed to update user.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div
        className="bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] shrink-0">
          <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Edit Role &amp; Title</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <X className="w-5 h-5 text-[hsl(var(--text-secondary))]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--info)/0.2)] flex items-center justify-center text-[hsl(var(--accent))] font-bold flex-shrink-0">
              {(user.full_name || 'U')
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{user.full_name}</p>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">Editing Access Level &amp; Signatory Setup</p>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5 block">
              Base Role
            </label>
            <div className="relative">
              <Shield className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as AppRole;
                  setRole(nextRole);
                  syncInferredSignatureRole(jobTitle, nextRole);
                }}
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors appearance-none"
              >
                {availableRoles.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5 block">
              Custom Job Title <span className="text-[hsl(var(--text-tertiary))] font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setJobTitle(nextTitle);
                  syncInferredSignatureRole(nextTitle, role);
                }}
                placeholder="e.g. Principal, Vice Principal, HOD Science, Form Master..."
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
              />
            </div>
            <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1.5 leading-relaxed">
              Base roles determine system permissions. Job titles such as Principal, HOD, Exam Officer, or Form Master automatically unlock signatory setup.
            </p>
          </div>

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

          <div className="flex gap-3 pt-4 border-t border-[hsl(var(--border))]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-bold hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
