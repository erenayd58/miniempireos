import type { ReactNode } from 'react';
import { cn } from './cn.ts';
import { toneText, type Tone } from './Status.tsx';

interface PanelProps {
  title?: ReactNode;
  actions?: ReactNode;
  /** Content padding; turned off for lists and tables */
  padded?: boolean;
  className?: string;
  children: ReactNode;
}

/** Single-level surface. Do not nest cards in it; use Row and lines to separate. */
export function Panel({ title, actions, padded = true, className, children }: PanelProps) {
  return (
    <section className={cn('overflow-hidden rounded-lg border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="text-sm font-medium text-fg">{title}</h2>
          {actions && <div className="flex items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={cn(padded && 'p-4')}>{children}</div>
    </section>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex items-start justify-between gap-4 pb-5', className)}>
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-base text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

interface SectionProps {
  title: ReactNode;
  count?: number;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** In-page section with a heading (no box). */
export function Section({ title, count, actions, className, children }: SectionProps) {
  return (
    <section className={cn('flex flex-col gap-2', className)}>
      <header className="flex h-7 items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted">
          {title}
          {count !== undefined && <span className="rounded-sm bg-fg/8 px-1.5 text-xs text-muted">{count}</span>}
        </h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

interface RowProps {
  onClick?: () => void;
  selected?: boolean;
  className?: string;
  children: ReactNode;
}

/** List row. With `onClick` it becomes a button and is keyboard accessible. */
export function Row({ onClick, selected, className, children }: RowProps) {
  const cls = cn('flex w-full items-center gap-3 px-3 py-2 text-left', onClick && 'transition-colors hover:bg-raised', selected && 'bg-raised', className);
  return onClick ? (
    <button type="button" onClick={onClick} aria-current={selected || undefined} className={cls}>{children}</button>
  ) : (
    <div className={cls}>{children}</div>
  );
}

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  className?: string;
}

/** A single number and its label. Large value, dim label; numbers use tabular widths. */
export function Stat({ label, value, hint, tone = 'neutral', className }: StatProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="truncate text-xs text-muted">{label}</span>
      <span className={cn('text-2xl font-semibold tracking-tight', tone === 'neutral' ? 'text-fg' : toneText[tone])}>{value}</span>
      {hint && <span className="truncate text-xs text-faint">{hint}</span>}
    </div>
  );
}

interface MeterProps {
  value: number;
  max: number;
  tone?: Tone;
  label: string;
  className?: string;
}

const meterFill: Record<Tone, string> = { neutral: 'bg-muted', accent: 'bg-accent', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger', info: 'bg-info' };

export function Meter({ value, max, tone = 'accent', label, className }: MeterProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cn('h-1.5 w-full overflow-hidden rounded-full bg-fg/10', className)}>
      <div className={cn('h-full rounded-full transition-[width]', meterFill[tone])} style={{ width: `${ratio * 100}%` }} />
    </div>
  );
}
