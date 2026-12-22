import { useCallback, useState } from 'react';

export type Theme = 'dark' | 'light';
const KEY = 'studio.theme';

/** The theme lives on `<html data-theme>` and is persisted in the browser. The initial value is set by the script in index.html. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch { /* private window: preference cannot be stored */ }
    setTheme(next);
  }, [theme]);
  return [theme, toggle];
}
