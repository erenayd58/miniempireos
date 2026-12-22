import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { studio, type EventListener, type StudioState } from './studio.ts';

/** Reads from the store with a selector. The selector must return a stable reference (no new objects or arrays). */
export function useStudio<T>(selector: (state: StudioState) => T): T {
  return useStore(studio.store, selector);
}

/**
 * Real or virtual clock by mode (epoch ms): Date.now() live, the player's virtual clock in replay and demo.
 * `intervalMs` is the refresh rate; for office animation read `studio.now()` per frame instead.
 */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => studio.now());
  useEffect(() => {
    setNow(studio.now());
    const timer = setInterval(() => setNow(studio.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * Called for every event that is played or arrives live; not for history loaded at start.
 * The returned function unsubscribes. Use it inside `useEffect` in components.
 */
export const subscribeEvents = (listener: EventListener): (() => void) => studio.subscribeEvents(listener);
