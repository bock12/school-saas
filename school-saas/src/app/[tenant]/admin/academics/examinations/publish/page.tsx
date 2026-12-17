'use client';

import { useState, useEffect } from 'react';
import { FileText, Search, ShieldCheck, Loader2, AlertTriangle } from 'lucide-react';
import { getExamPublications, toggleExamPublication } from '@/app/actions/examinations';

interface ExamPublishRecord {
  id: string;
  session_id: string;
  tenant_id: string;
  name: string;
  release_date: string | null;
  published: boolean;
  portal_visibility: boolean;
  created_at: string;
  updated_at: string;
}

export default function ResultPublicationPage() {
  const params = new URLSearchParams(window.location.search);
  const tenant = params.get('tenant') || '';

  const [pubs, setPubs] = useState<ExamPublishRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPublications = async () => {
    setLoading(true);
    setError(null);
    const result = await getExamPublications(tenant);
    if (result.success) {
      setPubs(result.data);
    } else {
      setError(result.error || 'Failed to load publications');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchPublications();
  }, [tenant]);

  const handleToggle = async (id: string, published: boolean, portalVisibility: boolean) => {
    const newPublished = !published;
    const newPortalVisibility = newPublished ? true : false;
    const result = await toggleExamPublication(tenant, id, newPublished, newPortalVisibility);
    if (result.success) {
      fetchPublications();
    } else {
      setError(result.error || 'Failed to update publication');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1600px] animate-fade-in">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Results Publication Panel</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">Publish verified final grades registers, toggle parent/student portals view availability, or withdraw marks sheets.</p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</p>
        </div>
      )}

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Examination', 'Planned Release Date', 'Published Status', 'Portal Visibility', 'Action'].map(h => (
                  <th key={h} className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pubs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-[hsl(var(--text-secondary))]">
                    No publications found. Create exam sessions first, then add publications.
                  </td>
                </tr>
              ) : (
                pubs.map((row) => (
                  <tr key={row.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[hsl(var(--accent))]" /> {row.name}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                      {row.release_date ? row.release_date.split('T')[0] : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        row.published ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}>
                        {row.published ? 'Published' : 'Hidden'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" /> Portal access: {row.portal_visibility ? 'On' : 'Off'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleToggle(row.id, row.published, row.portal_visibility)}
                        className={`px-3 py-1.5 rounded text-xs font-semibold hover:opacity-90 transition-opacity ${
                          row.published
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        }`}
                      >
                        {row.published ? 'Withdraw results' : 'Publish marks'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
