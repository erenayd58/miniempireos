import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn.ts';

export interface TabItem<T extends string> { value: T; label: ReactNode; count?: number; disabled?: boolean }

interface TabsProps<T extends string> {
  value: T;
  onChange(value: T): void;
  items: TabItem<T>[];
  /** Accessible name */
  label: string;
  className?: string;
}

function useRoving<T extends string>(items: TabItem<T>[], value: T, onChange: (v: T) => void) {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const onKeyDown = (e: KeyboardEvent) => {
    const enabled = items.filter((i) => !i.disabled);
    const at = enabled.findIndex((i) => i.value === value);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const to = e.key === 'Home' ? enabled[0] : e.key === 'End' ? enabled[enabled.length - 1] : step ? enabled[(at + step + enabled.length) % enabled.length] : undefined;
    if (!to) return;
    e.preventDefault();
    onChange(to.value);
    refs.current.get(to.value)?.focus();
  };
  const ref = (v: T) => (el: HTMLButtonElement | null) => { if (el) refs.current.set(v, el); else refs.current.delete(v); };
  return { onKeyDown, ref };
}

const countCls = 'rounded-sm bg-fg/8 px-1 text-xs text-muted';

/** In-page tabs (underlined). Arrow keys move between them. */
export function Tabs<T extends string>({ value, onChange, items, label, className }: TabsProps<T>) {
  const { onKeyDown, ref } = useRoving(items, value, onChange);
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cn('flex gap-1 border-b border-line', className)}>
      {items.map((i) => {
        const active = i.value === value;
        return (
          <button
            key={i.value}
            ref={ref(i.value)}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={i.disabled}
            onClick={() => onChange(i.value)}
            className={cn('-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 px-2.5 text-base transition-colors disabled:opacity-50', active ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {i.label}
            {i.count !== undefined && <span className={countCls}>{i.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange(value: T): void;
  items: TabItem<T>[];
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Pill-shaped selector for filters and view choices. */
export function Segmented<T extends string>({ value, onChange, items, label, size = 'md', className }: SegmentedProps<T>) {
  const { onKeyDown, ref } = useRoving(items, value, onChange);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cn('inline-flex rounded-md border border-line bg-bg p-0.5', className)}>
      {items.map((i) => {
        const active = i.value === value;
        return (
          <button
            key={i.value}
            ref={ref(i.value)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={i.disabled}
            onClick={() => onChange(i.value)}
            className={cn('inline-flex items-center gap-1.5 rounded-sm px-2.5 transition-colors disabled:opacity-50', size === 'sm' ? 'h-6 text-xs' : 'h-7 text-sm', active ? 'bg-raised font-medium text-fg shadow-[0_0_0_1px_var(--line-strong)]' : 'text-muted hover:text-fg')}
          >
            {i.label}
            {i.count !== undefined && <span className={countCls}>{i.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
