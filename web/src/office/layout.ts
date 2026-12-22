/**
 * Single source of truth for the office layout. Pure data: no three or DOM; model generation, pathfinding, seat points
 * and tests read it. Units are meters; x points east (right), z south (toward the camera), y up.
 * The camera looks from the southeast: the back walls are the north (z=0) and west (x=0) walls.
 * A piece of furniture's local +z is its front (the side where the sitter is); `yaw` rotates it.
 */
import type { DepartmentId } from '../../../core/types.ts';

export const OFFICE = {
  w: 40, d: 28,
  /** Height of the back (north, west) outer walls. */
  wallH: 3.1,
  /** Height of the low partition. */
  partH: 1.25,
  /** Height of the front (south, east) edges. */
  edgeH: 0.5,
  glassH: 2.35,
  doorH: 2.1,
  thick: 0.16,
  outerThick: 0.3,
} as const;

export type RoomId =
  | 'library' | 'owner' | 'board' | 'ops' | 'research'
  | 'product' | 'design' | 'meeting-a' | 'meeting-b' | 'lounge'
  | 'engineering' | 'ai-data' | 'growth' | 'finance' | 'quality'
  | 'corridor-n' | 'corridor-s';

export type FloorKind = 'planks-x' | 'planks-z' | 'tile';

export interface Room {
  id: RoomId;
  /** English source name; the displayed name is `roomName(id)` in names.ts. Baked into the wall signs. */
  name: string;
  /** The record the department color comes from; none for common areas. */
  dept?: DepartmentId;
  x0: number; z0: number; x1: number; z1: number;
  floor: FloorKind;
  /** Screen route to open on click. */
  route: string;
  kind: 'work' | 'meeting' | 'common' | 'corridor';
  /** Sign color of common areas (those without a department). */
  accent?: string;
}

export const ROOMS: Room[] = [
  // North band
  { id: 'library', name: 'Library', x0: 0, z0: 0, x1: 8, z1: 8, floor: 'planks-z', route: '/research', kind: 'common', accent: '#8C5A3C' },
  { id: 'owner', name: "Owner's Office", dept: 'executive', x0: 8, z0: 0, x1: 17, z1: 8, floor: 'planks-x', route: '/decisions', kind: 'work' },
  { id: 'board', name: 'Boardroom', dept: 'executive', x0: 17, z0: 0, x1: 26, z1: 8, floor: 'planks-x', route: '/boardroom', kind: 'meeting' },
  { id: 'ops', name: 'Operations Center', dept: 'operations', x0: 26, z0: 0, x1: 33, z1: 8, floor: 'planks-x', route: '/tasks', kind: 'work' },
  { id: 'research', name: 'Research Lab', dept: 'research', x0: 33, z0: 0, x1: 40, z1: 8, floor: 'tile', route: '/research', kind: 'work' },
  // Middle band
  { id: 'product', name: 'Product', dept: 'product', x0: 0, z0: 10.5, x1: 8, z1: 18.5, floor: 'planks-x', route: '/tasks', kind: 'work' },
  { id: 'design', name: 'Design Studio', dept: 'design', x0: 8, z0: 10.5, x1: 16, z1: 18.5, floor: 'planks-z', route: '/deliverables', kind: 'work' },
  { id: 'meeting-a', name: 'Meeting Room A', dept: 'executive', x0: 16, z0: 10.5, x1: 22, z1: 18.5, floor: 'planks-x', route: '/boardroom', kind: 'meeting' },
  { id: 'meeting-b', name: 'Meeting Room B', dept: 'executive', x0: 22, z0: 10.5, x1: 28, z1: 18.5, floor: 'planks-x', route: '/boardroom', kind: 'meeting' },
  { id: 'lounge', name: 'Coffee & Lounge', x0: 28, z0: 10.5, x1: 40, z1: 18.5, floor: 'tile', route: '/team', kind: 'common', accent: '#C8643C' },
  // South band
  { id: 'engineering', name: 'Engineering', dept: 'engineering', x0: 0, z0: 21, x1: 13, z1: 28, floor: 'planks-x', route: '/team', kind: 'work' },
  { id: 'ai-data', name: 'AI & Data', dept: 'ai-data', x0: 13, z0: 21, x1: 21, z1: 28, floor: 'planks-x', route: '/experiments', kind: 'work' },
  { id: 'growth', name: 'Marketing & Sales', dept: 'growth', x0: 21, z0: 21, x1: 28, z1: 28, floor: 'planks-z', route: '/projects', kind: 'work' },
  { id: 'finance', name: 'Finance', dept: 'finance', x0: 28, z0: 21, x1: 34, z1: 28, floor: 'planks-x', route: '/usage', kind: 'work' },
  { id: 'quality', name: 'Quality', dept: 'quality', x0: 34, z0: 21, x1: 40, z1: 28, floor: 'planks-z', route: '/tasks', kind: 'work' },
  // Corridors
  { id: 'corridor-n', name: 'Corridor', x0: 0, z0: 8, x1: 40, z1: 10.5, floor: 'planks-x', route: '/', kind: 'corridor' },
  { id: 'corridor-s', name: 'Corridor', x0: 0, z0: 18.5, x1: 40, z1: 21, floor: 'planks-x', route: '/', kind: 'corridor' },
];
export const roomById = (id: RoomId): Room => ROOMS.find((r) => r.id === id) as Room;
export const roomAt = (x: number, z: number): Room | undefined => ROOMS.find((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1);

// ---------------------------------------------------------------- walls
export interface Opening {
  /** Absolute position along the wall (x or z). */
  at: number;
  w: number;
  type: 'door' | 'window' | 'gap';
  sill?: number;
  h?: number;
}
export type WallKind = 'outer' | 'edge' | 'partition' | 'glass';
export interface Wall { x0: number; z0: number; x1: number; z1: number; kind: WallKind; openings: Opening[] }

const door = (at: number, w = 1.3): Opening => ({ at, w, type: 'door' });
const win = (at: number, w = 1.8, sill = 0.9, h = 1.5): Opening => ({ at, w, type: 'window', sill, h });
const gap = (at: number, w: number): Opening => ({ at, w, type: 'gap' });
const wall = (x0: number, z0: number, x1: number, z1: number, kind: WallKind, openings: Opening[] = []): Wall => ({ x0, z0, x1, z1, kind, openings });

export const WALLS: Wall[] = [
  // Outer shell: north and west full height, south and east low
  wall(0, 0, 40, 0, 'outer', [win(4, 2.2), win(12.5, 2.6), win(18.6, 1.6), win(24.4, 1.6), win(36.5, 2.2)]),
  wall(0, 0, 0, 28, 'outer', [win(4, 2.2), win(14.5, 2.6), win(23.2, 1.8), win(26.1, 1.8)]),
  wall(0, 28, 40, 28, 'edge'),
  wall(40, 0, 40, 28, 'edge'),

  // Lower edge of the north band (z=8); the owner's office is separated by glass and walnut
  wall(0, 8, 8, 8, 'partition', [door(4.2)]),
  wall(8, 8, 17, 8, 'glass', [door(12.5)]),
  wall(17, 8, 40, 8, 'partition', [door(21.5, 2.0), door(29.5, 1.6), door(36.5)]),
  wall(8, 0, 8, 8, 'glass'),
  wall(17, 0, 17, 8, 'glass'),
  wall(26, 0, 26, 8, 'partition'),
  wall(33, 0, 33, 8, 'partition'),

  // Upper edge of the middle band (z=10.5): meeting rooms glass, lounge open
  wall(0, 10.5, 16, 10.5, 'partition', [door(4.2), door(12)]),
  wall(16, 10.5, 28, 10.5, 'glass', [door(19, 1.2)]),
  // Lower edge of the middle band (z=18.5)
  wall(0, 18.5, 16, 18.5, 'partition', [door(4.2), door(12)]),
  wall(16, 18.5, 28, 18.5, 'glass', [door(25, 1.2)]),
  wall(8, 10.5, 8, 18.5, 'partition', [gap(14.5, 1.4)]),
  wall(16, 10.5, 16, 18.5, 'glass'),
  wall(22, 10.5, 22, 18.5, 'glass'),
  wall(28, 10.5, 28, 18.5, 'glass'),

  // Upper edge of the south band (z=21)
  wall(0, 21, 40, 21, 'partition', [door(6.5), door(17), door(24.5), door(31), door(37)]),
  wall(13, 21, 13, 28, 'partition'),
  wall(21, 21, 21, 28, 'partition'),
  wall(28, 21, 28, 28, 'partition'),
  wall(34, 21, 34, 28, 'partition'),
];

// ---------------------------------------------------------------- furniture
/** Footprint (local dimensions) and whether it blocks pathfinding. */
export const FOOT: Record<string, { w: number; d: number; block: boolean }> = {
  workstation: { w: 1.7, d: 0.9, block: true },
  'round-table': { w: 1.1, d: 1.1, block: true },
  stool: { w: 0.4, d: 0.4, block: true },
  plant: { w: 0.6, d: 0.6, block: true },
  'plant-small': { w: 0.4, d: 0.4, block: true },
  rug: { w: 1, d: 1, block: false },
  whiteboard: { w: 1.9, d: 0.4, block: true },
  kanban: { w: 1.9, d: 0.4, block: true },
  rack: { w: 0.7, d: 0.9, block: true },
  credenza: { w: 1.6, d: 0.5, block: true },
  cabinet: { w: 1.0, d: 0.5, block: true },
  bookcase: { w: 1.2, d: 0.4, block: true },
  beanbag: { w: 0.9, d: 0.9, block: true },
  'floor-lamp': { w: 0.4, d: 0.4, block: true },
  bin: { w: 0.3, d: 0.3, block: true },
  'side-table': { w: 0.5, d: 0.5, block: true },
  sign: { w: 1.8, d: 0.1, block: false },
  poster: { w: 0.7, d: 0.1, block: false },
  clock: { w: 0.45, d: 0.1, block: false },
  pinboard: { w: 1.5, d: 0.1, block: false },
  'arc-lamp': { w: 0.45, d: 0.45, block: true },
  'maker-bench': { w: 1.3, d: 0.62, block: true },
  backpack: { w: 0.35, d: 0.25, block: false },
  skateboard: { w: 0.8, d: 0.22, block: false },
  planter: { w: 0.46, d: 1.8, block: true },
  'window-bench': { w: 1.7, d: 0.5, block: true },
  'string-lights': { w: 1, d: 0.1, block: false },
  'library-shelf': { w: 1.5, d: 0.42, block: true },
  ladder: { w: 0.5, d: 0.5, block: true },
  'reading-table': { w: 2.0, d: 1.1, block: true },
  globe: { w: 0.55, d: 0.55, block: true },
  armchair: { w: 0.85, d: 0.85, block: true },
  sofa: { w: 2.2, d: 0.9, block: true },
  'coffee-table': { w: 1.1, d: 0.65, block: true },
  'owner-desk': { w: 2.3, d: 1.05, block: true },
  trophy: { w: 1.8, d: 0.45, block: true },
  'board-table': { w: 5.2, d: 1.6, block: true },
  'meeting-table': { w: 1.3, d: 2.9, block: true },
  'round-meeting': { w: 2.1, d: 2.1, block: true },
  'screen-stand': { w: 1.5, d: 0.5, block: true },
  'ops-wall': { w: 5.6, d: 0.1, block: false },
  'wall-screen': { w: 2, d: 0.1, block: false },
  'status-tower': { w: 0.4, d: 0.4, block: true },
  'lab-bench': { w: 3.6, d: 0.7, block: true },
  'sample-shelf': { w: 1.8, d: 0.4, block: true },
  'drafting-table': { w: 1.4, d: 0.9, block: true },
  swatches: { w: 1.8, d: 0.1, block: false },
  easel: { w: 0.8, d: 0.7, block: true },
  mannequin: { w: 0.45, d: 0.45, block: true },
  'chess-table': { w: 0.7, d: 0.7, block: true },
  'coffee-bar': { w: 3.6, d: 0.7, block: true },
  'bar-back': { w: 3.8, d: 0.4, block: true },
  fridge: { w: 0.8, d: 0.7, block: true },
  cooler: { w: 0.4, d: 0.4, block: true },
  foosball: { w: 1.5, d: 0.9, block: true },
  bench: { w: 1.5, d: 0.45, block: true },
  safe: { w: 0.8, d: 0.7, block: true },
  'data-table': { w: 1.3, d: 1.3, block: true },
  'robot-stand': { w: 0.8, d: 0.8, block: true },
  'device-shelf': { w: 1.6, d: 0.45, block: true },
  megaphone: { w: 0.5, d: 0.5, block: true },
};

export interface Item {
  kind: string;
  room: RoomId;
  x: number;
  z: number;
  yaw?: number;
  /** Overrides the footprint (local w x d). */
  size?: [number, number];
  opts?: Record<string, number | string | boolean>;
}

const items: Item[] = [];
const add = (kind: string, room: RoomId, x: number, z: number, yaw = 0, opts?: Item['opts'], size?: [number, number]) => {
  items.push({ kind, room, x, z, yaw, opts, size });
};

// ---------------------------------------------------------------- seating and waiting points
export type SeatKind = 'desk' | 'meeting' | 'lounge';
export interface Seat {
  id: string;
  kind: SeatKind;
  room: RoomId;
  /** The sitter's hip center (in the floor plane). */
  x: number; z: number;
  /** Direction the sitter faces: forward vector (sin yaw, cos yaw). */
  yaw: number;
  /** Height of the seat surface. */
  height: number;
  /** Approach points (in order of preference): walk here before sitting, and step out here after standing. */
  approaches: [number, number][];
  /** Swivel chair: drawn separately at runtime and turns with the sitter. */
  chair?: boolean;
  agent?: string;
}
const seats: Seat[] = [];

const R = (yaw: number, lx: number, lz: number): [number, number] => [lx * Math.cos(yaw) + lz * Math.sin(yaw), -lx * Math.sin(yaw) + lz * Math.cos(yaw)];
export const SEAT_H = { chair: 0.4, soft: 0.4, stool: 0.6 } as const;

/** Swivel chair: the sitter faces `yaw`; approached from the side (the chair turns that way, the sitter sits, it turns back). */
function chair(id: string, kind: SeatKind, room: RoomId, x: number, z: number, yaw: number, agent?: string) {
  const at = (side: number, fwd: number): [number, number] => { const [dx, dz] = R(yaw, side, fwd); return [x + dx, z + dz]; };
  seats.push({ id, kind, room, x, z, yaw, height: SEAT_H.chair, chair: true, agent, approaches: [at(0.7, 0), at(-0.7, 0), at(0.62, -0.5), at(-0.62, -0.5), at(0, -0.8)] });
}
/** Armchair, sofa, stool: approached from the front. */
/** Forward offset of the seat point from the armchair/sofa center (front edge 0.37-0.41, knee +0.22). */
export const SOFT_EDGE = 0.26;
function soft(id: string, room: RoomId, x: number, z: number, yaw: number, height: number = SEAT_H.soft, reach = 0.72) {
  const at = (side: number, fwd: number): [number, number] => { const [dx, dz] = R(yaw, side, fwd); return [x + dx, z + dz]; };
  // on armchairs and sofas one sits at the front edge: legs hang over the front, not through the body
  const [sx, sz] = height === SEAT_H.soft ? at(0, SOFT_EDGE) : [x, z];
  seats.push({ id, kind: 'lounge', room, x: sx, z: sz, yaw, height, approaches: [at(0, reach), at(0.6, 0.2), at(-0.6, 0.2), at(0.5, reach), at(-0.5, reach), at(0, -reach)] });
}

/** Work desk: desk + screens + that agent's desk items; the chair is separate. */
/**
 * A desk. `agent` is the id of the slot (the roster member the baked desk was modeled for: its prop and screens stay with the
 * desk). Who actually sits there is decided at run time by `assignOffice` in assign.ts.
 */
function workstation(agent: string, room: RoomId, x: number, z: number, yaw: number, opts: Item['opts'] = {}) {
  slots.push({ id: agent, room });
  add('workstation', room, x, z, yaw, { agent, ...opts });
  const [sx, sz] = R(yaw, 0, 0.62);
  chair(`desk:${agent}`, 'desk', room, x + sx, z + sz, yaw + Math.PI, agent);
}

export interface Slot { id: string; room: RoomId }
const slots: Slot[] = [];
/** Every desk, in layout order. */
export const SLOTS: Slot[] = slots;

export interface Waypoint { id: string; room: RoomId; x: number; z: number; yaw: number; kind: 'coffee' | 'game' | 'library' | 'window' | 'corridor' | 'plant' }
const waypoints: Waypoint[] = [];
const spot = (kind: Waypoint['kind'], room: RoomId, x: number, z: number, yaw: number) => waypoints.push({ id: `${kind}:${waypoints.length}`, room, x, z, yaw, kind });

const sign = (room: RoomId, x: number, z: number, y: number, w = 1.7, yaw = 0) => {
  const r = roomById(room);
  add('sign', room, x, z, yaw, { text: r.name, color: r.accent ?? '', dept: r.dept ?? '', y, w });
};
const PI = Math.PI, H = Math.PI / 2;

// ================================================================ LIBRARY
sign('library', 4, 0.01, 2.77);
add('library-shelf', 'library', 0.98, 0.24, 0, { w: 1.5 }, [1.5, 0.42]);
add('library-shelf', 'library', 2.3, 0.24, 0, { w: 1.1 }, [1.1, 0.42]);
add('library-shelf', 'library', 5.75, 0.24, 0, { w: 1.1 }, [1.1, 0.42]);
add('library-shelf', 'library', 7.1, 0.24, 0, { w: 1.5 }, [1.5, 0.42]);
add('library-shelf', 'library', 0.24, 1.55, H, { w: 1.6 }, [1.6, 0.42]);
add('library-shelf', 'library', 0.24, 6.4, H, { w: 2.0 }, [2.0, 0.42]);
add('ladder', 'library', 0.85, 6.0, H);
add('rug', 'library', 4.0, 3.7, 0, { color: '#9C6B55' }, [3.6, 3.4]);
add('reading-table', 'library', 4.0, 3.7);
for (const [i, x] of [3.45, 4.55].entries()) { chair(`library:n${i}`, 'lounge', 'library', x, 2.75, 0); chair(`library:s${i}`, 'lounge', 'library', x, 4.65, PI); }
add('armchair', 'library', 6.75, 2.9, -H - 0.15, { color: 'teal' }); soft('library:a0', 'library', 6.75, 2.9, -H - 0.15);
add('armchair', 'library', 6.75, 4.9, -H + 0.15, { color: 'terracotta' }); soft('library:a1', 'library', 6.75, 4.9, -H + 0.15);
add('side-table', 'library', 7.3, 3.9);
add('floor-lamp', 'library', 7.45, 5.9);
add('globe', 'library', 1.6, 7.2);
add('plant', 'library', 7.3, 7.25, 0, { type: 'ficus' });
add('plant', 'library', 0.65, 3.1, 0, { type: 'snake' });
add('window-bench', 'library', 0.34, 4.0, H, undefined, [1.7, 0.5]);
spot('library', 'library', 2.3, 0.95, PI);
spot('library', 'library', 6.4, 0.95, PI);
spot('library', 'library', 1.0, 1.7, -H);

// ================================================================ OWNER OFFICE
sign('owner', 12.5, 0.01, 2.77);
add('rug', 'owner', 12.4, 2.9, 0, { color: '#8C5A4A' }, [4.4, 3.6]);
add('rug', 'owner', 14.9, 5.5, 0, { color: '#C9A06A' }, [2.6, 3.0]);
add('owner-desk', 'owner', 12.5, 2.65, PI);
chair('ceo:desk', 'meeting', 'owner', 12.5, 1.62, 0);
chair('ceo:guest0', 'meeting', 'owner', 11.75, 3.75, PI);
chair('ceo:guest1', 'meeting', 'owner', 13.25, 3.75, PI);
add('trophy', 'owner', 8.36, 2.3, H);
add('library-shelf', 'owner', 8.32, 4.9, H, { w: 1.6 }, [1.6, 0.42]);
add('sofa', 'owner', 16.3, 5.4, -H, { color: 'sage', w: 2.2 });
add('coffee-table', 'owner', 14.95, 5.4, H);
add('armchair', 'owner', 14.9, 7.0, PI, { color: 'mustard' });
add('plant', 'owner', 8.75, 0.85, 0, { type: 'palm' });
add('plant', 'owner', 16.3, 0.85, 0, { type: 'monstera' });
add('floor-lamp', 'owner', 16.5, 7.1);
add('globe', 'owner', 9.0, 7.0);
add('credenza', 'owner', 14.9, 0.34, 0);
add('poster', 'owner', 10.3, 0.0, 0, { variant: 0, y: 1.8, w: 0.8, h: 1.0 });

// ================================================================ BOARDROOM
sign('board', 21.5, 0.01, 2.77, 2.0);
add('rug', 'board', 21.5, 3.9, 0, { color: '#8E6F58' }, [7.4, 4.3]);
add('board-table', 'board', 21.5, 3.9);
for (const [i, x] of [19.6, 20.85, 22.15, 23.4].entries()) { chair(`board:n${i}`, 'meeting', 'board', x, 2.66, 0); chair(`board:s${i}`, 'meeting', 'board', x, 5.14, PI); }
chair('board:w', 'meeting', 'board', 18.45, 3.9, H);
chair('board:e', 'meeting', 'board', 24.55, 3.9, -H);
add('wall-screen', 'board', 21.5, 0.0, 0, { w: 3.0, h: 1.3, y: 1.72 });
add('credenza', 'board', 18.6, 0.34, 0);
add('credenza', 'board', 24.4, 0.34, 0);
add('whiteboard', 'board', 25.55, 3.9, -H);
add('plant', 'board', 17.6, 7.3, 0, { type: 'ficus' });
add('plant', 'board', 25.4, 7.3, 0, { type: 'monstera' });
add('plant', 'board', 17.55, 1.0, 0, { type: 'snake' });
add('floor-lamp', 'board', 25.5, 0.9);

// ================================================================ OPERATIONS
sign('ops', 29.5, 0.01, 2.77, 2.2);
add('ops-wall', 'ops', 29.5, 0.0, 0, { y: 1.62 });
add('rug', 'ops', 29.6, 3.7, 0, { color: '#B57A5C' }, [5.2, 3.0]);
workstation('lead', 'ops', 28.25, 3.0, 0, { monitors: 2 });
workstation('devops-engineer', 'ops', 31.0, 3.0, 0, { monitors: 2 });
add('status-tower', 'ops', 26.45, 0.55);
add('rack', 'ops', 32.45, 1.1, -H);
add('round-table', 'ops', 29.6, 6.35, 0, { height: 1.0 });
add('stool', 'ops', 28.75, 6.6, 0, { color: 'terracotta' });
add('stool', 'ops', 30.45, 6.6, 0, { color: 'teal' });
add('cabinet', 'ops', 32.55, 4.6, -H);
add('plant', 'ops', 32.4, 7.3, 0, { type: 'fern' });
add('plant', 'ops', 26.6, 7.3, 0, { type: 'snake' });
add('clock', 'ops', 26.09, 4.0, H, { y: 0.8 });

// ================================================================ RESEARCH LAB
sign('research', 36.5, 0.01, 2.77, 2.6);
workstation('market-research-analyst', 'research', 34.35, 2.5, H, { monitors: 1 });
workstation('customer-discovery-specialist', 'research', 34.35, 5.3, H, { monitors: 1 });
add('lab-bench', 'research', 39.45, 3.0, -H);
add('sample-shelf', 'research', 34.35, 0.25, 0);
add('sample-shelf', 'research', 38.8, 0.25, 0, { w: 1.6 }, [1.6, 0.4]);
add('armchair', 'research', 37.0, 6.65, H, { color: 'denim' }); soft('research:a0', 'research', 37.0, 6.65, H, 0.4, 0.62);
add('armchair', 'research', 39.1, 6.65, -H, { color: 'denim' }); soft('research:a1', 'research', 39.1, 6.65, -H, 0.4, 0.62);
add('side-table', 'research', 38.05, 7.1);
add('pinboard', 'research', 33.09, 3.9, H, { w: 1.8, h: 0.66, y: 0.66 });
add('plant', 'research', 33.5, 0.7, 0, { type: 'fern' });
add('plant', 'research', 33.55, 7.35, 0, { type: 'monstera' });
add('floor-lamp', 'research', 39.5, 5.6);

// ================================================================ PRODUCT
sign('product', 2.1, 10.59, 0.72, 1.5);
workstation('product-manager', 'product', 2.2, 12.8, H, { monitors: 1 });
workstation('product-strategist', 'product', 2.2, 16.1, H, { monitors: 1 });
add('rug', 'product', 2.6, 14.45, 0, { color: '#8E93C4' }, [2.9, 5.6]);
add('pinboard', 'product', 6.4, 10.59, 0, { w: 2.0, h: 0.66, y: 0.66 });
add('kanban', 'product', 6.3, 11.3);
add('chess-table', 'product', 6.0, 16.4);
add('stool', 'product', 5.25, 16.4, 0, { color: 'mustard' }); soft('product:c0', 'product', 5.25, 16.4, H, SEAT_H.stool, 0.6);
add('stool', 'product', 6.75, 16.4, 0, { color: 'teal' }); soft('product:c1', 'product', 6.75, 16.4, -H, SEAT_H.stool, 0.6);
add('beanbag', 'product', 5.2, 13.3, -0.6, { color: 'sage' });
add('side-table', 'product', 6.15, 13.3);
add('credenza', 'product', 0.34, 14.45, H);
add('plant', 'product', 0.6, 11.15, 0, { type: 'monstera' });
add('plant', 'product', 0.6, 17.9, 0, { type: 'snake' });
add('plant', 'product', 7.4, 17.85, 0, { type: 'ficus', scale: 0.85 });

// ================================================================ DESIGN
sign('design', 9.7, 10.59, 0.72, 2.2);
workstation('product-designer', 'design', 9.4, 13.0, H, { monitors: 2 });
add('rug', 'design', 12.1, 15.2, 0, { color: '#D7A0B4', shape: 'round' }, [3.8, 3.8]);
add('drafting-table', 'design', 13.6, 12.2);
add('swatches', 'design', 14.4, 10.59, 0, { y: 0.66 });
add('easel', 'design', 11.3, 15.2, 0.35, { variant: 0 });
add('easel', 'design', 12.7, 16.5, -0.25, { variant: 1 });
add('mannequin', 'design', 8.75, 17.4, 0.6);
add('sofa', 'design', 15.3, 15.9, -H, { color: 'rose', w: 2.0 });
soft('design:s0', 'design', 15.25, 15.45, -H); soft('design:s1', 'design', 15.25, 16.35, -H);
add('coffee-table', 'design', 14.1, 15.9, H);
add('floor-lamp', 'design', 15.45, 17.8);
add('plant', 'design', 8.55, 11.1, 0, { type: 'ficus', scale: 0.85 });
add('plant', 'design', 15.4, 11.2, 0, { type: 'snake' });
add('cabinet', 'design', 9.9, 18.05, PI);
spot('window', 'design', 11.0, 16.2, PI);

// ================================================================ MEETING A
sign('meeting-a', 17.3, 10.6, 2.6, 1.4);
add('rug', 'meeting-a', 19.0, 14.6, 0, { color: '#8AA79B' }, [4.0, 4.6]);
add('meeting-table', 'meeting-a', 19.0, 14.6);
for (const [i, z] of [13.65, 14.6, 15.55].entries()) { chair(`meeting-a:w${i}`, 'meeting', 'meeting-a', 17.95, z, H); chair(`meeting-a:e${i}`, 'meeting', 'meeting-a', 20.05, z, -H); }
add('screen-stand', 'meeting-a', 17.15, 11.2, 0.25);
add('whiteboard', 'meeting-a', 20.85, 11.15);
add('plant', 'meeting-a', 16.6, 17.85, 0, { type: 'monstera' });
add('plant', 'meeting-a', 21.45, 17.85, 0, { type: 'snake' });

// ================================================================ MEETING B
sign('meeting-b', 26.6, 10.6, 2.6, 1.4);
add('rug', 'meeting-b', 25.0, 14.5, 0, { color: '#C79A78', shape: 'round' }, [4.4, 4.4]);
add('round-meeting', 'meeting-b', 25.0, 14.5);
for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + PI / 6; chair(`meeting-b:${i}`, 'meeting', 'meeting-b', 25 + Math.sin(a) * 1.45, 14.5 + Math.cos(a) * 1.45, a + PI); }
add('screen-stand', 'meeting-b', 26.85, 11.2, -0.25);
add('whiteboard', 'meeting-b', 23.2, 11.15);
add('plant', 'meeting-b', 22.6, 17.85, 0, { type: 'ficus', scale: 0.85 });
add('plant', 'meeting-b', 27.4, 17.85, 0, { type: 'fern' });

// ================================================================ COFFEE AND LOUNGE
add('bar-back', 'lounge', 30.9, 10.75);
sign('lounge', 30.9, 10.99, 1.82, 2.4);
add('coffee-bar', 'lounge', 30.9, 12.05);
for (const [i, x] of [29.8, 30.9, 32.0].entries()) { add('stool', 'lounge', x, 12.8, 0, { color: i === 1 ? 'mustard' : 'terracotta' }); soft(`lounge:bar${i}`, 'lounge', x, 12.8, PI, SEAT_H.stool, 0.6); }
add('fridge', 'lounge', 33.55, 10.95);
add('cooler', 'lounge', 34.45, 10.85);
add('rug', 'lounge', 36.6, 14.1, 0, { color: '#C98562' }, [4.6, 4.4]);
add('sofa', 'lounge', 36.6, 12.35, 0, { color: 'teal', w: 2.5 });
add('sofa', 'lounge', 36.6, 15.85, PI, { color: 'terracotta', w: 2.5 });
for (const [i, x] of [35.85, 36.6, 37.35].entries()) { soft(`lounge:n${i}`, 'lounge', x, 12.45, 0, SEAT_H.soft, 0.68); soft(`lounge:s${i}`, 'lounge', x, 15.75, PI, SEAT_H.soft, 0.68); }
add('coffee-table', 'lounge', 36.6, 14.1);
add('armchair', 'lounge', 34.35, 14.1, H, { color: 'mustard' }); soft('lounge:a0', 'lounge', 34.35, 14.1, H, 0.4, 0.66);
add('arc-lamp', 'lounge', 38.65, 12.1, -H, { reach: 1.1, height: 1.7, color: 'mustard' });
add('beanbag', 'lounge', 38.9, 15.0, -2.0, { color: 'mustard' });
add('rug', 'lounge', 30.9, 16.1, 0, { color: '#6F9C8C', shape: 'round' }, [3.2, 3.2]);
add('foosball', 'lounge', 30.9, 16.1);
add('string-lights', 'lounge', 30.9, 10.9, 0, { len: 3.6, h: 2.2 });
add('plant', 'lounge', 28.55, 11.0, 0, { type: 'monstera' });
add('plant', 'lounge', 39.3, 11.0, 0, { type: 'palm' });
add('plant', 'lounge', 28.55, 17.9, 0, { type: 'ficus', scale: 0.9 });
add('plant', 'lounge', 33.4, 17.9, 0, { type: 'fern' });
add('plant', 'lounge', 39.35, 17.8, 0, { type: 'palm' });
add('planter', 'lounge', 33.25, 15.4, 0, undefined, [0.46, 1.8]);
spot('coffee', 'lounge', 33.4, 12.2, PI);
spot('coffee', 'lounge', 34.4, 11.7, PI);
spot('coffee', 'lounge', 28.95, 12.9, H);
spot('game', 'lounge', 30.9, 15.15, 0);
spot('game', 'lounge', 30.9, 17.05, PI);
spot('game', 'lounge', 29.6, 16.1, H);
spot('window', 'lounge', 39.3, 13.6, H);

// ================================================================ ENGINEERING
workstation('software-architect', 'engineering', 2.7, 23.2, H, { monitors: 1 });
workstation('frontend-developer', 'engineering', 2.7, 26.1, H, { monitors: 2 });
workstation('backend-developer', 'engineering', 7.0, 23.2, H, { monitors: 1 });
workstation('graphics-developer', 'engineering', 7.0, 26.1, H, { monitors: 1 });
add('rug', 'engineering', 3.15, 24.65, 0, { color: '#86A69A' }, [2.9, 5.1]);
add('rug', 'engineering', 7.45, 24.65, 0, { color: '#C99A70' }, [2.9, 5.1]);
add('whiteboard', 'engineering', 10.1, 21.75, 0);
add('kanban', 'engineering', 12.0, 21.75, 0);
add('rack', 'engineering', 12.35, 24.25, 0);
add('round-table', 'engineering', 10.3, 26.0, 0, { height: 1.0 });
add('stool', 'engineering', 9.6, 26.7, 0, { color: 'teal' });
add('stool', 'engineering', 11.0, 26.7, 0, { color: 'mustard' });
add('plant', 'engineering', 0.85, 21.75, 0, { type: 'monstera' });
add('planter', 'engineering', 5.05, 24.65, 0, undefined, [0.46, 1.9]);
add('plant', 'engineering', 8.95, 24.9, 0, { type: 'ficus', scale: 0.92 });
add('plant-small', 'engineering', 9.0, 22.0, 0);
add('credenza', 'engineering', 4.9, 21.6, 0, { top: 'printer' });
add('floor-lamp', 'engineering', 0.75, 27.45, 0);
add('bin', 'engineering', 8.4, 22.4, 0);
add('plant', 'engineering', 12.4, 27.35, 0, { type: 'snake' });
add('plant', 'engineering', 8.9, 27.45, 0, { type: 'fern', scale: 0.85 });
add('bookcase', 'engineering', 0.2, 24.65, H, { w: 1.04 });
add('sign', 'engineering', 0.0, 24.65, H, { text: 'Engineering', dept: 'engineering', y: 2.55, w: 1.7 });
add('poster', 'engineering', 0.0, 21.7, H, { variant: 0, y: 1.9 });
add('clock', 'engineering', 0.0, 27.62, H, { y: 2.3 });
add('poster', 'engineering', 0.0, 27.55, H, { variant: 1, w: 0.5, h: 0.66, y: 1.6 });
add('pinboard', 'engineering', 2.0, 21.085, 0, { w: 1.7, h: 0.64, y: 0.66 });
add('maker-bench', 'engineering', 12.5, 26.1, -H);
add('beanbag', 'engineering', 9.7, 23.45, 0.55, { color: 'mustard' });
add('side-table', 'engineering', 10.75, 23.45, 0);
add('arc-lamp', 'engineering', 11.3, 23.25, -1.35, { reach: 1.1, height: 1.62, color: 'terracotta' });
add('backpack', 'engineering', 3.95, 27.15, -0.7);
add('skateboard', 'engineering', 6.4, 27.2, 0.12);
add('window-bench', 'engineering', 0.34, 23.2, H, undefined, [1.7, 0.5]);
add('credenza', 'engineering', 0.34, 26.1, H);
add('string-lights', 'engineering', 3.0, 21.09, 0, { len: 5.6, h: 1.27 });
add('string-lights', 'engineering', 10.05, 21.09, 0, { len: 5.6, h: 1.27 });

// ================================================================ AI AND DATA
sign('ai-data', 14.6, 21.09, 0.72, 2.3);
workstation('ai-engineer', 'ai-data', 15.0, 23.3, H, { monitors: 2 });
workstation('data-engineer', 'ai-data', 15.0, 26.2, H, { monitors: 2 });
add('rug', 'ai-data', 15.5, 24.75, 0, { color: '#9C8BC0' }, [2.9, 5.1]);
add('rack', 'ai-data', 20.4, 22.9, -H);
add('rack', 'ai-data', 20.4, 23.8, -H);
add('data-table', 'ai-data', 18.4, 24.6);
add('robot-stand', 'ai-data', 19.9, 26.9, -0.8);
add('whiteboard', 'ai-data', 19.1, 21.75, 0, { content: 'network' });
add('beanbag', 'ai-data', 18.0, 26.9, 2.6, { color: 'plum' });
add('plant', 'ai-data', 13.5, 21.65, 0, { type: 'snake' });
add('plant', 'ai-data', 13.55, 27.45, 0, { type: 'fern' });
add('plant', 'ai-data', 20.45, 25.3, 0, { type: 'monstera', scale: 0.85 });
add('floor-lamp', 'ai-data', 16.9, 27.5);

// ================================================================ MARKETING AND SALES
sign('growth', 22.4, 21.09, 0.72, 2.3);
workstation('business-development-specialist', 'growth', 22.8, 23.3, H, { monitors: 1 });
workstation('growth-marketer', 'growth', 22.8, 26.2, H, { monitors: 1 });
add('rug', 'growth', 23.3, 24.75, 0, { color: '#D89072' }, [2.9, 5.1]);
add('pinboard', 'growth', 26.4, 21.09, 0, { w: 2.2, h: 0.7, y: 0.66 });
add('screen-stand', 'growth', 27.3, 23.4, -H);
add('sofa', 'growth', 26.6, 26.9, PI, { color: 'mustard', w: 1.8 });
soft('growth:s0', 'growth', 26.2, 26.85, PI, 0.4, 0.68); soft('growth:s1', 'growth', 27.0, 26.85, PI, 0.4, 0.68);
add('coffee-table', 'growth', 26.6, 25.6);
add('megaphone', 'growth', 27.4, 21.9, -0.7);
add('plant', 'growth', 21.55, 21.65, 0, { type: 'snake' });
add('plant', 'growth', 21.6, 27.45, 0, { type: 'fern' });
add('plant', 'growth', 27.45, 25.0, 0, { type: 'ficus', scale: 0.85 });

// ================================================================ FINANCE
sign('finance', 29.2, 21.09, 0.72, 1.5);
workstation('financial-analyst', 'finance', 29.8, 23.3, H, { monitors: 2 });
workstation('investment-analyst', 'finance', 29.8, 26.2, H, { monitors: 1 });
add('rug', 'finance', 30.3, 24.75, 0, { color: '#7E9F78' }, [2.9, 5.1]);
add('safe', 'finance', 33.45, 22.0, -H);
add('library-shelf', 'finance', 33.7, 24.5, -H, { w: 1.6 }, [1.6, 0.42]);
add('wall-screen', 'finance', 32.9, 21.085, 0, { w: 1.5, h: 0.6, y: 0.68 });
add('round-table', 'finance', 32.6, 26.5, 0, { height: 0.75 });
add('plant', 'finance', 28.5, 21.65, 0, { type: 'snake' });
add('plant', 'finance', 33.45, 27.4, 0, { type: 'monstera', scale: 0.85 });
add('plant', 'finance', 28.5, 27.45, 0, { type: 'succulent', scale: 1.8 });
add('floor-lamp', 'finance', 33.55, 23.1);

// ================================================================ QUALITY
sign('quality', 35.2, 21.09, 0.72, 1.5);
workstation('qa-engineer', 'quality', 35.25, 23.3, H, { monitors: 2 });
workstation('security-reviewer', 'quality', 35.25, 26.2, H, { monitors: 1 });
workstation('devils-advocate', 'quality', 38.75, 24.6, -H, { monitors: 1 });
add('rug', 'quality', 37.0, 24.75, 0, { color: '#C4767C' }, [4.6, 5.0]);
add('device-shelf', 'quality', 39.7, 22.2, -H);
add('safe', 'quality', 39.45, 27.0, -H, { vault: true });
add('whiteboard', 'quality', 38.8, 21.6, 0, { content: 'checklist' }, [1.7, 0.4]);
add('plant', 'quality', 34.5, 21.65, 0, { type: 'fern' });
add('plant', 'quality', 34.5, 27.45, 0, { type: 'snake' });
add('plant', 'quality', 37.6, 27.35, 0, { type: 'monstera', scale: 0.8 });

// ================================================================ CORRIDORS
const corridor = (room: RoomId, z: number, yaw: number, xs: [number, string][]) => {
  for (const [x, kind] of xs) {
    if (kind === 'bench' || kind === 'cooler' || kind === 'credenza') add(kind, room, x, z, yaw);
    else add('plant', room, x, z, yaw, { type: kind, scale: 0.8 });
  }
};
corridor('corridor-n', 8.42, 0, [[1.2, 'fern'], [6.6, 'bench'], [15.6, 'snake'], [18.4, 'bench'], [24.8, 'ficus'], [33, 'bench'], [39.3, 'monstera']]);
corridor('corridor-n', 10.12, PI, [[7.9, 'snake'], [15.4, 'cooler'], [27.6, 'fern']]);
corridor('corridor-s', 18.92, 0, [[0.6, 'monstera'], [8, 'bench'], [15.9, 'snake'], [21.9, 'bench'], [28, 'ficus'], [35.5, 'bench'], [39.3, 'fern']]);
corridor('corridor-s', 20.6, PI, [[10, 'credenza'], [19.6, 'snake'], [34, 'ficus']]);
spot('corridor', 'corridor-n', 3.0, 9.3, 0);
spot('corridor', 'corridor-n', 14.0, 9.2, H);
spot('corridor', 'corridor-n', 15.1, 9.3, -H);
spot('corridor', 'corridor-n', 27.0, 9.2, -H);
spot('corridor', 'corridor-s', 9.6, 19.7, H);
spot('corridor', 'corridor-s', 11.0, 19.7, -H);
spot('corridor', 'corridor-s', 26.5, 19.7, 0);
spot('plant', 'corridor-s', 0.9, 19.7, PI);

export const ITEMS: Item[] = items;
export const SEATS: Seat[] = seats;
export const WAYPOINTS: Waypoint[] = waypoints;

/** Axis-aligned rectangular obstacles from rotated footprints. */
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export function itemRect(it: Item): Rect | null {
  const f = FOOT[it.kind];
  if (!f?.block) return null;
  const [w, d] = it.size ?? [f.w, f.d];
  const yaw = it.yaw ?? 0;
  const q = Math.round(yaw / (Math.PI / 2));
  const aligned = Math.abs(yaw - q * (Math.PI / 2)) < 0.01;
  let hw = w / 2, hd = d / 2;
  if (aligned) { if (Math.abs(q) % 2 === 1) [hw, hd] = [hd, hw]; }
  else { const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); [hw, hd] = [hw * c + hd * s, hw * s + hd * c]; }
  return { x0: it.x - hw, z0: it.z - hd, x1: it.x + hw, z1: it.z + hd };
}
