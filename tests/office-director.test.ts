import { describe, expect, it } from 'vitest';
import organization from '../templates/venture-studio/organization.json' with { type: 'json' };
import { emptyLive, reduceLive } from '../core/live.ts';
import type { EventData, EventType, StudioEvent } from '../core/types.ts';
import { SEATS } from '../web/src/office/layout.ts';
import { Nav } from '../web/src/office/nav.ts';
import { createMemory, createMotion, DESK_LINGER, goals, step, type Motion } from '../web/src/office/sim/director.ts';
import { buildCharacter } from '../web/src/office/model/character.ts';
import type { AgentProfile } from '../core/types.ts';

const ids = organization.agents.map((a) => a.id);
let n = 0;
const ev = <T extends EventType>(ts: number, type: T, actor: string, data: EventData[T], extra: { target?: string; task?: string } = {}) =>
  ({ id: ++n, ts, type, actor, origin: 'hook', session: 's', data, ...extra }) as StudioEvent;
const nav = new Nav();
const T0 = 1_000_000_000;

describe('office behavior', () => {
  it('with no events nobody looks busy and everyone rests in a separate spot', () => {
    const g = goals(ids, emptyLive(), T0, createMemory());
    expect(g.size).toBe(20);
    expect([...g.values()].filter((x) => x.pose === 'type' || x.pose === 'talk' || x.place.startsWith('desk:'))).toEqual([]);
    expect(new Set([...g.values()].map((x) => x.place)).size).toBe(20);
    expect([...g.values()].every((x) => x.offline)).toBe(true);
  });
  it('a tool event seats the agent at their desk, the category sets the pose; after it ends they stay seated and later get up', () => {
    const memory = createMemory();
    let live = reduceLive(emptyLive(), ev(T0, 'tool.start', 'backend-developer', { tool: 'Edit', category: 'coding', summary: 'writing' }));
    expect(goals(ids, live, T0, memory).get('backend-developer')).toMatchObject({ place: 'desk:backend-developer', pose: 'type' });
    live = reduceLive(live, ev(T0 + 1000, 'tool.start', 'backend-developer', { tool: 'Read', category: 'reading', summary: 'reading' }));
    expect(goals(ids, live, T0 + 1000, memory).get('backend-developer')?.pose).toBe('read');
    live = reduceLive(live, ev(T0 + 2000, 'agent.idle', 'backend-developer', {}));
    expect(goals(ids, live, T0 + 3000, memory).get('backend-developer')).toMatchObject({ place: 'desk:backend-developer', pose: 'sit' });
    expect(goals(ids, live, T0 + 2000 + DESK_LINGER, memory).get('backend-developer')?.place).not.toBe('desk:backend-developer');
  });
  it('meeting participants go to the right room', () => {
    let live = emptyLive();
    const who = ['lead', 'financial-analyst', 'devils-advocate'];
    for (const id of who) live = reduceLive(live, ev(T0, 'agent.start', id, {}));
    live = reduceLive(live, ev(T0, 'meeting.started', 'lead', { meetingId: 'M-1', title: 'x', room: 'meeting-b', participants: [...who, 'owner'] }));
    const g = goals(ids, live, T0 + 10, createMemory());
    const rooms = who.map((id) => SEATS.find((s) => s.id === g.get(id)!.place)!.room);
    expect(rooms).toEqual(['meeting-b', 'meeting-b', 'meeting-b']);
    expect(new Set(who.map((id) => g.get(id)!.place)).size).toBe(3);
  });
  it('a walking character reaches the seat and sits exactly on the seat point', () => {
    const memory = createMemory();
    const motion: Motion = createMotion();
    let live = emptyLive();
    step(motion, goals(ids, live, T0, memory), nav, 1 / 30);
    live = reduceLive(live, ev(T0, 'tool.start', 'qa-engineer', { tool: 'Bash', category: 'terminal', summary: 'test' }));
    const g = goals(ids, live, T0, memory);
    for (let i = 0; i < 30 * 60 && !(motion.actors.get('qa-engineer')!.phase === 'seated' && motion.actors.get('qa-engineer')!.place === 'desk:qa-engineer'); i++) step(motion, g, nav, 1 / 30);
    const a = motion.actors.get('qa-engineer')!;
    const seat = SEATS.find((s) => s.id === 'desk:qa-engineer')!;
    expect(a.phase).toBe('seated');
    expect([a.x, a.z, a.sit, a.seatHeight]).toEqual([seat.x, seat.z, 1, seat.height]);
    step(motion, g, nav, 1 / 30);
    expect(motion.actors.get('qa-engineer')!.pose).toBe('type');
  });
});

describe('character model', () => {
  it('twenty agents are built, within budget, and every vertex is bound to a bone', () => {
    let total = 0;
    for (const a of organization.agents) {
      const g = buildCharacter(a.look as AgentProfile['look']);
      const tris = g.idx.length / 3;
      expect(g.bone.length).toBe(g.pos.length / 3);
      expect(tris, a.id).toBeLessThan(5000);
      expect(g.pos.every(Number.isFinite), a.id).toBe(true);
      total += tris;
    }
    console.log('total character triangles', total);
    expect(total).toBeLessThan(80_000);
  });
});
