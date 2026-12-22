import { useSyncExternalStore } from 'react';
import { intlLocale, t, useT } from '@/i18n/index.ts';

const listeners = new Set<() => void>();
let tick = Date.now();
let timer: number | undefined;
const subscribe = (l: () => void) => {
  listeners.add(l);
  if (listeners.size === 1) timer = window.setInterval(() => { tick = Date.now(); for (const f of listeners) f(); }, 30_000);
  return () => { listeners.delete(l); if (listeners.size === 0) window.clearInterval(timer); };
};

/** Formatters are cached per locale, so switching the language picks up new ones. */
const formatters = new Map<string, { date: Intl.DateTimeFormat; full: Intl.DateTimeFormat }>();
const formatter = () => {
  const locale = intlLocale();
  let found = formatters.get(locale);
  if (!found) {
    found = { date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }), full: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }) };
    formatters.set(locale, found);
  }
  return found;
};

/** "just now", "5 min ago", "3 h ago", "2 d ago"; a date if older than a week. */
export function formatRelative(ts: number, now: number): string {
  const diff = now - ts;
  const s = Math.abs(diff) / 1000;
  const past = diff >= 0;
  if (s < 45) return past ? t('just now') : t('in a moment');
  if (s < 3600) { const n = Math.round(s / 60); return past ? t('{n} min ago', { n }) : t('in {n} min', { n }); }
  if (s < 86_400) { const n = Math.round(s / 3600); return past ? t('{n} h ago', { n }) : t('in {n} h', { n }); }
  if (s < 7 * 86_400) { const n = Math.round(s / 86_400); return past ? t('{n} d ago', { n }) : t('in {n} d', { n }); }
  return formatter().date.format(ts);
}

interface RelativeTimeProps {
  ts: number;
  /** In replay and demo modes "now" is the playback time; when given, the timer does not run. */
  now?: number;
  className?: string;
}

export function RelativeTime({ ts, now, className }: RelativeTimeProps) {
  useT();
  const clock = useSyncExternalStore(subscribe, () => tick);
  return <time dateTime={new Date(ts).toISOString()} title={formatter().full.format(ts)} className={className}>{formatRelative(ts, now ?? Math.max(clock, ts - 1))}</time>;
}
