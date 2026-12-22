import { History, Loader2, MessageSquare, Play, Radio, Search, WifiOff, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Presence } from '@core/live.ts';
import type { AgentProfile } from '@core/types.ts';
import { useOwnerKey } from '@/data/approval.ts';
import { AgentAvatar, Button, Floating, Kbd, StatusDot, Textarea, Tooltip, cn, Switch } from '@/ui/index.ts';
import { t, useT } from '@/i18n/index.ts';
import type { Connection, Mode } from './types.ts';

const modes = (): { value: Mode; label: string; icon: LucideIcon; active: string; hint: string }[] => [
  { value: 'live', label: t('Live'), icon: Radio, active: 'bg-success/16 text-success', hint: t('Real-time stream') },
  { value: 'replay', label: t('Replay'), icon: History, active: 'bg-info/16 text-info', hint: t('Replay a recorded period') },
  { value: 'demo', label: t('Demo'), icon: Play, active: 'bg-accent/18 text-accent-text', hint: t('Explore with sample data; real records are not affected') },
];

/** The three modes sit side by side; the active one stands out with its own color, icon and label. */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange(mode: Mode): void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t('Working mode')} className="inline-flex rounded-md border border-line bg-bg p-0.5">
      {modes().map((m) => {
        const on = m.value === mode;
        return (
          <Tooltip key={m.value} label={m.hint} placement="bottom">
            <button
              type="button"
              aria-pressed={on}
              // Pressing Replay again while in replay goes back to period selection
              onClick={() => (!on || m.value === 'replay') && onChange(m.value)}
              className={cn('inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-sm transition-colors', on ? cn('font-medium', m.active) : 'text-muted hover:text-fg')}
            >
              <m.icon size={14} aria-hidden className={cn(on && m.value === 'live' && 'animate-live rounded-full')} />
              {m.label}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Shown in live mode only; the playback modes have no connection. */
export function ConnectionChip({ connection }: { connection: Connection }) {
  const t = useT();
  const view = {
    open: { text: t('Connected'), cls: 'text-muted', icon: <span aria-hidden className="size-2 rounded-full bg-success" /> },
    connecting: { text: t('Connecting'), cls: 'text-muted', icon: <Loader2 size={13} aria-hidden className="animate-spin-slow" /> },
    reconnecting: { text: t('Reconnecting'), cls: 'text-warning', icon: <Loader2 size={13} aria-hidden className="animate-spin-slow" /> },
    closed: { text: t('Disconnected'), cls: 'text-danger', icon: <WifiOff size={13} aria-hidden /> },
  }[connection];
  return (
    <span role="status" className={cn('inline-flex items-center gap-1.5 text-sm', view.cls)}>
      {view.icon}
      {view.text}
    </span>
  );
}

export function SearchButton({ onClick }: { onClick(): void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} className="flex h-8 w-full max-w-sm items-center gap-2 rounded-md border border-line bg-bg px-2.5 text-sm text-muted transition-colors hover:border-line-strong hover:text-fg">
      <Search size={14} aria-hidden />
      <span className="flex-1 truncate text-left">{t('Search or run a command')}</span>
      <Kbd>Ctrl K</Kbd>
    </button>
  );
}

interface LeadMessageProps {
  lead: AgentProfile | undefined;
  presence: Presence;
  disabled: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
  onSend(text: string, signed?: boolean): Promise<void>;
}

/** Quick message to the lead: a button and a popover text box. The text is kept if sending fails. */
export function LeadMessage({ lead, presence, disabled, open, onOpenChange, onSend }: LeadMessageProps) {
  const t = useT();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const registered = useOwnerKey()?.registered ?? false;
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = lead?.name ?? t('Lead');

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => boxRef.current?.querySelector('textarea')?.focus());
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (!boxRef.current?.contains(node) && !anchor?.contains(node)) onOpenChange(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('mousedown', onDown); };
  }, [open, anchor, onOpenChange]);

  const send = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(value, signed && registered);
      setSigned(false);
      setText('');
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Could not send the message.'));
    } finally {
      setBusy(false);
    }
  };

  const trigger = (
    <button
      ref={setAnchor}
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => onOpenChange(!open)}
      className="inline-flex h-8 items-center gap-2 rounded-md border border-line-strong bg-raised px-2.5 text-sm text-fg transition-colors hover:bg-overlay disabled:pointer-events-none disabled:opacity-50"
    >
      {lead ? <AgentAvatar agent={lead} size={20} presence={presence === 'offline' ? undefined : presence} decorative /> : <MessageSquare size={14} aria-hidden />}
      {t('Message {name}', { name })}
    </button>
  );

  return (
    <>
      {disabled ? <Tooltip label={t('Messages cannot be sent in replay and demo modes')} placement="bottom">{trigger}</Tooltip> : trigger}
      {open && (
        <Floating anchor={anchor} placement="bottom">
          <div ref={boxRef} role="dialog" aria-label={t('Message {name}', { name })} onKeyDown={(e) => { if (e.key === 'Escape') { onOpenChange(false); anchor?.focus(); } }} className="w-96 rounded-lg bg-overlay p-3 shadow-pop">
            <div className="mb-2 flex items-center gap-2 text-sm text-muted">
              {lead && <StatusDot presence={presence} />}
              <span>{t("The message is queued for {name} and recorded once delivered.", { name })}</span>
            </div>
            <Textarea
              aria-label={t('Message {name}', { name })}
              rows={4}
              value={text}
              placeholder={t('What do you want done?')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } }}
              invalid={Boolean(error)}
            />
            {error && <p role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
            {registered && <Switch className="mt-2 text-sm" label={t('Sign with Windows Hello (counts as approval)')} checked={signed} onChange={setSigned} />}
            <div className="mt-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs text-faint"><Kbd>Ctrl</Kbd><Kbd>Enter</Kbd> {t('send')}</span>
              <Button variant="primary" size="sm" loading={busy} disabled={!text.trim()} onClick={() => void send()}>{t('Send')}</Button>
            </div>
          </div>
        </Floating>
      )}
    </>
  );
}
