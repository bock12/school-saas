'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X, Loader2, AlertCircle } from 'lucide-react';
import { createVacancy, publishVacancy } from '@/lib/actions/vacancies';
import type { EmploymentType, VacancyType } from '@/lib/types/vacancy';

interface CreateVacancyButtonProps {
  tenantId: string;
  departments: Array<{ id: string; name: string }>;
}

export function CreateVacancyButton({ tenantId, departments }: CreateVacancyButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<VacancyType>('teaching');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('full_time');
  const [departmentId, setDepartmentId] = useState('');
  const [location, setLocation] = useState('');
  const [deadline, setDeadline] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [publishNow, setPublishNow] = useState(true);

  const resetForm = () => {
    setTitle('');
    setType('teaching');
    setEmploymentType('full_time');
    setDepartmentId('');
    setLocation('');
    setDeadline('');
    setDescription('');
    setRequirements('');
    setPublishNow(true);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    const res = await createVacancy({
      tenantId,
      title,
      type,
      employment_type: employmentType,
      department_id: departmentId || undefined,
      location: location || undefined,
      application_deadline: deadline || undefined,
      description,
      requirements: requirements || undefined,
      show_on_landing: true,
      show_on_school_page: true,
    });

    if (res.error || !res.vacancy) {
      setErrorMsg(res.error || 'Failed to create vacancy.');
      setSaving(false);
      return;
    }

    if (publishNow) {
      const pubRes = await publishVacancy(res.vacancy.id, tenantId);
      if (pubRes.error) {
        setErrorMsg(`Vacancy saved as draft, but publishing failed: ${pubRes.error}`);
        setSaving(false);
        router.refresh();
        return;
      }
    }

    resetForm();
    setOpen(false);
    setSaving(false);
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErrorMsg(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        <span>Create Vacancy</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden my-8">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Post New Job Vacancy</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Job Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Senior Mathematics Teacher"
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Role Category</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as VacancyType)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="teaching">Teaching Faculty</option>
                    <option value="non_teaching">Non-Teaching Staff</option>
                    <option value="leadership">Leadership</option>
                    <option value="support">Support Staff</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Employment Type</label>
                  <select
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="full_time">Full-Time</option>
                    <option value="part_time">Part-Time</option>
                    <option value="contract">Contract</option>
                    <option value="internship">Internship</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Department</label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="">General / Unassigned</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Application Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Campus Location</label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Main Campus"
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Description *</label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Summarize the role, key responsibilities, and teaching or operational scope..."
                  className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Requirements</label>
                <textarea
                  rows={2}
                  value={requirements}
                  onChange={(e) => setRequirements(e.target.value)}
                  placeholder="Optional qualifications, certifications, or experience..."
                  className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[hsl(var(--text-primary))] cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                  className="rounded border-[hsl(var(--border))]"
                />
                <span>Publish immediately to the careers board</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{saving ? 'Saving...' : publishNow ? 'Create & Publish' : 'Save Draft'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
