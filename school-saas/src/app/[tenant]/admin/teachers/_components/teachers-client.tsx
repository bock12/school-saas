'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { StatusBadge } from '@/components/shared/status-badge';
import { SearchInput } from '@/components/shared/search-input';
import { Modal, ModalCancelButton, ModalSubmitButton } from '@/components/shared/modal';
import {
  CredentialsRevealModal,
  type CredentialCardItem,
} from '@/components/shared/credentials-reveal-modal';
import {
  GraduationCap,
  Plus,
  Mail,
  Phone,
  BookOpen,
  Filter,
  MoreHorizontal,
  Loader2,
  KeyRound,
  AlertCircle,
  X,
} from 'lucide-react';
import { addTeacher, generateTeacherPortalCredentials } from '../actions';

export interface Teacher {
  id: string;
  first_name: string;
  last_name: string;
  employee_id: string | null;
  email: string | null;
  phone: string | null;
  department: string;
  subjects: string[];
  qualification: string | null;
  is_active: boolean;
  date_of_joining: string | null;
  hasPortalAccount?: boolean;
}

export interface Department {
  id: string;
  name: string;
}

const inputClass =
  'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const selectClass =
  'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const labelClass = 'block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1.5';

export function TeachersClient({
  initialTeachers,
  departments,
  tenant,
}: {
  initialTeachers: Teacher[];
  departments: Department[];
  tenant: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [generateOnCreate, setGenerateOnCreate] = useState(true);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [busyTeacherId, setBusyTeacherId] = useState<string | null>(null);
  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);
  const [emailPromptTeacher, setEmailPromptTeacher] = useState<Teacher | null>(null);
  const [promptEmail, setPromptEmail] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);

  const deptList = [...new Set(initialTeachers.map((t) => t.department).filter(Boolean))].sort();

  const filtered = initialTeachers.filter((t) => {
    const matchSearch = `${t.first_name} ${t.last_name} ${t.employee_id || ''}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchDept = deptFilter === 'all' || t.department === deptFilter;
    return matchSearch && matchDept;
  });

  function handleCloseModal() {
    setShowAddModal(false);
    setFormError(null);
    setGenerateOnCreate(true);
  }

  function handleSubmit(formData: FormData) {
    setFormError(null);
    setWarningMsg(null);
    formData.set('tenant', tenant);
    if (generateOnCreate) {
      formData.set('generate_credentials', 'true');
    } else {
      formData.delete('generate_credentials');
    }

    startTransition(async () => {
      const result = await addTeacher(formData);
      if (result.success) {
        handleCloseModal();
        if (result.credentials && result.credentials.length > 0) {
          setRevealedCredentials(result.credentials);
        }
        if (result.credentialWarning) {
          setWarningMsg(result.credentialWarning);
        }
        router.refresh();
      } else {
        setFormError(result.error || 'Failed to add teacher.');
      }
    });
  }

  async function handleGenerateTeacherLogin(teacher: Teacher, overrideEmail?: string) {
    const emailToUse = (overrideEmail ?? teacher.email ?? '').trim();
    if (!emailToUse) {
      setEmailPromptTeacher(teacher);
      setPromptEmail('');
      setPromptError(null);
      return;
    }

    setBusyTeacherId(teacher.id);
    setWarningMsg(null);
    const res = await generateTeacherPortalCredentials(tenant, teacher.id, {
      email: overrideEmail ? emailToUse : undefined,
    });
    setBusyTeacherId(null);

    if (res.success && res.credential) {
      setEmailPromptTeacher(null);
      setRevealedCredentials([res.credential]);
      router.refresh();
    } else if (emailPromptTeacher) {
      setPromptError(res.error || 'Failed to generate teacher credentials.');
    } else {
      setWarningMsg(res.error || 'Failed to generate teacher credentials.');
    }
  }

  return (
    <div className="space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Teachers</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            {initialTeachers.length} staff members
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-medium hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" /> Add Teacher
        </button>
      </div>

      {warningMsg && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {warningMsg}
          </span>
          <button type="button" onClick={() => setWarningMsg(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="glass-card p-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <SearchInput
            placeholder="Search teachers..."
            onSearch={setSearch}
            className="w-full lg:w-80"
          />
          <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap scrollbar-none pb-2 lg:pb-0 max-w-full">
            <Filter className="w-4 h-4 text-[hsl(var(--text-tertiary))] flex-shrink-0" />
            <button
              onClick={() => setDeptFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex-shrink-0 ${
                deptFilter === 'all'
                  ? 'bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.3)]'
                  : 'text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              All
            </button>
            {deptList.map((d) => (
              <button
                key={d}
                onClick={() => setDeptFilter(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex-shrink-0 ${
                  deptFilter === d
                    ? 'bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.3)]'
                    : 'text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Teacher Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.length === 0 ? (
          <div className="col-span-full py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
            No teachers found. Add your first staff member to get started.
          </div>
        ) : (
          filtered.map((teacher, i) => (
            <div
              key={teacher.id}
              className="glass-card p-5 animate-fade-in flex flex-col justify-between"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <div>
                <div className="flex items-start justify-between mb-4 gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--info)/0.2)] flex items-center justify-center text-[hsl(var(--accent))] text-sm font-bold flex-shrink-0">
                      {teacher.first_name[0]}
                      {teacher.last_name[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {teacher.first_name} {teacher.last_name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <code className="text-[10px] font-mono text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)] px-1.5 py-0.5 rounded">
                          {teacher.employee_id || 'N/A'}
                        </code>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            teacher.hasPortalAccount
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
                          }`}
                        >
                          {teacher.hasPortalAccount ? 'Portal Active' : 'No Login'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="relative flex-shrink-0">
                    <button
                      onClick={() => setActiveMenu(activeMenu === teacher.id ? null : teacher.id)}
                      aria-label={`Actions for ${teacher.first_name} ${teacher.last_name}`}
                      className="p-1.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                    >
                      <MoreHorizontal className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
                    </button>
                    {activeMenu === teacher.id && (
                      <div className="absolute right-0 top-8 w-44 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-lg z-20 animate-fade-in-scale overflow-hidden p-1">
                        <button
                          type="button"
                          disabled={busyTeacherId === teacher.id}
                          onClick={() => {
                            setActiveMenu(null);
                            void handleGenerateTeacherLogin(teacher);
                          }}
                          className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-xs font-semibold text-emerald-400 hover:bg-emerald-500/10 transition-all disabled:opacity-50"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {teacher.hasPortalAccount ? 'Reset Portal Login' : 'Generate Portal Login'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 truncate">
                    <Mail className="w-3 h-3 flex-shrink-0" />
                    {teacher.email || 'No email'}
                  </p>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 truncate">
                    <Phone className="w-3 h-3 flex-shrink-0" />
                    {teacher.phone || 'N/A'}
                  </p>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 truncate">
                    <GraduationCap className="w-3 h-3 flex-shrink-0" />
                    {teacher.qualification || 'N/A'}
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-[hsl(var(--border))]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1 min-w-0">
                    {teacher.subjects.length > 0 ? (
                      teacher.subjects.map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex-shrink-0"
                        >
                          <BookOpen className="w-2.5 h-2.5" />
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[hsl(var(--text-tertiary))]">No subjects</span>
                    )}
                  </div>
                  <StatusBadge status={teacher.is_active ? 'active' : 'suspended'} />
                </div>

                <button
                  type="button"
                  disabled={busyTeacherId === teacher.id}
                  onClick={() => void handleGenerateTeacherLogin(teacher)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] hover:border-[hsl(var(--accent)/0.4)] hover:text-[hsl(var(--accent))] text-xs font-semibold text-[hsl(var(--text-secondary))] transition-colors disabled:opacity-50"
                >
                  {busyTeacherId === teacher.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  {teacher.hasPortalAccount ? 'Reset Login Credentials' : 'Generate Login Credentials'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Teacher Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={handleCloseModal}
        title="Add New Teacher"
        subtitle="Enter teacher details and optionally provision portal login credentials"
        maxWidth="lg"
        footer={
          <>
            <ModalCancelButton onClick={handleCloseModal} />
            <ModalSubmitButton
              onClick={() => {
                const form = document.getElementById('add-teacher-form') as HTMLFormElement;
                if (form) form.requestSubmit();
              }}
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Adding...
                </>
              ) : (
                'Add Teacher'
              )}
            </ModalSubmitButton>
          </>
        }
      >
        <form id="add-teacher-form" action={handleSubmit} className="space-y-4">
          {formError && (
            <div className="px-3 py-2.5 rounded-lg bg-[hsl(var(--danger)/0.1)] border border-[hsl(var(--danger)/0.3)] text-xs text-[hsl(var(--danger))]">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>First Name *</label>
              <input name="first_name" type="text" required placeholder="e.g., John" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Last Name *</label>
              <input name="last_name" type="text" required placeholder="e.g., Smith" className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>
                Email {generateOnCreate ? '*' : '(optional)'}
              </label>
              <input
                name="email"
                type="email"
                required={generateOnCreate}
                placeholder="teacher@school.edu"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Phone</label>
              <input name="phone" type="tel" placeholder="+1 555-0000" className={inputClass} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Department</label>
              <select name="department_id" className={selectClass}>
                <option value="">No department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Qualification</label>
              <input
                name="qualification"
                type="text"
                placeholder="e.g., M.Sc Mathematics"
                className={inputClass}
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] cursor-pointer">
            <input
              type="checkbox"
              checked={generateOnCreate}
              onChange={(e) => setGenerateOnCreate(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[hsl(var(--border))] text-[hsl(var(--accent))]"
            />
            <div>
              <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                Generate teacher portal login credentials
              </p>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                Creates an active staff login account immediately and reveals a one-time temporary password. Requires teacher email.
              </p>
            </div>
          </label>
        </form>
      </Modal>

      {/* Email Prompt Modal when generating login for a teacher missing an email */}
      {emailPromptTeacher && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Teacher Email Required
              </h3>
              <button
                type="button"
                onClick={() => setEmailPromptTeacher(null)}
                className="p-1 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Enter an email address for{' '}
              <strong>
                {emailPromptTeacher.first_name} {emailPromptTeacher.last_name}
              </strong>{' '}
              to generate their teacher portal login credentials.
            </p>
            {promptError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 px-3 py-2 rounded-lg">
                {promptError}
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleGenerateTeacherLogin(emailPromptTeacher, promptEmail);
              }}
              className="space-y-4"
            >
              <div>
                <label className={labelClass}>Email Address *</label>
                <input
                  type="email"
                  required
                  value={promptEmail}
                  onChange={(e) => setPromptEmail(e.target.value)}
                  placeholder="teacher@school.edu"
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEmailPromptTeacher(null)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyTeacherId === emailPromptTeacher.id}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {busyTeacherId === emailPromptTeacher.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  Save &amp; Generate Login
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenant}
          title="Teacher Portal Login Credentials"
          subtitle="Share these one-time credentials securely with the staff member."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
    </div>
  );
}
