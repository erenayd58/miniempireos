import { OWNER, LEAD, type ActivityCategory, type AgentId, type StudioEvent } from './types.ts';

/**
 * Live state model. Derived purely from events; the server, live view, history replay and demo all use the same function.
 * So every behavior visible in the office has a recorded event behind it.
 */
export type Presence = 'offline' | 'idle' | 'working' | 'waiting';

export interface AgentLive {
  id: AgentId;
  presence: Presence;
  activity: { category: ActivityCategory; summary: string; since: number } | null;
  taskId: string | null;
  meetingId: string | null;
  session: string | null;
  lastSeen: number | null;
}
export interface LiveMeeting { id: string; title: string; room: string; participants: AgentId[]; startedAt: number }
export interface LiveState {
  agents: Record<AgentId, AgentLive>;
  meetings: Record<string, LiveMeeting>;
  /** Topics awaiting an owner answer: id -> asking agent */
  questions: Record<string, AgentId>;
  lastEventId: number;
  lastEventAt: number | null;
}

export const emptyLive = (): LiveState => ({ agents: {}, meetings: {}, questions: {}, lastEventId: 0, lastEventAt: null });

const blank = (id: AgentId): AgentLive => ({ id, presence: 'offline', activity: null, taskId: null, meetingId: null, session: null, lastSeen: null });
export const agentLive = (s: LiveState, id: AgentId): AgentLive => s.agents[id] ?? blank(id);

/** Returns a new state; unchanged agent objects keep the same reference. */
export function reduceLive(state: LiveState, e: StudioEvent): LiveState {
  const agents = { ...state.agents };
  let { meetings, questions } = state;
  const patch = (id: AgentId, p: Partial<AgentLive>) => { agents[id] = { ...(agents[id] ?? blank(id)), ...p }; };
  const tracked = e.actor !== 'system' && e.actor !== OWNER && !e.actor.startsWith('ext:');
  // Hooks write asynchronously and the transcript backfills history: a late, older event must not overwrite the current state.
  const isLate = (id: AgentId) => e.ts < (state.agents[id]?.lastSeen ?? 0);
  const current = tracked && !isLate(e.actor);

  if (current) {
    const before = agents[e.actor] ?? blank(e.actor);
    patch(e.actor, { lastSeen: e.ts, ...(e.session ? { session: e.session } : {}), ...(before.presence === 'offline' ? { presence: 'idle' } : {}) });
  }

  switch (e.type) {
    case 'session.end':
      for (const a of Object.values(agents)) if (a.session === e.session && !isLate(a.id)) patch(a.id, { presence: 'offline', activity: null });
      break;
    case 'agent.spawned':
      if (!e.data.agent.startsWith('ext:') && !isLate(e.data.agent)) patch(e.data.agent, { presence: 'idle', session: e.session ?? null, lastSeen: e.ts });
      break;
    case 'agent.start':
      if (current) patch(e.actor, { presence: 'working' });
      break;
    case 'agent.idle':
    case 'agent.stop':
      if (current) patch(e.actor, { presence: 'idle', activity: null });
      break;
    case 'agent.waiting':
      if (current) patch(e.actor, { presence: 'waiting', activity: { category: 'other', summary: e.data.reason, since: e.ts } });
      break;
    case 'tool.start':
      if (current) patch(e.actor, { presence: 'working', activity: { category: e.data.category, summary: e.data.summary, since: e.ts } });
      break;
    case 'tool.end':
      if (current && agents[e.actor]?.presence !== 'working') patch(e.actor, { presence: 'working', activity: { category: e.data.category, summary: e.data.summary, since: e.ts } });
      break;
    case 'task.status': {
      const owner = e.target ?? e.actor;
      if (owner === OWNER) break;
      if (e.data.to === 'in_progress') patch(owner, { taskId: e.task ?? null });
      else if (agents[owner]?.taskId === e.task) patch(owner, { taskId: null });
      break;
    }
    case 'meeting.started':
      meetings = { ...meetings, [e.data.meetingId]: { id: e.data.meetingId, title: e.data.title, room: e.data.room, participants: e.data.participants, startedAt: e.ts } };
      for (const p of e.data.participants) if (p !== OWNER) patch(p, { meetingId: e.data.meetingId });
      break;
    case 'meeting.ended': {
      const { [e.data.meetingId]: ended, ...rest } = meetings;
      meetings = rest;
      for (const p of ended?.participants ?? []) if (agents[p]?.meetingId === e.data.meetingId) patch(p, { meetingId: null });
      break;
    }
    case 'inbox.asked':
      questions = { ...questions, [e.data.inboxId]: e.actor };
      break;
    case 'inbox.closed':
    case 'inbox.answered': {
      const { [e.data.inboxId]: _, ...rest } = questions;
      questions = rest;
      break;
    }
  }
  return { agents, meetings, questions, lastEventId: Math.max(state.lastEventId, e.id), lastEventAt: Math.max(state.lastEventAt ?? 0, e.ts) };
}

const STALE_WORKING = 10 * 60_000;
const STALE_PRESENT = 45 * 60_000;

/** Accounts for elapsed time so an agent that never sent an end event (crashed, killed) is not shown working forever. */
export function presenceAt(a: AgentLive, now: number): Presence {
  const silent = now - (a.lastSeen ?? 0);
  if (silent > STALE_PRESENT) return 'offline';
  if (a.presence === 'working' && silent > STALE_WORKING) return 'idle';
  return a.presence;
}

export const isLead = (id: AgentId) => id === LEAD;
