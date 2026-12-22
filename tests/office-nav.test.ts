import { describe, expect, it } from 'vitest';
import organization from '../templates/venture-studio/organization.json' with { type: 'json' };
import { ITEMS, ROOMS, SEAT_H, SEATS, WAYPOINTS } from '../web/src/office/layout.ts';
import { Nav, obstacles, type Point } from '../web/src/office/nav.ts';

const nav = new Nav();
// obstacles without a radius: a path must never cross them
const solid = obstacles(0.02);
const inside = (x: number, z: number) => solid.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
const check = (from: Point, path: Point[]) => {
  let a = from;
  for (const b of path) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05) || 1;
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
      if (inside(x, z)) return `inside obstacle: ${x.toFixed(2)},${z.toFixed(2)}`;
    }
    a = b;
  }
  return null;
};

describe('office layout and pathfinding', () => {
  it('every agent has a desk seat and there are at least 24 rest spots', () => {
    for (const a of organization.agents) expect(SEATS.find((s) => s.agent === a.id && s.kind === 'desk'), a.id).toBeDefined();
    expect(SEATS.filter((s) => s.kind === 'lounge').length + WAYPOINTS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(SEATS.length);
    for (const room of ['board', 'meeting-a', 'meeting-b']) expect(SEATS.filter((s) => s.room === room && s.kind === 'meeting').length).toBeGreaterThanOrEqual(6);
  });
  it('every seat has a walkable approach point', () => {
    for (const s of SEATS) {
      const p = nav.approach(s);
      expect(nav.walkable(...p), s.id).toBe(true);
      expect(Math.hypot(p[0] - s.x, p[1] - s.z), s.id).toBeLessThan(1.1);
    }
  });
  it('the thigh of someone sitting on the sofa stays outside the front edge of the furniture', () => {
    // the knee is ~0.22 ahead of the seat point, thigh radius ~0.06; the sofa's front edge is 0.41 from its center
    for (const s of SEATS.filter((x) => x.kind === 'lounge' && !x.chair && x.height === SEAT_H.soft)) {
      const item = ITEMS.filter((i) => i.kind === 'sofa' || i.kind === 'armchair')
        .map((i) => ({ i, forward: (s.x - i.x) * Math.sin(s.yaw) + (s.z - i.z) * Math.cos(s.yaw), side: Math.abs((s.x - i.x) * Math.cos(s.yaw) - (s.z - i.z) * Math.sin(s.yaw)) }))
        .filter((c) => c.side < 1.2 && Math.abs(c.forward) < 0.5)
        .sort((a, b) => a.side - b.side)[0];
      expect(item, s.id).toBeDefined();
      expect(item!.forward + 0.22 - 0.06, s.id).toBeGreaterThanOrEqual(item!.i.kind === 'sofa' ? 0.41 : 0.37);
    }
  });
  it('rest spots are outside obstacles', () => {
    for (const w of WAYPOINTS) expect(nav.walkable(w.x, w.z), `${w.id} ${w.x},${w.z}`).toBe(true);
  });
  it('a path exists from every seat to every room and never enters an obstacle', () => {
    // one target per room: the first seat or rest spot in that room
    const targets: { room: string; p: Point }[] = [];
    for (const r of ROOMS) {
      const seat = SEATS.find((s) => s.room === r.id);
      const spot = WAYPOINTS.find((w) => w.room === r.id);
      targets.push({ room: r.id, p: seat ? nav.approach(seat) : [spot!.x, spot!.z] });
    }
    const bad: string[] = [];
    for (const s of SEATS) {
      const from = nav.approach(s);
      for (const t of targets) {
        const path = nav.path(from, t.p);
        if (!path) { bad.push(`${s.id} -> ${t.room}: no path`); continue; }
        const err = check(from, path);
        if (err) bad.push(`${s.id} -> ${t.room}: ${err}`);
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
  }, 60_000);
});
