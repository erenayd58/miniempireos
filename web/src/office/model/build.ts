/** Builds the scene geometry from the layout; optionally only the selected rooms. */
import { ITEMS, ROOMS, type RoomId } from '../layout.ts';
import { Ctx, type AgentInfo } from './ctx.ts';
import { buildShell, type Region } from './shell.ts';
import { floor } from './floor.ts';
import { buildItem } from './items.ts';

export function buildOffice(rooms: RoomId[], agents: AgentInfo[], deptColors: Record<string, string> = {}): { ctx: Ctx; region: Region } {
  const ctx = new Ctx();
  ctx.deptColors = deptColors;
  for (const a of agents) ctx.agents.set(a.id, a);
  const picked = ROOMS.filter((r) => rooms.includes(r.id));
  const region: Region = {
    x0: Math.min(...picked.map((r) => r.x0)), z0: Math.min(...picked.map((r) => r.z0)),
    x1: Math.max(...picked.map((r) => r.x1)), z1: Math.max(...picked.map((r) => r.z1)),
  };
  picked.forEach((r, i) => floor(ctx, r, 101 + i));
  buildShell(ctx, region);
  ITEMS.filter((it) => rooms.includes(it.room)).forEach((it, i) => buildItem(ctx, it, 1000 + i * 17));
  return { ctx, region };
}
