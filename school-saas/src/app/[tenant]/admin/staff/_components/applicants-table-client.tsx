'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Mail, Phone, Search, X } from 'lucide-react';
import { reviewApplication } from '@/lib/actions/applications';
import type { JobApplication } from '@/lib/types/application';

interface ApplicantsTableClientProps {
  tenant: string;
  applications: JobApplication[];
  totalCount: number;
  vacancyId?: string;
  currentStatus?: string;
}

export function ApplicantsTableClient({ tenant, applications, totalCount }: ApplicantsTableClientProps) {
  const [search, setSearch] = useState('');
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [hiredIds, setHiredIds] = useState<string[]>([]);
  const [rejectedIds, setRejectedIds] = useState<string[]>([]);
  const query = search.trim().toLowerCase();

  const handleHire = async (id: string, name: string) => {
    setActionInProgress(id);
    const result = await reviewApplication(id, 'offered', `Approved for hire - ${name}`);
    if (result.application) setHiredIds((current) => [...current, id]);
    setActionInProgress(null);
  };

  const handleReject = async (id: string) => {
    setActionInProgress(id);
    const result = await reviewApplication(id, 'rejected', 'Candidate not selected');
    if (result.application) setRejectedIds((current) => [...current, id]);
    setActionInProgress(null);
  };

  const filteredApplications = applications.filter((app) => {
    if (hiredIds.includes(app.id) || rejectedIds.includes(app.id)) return false;
    return !query || `${app.first_name} ${app.last_name} ${app.email}`.toLowerCase().includes(query);
  });

  return (
    <section className="space-y-6">
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))]">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search candidates by name or email..." className="w-full h-10 pl-10 pr-10 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
          {search && <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-4 h-4" /></button>}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatPill label="Submitted" count={applications.filter((app) => app.status === 'submitted').length} />
        <StatPill label="Under Review" count={applications.filter((app) => app.status === 'under_review').length} />
        <StatPill label="Shortlisted" count={applications.filter((app) => app.status === 'shortlisted').length} />
        <StatPill label="Total" count={totalCount} />
      </div>

      <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))]">
        {filteredApplications.length === 0 ? <div className="text-center py-12"><p>{search ? 'No candidates match your search' : 'No applications found'}</p><Link href={`/${tenant}/admin/staff/recruitment`} className="inline-flex items-center gap-1 mt-3 text-xs text-[hsl(var(--accent))]"><ArrowLeft className="w-3 h-3" /> Back to vacancies</Link></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr className="border-b border-[hsl(var(--border))]">{['Candidate', 'Position', 'Contact', 'Date', 'Status', 'Actions'].map((heading) => <th key={heading} className="px-5 py-3 text-xs uppercase tracking-wider">{heading}</th>)}</tr></thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredApplications.map((app) => <tr key={app.id}>
                  <td className="px-5 py-3 whitespace-nowrap"><p className="text-sm font-bold">{app.first_name} {app.last_name}</p></td>
                  <td className="px-5 py-3 text-sm">{app.vacancy?.title || 'Unknown'}</td>
                  <td className="px-5 py-3 text-xs"><p className="flex items-center gap-1"><Mail className="w-3 h-3" />{app.email}</p>{app.phone && <p className="flex items-center gap-1"><Phone className="w-3 h-3" />{app.phone}</p>}</td>
                  <td className="px-5 py-3 text-xs whitespace-nowrap">{new Date(app.created_at).toLocaleDateString()}</td>
                  <td className="px-5 py-3 text-xs">{formatStatus(app.status)}</td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">{hiredIds.includes(app.id) ? <span className="inline-flex items-center gap-1 text-xs text-emerald-400"><CheckCircle2 className="w-3.5 h-3.5" /> Hired</span> : <div className="flex justify-end gap-2"><button type="button" onClick={() => handleReject(app.id)} disabled={actionInProgress === app.id} className="px-3 py-1.5 rounded-xl text-xs bg-rose-500/10 text-rose-400">Reject</button>{app.status !== 'offered' && <button type="button" onClick={() => handleHire(app.id, `${app.first_name} ${app.last_name}`)} disabled={actionInProgress === app.id} className="px-3 py-1.5 rounded-xl text-xs bg-emerald-500 text-white">Hire</button>}</div>}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export function StatusFilter({ tenant, currentStatus, totalByStatus, pathSuffix, baseSearchParams = '' }: { tenant: string; currentStatus?: string; totalByStatus: Record<string, number>; pathSuffix: string; baseSearchParams?: string }) {
  const statuses = ['all', 'submitted', 'under_review', 'shortlisted', 'interviewed', 'offered', 'rejected'];
  return <div className="flex items-center gap-2 overflow-x-auto pb-2">{statuses.map((status) => { const active = currentStatus === status || (!currentStatus && status === 'all'); const count = status === 'all' ? Object.values(totalByStatus).reduce((sum, value) => sum + value, 0) : totalByStatus[status] || 0; const params = [baseSearchParams, status === 'all' ? '' : `status=${status}`].filter(Boolean).join('&'); return <Link key={status} href={`/${tenant}/admin/staff/${pathSuffix}${params ? `?${params}` : ''}`} className={`px-3 py-1.5 rounded-full text-xs font-bold ${active ? 'bg-indigo-500/15 text-indigo-400' : 'border border-[hsl(var(--border))]'}`}>{formatStatus(status)} {count > 0 && `(${count})`}</Link>; })}</div>;
}

function StatPill({ label, count }: { label: string; count: number }) { return <div className="glass-card p-3 rounded-xl border border-[hsl(var(--border))] text-center"><p className="text-xs">{label}</p><p className="text-lg font-bold">{count}</p></div>; }
function formatStatus(status: string) { return status.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()); }
