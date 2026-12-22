import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn.ts';

export type Placement = 'top' | 'bottom' | 'right' | 'bottom-start' | 'top-start' | 'bottom-end';
const GAP = 6;
const EDGE = 8;

interface FloatingProps {
  anchor: HTMLElement | null;
  placement?: Placement;
  children: ReactNode;
  className?: string;
  id?: string;
  role?: string;
  /** Overlay that ignores click and focus events (tooltip) or receives them (menu) */
  interactive?: boolean;
  /** Match the anchor's width (dropdown list) */
  matchWidth?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

/** Portaled overlay placed next to the anchor without overflowing the window edge. Used by menus, tooltips and dropdowns. */
export function Floating({ anchor, placement = 'bottom-start', children, className, id, role, interactive = true, matchWidth, onKeyDown }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!anchor || !el) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let side = placement.startsWith('top') ? 'top' : placement === 'right' ? 'right' : 'bottom';
      if (side === 'bottom' && a.bottom + GAP + h > vh - EDGE && a.top - GAP - h > EDGE) side = 'top';
      else if (side === 'top' && a.top - GAP - h < EDGE && a.bottom + GAP + h < vh - EDGE) side = 'bottom';
      let left: number;
      let top: number;
      if (side === 'right') { left = a.right + GAP; top = a.top + a.height / 2 - h / 2; }
      else {
        top = side === 'top' ? a.top - GAP - h : a.bottom + GAP;
        left = placement.endsWith('start') ? a.left : placement.endsWith('end') ? a.right - w : a.left + a.width / 2 - w / 2;
      }
      setPos({ left: Math.max(EDGE, Math.min(left, vw - w - EDGE)), top: Math.max(EDGE, Math.min(top, vh - h - EDGE)) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor, placement, children]);

  return createPortal(
    <div
      ref={ref}
      id={id}
      role={role}
      onKeyDown={onKeyDown}
      style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', minWidth: matchWidth && anchor ? anchor.offsetWidth : undefined }}
      className={cn('z-[70]', !interactive && 'pointer-events-none', className)}
    >
      {children}
    </div>,
    document.body,
  );
}
