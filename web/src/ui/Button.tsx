import type { LucideIcon } from 'lucide-react';
import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn.ts';
import { Tooltip } from './Tooltip.tsx';
import type { Placement } from './Floating.tsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const base = 'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50';
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
  secondary: 'border border-line-strong bg-raised text-fg hover:bg-overlay',
  ghost: 'text-muted hover:bg-raised hover:text-fg',
  danger: 'bg-danger text-danger-fg hover:opacity-90',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  /** Loading: the button is locked and keeps its width */
  loading?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cn(base, variants[variant], size === 'sm' ? 'h-7 px-2.5 text-sm' : 'h-8 px-3 text-base', className)} {...rest}>
      {loading ? <Loader2 size={14} className="animate-spin-slow" aria-hidden /> : Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden />}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  /** Accessible name and tooltip text; required */
  label: string;
  icon: LucideIcon;
  variant?: Exclude<Variant, 'primary'>;
  size?: Size;
  /** For on/off buttons */
  pressed?: boolean;
  tooltip?: Placement | false;
  badge?: ReactNode;
}

export function IconButton({ label, icon: Icon, variant = 'ghost', size = 'md', pressed, tooltip = 'bottom', className, badge, type = 'button', ...rest }: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      aria-pressed={pressed}
      className={cn(base, 'relative', variants[variant], size === 'sm' ? 'size-7' : 'size-8', pressed && 'bg-raised text-fg', className)}
      {...rest}
    >
      <Icon size={size === 'sm' ? 15 : 16} aria-hidden />
      {badge}
    </button>
  );
  return tooltip ? <Tooltip label={label} placement={tooltip}>{button}</Tooltip> : button;
}
