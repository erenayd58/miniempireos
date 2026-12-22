import { useEffect, useRef, useState } from 'react';
import type { UsageReport } from '@core/api.ts';
import type { StudioEvent } from '@core/types.ts';
import { studio, useStudio } from '@/data/index.ts';

/** Passes the value on at most every `ms`. Not a debounce: refreshes are not starved by a steady stream of events. */
function useThrottled<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value);
  const at = useRef(0);
  useEffect(() => {
    const timer = setTimeout(() => { at.current = Date.now(); setOut(value); }, Math.max(0, at.current + ms - Date.now()));
    return () => clearTimeout(timer);
  }, [value, ms]);
  return out;
}

export interface Loaded<T> { value: T | null; failed: boolean }

/** Reloads from scratch when `key` changes and silently when `tick` changes. */
export function useLoad<T>(key: string, tick: unknown, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; value: T | null; failed: boolean }>({ key, value: null, failed: false });
  useEffect(() => {
    let off = false;
    load().then(
      (value) => { if (!off) setState({ key, value, failed: false }); },
      () => { if (!off) setState((s) => ({ key, value: s.key === key ? s.value : null, failed: true })); },
    );
    return () => { off = true; };
    // `load` is recreated on every render; `key` defines its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);
  return state.key === key ? state : { value: null, failed: false };
}

/** Record query; `studio.history` handles the mode differences. Refreshes as new events arrive. */
export function useHistory(q: Parameters<typeof studio.history>[0]): Loaded<StudioEvent[]> {
  const last = useThrottled(useStudio((s) => s.live.lastEventId), 1500);
  const epoch = useStudio((s) => s.epoch);
  return useLoad(`${epoch}:${JSON.stringify(q)}`, last, () => studio.history(q));
}

/** Usage accumulates independently of the event stream, so it also refreshes on a timer. */
export function useUsage(days: number): Loaded<UsageReport> {
  const mode = useStudio((s) => s.mode);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 15_000);
    return () => clearInterval(timer);
  }, []);
  return useLoad(`${mode}:${days}`, tick, () => studio.usage(days));
}
