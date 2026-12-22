/** Shell: base, walls, windows, door frames. */
import { OFFICE, WALLS, type Opening, type Wall } from '../layout.ts';
import { C } from './palette.ts';
import { shade, type Vec3 } from './builder.ts';
import type { Ctx } from './ctx.ts';
import { windowDressing } from './decor.ts';

interface Run { s: number; e: number }
export interface Region { x0: number; z0: number; x1: number; z1: number }

/** Clips the wall to the region; walls on the region's camera-facing edge become a low edge. */
function clipWall(w: Wall, r: Region): Wall | null {
  const alongX = w.z0 === w.z1;
  const line = alongX ? w.z0 : w.x0;
  const lineMin = alongX ? r.z0 : r.x0, lineMax = alongX ? r.z1 : r.x1;
  if (line < lineMin - 1e-3 || line > lineMax + 1e-3) return null;
  const lo = Math.max(alongX ? Math.min(w.x0, w.x1) : Math.min(w.z0, w.z1), alongX ? r.x0 : r.z0);
  const hi = Math.min(alongX ? Math.max(w.x0, w.x1) : Math.max(w.z0, w.z1), alongX ? r.x1 : r.z1);
  if (hi - lo < 0.05) return null;
  const front = Math.abs(line - lineMax) < 1e-3;
  return {
    kind: front ? 'edge' : w.kind,
    x0: alongX ? lo : line, x1: alongX ? hi : line,
    z0: alongX ? line : lo, z1: alongX ? line : hi,
    openings: front ? [] : w.openings.filter((o) => o.at > lo && o.at < hi),
  };
}

/** Removes openings in the span [a,b] along the wall and returns the solid pieces. */
function solidRuns(a: number, b: number, ops: Opening[]): Run[] {
  const sorted = [...ops].sort((p, q) => p.at - q.at);
  const runs: Run[] = [];
  let cur = a;
  for (const o of sorted) {
    const o0 = o.at - o.w / 2, o1 = o.at + o.w / 2;
    if (o0 > cur + 1e-4) runs.push({ s: cur, e: o0 });
    cur = Math.max(cur, o1);
  }
  if (b > cur + 1e-4) runs.push({ s: cur, e: b });
  return runs;
}

export function buildShell(ctx: Ctx, region: Region = { x0: 0, z0: 0, x1: OFFICE.w, z1: OFFICE.d }) {
  const b = ctx.solid;

  // ---- base plinth: the model's foot
  const m = 0.55;
  const w = region.x1 - region.x0, d = region.z1 - region.z0;
  b.rbox([region.x0 + w / 2, -0.62, region.z0 + d / 2], w + m * 2, 0.6, d + m * 2, (_p, n) => (n[1] > 0.6 ? C.walnutLight : shade(C.walnut, 0.92)), { r: 0.14, seg: 3 });
  // thin brass inlay on the plinth
  b.rbox([region.x0 + w / 2, -0.2, region.z0 + d / 2], w + m * 2 + 0.02, 0.035, d + m * 2 + 0.02, C.brass, { r: 0.012, cr: 0.15, seg: 3 });

  for (const wall of WALLS) {
    const c = clipWall(wall, region);
    if (c) buildWall(ctx, c);
  }
}

function buildWall(ctx: Ctx, w: Wall) {
  const alongX = w.z0 === w.z1;
  const lo = alongX ? Math.min(w.x0, w.x1) : Math.min(w.z0, w.z1);
  const hi = alongX ? Math.max(w.x0, w.x1) : Math.max(w.z0, w.z1);
  const line = alongX ? w.z0 : w.x0;

  const t = w.kind === 'outer' || w.kind === 'edge' ? OFFICE.outerThick : OFFICE.thick;
  // Thickness range: outer walls grow outward, not inward (the interior face sits on the line).
  let n0 = line - t / 2, n1 = line + t / 2;
  let interior = 0; // facing direction of the interior face: +1 means +axis
  if (w.kind === 'outer') { n0 = line - t; n1 = line; interior = 1; }
  if (w.kind === 'edge') { n0 = line; n1 = line + t; interior = -1; }

  const H = w.kind === 'outer' ? OFFICE.wallH : w.kind === 'edge' ? OFFICE.edgeH : w.kind === 'glass' ? 0.9 : OFFICE.partH;

  const box = (a0: number, a1: number, y0: number, y1: number, paint: Parameters<Ctx['solid']['boxMM']>[2], grow = 0, o: Parameters<Ctx['solid']['boxMM']>[3] = {}) => {
    // grow: extra thickness on the interior-facing side (trim, baseboard)
    let q0 = n0, q1 = n1;
    if (grow) {
      if (interior > 0) q1 += grow; else if (interior < 0) q0 -= grow; else { q0 -= grow; q1 += grow; }
    }
    const A: Vec3 = alongX ? [a0, y0, q0] : [q0, y0, a0];
    const B: Vec3 = alongX ? [a1, y1, q1] : [q1, y1, a1];
    ctx.solid.boxMM(A, B, paint, { cell: 0.3, ...o });
  };

  const runs = solidRuns(lo, hi, w.openings);

  const skirtH = 0.11;
  const rail = 1.0;
  const full = (a0: number, a1: number) => {
    if (w.kind === 'outer') {
      box(a0, a1, 0, skirtH, C.walnut, 0.02, { r: 0.012 });
      box(a0, a1, skirtH, rail, C.sage);
      box(a0, a1, rail, rail + 0.07, C.walnutLight, 0.03, { r: 0.012 });
      box(a0, a1, rail + 0.07, H, C.cream);
      box(a0, a1, H, H + 0.06, C.creamShade, 0.05, { r: 0.02 });
    } else if (w.kind === 'edge') {
      box(a0, a1, 0, 0.4, C.sage);
      box(a0, a1, 0.4, H, C.cream, 0.02, { r: 0.02 });
    } else if (w.kind === 'partition') {
      box(a0, a1, 0, 0.1, C.walnut, 0.02, { r: 0.01 });
      box(a0, a1, 0.1, 0.92, C.sage);
      box(a0, a1, 0.92, H - 0.06, C.cream);
      box(a0, a1, H - 0.06, H, C.walnutLight, 0.03, { r: 0.02 });
    } else {
      box(a0, a1, 0, 0.1, C.walnut, 0.02, { r: 0.01 });
      box(a0, a1, 0.1, 0.84, C.sage);
      box(a0, a1, 0.84, 0.9, C.walnutLight, 0.03, { r: 0.012 });
    }
  };

  const glassBlock = (a0: number, a1: number, y0: number, y1: number, tint = 0.5) => {
    const mid = (n0 + n1) / 2;
    const P = (a: number, y: number): Vec3 => (alongX ? [a, y, mid] : [mid, y, a]);
    ctx.glass.quad(P(a0, y0), P(a1, y0), P(a1, y1), P(a0, y1), [tint, 0.8, 0.85]);
  };

  for (const r of runs) {
    full(r.s, r.e);
    if (w.kind === 'glass') {
      // glass partition: frame posts and top beam
      const top = OFFICE.glassH;
      const nPost = Math.max(1, Math.round((r.e - r.s) / 1.5));
      for (let i = 0; i <= nPost; i++) {
        const a = r.s + ((r.e - r.s) * i) / nPost;
        box(a - 0.025, a + 0.025, 0.9, top, C.walnut, 0.01, { r: 0.012 });
      }
      box(r.s, r.e, top, top + 0.05, C.walnut, 0.02, { r: 0.015 });
      box(r.s, r.e, 0.9, 0.95, C.walnut, 0.01, { r: 0.01 });
      glassBlock(r.s, r.e, 0.95, top, 0.55);
    }
  }

  for (const o of w.openings) {
    const o0 = o.at - o.w / 2, o1 = o.at + o.w / 2;
    if (o.type === 'window') {
      const sill = o.sill ?? 0.9, h = o.h ?? 1.5;
      const head = sill + h;
      // below and above the window
      if (w.kind === 'outer') {
        box(o0, o1, 0, skirtH, C.walnut, 0.02, { r: 0.012 });
        box(o0, o1, skirtH, Math.min(sill, rail), C.sage);
        if (sill > rail) {
          box(o0, o1, rail, rail + 0.07, C.walnutLight, 0.03, { r: 0.012 });
          box(o0, o1, rail + 0.07, sill, C.cream);
        }
        box(o0, o1, head, H, C.cream);
        box(o0, o1, H, H + 0.06, C.creamShade, 0.05, { r: 0.02 });
      }
      // frame
      const f = 0.06;
      box(o0, o0 + f, sill, head, C.walnut, 0.02, { r: 0.01 });
      box(o1 - f, o1, sill, head, C.walnut, 0.02, { r: 0.01 });
      box(o0, o1, head - f, head, C.walnut, 0.02, { r: 0.01 });
      box(o0 - 0.04, o1 + 0.04, sill - 0.05, sill + 0.02, C.oakLight, 0.1, { r: 0.02 });
      const bars = Math.max(1, Math.round(o.w / 0.9));
      for (let i = 1; i < bars; i++) { const a = o0 + (o.w * i) / bars; box(a - 0.018, a + 0.018, sill, head, C.walnut, 0.01, { r: 0.008 }); }
      box(o0, o1, sill + h * 0.62 - 0.015, sill + h * 0.62 + 0.015, C.walnut, 0.01, { r: 0.006 });
      if (w.kind === 'outer') {
        // sky glass and interior-side decor
        const mid = (n0 + n1) / 2;
        const P = (a: number, y: number): Vec3 => (alongX ? [a, y, mid] : [mid, y, a]);
        const [a, c] = alongX ? [o0 + f, o1 - f] : [o1 - f, o0 + f];
        ctx.glass.quad(P(a, sill + 0.02), P(c, sill + 0.02), P(c, head - f), P(a, head - f), [1, 1, 1], { aux: [1, 0] });
        const face = line + 0.02;
        ctx.at(alongX ? o.at : face, sill + 0.02, alongX ? face : o.at, alongX ? 0 : Math.PI / 2, () => windowDressing(ctx, o.w, h - 0.02, Math.round(o.at * 10)));
      }
    } else if (o.type === 'door') {
      const dh = OFFICE.doorH;
      const f = 0.06;
      if (w.kind === 'partition') {
        // door in a low partition: two header posts the partition's height, and a threshold
        box(o0 - 0.05, o0 + f, 0, H + 0.08, C.walnut, 0.04, { r: 0.02 });
        box(o1 - f, o1 + 0.05, 0, H + 0.08, C.walnut, 0.04, { r: 0.02 });
        box(o0 + f, o1 - f, 0, 0.012, C.brass, 0.0, { r: 0.004 });
      } else if (w.kind === 'glass') {
        box(o0 - 0.01, o0 + f, 0, dh, C.walnut, 0.03, { r: 0.012 });
        box(o1 - f, o1 + 0.01, 0, dh, C.walnut, 0.03, { r: 0.012 });
        box(o0 - 0.01, o1 + 0.01, dh, dh + 0.09, C.walnut, 0.03, { r: 0.015 });
        // threshold
        box(o0 + f, o1 - f, 0, 0.012, C.brass, 0.0, { r: 0.004 });
      }
    }
  }
}
