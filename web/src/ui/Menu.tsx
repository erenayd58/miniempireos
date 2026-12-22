import type { LucideIcon } from 'lucide-react';
import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn.ts';
import { Floating, type Placement } from './Floating.tsx';

export type MenuEntry =
  | { separator: true }
  | { label: ReactNode; onSelect(): void; icon?: LucideIcon; hint?: ReactNode; danger?: boolean; disabled?: boolean; /** If given, radio-style behavior: a check mark is shown */ selected?: boolean };

export interface TriggerProps {
  ref: (el: HTMLElement | null) => void;
  onClick(): void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
}

interface MenuProps {
  trigger(props: TriggerProps, open: boolean): ReactNode;
  items: MenuEntry[];
  placement?: Placement;
  /** Match the menu width to the trigger */
  matchWidth?: boolean;
  className?: string;
}

/** Dropdown menu. Arrow keys move, Enter selects, Esc closes and returns focus to the trigger. */
export function Menu({ trigger, items, placement = 'bottom-start', matchWidth, className }: MenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const listRef = useRef<HTMLDivElement | null>(null);

  const close = (refocus: boolean) => { setOpen(false); if (refocus) anchor?.focus(); };
  const buttons = () => [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];

  useEffect(() => {
    if (!open) return;
    // The overlay is hidden until measured and placed, so focus is given one frame later.
    const raf = requestAnimationFrame(() => {
      const selected = buttons().find((b) => b.getAttribute('aria-checked') === 'true');
      (selected ?? buttons()[0])?.focus();
    });
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !anchor?.contains(t)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('mousedown', onDown); };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = buttons();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
      list[to]?.focus();
    }
  };

  return (
    <>
      {trigger({ ref: setAnchor, onClick: () => setOpen((o) => !o), 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? id : undefined }, open)}
      {open && (
        <Floating anchor={anchor} placement={placement} matchWidth={matchWidth} onKeyDown={onKeyDown}>
          <div ref={listRef} id={id} role="menu" className={cn('max-h-80 min-w-44 overflow-y-auto rounded-lg bg-overlay p-1 shadow-pop', className)}>
            {items.map((item, i) => {
              if ('separator' in item) return <div key={i} role="separator" className="my-1 h-px bg-line" />;
              const Icon = item.icon;
              const radio = item.selected !== undefined;
              return (
                <button
                  key={i}
                  type="button"
                  role={radio ? 'menuitemradio' : 'menuitem'}
                  aria-checked={radio ? item.selected : undefined}
                  disabled={item.disabled}
                  tabIndex={-1}
                  onClick={() => { close(true); item.onSelect(); }}
                  className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-base transition-colors hover:bg-raised focus-visible:bg-raised focus-visible:outline-none disabled:opacity-50', item.danger ? 'text-danger' : 'text-fg')}
                >
                  {Icon && <Icon size={15} aria-hidden className={item.danger ? '' : 'text-muted'} />}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="text-xs text-faint">{item.hint}</span>}
                  {item.selected && <Check size={14} aria-hidden className="text-accent-text" />}
                </button>
              );
            })}
          </div>
        </Floating>
      )}
    </>
  );
}
