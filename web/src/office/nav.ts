/** A* on a grid with line-of-sight smoothing. Walls, furniture and chairs are obstacles. Pure TS; also runs in tests. */
import { ITEMS, itemRect, OFFICE, SEATS, WALLS, type Rect, type Seat } from './layout.ts';

export type Point = [number, number];
export const AGENT_RADIUS = 0.19;
const CELL = 0.15;

/** Obstacle rectangles (inflated by the radius). */
export function obstacles(r = AGENT_RADIUS): Rect[] {
  const out: Rect[] = [];
  const push = (q: Rect) => out.push({ x0: q.x0 - r, z0: q.z0 - r, x1: q.x1 + r, z1: q.z1 + r });
  for (const w of WALLS) {
    const alongX = w.z0 === w.z1;
    const lo = alongX ? Math.min(w.x0, w.x1) : Math.min(w.z0, w.z1);
    const hi = alongX ? Math.max(w.x0, w.x1) : Math.max(w.z0, w.z1);
    const line = alongX ? w.z0 : w.x0;
    const t = w.kind === 'outer' || w.kind === 'edge' ? 0.05 : OFFICE.thick / 2 + 0.03;
    let cur = lo;
    const open = w.openings.filter((o) => o.type !== 'window').sort((a, b) => a.at - b.at);
    const run = (a: number, b: number) => {
      if (b - a < 0.01) return;
      push(alongX ? { x0: a, z0: line - t, x1: b, z1: line + t } : { x0: line - t, z0: a, x1: line + t, z1: b });
    };
    for (const o of open) {
      // door frames protrude into the opening
      const half = o.w / 2 - (o.type === 'door' ? 0.06 : 0);
      run(cur, o.at - half);
      cur = o.at + half;
    }
    run(cur, hi);
  }
  for (const it of ITEMS) { const q = itemRect(it); if (q) push(q); }
  for (const s of SEATS) if (s.chair) push({ x0: s.x - 0.24, z0: s.z - 0.24, x1: s.x + 0.24, z1: s.z + 0.24 });
  return out;
}

export class Nav {
  readonly cell = CELL;
  readonly w = Math.ceil(OFFICE.w / CELL);
  readonly h = Math.ceil(OFFICE.d / CELL);
  private blocked: Uint8Array;
  private cost: Float32Array;

  constructor() {
    const { w, h } = this;
    this.blocked = new Uint8Array(w * h);
    for (const q of obstacles()) {
      const i0 = Math.max(0, Math.ceil(q.x0 / CELL - 0.5)), i1 = Math.min(w - 1, Math.floor(q.x1 / CELL - 0.5));
      const j0 = Math.max(0, Math.ceil(q.z0 / CELL - 0.5)), j1 = Math.min(h - 1, Math.floor(q.z1 / CELL - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.blocked[j * w + i] = 1;
    }
    for (let i = 0; i < w; i++) this.blocked[i] = this.blocked[(h - 1) * w + i] = 1;
    for (let j = 0; j < h; j++) this.blocked[j * w] = this.blocked[j * w + w - 1] = 1;
    // pockets unreachable from the corridor also count as obstacles
    const seen = new Uint8Array(w * h);
    const stack = [this.index(2.2, 9.3)];
    seen[stack[0]!] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      for (const n of [k - 1, k + 1, k - w, k + w]) if (n >= 0 && n < w * h && !seen[n] && !this.blocked[n]) { seen[n] = 1; stack.push(n); }
    }
    for (let k = 0; k < w * h; k++) if (!seen[k]) this.blocked[k] = 1;
    // passing right next to an obstacle costs a bit more: paths gravitate toward the middle of openings
    this.cost = new Float32Array(w * h).fill(1);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      if (this.blocked[k]) continue;
      if (this.blocked[k - 1] || this.blocked[k + 1] || this.blocked[k - w] || this.blocked[k + w]) this.cost[k] = 1.7;
    }
  }

  private index(x: number, z: number) {
    return Math.min(this.h - 1, Math.max(0, Math.floor(z / CELL))) * this.w + Math.min(this.w - 1, Math.max(0, Math.floor(x / CELL)));
  }
  private center(k: number): Point { return [((k % this.w) + 0.5) * CELL, (Math.floor(k / this.w) + 0.5) * CELL]; }
  walkable(x: number, z: number): boolean { return x >= 0 && z >= 0 && x < OFFICE.w && z < OFFICE.d && !this.blocked[this.index(x, z)]; }

  /** Whether the segment between two points is free of obstacles. */
  clear(a: Point, b: Point): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.4)));
    for (let i = 0; i <= n; i++) if (!this.walkable(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
    return true;
  }

  private nearest(k: number): number {
    if (!this.blocked[k]) return k;
    const { w, h } = this;
    const i0 = k % w, j0 = Math.floor(k / w);
    for (let r = 1; r < 24; r++) {
      let best = -1, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= w || j >= h || this.blocked[j * w + i]) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = j * w + i; }
      }
      if (best >= 0) return best;
    }
    return k;
  }

  /** Path from `from` to `to`; intermediate points excluding the start, plus the target. null if there is no path. */
  path(from: Point, to: Point): Point[] | null {
    const { w, h } = this;
    const start = this.nearest(this.index(...from)), goal = this.nearest(this.index(...to));
    const g = new Float32Array(w * h).fill(Infinity);
    const parent = new Int32Array(w * h).fill(-1);
    const closed = new Uint8Array(w * h);
    const gi = goal % w, gj = Math.floor(goal / w);
    const heur = (k: number) => { const dx = Math.abs((k % w) - gi), dz = Math.abs(Math.floor(k / w) - gj); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    const heap: [number, number][] = [];
    const push = (f: number, k: number) => {
      heap.push([f, k]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; }
    };
    const pop = () => {
      const top = heap[0]!, last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c]![0] < heap[m]![0]) m = c;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i]!, heap[m]!];
          i = m;
        }
      }
      return top[1];
    };
    g[start] = 0;
    push(heur(start), start);
    while (heap.length) {
      const k = pop();
      if (k === goal) break;
      if (closed[k]) continue;
      closed[k] = 1;
      const i = k % w, j = Math.floor(k / w);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const x = i + di, y = j + dj;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const n = y * w + x;
        // no corner cutting on diagonals
        if (this.blocked[n] || closed[n] || (di && dj && (this.blocked[j * w + x] || this.blocked[y * w + i]))) continue;
        const d = g[k]! + (di && dj ? 1.4142 : 1) * this.cost[n]!;
        if (d < g[n]!) { g[n] = d; parent[n] = k; push(d + heur(n), n); }
      }
    }
    if (goal !== start && parent[goal]! < 0) return null;
    const cells: Point[] = [];
    for (let k = goal; k >= 0 && k !== start; k = parent[k]!) cells.push(this.center(k));
    cells.reverse();
    const raw: Point[] = [this.center(start), ...cells];
    if (this.walkable(...to)) raw.push(to);
    // if there is line of sight, skip intermediate points
    const out: Point[] = [];
    let a = 0;
    let anchor: Point = this.walkable(...from) ? from : raw[0]!;
    while (a < raw.length - 1) {
      let b = raw.length - 1;
      while (b > a + 1 && !this.clear(anchor, raw[b]!)) b--;
      anchor = raw[b]!;
      out.push(anchor);
      a = b;
    }
    if (!out.length) out.push(raw.at(-1)!);
    return out;
  }

  /** First valid point from which the seat point is approached. */
  approach(seat: Seat): Point {
    return seat.approaches.find((p) => this.walkable(...p)) ?? this.center(this.nearest(this.index(...seat.approaches[0]!)));
  }
}
