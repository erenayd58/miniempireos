import { AlertTriangle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { cn } from './cn.ts';
import { useT } from '@/i18n/index.ts';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Empty state: says what this is, why it is empty and what can be done. */
export function EmptyState({ icon: Icon, title, text, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)}>
      {Icon && <span className="grid size-10 place-items-center rounded-full bg-raised text-muted"><Icon size={18} aria-hidden /></span>}
      <div className="flex max-w-sm flex-col gap-1">
        <h3 className="text-base font-medium text-fg">{title}</h3>
        {text && <p className="text-sm text-muted">{text}</p>}
      </div>
      {action}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  text?: ReactNode;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({ title, text, onRetry, className }: ErrorStateProps) {
  const t = useT();
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)}>
      <span className="grid size-10 place-items-center rounded-full bg-danger/14 text-danger"><AlertTriangle size={18} aria-hidden /></span>
      <div className="flex max-w-sm flex-col gap-1">
        <h3 className="text-base font-medium text-fg">{title ?? t('Something went wrong')}</h3>
        {text && <p className="text-sm text-muted">{text}</p>}
      </div>
      {onRetry && <Button onClick={onRetry}>{t('Try again')}</Button>}
    </div>
  );
}

interface SkeletonProps {
  /** Number of text lines; if omitted, a single block sized by `className` is drawn */
  lines?: number;
  className?: string;
}

export function Skeleton({ lines, className }: SkeletonProps) {
  const t = useT();
  const block = 'animate-shimmer rounded-sm bg-fg/10';
  if (!lines) return <div role="status" aria-label={t('Loading')} className={cn(block, 'h-4', className)} />;
  return (
    <div role="status" aria-label={t('Loading')} className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: lines }, (_, i) => <div key={i} className={cn(block, 'h-3.5')} style={{ width: i === lines - 1 && lines > 1 ? '60%' : '100%' }} />)}
    </div>
  );
}
