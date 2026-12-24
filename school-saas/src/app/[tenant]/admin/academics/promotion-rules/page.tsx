'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { getLifecyclePolicies, type LifecyclePolicyRecord } from '@/lib/actions/graduation';

export default function PromotionRulesPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [policies, setPolicies] = useState<LifecyclePolicyRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadPolicies = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    const res = await getLifecyclePolicies(tenantSlug, 'promotion');
    if (res.success) {
      setPolicies(res.data);
      setError(null);
    } else {
      setError(res.error || 'Could not load promotion policies.');
    }
    setLoading(false);
  }, [tenantSlug]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadPolicies();
    });
    return () => {
      active = false;
    };
  }, [loadPolicies]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Promotion Rules
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Promotion rules now share the unified versioned lifecycle policy configuration alongside stage completion and formal graduation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${tenantSlug}/admin/academics/graduation-rules?type=promotion`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Create / Edit Promotion Policies
          </Link>
          <Link
            href={`/${tenantSlug}/admin/students/promotions`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
          >
            Open Promotion Engine <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg border bg-rose-500/10 border-rose-500/25 text-rose-300 text-xs font-medium">
          {error}
        </div>
      )}

      {!loading && policies.length === 0 ? (
        <div className="glass-card p-10 text-center space-y-3">
          <TrendingUp className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
            No versioned promotion policies yet
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Create a promotion policy inside Completion &amp; Graduation Policies to keep all threshold rules in one source of truth.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {policies.map((policy) => {
            const rules = policy.rule_payload;
            return (
              <div key={policy.id} className="glass-card p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-[hsl(var(--accent))]" />
                    <div>
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {policy.name}
                      </h3>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        Version {policy.version}
                        {policy.stage_code ? ` · ${policy.stage_code}` : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">Min Average</span>
                    <p className="font-bold text-[hsl(var(--text-primary))]">
                      {rules.minPercentage !== undefined ? `>= ${rules.minPercentage}%` : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">Min GPA</span>
                    <p className="font-bold text-[hsl(var(--text-primary))]">
                      {rules.minGpa !== undefined ? `>= ${rules.minGpa.toFixed(1)}` : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">Min Attendance</span>
                    <p className="font-bold text-[hsl(var(--text-primary))]">
                      {rules.minAttendance !== undefined ? `>= ${rules.minAttendance}%` : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))]">Min Credits</span>
                    <p className="font-bold text-[hsl(var(--text-primary))]">
                      {rules.minCredits !== undefined ? rules.minCredits : '—'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[hsl(var(--border)/0.5)] text-xs text-[hsl(var(--text-secondary))]">
                  {rules.compulsorySubjects && rules.compulsorySubjects.length > 0 && (
                    <p className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> Compulsory:{' '}
                      <span className="font-semibold text-[hsl(var(--text-primary))]">
                        {rules.compulsorySubjects.join(', ')}
                      </span>
                    </p>
                  )}
                  {rules.maxFailedSubjects !== undefined && (
                    <p className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" /> Max failed subjects:{' '}
                      <span className="font-semibold text-[hsl(var(--text-primary))]">
                        {rules.maxFailedSubjects}
                      </span>
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[hsl(var(--text-tertiary))] pt-1">
                    <span>Fee clearance: {rules.requireFeeClearance ? 'Required' : 'Optional'}</span>
                    <span>Malpractice hold: {rules.blockOnMalpracticeHold !== false ? 'Blocks' : 'Advisory'}</span>
                    <span>Dual control: {rules.dualControl !== false ? 'Enabled' : 'Disabled'}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
