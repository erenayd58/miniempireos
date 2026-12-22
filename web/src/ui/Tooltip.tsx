import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Floating, type Placement } from './Floating.tsx';

interface TooltipProps {
  label: ReactNode;
  children: ReactNode;
  placement?: Placement;
  /** Show delay (ms) */
  delay?: number;
  disabled?: boolean;
}

/** Short explanation on hover or focus. The real label must also be given as the accessible name. */
export function Tooltip({ label, children, placement = 'top', delay = 350, disabled }: TooltipProps) {
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number>(undefined);
  const id = useId();

  const show = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(true), delay); };
  const hide = () => { window.clearTimeout(timer.current); setOpen(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (disabled) return <>{children}</>;
  return (
    <span ref={setAnchor} className="inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onMouseDown={hide} aria-describedby={open ? id : undefined}>
      {children}
      {open && (
        <Floating anchor={(anchor?.firstElementChild as HTMLElement | null) ?? anchor} placement={placement} id={id} role="tooltip" interactive={false} className="max-w-64 rounded-md bg-overlay px-2 py-1 text-xs text-fg shadow-pop">
          {label}
        </Floating>
      )}
    </span>
  );
}
