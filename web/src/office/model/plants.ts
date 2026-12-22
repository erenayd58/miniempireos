/** Pots and plants. Local frame: base center is the origin. */
import { mix, mulberry, shade, type Vec2, type Vec3 } from './builder.ts';
import { C } from './palette.ts';
import type { Ctx } from './ctx.ts';

export type PotStyle = 'terracotta' | 'cream' | 'teal' | 'sage' | 'walnut' | 'mustard';
const POT: Record<PotStyle, string> = { terracotta: C.terracotta, cream: C.cream, teal: C.teal, sage: C.sage, walnut: C.walnut, mustard: C.mustard };

export function pot(ctx: Ctx, r: number, h: number, style: PotStyle = 'terracotta', soil = true) {
  const b = ctx.solid;
  const col = POT[style];
  const prof: Vec2[] = [[r * 0.62, 0], [r * 0.7, 0.012], [r * 0.92, h * 0.78], [r, h * 0.84], [r * 1.02, h * 0.9], [r, h], [r * 0.86, h * 0.98]];
  b.lathe(prof, (_p, n) => (n[1] > 0.5 ? mix(col, '#FFFFFF', 0.08) : col), { seg: 18, crease: 0.5 });
  if (soil) b.cyl([0, h * 0.9, 0], r * 0.88, 0.02, C.walnut, { seg: 14 });
}

/**
 * Single leaf blade: extends in +z from the stem tip, folds at the midrib and the tip droops.
 * Both faces are drawn. If notch > 0 the edge has lobes (monstera).
 */
function blade(ctx: Ctx, len: number, wid: number, droop: number, a: string, bcol: string, notch = 0, seg = 5) {
  const b = ctx.solid;
  const rows: Vec3[][] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    let w = wid * Math.pow(Math.sin(Math.PI * Math.min(0.96, 0.08 + t * 0.9)), 0.75);
    if (i === seg) w = 0.002;
    if (notch && i % 2 === 1 && i < seg - 1) w *= 1 - notch;
    const z = len * t, y = -droop * len * t * t;
    rows.push([[-w, y + w * 0.28, z], [0, y, z], [w, y + w * 0.28, z]]);
  }
  for (let i = 0; i < seg; i++) for (let s = 0; s < 2; s++) {
    const p0 = rows[i]![s]!, p1 = rows[i]![s + 1]!, p2 = rows[i + 1]![s + 1]!, p3 = rows[i + 1]![s]!;
    const col = mix(a, bcol, (i / seg) * 0.55 + (s ? 0.3 : 0));
    b.quad(p0, p3, p2, p1, col);
    b.quad(p0, p1, p2, p3, shade(col, 0.8));
  }
}

/** Leaf from the stem: direction, rise angle and droop. */
function leaf(ctx: Ctx, len: number, wid: number, yawA: number, tilt: number, droop: number, a: string, bcol: string, notch = 0) {
  const b = ctx.solid;
  b.push().yaw(yawA).pitch(-tilt);
  blade(ctx, len, wid, droop, a, bcol, notch, notch ? 6 : 3);
  b.pop();
}

export function monstera(ctx: Ctx, seed: number, scale = 1) {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.26 * scale, 0.42 * scale, 'cream');
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const reach = (0.28 + rnd() * 0.3) * scale;
    const top = (0.75 + rnd() * 0.45) * scale;
    const x1 = Math.sin(a) * reach, z1 = Math.cos(a) * reach;
    const stem: Vec3[] = [[0, 0.38 * scale, 0], [x1 * 0.3, top * 0.55, z1 * 0.3], [x1, top, z1]];
    b.tube(stem.length > 2 ? curvePts(stem) : stem, 0.012 * scale, C.plantDeep, 4);
    b.push().move(x1, top, z1);
    leaf(ctx, (0.34 + rnd() * 0.1) * scale, (0.17 + rnd() * 0.04) * scale, a, 0.15 + rnd() * 0.45, 0.42, i % 2 ? C.plantDeep : C.plantDark, C.plantLight, 0.42);
    b.pop();
  }
}

function curvePts(p: Vec3[]): Vec3[] {
  // Simple quadratic Bezier: p0, p1 (control), p2
  const out: Vec3[] = [];
  const [a, c, d] = [p[0]!, p[1]!, p[2]!];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * d[0], u * u * a[1] + 2 * u * t * c[1] + t * t * d[1], u * u * a[2] + 2 * u * t * c[2] + t * t * d[2]]);
  }
  return out;
}

export function ficus(ctx: Ctx, seed: number, scale = 1) {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.3 * scale, 0.45 * scale, 'terracotta');
  const h = 1.5 * scale;
  b.tube(curvePts([[0, 0.4 * scale, 0], [0.06, h * 0.55, 0.03], [0, h * 0.8, 0]]), 0.03 * scale, C.walnutLight, 6);
  b.ellipsoid([0, h * 0.86, 0], [0.2 * scale, 0.26 * scale, 0.2 * scale], C.plantDeep, { seg: 9, rings: 6 });
  const n = 74;
  for (let i = 0; i < n; i++) {
    // golden-ratio distribution over a sphere
    const u = 1 - ((i + 0.5) / n) * 1.75, rr = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.399963;
    const r = (0.2 + rnd() * 0.17) * scale;
    b.push().move(Math.sin(a) * rr * r, h * 0.86 + u * r * 1.15, Math.cos(a) * rr * r);
    const tone = u > 0.3 ? C.plantLight : u > -0.2 ? C.plantDark : C.plantDeep;
    leaf(ctx, (0.19 + rnd() * 0.08) * scale, 0.075 * scale, a + (rnd() - 0.5), u * 0.7 - 0.15 + rnd() * 0.3, 0.35, tone, C.plantLight);
    b.pop();
  }
}

export function snakePlant(ctx: Ctx, seed: number, scale = 1) {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.2 * scale, 0.3 * scale, 'sage');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd();
    const r = 0.04 + rnd() * 0.08;
    const h = (0.35 + rnd() * 0.55) * scale;
    b.push().move(Math.sin(a) * r * scale, 0.28 * scale, Math.cos(a) * r * scale).yaw(a).pitch(-0.12 - rnd() * 0.1);
    b.ellipsoid([0, h * 0.5, 0], [0.05 * scale, h * 0.5, 0.014 * scale], (p) => mix(C.plantDeep, C.plantLight, Math.max(0, Math.min(1, 0.5 + p[0] * 5))), { seg: 6, rings: 5 });
    b.pop();
  }
}

export function succulent(ctx: Ctx, seed: number, scale = 1, style: PotStyle = 'mustard') {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.1 * scale, 0.11 * scale, style);
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.4 + rnd() * 0.2;
      b.push().move(0, 0.1 * scale + ring * 0.025, 0).yaw(a).pitch(-(0.5 + ring * 0.5));
      b.ellipsoid([0, 0, 0.06 * scale], [0.02 * scale, 0.01 * scale, 0.07 * scale], mix(C.plantLight, C.sageLight, 0.5), { seg: 6, rings: 4 });
      b.pop();
    }
  }
}

/** Tall palm or lily-like: long curved leaves. */
export function palm(ctx: Ctx, seed: number, scale = 1) {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.3 * scale, 0.5 * scale, 'walnut');
  b.tube(curvePts([[0, 0.45 * scale, 0], [0.03, 0.9 * scale, 0], [0, 1.45 * scale, 0]]), 0.025 * scale, C.walnutLight, 6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.3;
    b.push().move(0, 1.4 * scale, 0);
    leaf(ctx, (0.65 + rnd() * 0.3) * scale, 0.07 * scale, a, 0.55 + rnd() * 0.3, 0.55, C.plantDeep, C.plantLight);
    b.pop();
  }
}

/** Low green shrub/fern (a wide container instead of a pot). */
export function fern(ctx: Ctx, seed: number, scale = 1, style: PotStyle = 'cream') {
  const rnd = mulberry(seed);
  const b = ctx.solid;
  pot(ctx, 0.24 * scale, 0.28 * scale, style);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
    b.push().move(0, 0.26 * scale, 0);
    leaf(ctx, (0.4 + rnd() * 0.25) * scale, 0.06 * scale, a, 0.5 + rnd() * 0.5, 0.5, C.plantDark, C.plantLight);
    b.pop();
  }
}

/** Row of plants in a wooden planter: separates two desk groups. Long edge runs along the z axis. */
export function planterBox(ctx: Ctx, len: number, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  for (const s of [-1, 1]) b.rbox([0, 0, s * (len / 2 - 0.1)], 0.34, 0.1, 0.06, C.charcoal, { r: 0.014, seg: 1 });
  b.rbox([0, 0.09, 0], 0.42, 0.4, len, C.oak[1], { r: 0.025, seg: 2 });
  for (let i = 1; i < 6; i++) b.box([0, 0.29, -len / 2 + (len * i) / 6], [0.428, 0.36, 0.008], C.walnutLight);
  b.rbox([0, 0.47, 0], 0.46, 0.045, len + 0.04, C.walnut, { r: 0.014, seg: 1 });
  b.box([0, 0.515, 0], [0.36, 0.006, len - 0.08], '#4A3426');
  const n = Math.round(len / 0.24);
  for (let i = 0; i < n; i++) {
    const z = -len / 2 + 0.16 + (i * (len - 0.32)) / Math.max(1, n - 1);
    const tall = i % 3 === 1;
    b.push().move((rnd() - 0.5) * 0.08, 0.51, z);
    const count = tall ? 8 : 11;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + rnd();
      if (tall) {
        b.push().yaw(a).pitch(-1.25 - rnd() * 0.2);
        blade(ctx, 0.34 + rnd() * 0.22, 0.035, -0.04, C.plantDeep, C.plantLight);
        b.pop();
      } else leaf(ctx, 0.17 + rnd() * 0.12, 0.055, a, 0.35 + rnd() * 0.8, 0.55, i % 2 ? C.plantDark : C.plantDeep, C.plantLight);
    }
    b.pop();
  }
}

/** Small shrub for a hanging/wall plant. */
export function plantByType(ctx: Ctx, type: string, seed: number, scale = 1) {
  switch (type) {
    case 'monstera': return monstera(ctx, seed, scale);
    case 'ficus': return ficus(ctx, seed, scale);
    case 'snake': return snakePlant(ctx, seed, scale);
    case 'succulent': return succulent(ctx, seed, scale);
    case 'palm': return palm(ctx, seed, scale);
    case 'fern': return fern(ctx, seed, scale);
    default: return fern(ctx, seed, scale);
  }
}
