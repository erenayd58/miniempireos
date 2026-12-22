import { ChevronDown } from 'lucide-react';
import { createContext, useContext, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn.ts';

interface FieldCtx { id: string; describedBy?: string; invalid: boolean }
const FieldContext = createContext<FieldCtx | null>(null);

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  /** When set, the field counts as invalid and the message is shown */
  error?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Associates the label, hint and error text with the Input, Textarea or Select inside. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldContext value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label htmlFor={id} className="text-sm font-medium text-fg">{label}</label>
        {children}
        {error ? <p id={`${id}-error`} className="text-xs text-danger">{error}</p> : hint ? <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p> : null}
      </div>
    </FieldContext>
  );
}

const control = 'w-full rounded-md border bg-raised text-base text-fg placeholder:text-faint transition-colors hover:border-line-strong focus-visible:border-accent disabled:opacity-50';
const border = (invalid: boolean) => (invalid ? 'border-danger' : 'border-line');

function useControl(invalid?: boolean) {
  const ctx = useContext(FieldContext);
  const bad = invalid ?? ctx?.invalid ?? false;
  return { id: ctx?.id, 'aria-describedby': ctx?.describedBy, 'aria-invalid': bad || undefined, bad };
}

export function Input({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const { bad, ...a11y } = useControl(invalid);
  return <input {...a11y} {...rest} className={cn(control, border(bad), 'h-8 px-2.5', className)} />;
}

export function Textarea({ className, invalid, rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  const { bad, ...a11y } = useControl(invalid);
  return <textarea rows={rows} {...a11y} {...rest} className={cn(control, border(bad), 'resize-y px-2.5 py-1.5', className)} />;
}

export function Select({ className, invalid, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  const { bad, ...a11y } = useControl(invalid);
  return (
    <span className="relative inline-flex w-full">
      <select {...a11y} {...rest} className={cn(control, border(bad), 'h-8 cursor-pointer appearance-none pl-2.5 pr-8', className)}>{children}</select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint" />
    </span>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, label, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('inline-flex items-center gap-2.5 text-base text-fg disabled:opacity-50', className)}
    >
      <span className={cn('relative h-5 w-9 shrink-0 rounded-full border transition-colors', checked ? 'border-accent bg-accent' : 'border-line-strong bg-raised')}>
        <span className={cn('absolute top-0.5 size-3.5 rounded-full transition-all', checked ? 'left-[18px] bg-accent-fg' : 'left-0.5 bg-muted')} />
      </span>
      {label}
    </button>
  );
}
