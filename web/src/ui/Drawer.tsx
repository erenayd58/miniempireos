import { X } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { IconButton } from './Button.tsx';
import { cn } from './cn.ts';
import { useT } from '@/i18n/index.ts';

interface DrawerProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Left of the title (like an avatar) */
  leading?: ReactNode;
  /** Right of the title row, next to the close button */
  actions?: ReactNode;
  onClose(): void;
  className?: string;
  children: ReactNode;
}

/**
 * Right-hand detail panel. Not modal: the list or scene behind it stays usable.
 * Its width and position (a side column or overlapping the scene) come from the AppShell `panel` slot.
 */
export function Drawer({ title, subtitle, leading, actions, onClose, className, children }: DrawerProps) {
  const t = useT();
  const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
  const ref = useRef<HTMLElement>(null);
  // On open, focus moves to the panel (Esc and Tab work from here); on close it returns to the trigger.
  useEffect(() => {
    const panel = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (previous?.matches('input, textarea, select')) return;
    panel?.focus({ preventScroll: true });
    return () => { const now = document.activeElement; if (!now || now === document.body || panel?.contains(now)) previous?.focus(); };
  }, []);
  return (
    <aside ref={ref} tabIndex={-1} aria-label={typeof title === 'string' ? title : t('Detail panel')} onKeyDown={onKeyDown} className={cn('flex h-full min-h-0 flex-col bg-surface focus-visible:outline-none', className)}>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        {leading}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold leading-6">{title}</h2>
          {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
        </div>
        {actions}
        <IconButton label={t('Close panel')} icon={X} size="sm" onClick={onClose} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </aside>
  );
}
