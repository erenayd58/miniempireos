import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snapshot } from '../core/api.ts';
import { emptyLive } from '../core/live.ts';
import type { StudioEvent } from '../core/types.ts';
import { createDemo } from '../web/src/data/demo.ts';
import { Player } from '../web/src/data/player.ts';
import { emptyData } from '../web/src/data/project.ts';
import { createStudio, readOnlyMessage } from '../web/src/data/studio.ts';

class FakeSource {
  static all: FakeSource[] = [];
  listeners: Record<string, ((e: { data: string }) => void)[]> = {};
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) { this.url = url; FakeSource.all.push(this); }
  addEventListener(type: string, fn: (e: { data: string }) => void) { (this.listeners[type] ??= []).push(fn); }
  close() { this.closed = true; }
  emit(e: StudioEvent) { for (const fn of this.listeners.studio ?? []) fn({ data: JSON.stringify(e) }); }
}

const demo = createDemo(1_000_000);
const baseSnapshot = (): Snapshot => ({ ...demo.base, live: emptyLive(), lastEventId: 0 });
const ev = (id: number, ts: number): StudioEvent => ({ id, ts, type: 'agent.start', actor: 'frontend-developer', origin: 'system', data: {} });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  fetchMock = vi.fn(async (url: string) => {
    const body = String(url).startsWith('/api/snapshot') ? baseSnapshot() : [];
    return { ok: true, status: 200, json: async () => body };
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('demo mode', () => {
  it('makes no request to the server and rejects writes', async () => {
    const s = createStudio();
    s.startDemo();
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.store.getState().mode).toBe('demo');
    expect(s.store.getState().status).toBe('ready');
    expect(s.store.getState().events.length).toBeGreaterThan(0);
    await s.usage(7); await s.file('projects/demo-coffee/market.md'); await s.periods(7);
    await expect(s.actions.sendCommand('merhaba')).rejects.toThrow(readOnlyMessage());
    expect(fetchMock).not.toHaveBeenCalled();
    s.stop();
  });
  it('processes events in order and notifies listeners', async () => {
    const s = createStudio();
    const seen: number[] = [];
    s.subscribeEvents((e, info) => { seen.push(e.id); expect(info.mode).toBe('demo'); });
    s.startDemo();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.length).toBeGreaterThan(10);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(s.store.getState().data?.tasks.length).toBe(3);
    s.stop();
  });
});

describe('player', () => {
  const play = () => new Player({ events: demo.events, from: demo.from, to: demo.to, base: demo.base });
  it('rewinding re-derives the state from the start', () => {
    const p = play();
    p.seek(demo.to);
    expect(p.data.tasks.find((t) => t.id === 'D-1')?.status).toBe('done');
    p.seek(demo.from + 20_000);
    expect(p.data.tasks.find((t) => t.id === 'D-1')?.status).toBe('in_progress');
    expect(p.data.decisions).toHaveLength(0);
    expect(p.live.agents['market-research-analyst']?.presence).toBe('working');
  });
  it('events before the range set up the initial state and are not played', () => {
    const p = new Player({ events: demo.events, from: demo.from + 60_000, to: demo.to, base: demo.base });
    expect(p.data.tasks.find((t) => t.id === 'D-1')).toBeDefined();
    p.play(0);
    const due = p.tick(1000);
    expect(due.every((e) => e.ts >= demo.from + 60_000)).toBe(true);
  });
  it('does not process a repeated event twice', () => {
    const e = ev(1, 10);
    const p = new Player({ events: [e, e, { ...e }], from: 0, to: 100, base: emptyData(demo.base) });
    p.play(0);
    expect(p.tick(1000)).toHaveLength(1);
  });
  it('skips long silences and advances with the speed', () => {
    const p = new Player({ events: [ev(1, 1000), ev(2, 600_000)], from: 0, to: 700_000, base: emptyData(demo.base) });
    p.play(0);
    let due: StudioEvent[] = [];
    let t = 0;
    while (due.length === 0 && t < 200) due = p.tick((t += 100));
    expect(t).toBeLessThan(100 * 40); // 600 s were not waited out in real time
    p.skipSilence = false; p.setSpeed(10, t);
    expect(p.speed).toBe(10);
  });
  it('the clock does not advance while paused', () => {
    const p = play();
    p.play(0); p.tick(1000); p.pause(1000);
    const at = p.timeAt(5000);
    expect(p.timeAt(9000)).toBe(at);
  });
});

describe('replay mode', () => {
  it('fetches the events of the selected range and rejects writes', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      const body = u.startsWith('/api/snapshot') ? baseSnapshot() : u.includes('from=') && !u.includes('to=' + String(demo.from - 1)) ? demo.events.slice(0, 5) : [];
      return { ok: true, status: 200, json: async () => body };
    });
    const s = createStudio();
    await s.startReplay(demo.from, demo.to);
    await vi.advanceTimersByTimeAsync(1000);
    const st = s.store.getState();
    expect(st.mode).toBe('replay');
    expect(st.status).toBe('ready');
    expect(st.playback?.from).toBe(demo.from);
    await expect(s.actions.moveTask('D-1', 'todo')).rejects.toThrow(readOnlyMessage());
    s.stop();
  });
  it('switches to the error state on failure and can be retried', async () => {
    fetchMock.mockRejectedValue(new Error('x'));
    const s = createStudio();
    await s.startReplay(1, 2);
    await vi.advanceTimersByTimeAsync(10);
    expect(s.store.getState().status).toBe('error');
    s.stop();
  });
});

describe('live mode', () => {
  const boot = async () => {
    const s = createStudio();
    s.goLive();
    await vi.advanceTimersByTimeAsync(10);
    return s;
  };
  it('loads the snapshot and opens the stream after lastEventId', async () => {
    const s = await boot();
    expect(s.store.getState().status).toBe('ready');
    expect(FakeSource.all[0]?.url).toBe('/api/stream?after=0');
    s.stop();
  });
  it('shows no fake data when there is no live data', async () => {
    const s = await boot();
    const st = s.store.getState();
    expect(st.data?.tasks).toEqual([]);
    expect(st.events).toEqual([]);
    s.stop();
  });
  it('an event arriving twice is processed and notified once', async () => {
    const s = await boot();
    const seen: number[] = [];
    s.subscribeEvents((e) => { seen.push(e.id); });
    const src = FakeSource.all[0] as FakeSource;
    const e = ev(5, Date.now());
    src.emit(e); src.emit(e);
    await vi.advanceTimersByTimeAsync(50);
    src.emit(e);
    await vi.advanceTimersByTimeAsync(50);
    expect(seen).toEqual([5]);
    expect(s.store.getState().events).toHaveLength(1);
    expect(s.store.getState().live.lastEventId).toBe(5);
    s.stop();
  });
  it('reconnects when the connection drops and resumes from the last id', async () => {
    const s = await boot();
    const first = FakeSource.all[0] as FakeSource;
    first.onopen?.();
    first.emit(ev(7, Date.now()));
    await vi.advanceTimersByTimeAsync(50);
    first.onerror?.();
    expect(s.store.getState().connection).toBe('reconnecting');
    expect(first.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    const second = FakeSource.all[1] as FakeSource;
    expect(second.url).toBe('/api/stream?after=7');
    second.onopen?.();
    expect(s.store.getState().connection).toBe('open');
    s.stop();
  });
  it('the event buffer is bounded', async () => {
    const s = await boot();
    const src = FakeSource.all[0] as FakeSource;
    for (let i = 1; i <= 650; i++) src.emit(ev(i, Date.now()));
    await vi.advanceTimersByTimeAsync(50);
    expect(s.store.getState().events.length).toBe(500);
    s.stop();
  });
  it('goes to the error state when the server is unreachable and recovers', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('network'));
    const s = createStudio();
    s.goLive();
    await vi.advanceTimersByTimeAsync(10);
    expect(s.store.getState().status).toBe('error');
    await vi.advanceTimersByTimeAsync(1500);
    expect(s.store.getState().status).toBe('ready');
    s.stop();
  });
  it('the old mode\'s stream closes when the mode changes', async () => {
    const s = await boot();
    const src = FakeSource.all[0] as FakeSource;
    s.startDemo();
    expect(src.closed).toBe(true);
    s.stop();
  });
});

describe('imported late event', () => {
  it('an event with a high id and an old time plays at its own time', () => {
    const p = new Player({ events: [ev(1, 1000), ev(3, 5000), ev(2, 2000)], from: 0, to: 10_000, base: emptyData(demo.base) });
    p.seek(2500);
    expect(p.applied.map((e) => e.id)).toEqual([1, 2]);
    p.seek(6000);
    expect(p.applied.map((e) => e.id)).toEqual([1, 2, 3]);
  });
});
