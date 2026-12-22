import { emptyLive, reduceLive, type LiveState } from '@core/live.ts';
import type { StudioEvent } from '@core/types.ts';
import { project, type StudioData } from './project.ts';

export const SPEEDS = [1, 2, 5, 10] as const;
export type Speed = (typeof SPEEDS)[number];

/** Longest real time handled in one step, so the virtual clock does not jump after sleep or a background tab. */
const MAX_STEP = 1500;
/** Silence longer than this (real ms) is skipped, jumping to just before the next event. */
const SILENCE = 6000;
const LEAD_IN = 1500;

interface Frame { data: StudioData; live: LiveState; cursor: number }
export interface PlayerOptions { events: StudioEvent[]; from: number; to: number; base: StudioData; loop?: boolean }

/**
 * Plays recorded events on a virtual clock. Events before `from` build the initial state and are not played.
 * State is never rewound; going backwards re-derives it from the initial state.
 */
export class Player {
  readonly from: number;
  readonly to: number;
  readonly loop: boolean;
  speed: Speed = 1;
  playing = false;
  skipSilence = true;
  readonly #events: StudioEvent[];
  readonly #start: Frame;
  #frame: Frame;
  #time: number;
  #real = 0;

  constructor({ events, from, to, base, loop = false }: PlayerOptions) {
    this.from = from;
    this.to = Math.max(to, from + 1);
    this.loop = loop;
    // Events imported later from a session log have a large id and an old ts: each plays at its own time, ordered by (ts, id).
    this.#events = [...new Map(events.map((e) => [e.id, e])).values()].filter((e) => e.ts <= this.to).sort((a, b) => a.ts - b.ts || a.id - b.id);
    const first = this.#events.findIndex((e) => e.ts >= from);
    this.#start = this.#fold({ data: base, live: emptyLive(), cursor: 0 }, first < 0 ? this.#events.length : first);
    this.#frame = this.#start;
    this.#time = from;
  }

  get data() { return this.#frame.data; }
  get live() { return this.#frame.live; }
  get ended() { return this.#time >= this.to; }
  /** Events processed so far, including those that built the initial state. */
  get applied() { return this.#events.slice(0, this.#frame.cursor); }
  /** Only the events of the played range (for timeline markers). */
  get period() { return this.#events.slice(this.#start.cursor); }

  /** Continuous virtual clock that also counts the time since the last step. */
  timeAt(real: number): number {
    return this.playing ? Math.min(this.to, this.#time + Math.min(Math.max(0, real - this.#real), MAX_STEP) * this.speed) : this.#time;
  }
  play(real: number) {
    if (this.ended) this.seek(this.from);
    this.#real = real;
    this.playing = true;
  }
  pause(real: number) {
    const due = this.tick(real);
    this.playing = false;
    return due;
  }
  setSpeed(speed: Speed, real: number) {
    const due = this.tick(real);
    this.speed = speed;
    return due;
  }

  /** Advances the virtual clock and returns the events due in this step. */
  tick(real: number): StudioEvent[] {
    if (!this.playing) return [];
    let time = this.timeAt(real);
    this.#real = real;
    const end = this.#cursorAt(time);
    const due = this.#events.slice(this.#frame.cursor, end);
    if (due.length) this.#frame = this.#fold(this.#frame, end);
    else if (this.skipSilence) {
      const next = this.#events[this.#frame.cursor]?.ts ?? this.to;
      if (next - time > SILENCE * this.speed) time = next - LEAD_IN * this.speed;
    }
    this.#time = time;
    if (this.ended) this.playing = false;
    return due;
  }

  /** Does not change the play state; if playing, `real` refreshes the clock reference. */
  seek(target: number, real?: number): void {
    const time = Math.min(this.to, Math.max(this.from, target));
    const end = this.#cursorAt(time);
    this.#frame = this.#fold(end < this.#frame.cursor ? this.#start : this.#frame, end);
    this.#time = time;
    if (real !== undefined && this.playing) this.#real = real;
  }

  #cursorAt(time: number): number {
    let low = this.#start?.cursor ?? 0;
    let high = this.#events.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if ((this.#events[mid] as StudioEvent).ts <= time) low = mid + 1; else high = mid;
    }
    return low;
  }
  #fold(frame: Frame, end: number): Frame {
    let { data, live } = frame;
    for (let i = frame.cursor; i < end; i++) {
      const e = this.#events[i] as StudioEvent;
      data = project(data, e);
      live = reduceLive(live, e);
    }
    return { data, live, cursor: end };
  }
}
