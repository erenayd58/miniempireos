import { describe, expect, it } from 'vitest';
import { emptyLive, presenceAt, reduceLive } from '../core/live.ts';
import type { StudioEvent } from '../core/types.ts';

const ev = (id: number, ts: number, type: string, data: object = {}, extra: object = {}) =>
  ({ id, ts, type, data, actor: 'qa-engineer', origin: 'hook', session: 's', ...extra }) as unknown as StudioEvent;
const run = (...events: StudioEvent[]) => events.reduce(reduceLive, emptyLive());

describe('live state', () => {
  it('a late, older event does not overwrite the current state', () => {
    const idle = run(ev(1, 100, 'agent.start'), ev(2, 300, 'agent.idle'), ev(3, 200, 'tool.start', { tool: 'Read', category: 'reading', summary: 'x' }));
    expect(idle.agents['qa-engineer']).toMatchObject({ presence: 'idle', activity: null, lastSeen: 300 });
    const back = run(ev(1, 300, 'tool.start', { tool: 'Edit', category: 'coding', summary: 'new' }), ev(2, 200, 'agent.idle'), ev(3, 150, 'session.end', {}, { actor: 'lead' }));
    expect(back.agents['qa-engineer']).toMatchObject({ presence: 'working', activity: { summary: 'new' } });
    expect(back.lastEventAt).toBe(300);
  });
  it('an agent that never sent an end event is not shown working forever', () => {
    const a = run(ev(1, 0, 'agent.start')).agents['qa-engineer']!;
    expect([60_000, 11 * 60_000, 46 * 60_000].map((t) => presenceAt(a, t))).toEqual(['working', 'idle', 'offline']);
  });
});
