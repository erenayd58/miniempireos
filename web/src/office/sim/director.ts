/**
 * Office behavior. Input is only the live state (core/live.ts) and short-lived markers from the event stream;
 * keyboard, reading, talking and meeting poses are not produced outside these. With no record, the agent rests.
 * Pure TS: no three or DOM.
 */
import { agentLive, presenceAt, type LiveState } from '../../../../core/live.ts';
import { OWNER, type ActivityCategory, type AgentId } from '../../../../core/types.ts';
import { SEATS, WAYPOINTS, type Seat, type Waypoint } from '../layout.ts';
import type { Nav, Point } from '../nav.ts';

export type Pose = 'stand' | 'walk' | 'sit' | 'type' | 'read' | 'talk' | 'listen' | 'wait' | 'coffee' | 'play' | 'browse';
export interface Goal {
  /** Seat or waiting-spot id. */
  place: string;
  pose: Pose;
  /** Shown faded in the label. */
  offline: boolean;
}

/** When left without tools it doesn't leave the desk immediately; for this duration it sits without typing. */
export const DESK_LINGER = 25_000;
const AMBIENT_MIN = 60_000, AMBIENT_SPAN = 120_000;

const seatById = new Map(SEATS.map((s) => [s.id, s]));
const spotById = new Map(WAYPOINTS.map((w) => [w.id, w]));

/** Rest spots, interleaved across places for variety. */
export const REST_PLACES: string[] = (() => {
  const lounge = [...SEATS.filter((s) => s.kind === 'lounge').map((s) => s.id), ...WAYPOINTS.map((w) => w.id)];
  const out: string[] = [];
  for (let step = 7, i = 0; out.length < lounge.length; i++) {
    const id = lounge[(i * step) % lounge.length]!;
    if (!out.includes(id)) out.push(id);
    else { const free = lounge.find((x) => !out.includes(x)); if (free) out.push(free); }
  }
  return out;
})();

/** A free lounge seat for an agent that has no desk; the same agent keeps the same seat while it stays free. */
const loungeSeats = SEATS.filter((s) => s.kind === 'lounge' && s.chair !== undefined).map((s) => s.id);
function hotDesk(id: AgentId, taken: Set<string>): string {
  const seats = loungeSeats.length ? loungeSeats : REST_PLACES;
  let i = hash(id) % seats.length;
  for (let n = 0; n < seats.length && taken.has(seats[i]!); n++) i = (i + 1) % seats.length;
  return seats[i]!;
}

const restPose = (id: string): Pose => {
  if (seatById.has(id)) return id.startsWith('library') ? 'read' : 'sit';
  const w = spotById.get(id) as Waypoint;
  return w.kind === 'coffee' ? 'coffee' : w.kind === 'game' ? 'play' : w.kind === 'library' ? 'browse' : 'stand';
};

export const poseFor = (category: ActivityCategory): Pose =>
  category === 'reading' || category === 'research' ? 'read' : category === 'communicating' || category === 'delegating' ? 'talk' : 'type';

export interface Memory {
  lastBusy: Map<AgentId, number>;
  rest: Map<AgentId, { place: string; until: number }>;
  /** Short talking duration opened by a message or speech event (end time). */
  talkUntil: Map<AgentId, number>;
}
export const createMemory = (): Memory => ({ lastBusy: new Map(), rest: new Map(), talkUntil: new Map() });

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Targets for all agents. `now` is real time live, a virtual clock in playback and demo. */
/**
 * All agents' goals. `now` is the real clock live and the virtual clock in replay and demo.
 * `deskOf` maps an agent to the seat of its desk; an agent without one (more agents than desks) works from a free lounge seat.
 */
export function goals(agents: readonly AgentId[], live: LiveState, now: number, memory: Memory, deskOf: (id: AgentId) => string | null = (id) => `desk:${id}`): Map<AgentId, Goal> {
  const out = new Map<AgentId, Goal>();
  const taken = new Set<string>();
  const resting: AgentId[] = [];
  const meetingSeats = new Map<string, number>();

  for (const id of agents) {
    const a = agentLive(live, id);
    const presence = presenceAt(a, now);
    const talking = (memory.talkUntil.get(id) ?? 0) > now;
    const assigned = deskOf(id);
    const desk = assigned ?? hotDesk(id, taken);
    if (!assigned) taken.add(desk);

    const meeting = a.meetingId ? live.meetings[a.meetingId] : undefined;
    if (meeting && presence !== 'offline') {
      const seats = SEATS.filter((s) => s.room === meeting.room && s.kind === 'meeting');
      const i = meetingSeats.get(meeting.id) ?? 0;
      const seat = seats[i];
      if (seat) {
        meetingSeats.set(meeting.id, i + 1);
        out.set(id, { place: seat.id, pose: talking ? 'talk' : 'listen', offline: false });
        taken.add(seat.id);
        continue;
      }
    }
    if (presence === 'working' || presence === 'waiting') {
      memory.lastBusy.set(id, now);
      const pose: Pose = presence === 'waiting' ? 'wait' : talking ? 'talk' : a.activity ? poseFor(a.activity.category) : 'sit';
      out.set(id, { place: desk, pose, offline: false });
      continue;
    }
    const since = now - (memory.lastBusy.get(id) ?? -Infinity);
    if (talking || (presence === 'idle' && since >= 0 && since < DESK_LINGER)) {
      out.set(id, { place: desk, pose: talking ? 'talk' : 'sit', offline: false });
      continue;
    }
    resting.push(id);
  }

  // resting: place stays fixed, occasionally moves to a free spot (ambient behavior, not a work indicator)
  for (const id of resting) {
    const r = memory.rest.get(id);
    const still = presenceAt(agentLive(live, id), now) === 'offline'; // offline agent does not change place
    if (r && (still || (now < r.until && now > r.until - (AMBIENT_MIN + AMBIENT_SPAN))) && !taken.has(r.place)) taken.add(r.place);
    else memory.rest.delete(id);
  }
  for (const id of resting) {
    let r = memory.rest.get(id);
    if (!r) {
      const slot = Math.floor(now / AMBIENT_MIN);
      let i = (hash(id) + slot) % REST_PLACES.length;
      while (taken.has(REST_PLACES[i]!)) i = (i + 1) % REST_PLACES.length;
      r = { place: REST_PLACES[i]!, until: now + AMBIENT_MIN + (hash(`${id}:${slot}`) % AMBIENT_SPAN) };
      memory.rest.set(id, r);
      taken.add(r.place);
    }
    const presence = presenceAt(agentLive(live, id), now);
    const offline = presence === 'offline';
    // Offline agents don't act out work or pastimes (no games, reading, coffee); they only stand or sit.
    out.set(id, { place: r.place, pose: offline ? (seatById.has(r.place) ? 'sit' : 'stand') : restPose(r.place), offline });
  }
  out.delete(OWNER);
  return out;
}

// ---------------------------------------------------------------- movement
export type Phase = 'walk' | 'mount' | 'seated' | 'dismount' | 'stand';
export interface Actor {
  id: AgentId;
  x: number; z: number; yaw: number;
  pose: Pose;
  phase: Phase;
  /** 0 standing, 1 seated. */
  sit: number;
  seatHeight: number;
  place: string;
  /** Walk cycle (radians). */
  stride: number;
  offline: boolean;
  path: Point[];
  t: number;
  /** Approach point when sitting down/standing up. */
  from: Point;
  speed: number;
}

export interface Motion {
  actors: Map<AgentId, Actor>;
  /** Swivel chair angles (seat id -> yaw). */
  chairs: Map<string, number>;
}
export const createMotion = (): Motion => ({ actors: new Map(), chairs: new Map(SEATS.filter((s) => s.chair).map((s) => [s.id, s.yaw])) });

export const angleLerp = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
const smooth = (t: number) => t * t * (3 - 2 * t);
const MOUNT = 0.9;

function placeInfo(place: string): { seat?: Seat; spot?: Waypoint } {
  const seat = seatById.get(place);
  return seat ? { seat } : { spot: spotById.get(place) };
}

/** Places at the target without animation (first load, mode change, wrap). */
export function snap(motion: Motion, id: AgentId, goal: Goal, nav: Nav) {
  const { seat, spot } = placeInfo(goal.place);
  const from: Point = seat ? nav.approach(seat) : [spot!.x, spot!.z];
  motion.actors.set(id, {
    id, place: goal.place, pose: goal.pose, offline: goal.offline, path: [], t: 0, from, stride: 0, speed: 1.6,
    x: seat ? seat.x : spot!.x, z: seat ? seat.z : spot!.z, yaw: seat ? seat.yaw : spot!.yaw,
    phase: seat ? 'seated' : 'stand', sit: seat ? 1 : 0, seatHeight: seat?.height ?? 0.4,
  });
  if (seat?.chair) motion.chairs.set(seat.id, seat.yaw);
}

/** Advances one frame. `rate` speeds up movement by playback speed. */
export function step(motion: Motion, targets: Map<AgentId, Goal>, nav: Nav, dt: number, rate = 1) {
  const chairGoal = new Map<string, number>();
  for (const s of SEATS) if (s.chair) chairGoal.set(s.id, s.yaw);

  for (const [id, goal] of targets) {
    let a = motion.actors.get(id);
    if (!a) { snap(motion, id, goal, nav); a = motion.actors.get(id)!; }
    a.offline = goal.offline;
    const moving = goal.place !== a.place;
    const current = placeInfo(a.place);
    const d = dt * rate;

    if (a.phase === 'seated') {
      if (moving) { a.phase = 'dismount'; a.t = 0; a.from = nav.approach(current.seat!); }
      else a.pose = goal.pose;
    } else if (a.phase === 'stand') {
      if (moving) { depart(a, goal, nav, [a.x, a.z]); }
      else { a.pose = goal.pose; a.yaw = angleLerp(a.yaw, current.spot!.yaw, dt * 6); }
    }

    if (a.phase === 'walk') {
      if (moving) depart(a, goal, nav, [a.x, a.z]);
      let left = a.speed * d;
      while (left > 0 && a.path.length) {
        const [tx, tz] = a.path[0]!;
        const dist = Math.hypot(tx - a.x, tz - a.z);
        if (dist <= left) { a.x = tx; a.z = tz; a.path.shift(); left -= dist; continue; }
        a.yaw = angleLerp(a.yaw, Math.atan2(tx - a.x, tz - a.z), d * 12);
        a.x += ((tx - a.x) / dist) * left;
        a.z += ((tz - a.z) / dist) * left;
        left = 0;
      }
      a.stride += a.speed * d * 7.2;
      a.pose = 'walk';
      const to = placeInfo(a.place);
      if (to.seat?.chair && a.path.length && Math.hypot(to.seat.x - a.x, to.seat.z - a.z) < 1.7) {
        chairGoal.set(to.seat.id, Math.atan2(a.from[0] - to.seat.x, a.from[1] - to.seat.z));
      }
      if (!a.path.length) {
        if (to.seat) { a.phase = 'mount'; a.t = 0; a.from = [a.x, a.z]; }
        else { a.phase = 'stand'; a.pose = goal.pose; }
      }
    } else if (a.phase === 'mount') {
      // turn back to the seat, step back and sit, then turn with the chair toward the desk
      const seat = current.seat!;
      a.t = Math.min(1, a.t + d / MOUNT);
      const open = Math.atan2(a.from[0] - seat.x, a.from[1] - seat.z);
      const turnOut = smooth(Math.min(1, a.t / 0.3)), slide = smooth(Math.min(1, Math.max(0, (a.t - 0.2) / 0.45))), turnIn = smooth(Math.max(0, (a.t - 0.65) / 0.35));
      a.x = a.from[0] + (seat.x - a.from[0]) * slide;
      a.z = a.from[1] + (seat.z - a.from[1]) * slide;
      a.yaw = angleLerp(angleLerp(a.yaw, open, turnOut), seat.yaw, turnIn);
      a.seatHeight = seat.height;
      a.sit = slide;
      a.pose = a.t < 0.2 ? 'walk' : 'sit';
      if (seat.chair) chairGoal.set(seat.id, angleLerp(open, seat.yaw, turnIn));
      if (a.t >= 1) { a.phase = 'seated'; a.yaw = seat.yaw; a.pose = goal.pose; }
    } else if (a.phase === 'dismount') {
      const seat = current.seat!;
      a.t = Math.min(1, a.t + d / (MOUNT * 0.8));
      const open = Math.atan2(a.from[0] - seat.x, a.from[1] - seat.z);
      const turn = smooth(Math.min(1, a.t / 0.4)), slide = smooth(Math.max(0, (a.t - 0.4) / 0.6));
      a.yaw = angleLerp(seat.yaw, open, turn);
      a.x = seat.x + (a.from[0] - seat.x) * slide;
      a.z = seat.z + (a.from[1] - seat.z) * slide;
      a.sit = 1 - slide;
      a.pose = a.t < 0.4 ? 'sit' : 'walk';
      a.stride += d * 5;
      if (seat.chair) chairGoal.set(seat.id, open);
      if (a.t >= 1) depart(a, goal, nav, [a.x, a.z]);
    } else if (a.phase === 'seated') {
      const seat = current.seat!;
      a.yaw = seat.yaw; a.sit = 1; a.x = seat.x; a.z = seat.z;
    }
  }
  for (const [seat, goal] of chairGoal) motion.chairs.set(seat, angleLerp(motion.chairs.get(seat)!, goal, dt * rate * 9));
}

function depart(a: Actor, goal: Goal, nav: Nav, from: Point) {
  const { seat, spot } = placeInfo(goal.place);
  const to: Point = seat ? nav.approach(seat) : [spot!.x, spot!.z];
  a.place = goal.place;
  a.path = nav.path(from, to) ?? [to];
  a.from = to;
  a.phase = 'walk';
  a.sit = 0;
  let length = 0, p = from;
  for (const q of a.path) { length += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
  // on long routes steps speed up so reaching a meeting doesn't take long on screen
  a.speed = Math.min(3, 1.5 + Math.max(0, length - 6) * 0.07);
}
