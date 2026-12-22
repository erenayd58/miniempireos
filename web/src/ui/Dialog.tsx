import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './Button.tsx';
import { cn } from './cn.ts';
import { DUR, EASE } from './motion.ts';
import { useT } from '@/i18n/index.ts';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Moves focus inside on open, keeps Tab cycling inside, and restores focus on close. */
function useFocusTrap(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) (root.querySelector<HTMLElement>('[data-autofocus]') ?? root.querySelector<HTMLElement>(FOCUSABLE) ?? root).focus();
    // If focus was given elsewhere (e.g. a palette action opened a box), leave it alone.
    return () => { const now = document.activeElement; if (!now || now === document.body || root?.contains(now)) previous?.focus(); };
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
    if (e.key !== 'Tab' || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) { e.preventDefault(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return { ref, onKeyDown };
}

interface DialogProps {
  open: boolean;
  onClose(): void;
  title?: ReactNode;
  /** Accessible name when there is no `title` */
  label?: string;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** `top`: windows that open from the top, like the command palette */
  placement?: 'center' | 'top';
  children: ReactNode;
}

const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' };

function Modal({ onClose, title, label, footer, size = 'md', placement = 'center', children }: Omit<DialogProps, 'open'>) {
  const t = useT();
  const trap = useFocusTrap(onClose);
  const titleId = useId();
  return (
    <motion.div
      className={cn('fixed inset-0 z-50 flex justify-center bg-scrim p-4', placement === 'top' ? 'items-start pt-[14vh]' : 'items-center')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: DUR.base, ease: EASE }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={trap.ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : label}
        tabIndex={-1}
        onKeyDown={trap.onKeyDown}
        className={cn('flex max-h-[80vh] w-full flex-col overflow-hidden rounded-lg bg-overlay shadow-pop', sizes[size])}
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 4, scale: 0.99 }}
        transition={{ duration: DUR.slow, ease: EASE }}
      >
        {title && (
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            <IconButton label={t('Close')} icon={X} size="sm" onClick={onClose} />
          </header>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
      </motion.div>
    </motion.div>
  );
}

/** Modal window. Esc and an outside click close it; focus stays inside. */
export function Dialog({ open, ...rest }: DialogProps) {
  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>{open && <Modal {...rest} />}</AnimatePresence>
    </MotionConfig>,
    document.body,
  );
}
