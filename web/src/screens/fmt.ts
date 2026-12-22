import type { Stance, TaskStatus } from '@core/types.ts';
import { intlLocale, t } from '@/i18n/index.ts';

type Tone = 'success' | 'danger' | 'info' | 'warning' | 'neutral';
export const stances = (): Record<Stance, { label: string; tone: Tone }> => ({
  support: { label: t('Supports'), tone: 'success' },
  object: { label: t('Objects'), tone: 'danger' },
  alternative: { label: t('Alternative'), tone: 'info' },
  question: { label: t('Question'), tone: 'warning' },
  info: { label: t('Info'), tone: 'neutral' },
});
export const confidences = () => ({ low: t('Low confidence'), medium: t('Medium confidence'), high: t('High confidence') }) as const;
export const levels = () => ({ low: t('Low'), medium: t('Medium'), high: t('High') }) as const;
export const MOVABLE: TaskStatus[] = ['backlog', 'todo', 'in_progress'];

// Formatters are cached per locale so a language switch picks up the right one.
const formatters = new Map<string, Intl.DateTimeFormat>();
function dateFormat(kind: 'clock' | 'day' | 'full'): Intl.DateTimeFormat {
  const key = `${intlLocale()}:${kind}`;
  let f = formatters.get(key);
  if (!f) {
    const time = { hour: '2-digit', minute: '2-digit' } as const;
    const date = { day: 'numeric', month: 'short' } as const;
    f = new Intl.DateTimeFormat(intlLocale(), kind === 'clock' ? time : kind === 'day' ? date : { ...date, ...time });
    formatters.set(key, f);
  }
  return f;
}
export const fmtClock = (ts: number) => dateFormat('clock').format(ts);
export const fmtDay = (ts: number) => dateFormat('day').format(ts);
export const fmtFull = (ts: number) => dateFormat('full').format(ts);

export function fmtDuration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return t('{n} s', { n: Math.max(1, Math.round(ms / 1000)) });
  if (m < 60) return t('{n} min', { n: m });
  return t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 });
}
export const fmtNumber = (n: number) => new Intl.NumberFormat(intlLocale()).format(Math.round(n));
export const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? t('{n} K', { n: (n / 1e3).toFixed(0) }) : String(n));
export const fmtUsd = (n: number) => `$${n.toFixed(n < 10 ? 2 : 0)}`;
