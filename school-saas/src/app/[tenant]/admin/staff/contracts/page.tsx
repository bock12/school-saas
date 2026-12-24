/**
 * Employment Contracts Page - Server Component
 * Displays expiring contracts with real data from teachers table
 */

import Link from 'next/link';
import { Plus, AlertTriangle } from 'lucide-react';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getExpiringContracts } from '@/lib/actions/staff';
import { HCMHeader } from '../_components/hcm-header';
import { ContractsTableClient } from '../_components/contracts-table-client';
import type { ExpiringContract } from '@/lib/types/staff';

export const dynamic = 'force-dynamic';

export default async function ContractsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  if (!tenant) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch expiring contracts from server
  const { contracts } = await getExpiringContracts(school.id, 30, 20);

  const expiringCount = contracts.length;
  const today = new Date();

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title="Employment Contracts & Compliance"
        subtitle="Track employment terms, contract expiration dates, signed compliance documents, and renewal deadlines."
        badge={`${expiringCount} Expiring Soon`}
        actionButton={
          <div className="flex items-center gap-2">
            <Link
              href={`/${tenant}/admin/staff/documents`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Contract</span>
            </Link>
          </div>
        }
      />

      {/* Compliance Alert Banner for Expiring Contracts */}
      {expiringCount > 0 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-500/15 via-rose-500/10 to-transparent border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
                {expiringCount} Staff Contracts Expiring within 30 Days
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                Renewal discussions or termination notices must be issued per labor compliance policies.
              </p>
            </div>
          </div>
          <a
            href="#contracts-table"
            className="px-3.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors shrink-0 self-start sm:self-auto"
          >
            Review Renewals
          </a>
        </div>
      )}

      <div id="contracts-table">
        {/* Contracts Table - passes data and action server to client */}
        <ContractsTableClient
          tenant={tenant}
          contracts={contracts as ExpiringContract[]}
          expiringCount={expiringCount}
        />
      </div>
    </div>
  );
}