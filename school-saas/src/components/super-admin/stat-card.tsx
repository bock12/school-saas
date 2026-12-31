import Link from 'next/link';
import { cn } from '@/lib/utils';
import { type LucideIcon, TrendingUp, TrendingDown, ArrowUpRight } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  trend?: number;
  trendLabel?: string;
  accentColor?: string;
  href?: string;
  statusTone?: 'neutral' | 'positive' | 'warning' | 'danger';
  className?: string;
  delay?: number;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendLabel,
  accentColor = 'hsl(var(--accent))',
  href,
  statusTone,
  className,
  delay = 0,
}: StatCardProps) {
  const isPositive = trend !== undefined && trend > 0;
  const isNegative = trend !== undefined && trend < 0;

  const toneSubtextClass =
    statusTone === 'positive'
      ? 'text-emerald-400'
      : statusTone === 'warning'
        ? 'text-amber-400'
        : statusTone === 'danger'
          ? 'text-rose-400'
          : 'text-[hsl(var(--text-tertiary))]';

  const cardBody = (
    <div
      className={cn(
        'glass-card stat-card-gradient p-4 sm:p-5 h-full min-w-0 flex flex-col justify-between animate-fade-in transition-colors',
        href &&
          'group hover:border-[hsl(var(--border-hover))] focus-within:border-[hsl(var(--accent))]',
        className,
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between gap-2 mb-3 sm:mb-4">
        <div
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${accentColor}15` }}
        >
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" style={{ color: accentColor }} />
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          {trend !== undefined && (
            <div
              className={cn(
                'flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium tabular-nums',
                isPositive && 'bg-emerald-500/10 text-emerald-400',
                isNegative && 'bg-red-500/10 text-red-400',
                !isPositive && !isNegative && 'bg-zinc-500/10 text-zinc-400',
              )}
            >
              {isPositive ? (
                <TrendingUp className="w-3 h-3 shrink-0" />
              ) : isNegative ? (
                <TrendingDown className="w-3 h-3 shrink-0" />
              ) : null}
              <span>
                {isPositive ? '+' : ''}
                {trend}%
              </span>
            </div>
          )}
          {href && (
            <ArrowUpRight className="w-4 h-4 text-[hsl(var(--text-tertiary))] opacity-60 group-hover:opacity-100 group-hover:text-[hsl(var(--accent))] transition-all shrink-0" />
          )}
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight tabular-nums truncate">
          {value}
        </p>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-0.5 truncate">{title}</p>
        {(subtitle || trendLabel) && (
          <p className={cn('text-xs mt-1 truncate', toneSubtextClass)}>
            {trendLabel || subtitle}
          </p>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block h-full min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--accent))]"
      >
        {cardBody}
      </Link>
    );
  }

  return cardBody;
}
