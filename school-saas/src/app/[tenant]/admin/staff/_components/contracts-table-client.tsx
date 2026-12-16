/**
 * Contracts Table Client Component
 * Handles search filtering and interactive contract actions (renew, terminate, extend)
 */

'use client';

import { useState } from 'react';
import {
  Search, Calendar, AlertTriangle, Clock, RefreshCw, FileText, X
} from 'lucide-react';
import { reviewContract } from '@/lib/actions/staff';
import type { ExpiringContract } from '@/lib/types/staff';

interface ContractsTableClientProps {
  tenant: string;
  contracts: ExpiringContract[];
  expiringCount: number;
}

export function ContractsTableClient({
  tenant,
  contracts,
  expiringCount,
}: ContractsTableClientProps) {
  const [search, setSearch] = useState('');
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [updatedContracts, setUpdatedContracts] = useState<ExpiringContract[]>(contracts);

  const handleRenew = async (contract: ExpiringContract) => {
    setActionInProgress(contract.id);
    const result = await reviewContract(contract.id, tenant, 'renew');
    if (result.success) {
      // Contract marked for renewal - could show notification
    }
    setActionInProgress(null);
  };

  const handleTerminate = async (contractId: string, name: string) => {
    setActionInProgress(contractId);
    const result = await reviewContract(contractId, tenant, 'terminate');
    if (result.success) {
      setUpdatedContracts(prev => prev.filter(c => c.id !== contractId));
    }
    setActionInProgress(null);
  };

  const handleExtend = async (contract: ExpiringContract) => {
    setActionInProgress(contract.id);
    const result = await reviewContract(contract.id, tenant, 'extend');
    if (result.success) {
      // Contract extended - update UI
    }
    setActionInProgress(null);
  };

  const filteredContracts = updatedContracts.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.role.toLowerCase().includes(search.toLowerCase()) ||
    c.dept.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <section className="space-y-6">
      {/* Search */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search contracts by employee name, department, or position..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatPill label="Expiring & 30 Days" count={expiringCount} color="rose" />
        <StatPill label="Expiring 31-60 Days" count={filteredContracts.filter(c => c.daysLeft > 30 && c.daysLeft <= 60).length} color="amber" />
        <StatPill label="Active (60+ Days)" count={filteredContracts.filter(c => c.daysLeft > 60).length} color="emerald" />
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        {filteredContracts.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-[hsl(var(--text-tertiary))] mb-2">
              {search ? 'No contracts match your search' : 'No expiring contracts found'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Position & Dept', 'Contract Type', 'Expiration Date', 'Days Left', 'Actions'].map(h => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredContracts.map(c => (
                  <tr key={c.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {c.name}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap text-xs">
                      <p className="font-semibold text-[hsl(var(--text-primary))]">{c.role}</p>
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{c.dept}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap text-xs text-[hsl(var(--text-secondary))]">
                      {c.expiry}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap text-xs">
                      {c.daysLeft <= 30 ? (
                        <span className="text-rose-400 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> {c.daysLeft} days left
                        </span>
                      ) : c.daysLeft <= 60 ? (
                        <span className="text-amber-400 font-bold flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {c.daysLeft} days left
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-semibold">{c.daysLeft} days left</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => handleRenew(c)}
                          disabled={actionInProgress === c.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500 hover:text-white transition-all text-xs font-bold"
                        >
                          {actionInProgress === c.id ? 'Processing...' : 'Renew'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExtend(c)}
                          disabled={actionInProgress === c.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-400 hover:bg-amber-500 hover:text-white transition-all text-xs font-bold"
                        >
                          Extend
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTerminate(c.id, c.name)}
                          disabled={actionInProgress === c.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white transition-all text-xs font-bold"
                        >
                          {actionInProgress === c.id ? 'Processing...' : 'Terminate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function StatPill({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="glass-card p-3 rounded-xl border border-[hsl(var(--border))] text-center">
      <p className="text-xs text-[hsl(var(--text-tertiary))]">{label}</p>
      <p className="text-lg font-bold text-[hsl(var(--text-primary))]">{count}</p>
    </div>
  );
}