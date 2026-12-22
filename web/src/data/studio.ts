import { createStore, type StoreApi } from 'zustand/vanilla';
import type { UsageReport, WorkPeriod } from '@core/api.ts';
import { emptyLive, reduceLive, type LiveState } from '@core/live.ts';
import type { EventType, StudioEvent } from '@core/types.ts';
import { api, RequestError, type EventQuery, type StudioFile } from './api.ts';
import { createDemo } from './demo.ts';
import { Player, type Speed } from './player.ts';
import { setOrganization } from './org.ts';
import { emptyData, type StudioData } from './project.ts';
import { t } from '@/i18n/index.ts';

export type Mode = 'live' | 'replay' | 'demo';
/** State of the live stream. Playback modes have no connection: `closed`. */
export type Connection = 'connecting' | 'open' | 'reconnecting' | 'closed';
export interface Playback {
  from: number; to: number; now: number; playing: boolean; ended: boolean; speed: Speed; skipSilence: boolean;
  /** All events of the played range; for timeline markers */
  period: StudioEvent[];
}
export interface StudioState {
  mode: Mode;
  /** `error` is used only when there is no data to show. */
  status: 'loading' | 'ready' | 'error';
  /** When set while `ready`, the lists could not be updated in the last refresh. */
  error: string | null;
  connection: Connection;
  /** Increments when state changes outside the event stream (first load, mode change, seeking). The office then places things without animating. */
  epoch: number;
  data: StudioData | null;
  live: LiveState;
  /** Latest events, oldest to newest, at most `EVENT_BUFFER` */
  events: StudioEvent[];
  playback: Playback | null;
}

export interface EventInfo {
  mode: Mode;
  /** Event that piled up while disconnected and is no longer current: applied to state but not animated. */
  late: boolean;
}
export type EventListener = (event: StudioEvent, info: EventInfo) => void;

export const EVENT_BUFFER = 500;
/** Evaluated at call time so it follows the current language. */
export const readOnlyMessage = (): string => t('Nothing can be changed in replay and demo modes.');

const INITIAL_EVENTS = 300;
const REFRESH_DELAY = 250;
const REFRESH_MAX_WAIT = 1500;
const FLUSH_DELAY = 16;
const TICK = 100;
const LATE_AFTER = 30_000;
const PRESENCE_WINDOW = 45 * 60_000;
const backoff = (attempt: number) => Math.min(15_000, 1000 * 2 ** attempt);

/** Changes only the live state, not the record lists. */
const LIVE_ONLY = new Set<EventType>(['tool.start', 'tool.end', 'tool.fail', 'agent.spawned', 'agent.start', 'agent.idle', 'agent.stop', 'agent.waiting', 'session.start', 'session.end', 'message.sent', 'owner.prompt', 'task.comment']);
const PRELUDE_TYPES: EventType[] = [
  'session.end', 'agent.spawned', 'agent.start', 'agent.idle', 'agent.stop', 'agent.waiting', 'message.sent', 'owner.prompt',
  'task.created', 'task.assigned', 'task.status', 'task.submitted', 'task.reviewed', 'task.comment', 'meeting.started', 'meeting.statement', 'meeting.ended',
  'decision.recorded', 'inbox.asked', 'inbox.answered', 'inbox.closed', 'command.queued', 'command.delivered', 'project.created', 'project.status', 'project.selected',
  'research.added', 'deliverable.added', 'experiment.added', 'experiment.updated', 'risk.added', 'risk.updated', 'lesson.added', 'handoff.saved',
];

export const matches = (e: StudioEvent, q: EventQuery): boolean =>
  (!q.types || q.types.includes(e.type)) && (!q.agent || e.actor === q.agent || e.target === q.agent) && (!q.actor || e.actor === q.actor) &&
  (!q.task || e.task === q.task) && (q.from === undefined || e.ts >= q.from) && (q.to === undefined || e.ts <= q.to);

const message = (error: unknown) => (error instanceof Error ? error.message : t('An unexpected error occurred.'));

export function createStudio() {
  const store: StoreApi<StudioState> = createStore<StudioState>(() => ({
    mode: 'live', status: 'loading', error: null, connection: 'closed', epoch: 0, data: null, live: emptyLive(), events: [], playback: null,
  }));
  const { getState: get, setState: set } = store;
  const listeners = new Set<EventListener>();
  const notify = (event: StudioEvent, late: boolean) => {
    const info = { mode: get().mode, late };
    for (const listener of listeners) {
      try { listener(event, info); } catch (error) { console.error('Event listener failed', error); }
    }
  };

  /** Renewed on every mode change, so a late response or timer from the old mode is ignored. */
  let scope = new AbortController();
  let player: Player | null = null;
  let restart: () => void = () => {};

  function begin(mode: Mode, again: () => void): AbortSignal {
    scope.abort();
    scope = new AbortController();
    player = null;
    restart = again;
    set((s) => ({ mode, status: 'loading', error: null, connection: mode === 'live' ? 'connecting' : 'closed', epoch: s.epoch + 1, data: null, live: emptyLive(), events: [], playback: null }));
    return scope.signal;
  }
  const later = (signal: AbortSignal, ms: number, run: () => void) => {
    const timer = setTimeout(() => { if (!signal.aborted) run(); }, ms);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    return timer;
  };

  // ---------------------------------------------------------------- live

  let refreshSoon: () => void = () => {};

  function goLive(): void {
    const signal = begin('live', goLive);
    let source: EventSource | null = null;
    let attempt = 0;
    let queue: StudioEvent[] = [];
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryNow: (() => void) | null = null;
    signal.addEventListener('abort', () => source?.close(), { once: true });

    const retry = (run: () => void) => {
      retryNow = () => { clearTimeout(retryTimer); retryNow = null; run(); };
      retryTimer = later(signal, backoff(attempt++), () => retryNow?.());
    };

    const load = async () => {
      try {
        const { live, lastEventId, ...data } = await api.snapshot();
        const recent = await api.events({ last: INITIAL_EVENTS }).catch(() => []);
        if (signal.aborted) return;
        set((s) => ({ status: 'ready', error: null, epoch: s.epoch + 1, data, live: { ...live, lastEventId }, events: recent.filter((e) => e.id <= lastEventId) }));
        attempt = 0;
        connect();
      } catch (error) {
        if (signal.aborted) return;
        set((s) => ({ connection: 'reconnecting', error: message(error), status: s.data ? 'ready' : 'error' }));
        retry(() => void load());
      }
    };

    const connect = () => {
      source?.close();
      const current = new EventSource(`/api/stream?after=${get().live.lastEventId}`);
      source = current;
      current.onopen = () => {
        const recovered = get().connection === 'reconnecting';
        attempt = 0;
        set({ connection: 'open' });
        if (recovered) refreshSoon();
      };
      current.addEventListener('studio', (e) => {
        if (queue.push(JSON.parse((e as MessageEvent<string>).data) as StudioEvent) === 1) later(signal, FLUSH_DELAY, flush);
      });
      // The browser's own reconnect stops entirely when the server returns 5xx, so we re-establish the connection ourselves.
      current.onerror = () => {
        if (signal.aborted || source !== current) return;
        current.close();
        source = null;
        set({ connection: 'reconnecting' });
        retry(connect);
      };
    };

    const flush = () => {
      const batch = queue;
      queue = [];
      const fresh: StudioEvent[] = [];
      set((s) => {
        let live = s.live;
        for (const e of batch) {
          if (e.id <= live.lastEventId) continue;
          live = reduceLive(live, e);
          fresh.push(e);
        }
        return fresh.length ? { live, events: [...s.events, ...fresh].slice(-EVENT_BUFFER) } : s;
      });
      for (const e of fresh) notify(e, Date.now() - e.ts > LATE_AFTER);
      if (fresh.some((e) => !LIVE_ONLY.has(e.type))) refreshSoon();
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    let firstRequest = 0;
    let busy = false;
    let dirty = false;
    refreshSoon = () => {
      if (signal.aborted) return;
      if (busy) { dirty = true; return; }
      const now = Date.now();
      firstRequest ||= now;
      clearTimeout(timer);
      timer = later(signal, Math.max(0, Math.min(REFRESH_DELAY, firstRequest + REFRESH_MAX_WAIT - now)), () => void refresh());
    };
    const refresh = async () => {
      firstRequest = 0;
      busy = true;
      const known = get().live.lastEventId;
      let failed = false;
      try {
        const { live: _, lastEventId, ...data } = await api.snapshot();
        if (signal.aborted) return;
        // If the server's log is older than ours, the database changed: reload from scratch.
        if (lastEventId < known) return goLive();
        set({ data, error: null });
      } catch (error) {
        if (signal.aborted) return;
        failed = true;
        set({ error: message(error) });
      } finally {
        busy = false;
      }
      if (failed) later(signal, 3000, refreshSoon);
      else if (dirty) { dirty = false; refreshSoon(); }
    };

    if (typeof window !== 'undefined') {
      const wake = () => { if (document.visibilityState !== 'hidden') retryNow?.(); };
      window.addEventListener('online', wake, { signal });
      document.addEventListener('visibilitychange', wake, { signal });
    }
    void load();
  }

  // ---------------------------------------------------------------- playback

  const clock = () => performance.now();
  const showPlayer = (extra: Partial<StudioState> = {}) => {
    const p = player;
    if (!p) return;
    set((s) => ({
      data: p.data, live: p.live, ...extra,
      playback: { from: p.from, to: p.to, now: p.timeAt(clock()), playing: p.playing, ended: p.ended, speed: p.speed, skipSilence: p.skipSilence, period: s.playback?.period ?? p.period },
    }));
  };
  const emit = (due: StudioEvent[]) => {
    if (due.length) showPlayer({ events: [...get().events, ...due].slice(-EVENT_BUFFER) }); else showPlayer();
    for (const e of due) notify(e, false);
  };
  const jump = () => showPlayer({ events: player?.applied.slice(-EVENT_BUFFER) ?? [], epoch: get().epoch + 1 });

  function startPlayer(signal: AbortSignal, next: Player) {
    player = next;
    next.play(clock());
    showPlayer({ status: 'ready', events: next.applied.slice(-EVENT_BUFFER), epoch: get().epoch + 1 });
    const timer = setInterval(() => {
      if (!next.playing) return;
      emit(next.tick(clock()));
      if (next.ended && next.loop) { next.play(clock()); jump(); }
    }, TICK);
    signal.addEventListener('abort', () => clearInterval(timer), { once: true });
  }

  async function startReplay(from: number, to: number): Promise<void> {
    const current = get().data;
    const known = get().mode === 'demo' ? null : current;
    const signal = begin('replay', () => void startReplay(from, to));
    try {
      // Tool events before the start are needed only within the window where the agent can still count as "there".
      const [base, history, recent, period] = await Promise.all([
        known ?? api.snapshot(),
        api.allEvents({ types: PRELUDE_TYPES, to: from - 1 }),
        api.allEvents({ from: from - PRESENCE_WINDOW, to: from - 1 }),
        api.allEvents({ from, to }),
      ]);
      if (signal.aborted) return;
      startPlayer(signal, new Player({ events: [...history, ...recent, ...period], from, to, base: emptyData(base) }));
    } catch (error) {
      if (!signal.aborted) set({ status: 'error', error: message(error) });
    }
  }

  function startDemo(): void {
    const signal = begin('demo', startDemo);
    const demo = createDemo();
    startPlayer(signal, new Player({ ...demo, loop: true }));
  }

  // ---------------------------------------------------------------- reads and writes

  const now = () => (get().mode === 'live' ? Date.now() : (player?.timeAt(clock()) ?? Date.now()));

  async function history(q: EventQuery): Promise<StudioEvent[]> {
    if (get().mode === 'live') return api.events(q);
    const found = player?.applied.filter((e) => matches(e, q)) ?? [];
    return q.last ? found.slice(-q.last) : found;
  }
  const inDemo = () => get().mode === 'demo';

  const write = <A extends unknown[], R>(call: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
    if (get().mode !== 'live') throw new RequestError(readOnlyMessage(), 0);
    const result = await call(...args);
    // Show the change even when the live stream is down.
    refreshSoon();
    return result;
  };

  return {
    store,
    now,
    subscribeEvents(listener: EventListener): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Shuts the app down; for tests and hot reload. */
    stop: () => { scope.abort(); player = null; },

    goLive, startReplay, startDemo,
    /** Reloads the current mode from scratch. */
    retry: () => restart(),

    play: () => { if (!player) return; const restarted = player.ended; player.play(clock()); if (restarted) jump(); else showPlayer(); },
    pause: () => { if (player) emit(player.pause(clock())); },
    seek: (time: number) => { if (player) { player.seek(time, clock()); jump(); } },
    setSpeed: (speed: Speed) => { if (player) emit(player.setSpeed(speed, clock())); },
    setSkipSilence: (skip: boolean) => { if (player) { player.skipSilence = skip; showPlayer(); } },

    history,
    /** Reads that need no mode check: agent definition and bundle export/preview never change anything. */
    agent: api.agent, exportBundle: api.exportBundle, previewBundle: api.previewBundle,
    periods: async (days: number): Promise<WorkPeriod[]> => (inDemo() ? [] : api.periods(days)),
    usage: async (days: number): Promise<UsageReport> => (inDemo() ? createDemo().usage : api.usage(days)),
    async file(path: string): Promise<StudioFile> {
      if (!inDemo()) return api.file(path);
      const content = createDemo().files[path];
      if (content === undefined) throw new RequestError(t('This file is not part of the demo scenario.'), 404);
      return { path, content, size: new TextEncoder().encode(content).length, truncated: false };
    },

    actions: {
      sendCommand: write(api.command), answer: write(api.answer), createTask: write(api.createTask), moveTask: write(api.moveTask),
      createProject: write(api.createProject), selectProject: write(api.selectProject), setProjectStatus: write(api.projectStatus),
      updateLimits: write(api.limits), updateCommunication: write(api.communication), updateAgentConfig: write(api.agentConfig),
      createAgent: write(api.createAgent), updateAgent: write(api.updateAgent), deleteAgent: write(api.deleteAgent),
      createDepartment: write(api.createDepartment), updateDepartment: write(api.updateDepartment), deleteDepartment: write(api.deleteDepartment),
      updateOrganization: write(api.updateOrganization), updateWorkflow: write(api.updateWorkflow), applyBundle: write(api.applyBundle),
    },
  };
}
export type Studio = ReturnType<typeof createStudio>;
export const studio: Studio = createStudio();
// Keep the organization lookups in step with whatever data the store holds (server copy live, bundled copy in demo).
studio.store.subscribe((state) => { if (state.data) setOrganization(state.data.organization); });
