'use client';

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { BarChart3, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export interface CommTrendPoint {
  date: string;
  label: string;
  total: number;
  delivered?: number;
  failed?: number;
}

function DeliveryTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; payload?: CommTrendPoint }>;
  label?: string;
}) {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload;
  return (
    <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 shadow-lg">
      <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">{label}</p>
      <p className="text-xs text-[hsl(var(--accent))] tabular-nums mt-0.5">
        {payload[0].value} total dispatches
      </p>
      {pt?.delivered !== undefined && (
        <p className="text-[11px] text-emerald-400 tabular-nums">{pt.delivered} delivered</p>
      )}
      {(pt?.failed ?? 0) > 0 && (
        <p className="text-[11px] text-rose-400 tabular-nums">{pt?.failed} failed</p>
      )}
    </div>
  );
}

interface CommunicationTrendChartProps {
  trend: CommTrendPoint[];
  loading: boolean;
  broadcastHref: string;
}

export function CommunicationTrendChart({
  trend,
  loading,
  broadcastHref,
}: CommunicationTrendChartProps) {
  const hasVolume = trend.some((pt) => pt.total > 0);

  if (loading) {
    return (
      <div className="h-[220px] sm:h-[240px] flex items-center justify-center rounded-xl border border-dashed border-[hsl(var(--border))] text-xs text-[hsl(var(--text-tertiary))]">
        Loading 7-day delivery volume...
      </div>
    );
  }

  if (!hasVolume) {
    return (
      <div className="h-[220px] sm:h-[240px] flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[hsl(var(--border))] px-4">
        <BarChart3 className="w-8 h-8 text-[hsl(var(--text-tertiary))] opacity-60 mb-2" />
        <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
          No dispatches in the past 7 days
        </p>
        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 max-w-xs">
          Send an SMS, email, or multi-channel broadcast to view live daily delivery trends here.
        </p>
        <Link
          href={broadcastHref}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
        >
          Send a broadcast <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 h-[220px] sm:h-[240px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="commTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.32} />
              <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 18%)" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: 'hsl(0, 0%, 55%)' }}
          />
          <YAxis
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: 'hsl(0, 0%, 55%)' }}
          />
          <Tooltip content={<DeliveryTooltip />} />
          <Area
            type="monotone"
            dataKey="total"
            stroke="hsl(var(--accent))"
            strokeWidth={2}
            fill="url(#commTrendGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
