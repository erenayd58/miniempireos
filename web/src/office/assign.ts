/**
 * Decides who sits where. The office is baked with a fixed number of desks (`SLOTS`); the organization is data. This pure
 * function maps any roster onto the desks: departments get rooms, agents get desks inside them, extra agents take any free
 * desk, and the rest have no desk (the director seats them in the lounge). Rooms get a label from the departments inside.
 */
import type { AgentId, AgentProfile, Department, DepartmentId } from '../../../core/types.ts';
import { ROOMS, SLOTS, type RoomId } from './layout.ts';

export interface OfficeAssignment {
  /** agent -> slot id (the desk it sits at) */
  slotOf: Map<AgentId, string>;
  /** slot id -> agent; slots missing here are vacant */
  occupant: Map<string, AgentId>;
  /** agent -> seat id, as used by the director (`desk:<slot>`) */
  deskSeat: Map<AgentId, string>;
  /** Work rooms whose sign must change: room -> department names, or null for a room nobody uses. Rooms that kept their own department are absent. */
  relabel: Map<RoomId, string[] | null>;
}

const LEAD_SLOT = 'lead';

export function assignOffice(agents: readonly AgentProfile[], departments: readonly Department[]): OfficeAssignment {
  const roomsWithDesks = [...new Set(SLOTS.map((s) => s.room))];
  const free = new Map<RoomId, string[]>(roomsWithDesks.map((r) => [r, SLOTS.filter((s) => s.room === r).map((s) => s.id)]));
  const defaultDept = new Map<RoomId, DepartmentId | undefined>(ROOMS.map((r) => [r.id, r.dept]));
  const slotOf = new Map<AgentId, string>();
  const occupant = new Map<string, AgentId>();
  const seat = (agent: AgentId, slot: string) => {
    slotOf.set(agent, slot);
    occupant.set(slot, agent);
    const room = SLOTS.find((s) => s.id === slot)!.room;
    free.set(room, free.get(room)!.filter((s) => s !== slot));
  };

  const lead = agents.find((a) => a.id === 'lead');
  if (lead) seat(lead.id, LEAD_SLOT);
  const members = (dept: DepartmentId) => agents.filter((a) => a.department === dept);
  const slotRoom = (slot: string) => SLOTS.find((s) => s.id === slot)!.room;

  // 1. Departments claim rooms: the lead's department takes the lead's room, then departments that match a room's own, then the roomiest free room.
  const claimed = new Map<DepartmentId, RoomId[]>();
  const roomOwner = new Map<RoomId, DepartmentId>();
  const claim = (dept: DepartmentId, room: RoomId) => { claimed.set(dept, [...(claimed.get(dept) ?? []), room]); roomOwner.set(room, dept); };
  const active = departments.filter((d) => members(d.id).length > 0);
  if (lead) claim(lead.department, slotRoom(LEAD_SLOT));
  for (const d of active) {
    const own = roomsWithDesks.find((r) => defaultDept.get(r) === d.id && !roomOwner.has(r));
    if (!claimed.has(d.id) && own) claim(d.id, own);
  }
  for (const d of active) {
    if (claimed.has(d.id)) continue;
    const open = roomsWithDesks.filter((r) => !roomOwner.has(r)).sort((a, b) => free.get(b)!.length - free.get(a)!.length);
    // no unclaimed room left: share the room with the most free desks
    const room = open[0] ?? [...roomsWithDesks].sort((a, b) => free.get(b)!.length - free.get(a)!.length)[0]!;
    claim(d.id, room);
  }

  // 2. Seat each department in its rooms; the leftovers take any free desk, nearest room order first.
  const overflow: AgentProfile[] = [];
  for (const d of active) {
    for (const agent of members(d.id)) {
      if (slotOf.has(agent.id)) continue;
      const room = (claimed.get(d.id) ?? []).find((r) => free.get(r)!.length > 0);
      if (room) seat(agent.id, free.get(room)![0]!); else overflow.push(agent);
    }
  }
  for (const agent of [...overflow, ...agents.filter((a) => !slotOf.has(a.id) && !overflow.includes(a))]) {
    if (slotOf.has(agent.id)) continue;
    const room = roomsWithDesks.find((r) => free.get(r)!.length > 0);
    if (room) seat(agent.id, free.get(room)![0]!);
  }

  // 3. Signs.
  const relabel = new Map<RoomId, string[] | null>();
  const name = new Map(departments.map((d) => [d.id, d.name]));
  for (const room of roomsWithDesks) {
    const depts = [...new Set([...occupant].filter(([slot]) => slotRoom(slot) === room).map(([, a]) => agents.find((x) => x.id === a)!.department))];
    const keeps = depts.length === 1 && depts[0] === defaultDept.get(room);
    if (!keeps) relabel.set(room, depts.length ? depts.map((d) => name.get(d) ?? d) : null);
  }
  return { slotOf, occupant, deskSeat: new Map([...slotOf].map(([a, s]) => [a, `desk:${s}`])), relabel };
}
