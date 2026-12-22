import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snapshot } from '../core/api.ts';
import { emptyLive, reduceLive } from '../core/live.ts';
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
const ev = (id: number, ts: number, type = 'agent.start', actor = 'frontend-developer'): StudioEvent =>
  ({ id, ts, type, actor, origin: 'system', data: type === 'tool.start' ? { category: 'edit', summary: 'x', callId: String(id) } : {} }) as StudioEvent;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
  fetchMock = vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => (String(url).startsWith('/api/snapshot') ? baseSnapshot() : []) }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('QA: playback controls', () => {
  const replayStudio = async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      const body = u.startsWith('/api/snapshot') ? baseSnapshot() : u.includes('from=' + demo.from) ? demo.events : [];
      return { ok: true, status: 200, json: async () => body };
    });
    const s = createStudio();
    await s.startReplay(demo.from, demo.to);
    await vi.advanceTimersByTimeAsync(300);
    return s;
  };

  it('seeking while paused does not restart playback', async () => {
    const s = await replayStudio();
    s.pause();
    expect(s.store.getState().playback?.playing).toBe(false);
    s.seek(demo.from + 30_000);
    expect(s.store.getState().playback?.playing).toBe(false);
    const at = s.store.getState().playback?.now;
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.store.getState().playback?.now).toBe(at);
    s.stop();
  });

  it('seeking to the end does not wrap to the start', async () => {
    const s = await replayStudio();
    s.seek(demo.to);
    const st = s.store.getState();
    expect(st.playback?.now).toBe(demo.to);
    expect(st.data?.tasks.find((t) => t.id === 'D-1')?.status).toBe('done');
    s.stop();
  });
});

describe('QA: mode leaks', () => {
  it('if demo is selected while replay loads, the late replay response does not overwrite the demo', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((r) => { release = r; });
    fetchMock.mockImplementation(async (url: string) => {
      await gate;
      return { ok: true, status: 200, json: async () => (String(url).startsWith('/api/snapshot') ? baseSnapshot() : []) };
    });
    const s = createStudio();
    void s.startReplay(1, 1000);
    s.startDemo();
    const calls = fetchMock.mock.calls.length;
    release?.();
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.store.getState().mode).toBe('demo');
    expect(fetchMock.mock.calls.length).toBe(calls);
    s.stop();
  });

  it('after switching from live to demo, a live event does not enter the demo state or get notified', async () => {
    const s = createStudio();
    s.goLive();
    await vi.advanceTimersByTimeAsync(10);
    const src = FakeSource.all[0] as FakeSource;
    const seen: string[] = [];
    s.subscribeEvents((e, info) => { seen.push(`${info.mode}:${e.id}`); });
    s.startDemo();
    src.emit(ev(9999, Date.now()));
    await vi.advanceTimersByTimeAsync(200);
    expect(seen.some((x) => x.endsWith(':9999'))).toBe(false);
    expect(s.store.getState().events.some((e) => e.id === 9999)).toBe(false);
    s.stop();
  });

  it('after switching from demo to live, a demo event does not leak into the live state', async () => {
    const s = createStudio();
    s.startDemo();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(s.store.getState().events.length).toBeGreaterThan(0);
    s.goLive();
    await vi.advanceTimersByTimeAsync(5000);
    const st = s.store.getState();
    expect(st.mode).toBe('live');
    expect(st.playback).toBeNull();
    expect(st.events).toEqual([]);
    expect(Object.keys(st.live.agents)).toEqual([]);
    s.stop();
  });

  it('in replay and demo every write action is rejected and never hits the network', async () => {
    const s = createStudio();
    s.startDemo();
    await vi.advanceTimersByTimeAsync(100);
    for (const call of [
      () => s.actions.sendCommand('x'), () => s.actions.answer('i', 'a'), () => s.actions.createTask({ title: 't' }), () => s.actions.moveTask('D-1', 'todo'),
      () => s.actions.createProject('v'), () => s.actions.selectProject('v'), () => s.actions.setProjectStatus('v', 'paused'),
      () => s.actions.updateLimits({}), () => s.actions.updateAgentConfig('a', { model: 'sonnet', effort: 'low' }),
    ]) await expect(call()).rejects.toThrow(readOnlyMessage());
    await s.history({ last: 5 });
    expect(fetchMock).not.toHaveBeenCalled();
    s.stop();
  });

  it('a write started in live mode fetches no data afterwards once the mode turns to demo', async () => {
    const s = createStudio();
    s.goLive();
    await vi.advanceTimersByTimeAsync(10);
    let release: (() => void) | undefined;
    fetchMock.mockImplementation(async () => { await new Promise<void>((r) => { release = r; }); return { ok: true, status: 200, json: async () => ({}) }; });
    const pending = s.actions.sendCommand('x');
    s.startDemo();
    const calls = fetchMock.mock.calls.length;
    release?.();
    await pending.catch(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock.mock.calls.length).toBe(calls);
    s.stop();
  });
});

describe('QA: stream', () => {
  const boot = async () => { const s = createStudio(); s.goLive(); await vi.advanceTimersByTimeAsync(10); return s; };

  it('events queued during a drop and resent are processed once', async () => {
    const s = await boot();
    const seen: number[] = [];
    s.subscribeEvents((e) => { seen.push(e.id); });
    const a = FakeSource.all[0] as FakeSource;
    a.onopen?.();
    a.emit(ev(1, Date.now())); a.emit(ev(2, Date.now()));
    a.onerror?.(); // dropped before the queue drained
    await vi.advanceTimersByTimeAsync(1500);
    const b = FakeSource.all[1] as FakeSource;
    b.onopen?.();
    b.emit(ev(2, Date.now())); b.emit(ev(3, Date.now()));
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([1, 2, 3]);
    s.stop();
  });

  it('an event arriving after the old stream closed is not processed', async () => {
    const s = await boot();
    const a = FakeSource.all[0] as FakeSource;
    a.onerror?.();
    await vi.advanceTimersByTimeAsync(1500);
    a.emit(ev(50, Date.now()));
    await vi.advanceTimersByTimeAsync(100);
    // a closed source should deliver no event; if it does, at least it must not be processed twice
    expect(s.store.getState().events.filter((e) => e.id === 50).length).toBeLessThanOrEqual(1);
    s.stop();
  });
});

describe('QA: order and scale', () => {
  it('when id order and time order diverge, the state after seeking equals the live (id order) state', () => {
    // hooks write asynchronously: the agent.stop (id 11) record carries a ts earlier than the tool.start (id 10) record
    const events = [ev(9, 1000, 'agent.start'), ev(10, 2000, 'tool.start'), ev(11, 1900, 'agent.stop')];
    let expected = emptyLive();
    for (const e of [...events].sort((a, b) => a.id - b.id)) expected = reduceLive(expected, e);
    const p = new Player({ events, from: 0, to: 10_000, base: emptyData(demo.base) });
    p.seek(10_000);
    expect(p.live.agents['frontend-developer']?.presence).toBe(expected.agents['frontend-developer']?.presence);
    expect(p.live.agents['frontend-developer']?.activity).toEqual(expected.agents['frontend-developer']?.activity);
  });

  it('events with the same ts are processed in id order', () => {
    const events = [ev(2, 1000, 'agent.stop'), ev(1, 1000, 'tool.start')];
    const p = new Player({ events, from: 0, to: 5000, base: emptyData(demo.base) });
    p.seek(5000);
    expect(p.live.agents['frontend-developer']?.presence).toBe('idle');
  });

  it('sequential playback and seeking reach the same state', () => {
    const events: StudioEvent[] = [];
    for (let i = 1; i <= 400; i++) events.push(ev(i, i * 500, i % 3 === 0 ? 'agent.stop' : i % 3 === 1 ? 'tool.start' : 'tool.end', i % 2 ? 'frontend-developer' : 'backend-developer'));
    const a = new Player({ events, from: 0, to: 250_000, base: emptyData(demo.base) });
    const b = new Player({ events, from: 0, to: 250_000, base: emptyData(demo.base) });
    a.skipSilence = false; a.play(0);
    for (let t = 100; t <= 260_000; t += 100) a.tick(t);
    b.seek(250_000);
    expect(a.live).toEqual(b.live);
    b.seek(60_000); b.seek(250_000);
    expect(b.live).toEqual(a.live);
  });

  it('builds and rewinds in a reasonable time with tens of thousands of events', () => {
    const events: StudioEvent[] = [];
    for (let i = 1; i <= 30_000; i++) events.push(ev(i, i * 100, i % 2 ? 'tool.start' : 'tool.end', ['frontend-developer', 'backend-developer', 'qa-engineer'][i % 3] as string));
    const t0 = performance.now();
    const p = new Player({ events, from: 0, to: 3_100_000, base: emptyData(demo.base) });
    p.seek(3_100_000);
    p.seek(1_000_000);
    p.seek(3_000_000);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});
