import { useSyncExternalStore } from 'react';
import { tr } from './tr.ts';

/**
 * Tiny gettext-style i18n. The English source text is the key: `t('Save')`.
 * Other languages live in a dictionary keyed by that text; a missing entry falls back to English.
 * Placeholders use `{name}`. The first argument must be a string literal so tests can check coverage.
 */
export type Locale = 'en' | 'tr';
export const LOCALES: { id: Locale; label: string }[] = [{ id: 'en', label: 'English' }, { id: 'tr', label: 'Türkçe' }];
const DICTIONARIES: Record<Locale, Record<string, string>> = { en: {}, tr };
const STORAGE_KEY = 'agent-office.locale';

function initial(): Locale {
  // `?lang=en` forces a language for this page load (screenshots, shared links) without saving it
  try {
    const forced = new URLSearchParams(location.search).get('lang');
    if (forced === 'en' || forced === 'tr') return forced;
  } catch { /* no location */ }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'tr') return saved;
  } catch { /* storage unavailable */ }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

let locale: Locale = initial();
const listeners = new Set<() => void>();
export const getLocale = (): Locale => locale;
export function setLocale(next: Locale): void {
  if (next === locale) return;
  locale = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function t(source: string, params?: Record<string, string | number>): string {
  const text = DICTIONARIES[locale][source] ?? source;
  return params ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : text;
}
/** Picks the singular or plural source text by count; `{n}` is filled in. Turkish has no plural form, so both map to one entry. */
export const tn = (n: number, one: string, other: string): string => t(n === 1 ? one : other, { n });

/** Subscribes the component to language changes and returns `t`. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getLocale);
  return t;
}
export const useLocale = (): [Locale, (l: Locale) => void] => [useSyncExternalStore(subscribe, getLocale), setLocale];
/** BCP-47 tag for Intl formatting. */
export const intlLocale = (): string => (locale === 'tr' ? 'tr-TR' : 'en-US');
