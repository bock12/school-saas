'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FileText, Plus, Search, Trash2, X, Loader2 } from 'lucide-react';
import {
  createCommunicationTemplate,
  deleteCommunicationTemplate,
  getTemplatesWorkspace,
  type CommPriority,
  type CommunicationTemplateItem,
} from '@/lib/actions/communication';

export default function TemplatesPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [templates, setTemplates] = useState<CommunicationTemplateItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [eventType, setEventType] = useState('general_announcement');
  const [titleTemplate, setTitleTemplate] = useState('');
  const [bodyTemplate, setBodyTemplate] = useState('');
  const [priority, setPriority] = useState<CommPriority>('normal');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getTemplatesWorkspace(tenant);
    if (res.success) setTemplates(res.templates);
    else setErrorMsg(res.error ?? 'Failed to load templates.');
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    const res = await createCommunicationTemplate(tenant, {
      name,
      eventType,
      titleTemplate,
      bodyTemplate,
      defaultPriority: priority,
    });
    setSaving(false);
    if (res.success) {
      setModalOpen(false);
      setName('');
      setTitleTemplate('');
      setBodyTemplate('');
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to save template.');
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteCommunicationTemplate(tenant, id);
    if (res.success) {
      setTemplates((prev) => prev.filter((t) => t.id !== id));
    } else {
      setErrorMsg(res.error ?? 'Failed to delete template.');
    }
  };

  const filtered = templates.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q) ||
      t.eventType.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Communication Templates Library
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure placeholder-based variable tags (e.g. {'{{StudentName}}'}) used across broadcasts and automated rules.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" /> Add Template
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="glass-card p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name, subject, or event type..."
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
          />
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
          Loading communication templates...
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
          No templates saved yet. Click &ldquo;Add Template&rdquo; to create your first reusable message template.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((tmpl) => (
            <div key={tmpl.id} className="glass-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">{tmpl.name}</h3>
                    <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">Subject: {tmpl.subject}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(tmpl.id)}
                  title="Delete template"
                  className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs space-y-2 text-[hsl(var(--text-secondary))]">
                <p className="italic bg-[hsl(var(--bg-tertiary))] p-2.5 rounded border border-[hsl(var(--border))] whitespace-pre-line">
                  {tmpl.body}
                </p>
                <div className="flex items-center justify-between text-[10px] text-[hsl(var(--text-tertiary))]">
                  <span>
                    Event: <span className="font-semibold text-[hsl(var(--text-primary))]">{tmpl.eventType}</span>
                  </span>
                  <span className="uppercase font-semibold px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                    {tmpl.priority}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Create Message Template</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Student Absence Alert"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Event Category
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="general_announcement">General Announcement</option>
                    <option value="attendance_absent">Attendance Absence</option>
                    <option value="fee_reminder">Fee / Invoice Reminder</option>
                    <option value="exam_published">Exam / Results Published</option>
                    <option value="admission_offer">Admission Offer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Default Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as CommPriority)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Subject / Title Template
                </label>
                <input
                  type="text"
                  required
                  value={titleTemplate}
                  onChange={(e) => setTitleTemplate(e.target.value)}
                  placeholder="e.g., Notice for {{StudentName}}"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Body Template
                </label>
                <textarea
                  required
                  rows={4}
                  value={bodyTemplate}
                  onChange={(e) => setBodyTemplate(e.target.value)}
                  placeholder="Dear {{ParentName}}, ..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
