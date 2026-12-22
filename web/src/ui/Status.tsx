import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn.ts';
import { t, useT } from '@/i18n/index.ts';

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const toneText: Record<Tone, string> = {
  neutral: 'text-muted',
  accent: 'text-accent-text',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
};
const toneBg: Record<Tone, string> = {
  neutral: 'bg-fg/8',
  accent: 'bg-accent/15',
  success: 'bg-success/14',
  warning: 'bg-warning/14',
  danger: 'bg-danger/14',
  info: 'bg-info/14',
};
export const toneColor: Record<Tone, string> = { neutral: 'var(--faint)', accent: 'var(--accent)', success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)', info: 'var(--info)' };
export { toneText };

interface BadgeProps {
  tone?: Tone;
  icon?: LucideIcon;
  /** Dot indicator (shown together with text so color alone never carries meaning) */
  dot?: boolean;
  className?: string;
  children: ReactNode;
}

/** Short status label. Meaning is always given in text too; color is only a helper. */
export function Badge({ tone = 'neutral', icon: Icon, dot, className, children }: BadgeProps) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-xs font-medium', toneBg[tone], toneText[tone], className)}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {Icon && <Icon size={12} aria-hidden />}
      {children}
    </span>
  );
}

export type PresenceKind = 'offline' | 'idle' | 'working' | 'waiting';
/** Evaluated at call time so it follows the current language. */
const presenceLabel = (p: PresenceKind): string => ({ offline: t('Offline'), idle: t('Idle'), working: t('Working'), waiting: t('Waiting for reply') })[p];
export const presenceText = (p: PresenceKind) => presenceLabel(p);

interface StatusDotProps {
  presence: PresenceKind;
  /** Adds a ring in the surface color around it (for use on an avatar corner) */
  ring?: boolean;
  /** Pixels; default 8 */
  size?: number;
  className?: string;
}

/** Agent status. The shape changes too: working is filled and pulsing, idle is filled, waiting is filled orange, offline is a hollow ring. */
export function StatusDot({ presence, ring, size = 8, className }: StatusDotProps) {
  useT();
  const style: Record<PresenceKind, string> = {
    working: 'bg-success text-success animate-live',
    waiting: 'bg-warning text-warning',
    idle: 'bg-info text-info',
    offline: 'border-[1.5px] border-faint bg-transparent',
  };
  return <span role="img" aria-label={presenceLabel(presence)} title={presenceLabel(presence)} style={{ width: size, height: size }} className={cn('inline-block shrink-0 rounded-full', style[presence], ring && 'outline-2 outline-surface', className)} />;
}
