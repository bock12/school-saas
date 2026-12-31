'use client';

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { CalendarCheck, TrendingUp, Wallet, ArrowRight } from 'lucide-react';
import Link from 'next/link';

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `$${Math.round(amount).toLocaleString()}`;
  }
}

function formatCompactMoney(amount: number, currency: string): string {
  if (amount === 0) return formatMoney(0, currency);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(amount);
  } catch {
    return `$${Math.round(amount / 1000)}k`;
  }
}

function AttendanceTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number; payload?: { present?: number; marked?: number } }>;
  label?: string;
}) {
  if (active && payload && payload.length) {
    const point = payload[0];
    const marked = point.payload?.marked ?? 0;
    const present = point.payload?.present ?? 0;
    return (
      <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 shadow-lg">
        <p className="text-xs font-medium text-[hsl(var(--text-primary))]">{label}</p>
        {marked > 0 ? (
          <>
            <p className="text-xs text-emerald-400 tabular-nums">{point.value}% attendance</p>
            <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
              {present} / {marked} students present
            </p>
          </>
        ) : (
          <p className="text-xs text-[hsl(var(--text-tertiary))]">No attendance marked</p>
        )}
      </div>
    );
  }
  return null;
}

function FeeTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ value: number; name: string }>;
  label?: string;
  currency: string;
}) {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 shadow-lg">
        <p className="text-xs font-medium text-[hsl(var(--text-primary))] mb-1">{label}</p>
        {payload.map((p, i) => (
          <p
            key={i}
            className={`text-xs tabular-nums ${p.name === 'collected' ? 'text-emerald-400' : 'text-amber-400'}`}
          >
            {p.name === 'collected' ? 'Collected' : 'Pending'}: {formatMoney(p.value, currency)}
          </p>
        ))}
      </div>
    );
  }
  return null;
}

interface DashboardChartsProps {
  attendanceData: Array<{ day: string; rate: number; present?: number; marked?: number }>;
  weeklyAverage: number | null;
  hasAttendanceData: boolean;
  feeData: Array<{ month: string; collected: number; pending: number }>;
  hasFeeData: boolean;
  currency: string;
  basePath: string;
}

export function DashboardCharts({
  attendanceData,
  weeklyAverage,
  hasAttendanceData,
  feeData,
  hasFeeData,
  currency,
  basePath,
}: DashboardChartsProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Attendance Chart */}
      <div className="glass-card p-4 sm:p-5 min-w-0 animate-fade-in" style={{ animationDelay: '180ms' }}>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Weekly Attendance
            </h2>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
              Last 7 days student attendance rate
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium tabular-nums ${
                weeklyAverage !== null
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              {weeklyAverage !== null ? `${weeklyAverage}% 7-day avg` : 'No records yet'}
            </div>
            <Link
              href={`${basePath}/attendance`}
              className="text-xs font-medium text-[hsl(var(--accent))] hover:underline inline-flex items-center gap-1 py-1"
            >
              Register <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {!hasAttendanceData ? (
          <div className="h-[220px] sm:h-[240px] flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[hsl(var(--border))] px-4">
            <CalendarCheck className="w-8 h-8 text-[hsl(var(--text-tertiary))] opacity-60 mb-2" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No attendance marked in the past 7 days
            </p>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 max-w-xs">
              Once teachers submit daily class attendance, the 7-day trend will appear here automatically.
            </p>
            <Link
              href={`${basePath}/attendance`}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
            >
              Open attendance register <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        ) : (
          <div className="w-full min-w-0 h-[220px] sm:h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="attendanceGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(142, 71%, 45%)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(142, 71%, 45%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 15%)" vertical={false} />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: 'hsl(0, 0%, 52%)' }}
                />
                <YAxis
                  domain={[0, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: 'hsl(0, 0%, 52%)' }}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<AttendanceTooltip />} />
                <Area
                  type="monotone"
                  dataKey="rate"
                  stroke="hsl(142, 71%, 45%)"
                  strokeWidth={2}
                  fill="url(#attendanceGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Fee Collection Chart */}
      <div className="glass-card p-4 sm:p-5 min-w-0 animate-fade-in" style={{ animationDelay: '220ms' }}>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Fee Collection
            </h2>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
              Monthly collected vs pending ({currency})
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-[11px] text-[hsl(var(--text-tertiary))]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Collected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/75" />
                Pending
              </span>
            </div>
            <Link
              href={`${basePath}/bursary`}
              className="text-xs font-medium text-[hsl(var(--accent))] hover:underline inline-flex items-center gap-1 py-1"
            >
              Open Bursary <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {!hasFeeData ? (
          <div className="h-[220px] sm:h-[240px] flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[hsl(var(--border))] px-4">
            <Wallet className="w-8 h-8 text-[hsl(var(--text-tertiary))] opacity-60 mb-2" />
            <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
              No fee transactions in the past 6 months
            </p>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 max-w-xs">
              Issue student invoices or record fee payments in Bursary to track monthly collections.
            </p>
            <Link
              href={`${basePath}/bursary`}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
            >
              Go to Bursary <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        ) : (
          <div className="w-full min-w-0 h-[220px] sm:h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={feeData} barGap={4} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 15%)" vertical={false} />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: 'hsl(0, 0%, 52%)' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tick={{ fontSize: 11, fill: 'hsl(0, 0%, 52%)' }}
                  tickFormatter={(v) => formatCompactMoney(Number(v), currency)}
                />
                <Tooltip content={<FeeTooltip currency={currency} />} />
                <Bar
                  dataKey="collected"
                  fill="hsl(142, 71%, 45%)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="pending"
                  fill="hsl(38, 92%, 50%)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  opacity={0.75}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
