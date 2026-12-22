import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { IconButton } from './Button.tsx';
import { DUR, EASE } from './motion.ts';
import { toneText, type Tone } from './Status.tsx';
import { useT } from '@/i18n/index.ts';

interface ToastItem { id: number; text: string; tone: Tone }
let items: ToastItem[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function dismissToast(id: number): void {
  items = items.filter((item) => item.id !== id);
  emit();
}

/** Short feedback. Error messages stay longer. `Toaster` is mounted once in the shell. */
export function toast(text: string, tone: Tone = 'neutral'): number {
  const id = next++;
  items = [...items.slice(-3), { id, text, tone }];
  emit();
  window.setTimeout(() => dismissToast(id), tone === 'danger' ? 8000 : 4000);
  return id;
}

const icons: Record<Tone, LucideIcon> = { neutral: Info, accent: Info, info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle };

export function Toaster() {
  const t = useT();
  const list = useSyncExternalStore(subscribe, () => items);
  return (
    <MotionConfig reducedMotion="user">
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-80 flex-col gap-2">
        <AnimatePresence initial={false}>
          {list.map((item) => {
            const Icon = icons[item.tone];
            return (
              <motion.div
                key={item.id}
                layout
                role={item.tone === 'danger' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: DUR.slow, ease: EASE }}
                className="pointer-events-auto flex items-start gap-2.5 rounded-lg bg-overlay py-2.5 pl-3 pr-1.5 shadow-pop"
              >
                <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${toneText[item.tone]}`} />
                <p className="min-w-0 flex-1 text-base text-fg">{item.text}</p>
                <IconButton label={t('Close')} icon={X} size="sm" tooltip={false} onClick={() => dismissToast(item.id)} />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
