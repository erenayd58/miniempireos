/** Furnishings that bring the space to life: shelf, board, clock, pendant lamp, workbench, pouf. Local +z is the front. */
import { curve, hex, mix, mulberry, rgbHex, shade, type Vec3 } from './builder.ts';
import { C } from './palette.ts';
import { SCREEN_MODE, type Ctx } from './ctx.ts';
import { fillRect, mug, scribble, stroke, strokeRect } from './furniture.ts';
import { fern, succulent } from './plants.ts';
import { duck } from './workstation.ts';

const BOOKS = [C.terracotta, C.teal, C.mustard, C.sageDark, C.denim, C.plum, C.cream, C.walnutLight, C.rose];

/** Back-to-back row of books: length len from x0, base y. */
export function bookRow(ctx: Ctx, x0: number, y: number, z: number, len: number, seed: number, maxH = 0.26) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  let x = x0;
  while (x < x0 + len - 0.03) {
    const w = 0.028 + rnd() * 0.03, h = maxH * (0.68 + rnd() * 0.3), d = 0.16 + rnd() * 0.04;
    const col = BOOKS[Math.floor(rnd() * BOOKS.length)]!;
    const lean = rnd() > 0.88 && x + w + 0.08 < x0 + len;
    b.push().move(x + w / 2 + (lean ? 0.03 : 0), y, z);
    if (lean) b.roll(0.22);
    b.box([0, h / 2, 0], [w * 0.9, h, d], col);
    b.box([0, h * 0.78, d / 2 + 0.001], [w * 0.9, h * 0.07, 0.003], mix(col, C.paper, 0.65));
    b.pop();
    x += w + (lean ? 0.07 : 0.002);
  }
}

/** Open shelf unit: books, boxes, small plants. */
export function shelfUnit(ctx: Ctx, w: number, h: number, d: number, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  for (const s of [-1, 1]) b.rbox([s * (w / 2 - 0.02), 0, 0], 0.04, h, d, C.walnut, { r: 0.012, seg: 1 });
  b.box([0, h / 2, -d / 2 + 0.008], [w - 0.06, h, 0.012], C.walnutLight);
  const rows = 4;
  const gapY = (h - 0.1) / rows;
  for (let i = 0; i <= rows; i++) b.rbox([0, 0.06 + i * gapY - 0.03, 0.005], w - 0.05, 0.03, d - 0.01, C.oakLight, { r: 0.008, seg: 1 });
  const inner = w - 0.1;
  for (let i = 0; i < rows; i++) {
    const y = 0.06 + i * gapY;
    const flip = (i + seed) % 2 === 0;
    const bookLen = inner * (0.55 + rnd() * 0.12);
    bookRow(ctx, flip ? -inner / 2 : inner / 2 - bookLen, y, 0.02, bookLen, seed * 7 + i, gapY * 0.78);
    const ox = flip ? inner / 2 - (inner - bookLen) / 2 : -inner / 2 + (inner - bookLen) / 2;
    if (i % 4 === 0) {
      b.rbox([ox, y, 0.02], Math.min(0.34, inner - bookLen - 0.04), gapY * 0.6, d - 0.08, C.sage, { r: 0.02, seg: 1 });
      b.box([ox, y + gapY * 0.35, d / 2 - 0.018], [0.09, 0.035, 0.004], C.paper);
    } else if (i % 4 === 1) {
      b.push().move(ox, y, 0.04); succulent(ctx, seed + i, 0.95, 'terracotta'); b.pop();
    } else if (i % 4 === 2) {
      duck(ctx, ox, y, 0.05, 0.3);
    } else {
      b.rbox([ox, y, 0.02], 0.16, 0.14, 0.12, C.mustard, { r: 0.02, seg: 1 });
      b.cyl([ox, y + 0.14, 0.02], 0.04, 0.03, C.charcoal, { seg: 10 });
    }
  }
  b.rbox([0, h - 0.015, 0], w + 0.02, 0.035, d + 0.02, C.walnut, { r: 0.01, seg: 1 });
  b.push().move(-w / 4, h + 0.02, 0); fern(ctx, seed + 3, 0.55, 'teal'); b.pop();
}

/** Wall clock; center at origin, faces +z. */
export function wallClock(ctx: Ctx, r = 0.22) {
  const b = ctx.solid;
  b.push().pitch(Math.PI / 2);
  b.cyl([0, 0, 0], r, 0.045, C.walnut, { seg: 28, bevel: 0.012 });
  b.cyl([0, 0.042, 0], r - 0.028, 0.006, C.paper, { seg: 28 });
  b.pop();
  const z = 0.05;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    stroke(ctx, s * (r - 0.06), c * (r - 0.06), s * (r - 0.042), c * (r - 0.042), 0.01, C.ink, z);
  }
  stroke(ctx, 0, 0, -0.07, 0.055, 0.016, C.ink, z + 0.002);
  stroke(ctx, 0, 0, 0.035, 0.13, 0.01, C.ink, z + 0.004);
  stroke(ctx, 0, 0, 0.02, -0.12, 0.005, C.terracotta, z + 0.006);
}

/** Framed poster; center at origin, faces +z. */
export function poster(ctx: Ctx, w: number, h: number, variant: number) {
  const b = ctx.solid;
  b.box([0, 0, 0.012], [w + 0.06, h + 0.06, 0.024], C.walnut, { r: 0.008, seg: 1 });
  const z = 0.026;
  fillRect(ctx, -w / 2, -h / 2, w / 2, h / 2, C.paper, z);
  const x0 = -w / 2, y0 = -h / 2;
  if (variant === 0) {
    // layered hills and sun
    fillRect(ctx, x0 + 0.05, y0 + 0.05, x0 + w - 0.05, y0 + h - 0.05, '#F0D9B0', z + 0.001);
    b.push().move(x0 + w * 0.68, y0 + h * 0.68, z + 0.002).pitch(Math.PI / 2);
    b.cyl([0, 0, 0], w * 0.14, 0.002, C.terracotta, { seg: 24 });
    b.pop();
    const tri = (cx: number, bw: number, th: number, col: string, dz: number) => ctx.solid.quad([cx - bw / 2, y0 + 0.05, z + dz], [cx + bw / 2, y0 + 0.05, z + dz], [cx + 0.01, y0 + 0.05 + th, z + dz], [cx - 0.01, y0 + 0.05 + th, z + dz], col);
    tri(x0 + w * 0.36, w * 0.62, h * 0.55, C.teal, 0.004);
    tri(x0 + w * 0.66, w * 0.58, h * 0.4, C.sageDark, 0.005);
  } else {
    // "ship it" layout: bold block lettering strips
    fillRect(ctx, x0 + 0.06, y0 + h - 0.2, x0 + w - 0.06, y0 + h - 0.08, C.terracotta, z + 0.001);
    fillRect(ctx, x0 + 0.06, y0 + h - 0.34, x0 + w - 0.14, y0 + h - 0.24, C.mustard, z + 0.001);
    fillRect(ctx, x0 + 0.06, y0 + h - 0.48, x0 + w - 0.09, y0 + h - 0.38, C.teal, z + 0.001);
    for (let i = 0; i < 3; i++) scribble(ctx, x0 + 0.07, y0 + 0.06 + i * 0.045, w - 0.16, C.ink, z + 0.002, 40 + i);
  }
}

/** Sign plate; center at origin, faces +z. Text comes from a separate atlas texture. */
export function signBoard(ctx: Ctx, text: string, color: string, w = 1.7, h = 0.34) {
  const b = ctx.solid;
  b.box([0, 0, 0.018], [w + 0.05, h + 0.05, 0.036], C.walnut, { r: 0.012, seg: 2 });
  fillRect(ctx, -w / 2, -h / 2, w / 2, h / 2, color, 0.038);
  const i = ctx.signIndex(text, color);
  ctx.sign.quad([-w / 2, -h / 2, 0.042], [w / 2, -h / 2, 0.042], [w / 2, h / 2, 0.042], [-w / 2, h / 2, 0.042], '#F6F0E4', { aux: [i, w / h] });
}

/** Standing arc lamp for the roofless model: the arm reaches over the desk. */
export function arcPendant(ctx: Ctx, reach: number, height: number, col: string) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.2, 0.05, C.charcoal, { seg: 20, bevel: 0.018 });
  b.tube(curve([[0, 0.04, 0], [0, height * 0.72, 0.02], [0, height, reach * 0.3], [0, height - 0.02, reach * 0.8], [0, height - 0.18, reach]], 4), 0.016, C.brass, 7);
  b.push().move(0, height - 0.18, reach);
  b.lathe([[0.19, -0.19], [0.185, -0.13], [0.13, -0.04], [0.04, 0.0], [0.02, 0.03]], col, { seg: 22, crease: 0.3, capTop: true });
  b.lathe([[0.02, -0.02], [0.12, -0.065], [0.175, -0.19]], C.cream, { seg: 22, crease: 0.3 });
  b.cyl([0, 0.02, 0], 0.028, 0.055, C.brass, { seg: 10, bevel: 0.012 });
  b.lathe([[0.188, -0.2], [0.2, -0.185], [0.19, -0.17]], C.brass, { seg: 22, crease: 0.4 });
  ctx.glow.push().move(0, height - 0.18, reach);
  ctx.glow.ellipsoid([0, -0.15, 0], [0.075, 0.055, 0.075], hex('#FFE2B0'), { seg: 12, rings: 6 });
  ctx.glow.pop();
  b.pop();
  ctx.light([0, height - 0.38, reach], hex('#FFBE74'), 4.2, 2.4);
}

/** Workshop bench with a 3D printer on it. */
export function makerBench(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  const w = 1.3, d = 0.62, h = 0.82;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rbox([sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05)], 0.06, h - 0.05, 0.06, C.charcoal, { r: 0.012, seg: 1 });
  b.rbox([0, 0.2, 0], w - 0.08, 0.035, d - 0.08, C.walnutLight, { r: 0.008, seg: 1 });
  b.rbox([0, h - 0.06, 0], w, 0.06, d, C.oak[1], { r: 0.016, seg: 2 });
  // boxes and filament spools on the lower shelf
  b.rbox([-0.34, 0.235, 0], 0.34, 0.24, 0.4, C.sageDark, { r: 0.025, seg: 1 });
  b.box([-0.34, 0.37, 0.203], [0.14, 0.05, 0.004], C.paper);
  const fil = [C.terracotta, C.tealLight, C.mustard];
  for (let i = 0; i < 3; i++) {
    b.push().move(0.1 + i * 0.16, 0.235 + 0.11, 0.02).roll(Math.PI / 2);
    for (const s of [-1, 1]) b.cyl([0, s * 0.045 - 0.008, 0], 0.11, 0.016, C.charcoalLight, { seg: 18 });
    b.cyl([0, -0.04, 0], 0.085, 0.08, fil[i]!, { seg: 18 });
    b.pop();
  }
  // 3D printer
  const px = -0.24;
  b.rbox([px, h, 0], 0.46, 0.07, 0.42, C.charcoal, { r: 0.018, seg: 2 });
  for (const s of [-1, 1]) b.rbox([px + s * 0.2, h + 0.05, -0.12], 0.04, 0.46, 0.05, C.charcoalLight, { r: 0.01, seg: 1 });
  b.rbox([px, h + 0.5, -0.12], 0.46, 0.05, 0.06, C.terracotta, { r: 0.014, seg: 1 });
  b.rbox([px, h + 0.32, -0.1], 0.42, 0.03, 0.035, C.steelLight, { r: 0.008, seg: 1 });
  b.rbox([px + 0.04, h + 0.27, -0.04], 0.09, 0.09, 0.1, C.terracotta, { r: 0.015, seg: 1 });
  b.cyl([px + 0.04, h + 0.23, -0.04], 0.012, 0.045, C.brass, { seg: 8 });
  b.rbox([px, h + 0.07, 0.02], 0.3, 0.016, 0.28, C.steel, { r: 0.005, seg: 1 });
  // part being printed
  b.lathe([[0.05, h + 0.085], [0.062, h + 0.12], [0.045, h + 0.16], [0.055, h + 0.2]], C.tealLight, { seg: 12, crease: 0.4, capTop: true });
  ctx.glow.box([px + 0.15, h + 0.035, 0.212], [0.07, 0.025, 0.004], hex('#8FD3E8'));
  // tools on the right
  b.rbox([0.32, h, -0.14], 0.36, 0.14, 0.18, C.mustard, { r: 0.022, seg: 2 });
  b.tube(curve([[0.22, h + 0.14, -0.14], [0.24, h + 0.2, -0.14], [0.4, h + 0.2, -0.14], [0.42, h + 0.14, -0.14]], 4), 0.012, C.charcoal, 6);
  const rnd = mulberry(seed);
  for (let i = 0; i < 4; i++) {
    b.push().move(0.14 + i * 0.1, h + 0.008, 0.12 + rnd() * 0.06).yaw((rnd() - 0.5) * 0.9);
    b.rbox([0, 0, 0], 0.028, 0.018, 0.1, [C.terracotta, C.teal, C.ink, C.mustard][i]!, { r: 0.008, seg: 1 });
    b.box([0, 0.009, -0.09], [0.008, 0.008, 0.09], C.steelLight);
    b.pop();
  }
}

export function beanbag(ctx: Ctx, col: string) {
  const b = ctx.solid;
  const dark = rgbHex(shade(col, 0.86));
  const paint = (p: Vec3) => mix(dark, col, Math.max(0, Math.min(1, p[1] * 1.4 + 0.5)));
  // pear-shaped bean bag: wide base, back leaning backward
  b.lathe([[0.3, 0], [0.44, 0.04], [0.47, 0.12], [0.43, 0.22], [0.3, 0.29], [0.14, 0.27], [0.001, 0.25]], paint, { seg: 22, crease: 0.1 });
  b.push().move(0, 0.3, -0.19).pitch(-0.38);
  b.lathe([[0.001, -0.16], [0.22, -0.13], [0.31, 0], [0.26, 0.14], [0.13, 0.22], [0.001, 0.24]], col, { seg: 18, crease: 0.1 });
  b.pop();
  // stitching and a discarded book
  b.lathe([[0.466, 0.1], [0.478, 0.115], [0.462, 0.13]], dark, { seg: 22, crease: 0.2 });
  b.push().move(0.09, 0.3, 0.1).yaw(0.6).pitch(0.08);
  b.rbox([0, 0, 0], 0.22, 0.03, 0.16, C.teal, { r: 0.006, seg: 1 });
  b.box([0, 0.016, 0], [0.2, 0.018, 0.15], C.paper);
  b.pop();
}

/** Round side table with books and a mug on top. */
export function sideTable(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.16, 0.025, C.walnut, { seg: 18, bevel: 0.01 });
  b.cyl([0, 0.02, 0], 0.028, 0.4, C.walnutLight, { seg: 10 });
  b.cyl([0, 0.41, 0], 0.27, 0.035, C.oakLight, { seg: 26, bevel: 0.014 });
  const cols = [C.teal, C.terracotta, C.cream];
  for (let i = 0; i < 3; i++) {
    b.push().move(-0.06, 0.445 + i * 0.028, -0.03).yaw(0.3 * i + seed * 0.1);
    b.rbox([0, 0, 0], 0.2 - i * 0.012, 0.028, 0.15, cols[i]!, { r: 0.005, seg: 1 });
    b.box([0.003, 0.014, 0], [0.19 - i * 0.012, 0.018, 0.144], C.paper);
    b.pop();
  }
  mug(ctx, 0.12, 0.445, 0.08, C.mustard, 1.2);
}

/** Round gathering table top: two laptops, mugs, notes. */
export function huddleTop(ctx: Ctx, y: number) {
  const b = ctx.solid;
  const laptop = (x: number, z: number, yawA: number, mode: number) => {
    ctx.push().move(x, y, z).yaw(yawA);
    b.rbox([0, 0, 0], 0.32, 0.014, 0.22, C.steelLight, { r: 0.006, seg: 1 });
    b.box([0, 0.0145, -0.02], [0.27, 0.002, 0.1], C.charcoalLight);
    ctx.push().move(0, 0.012, -0.105).pitch(-0.3);
    b.rbox([0, 0, -0.006], 0.32, 0.215, 0.012, C.steelLight, { r: 0.005, seg: 1 });
    const s = ctx.addScreen(mode, 'laptop');
    ctx.screen.quad([-0.145, 0.015, 0.0015], [0.145, 0.015, 0.0015], [0.145, 0.2, 0.0015], [-0.145, 0.2, 0.0015], [1, 1, 1], { aux: [s.id, mode] });
    ctx.pop();
    ctx.pop();
  };
  laptop(-0.18, 0.04, -1.1, SCREEN_MODE.chart);
  laptop(0.17, -0.1, 0.9, SCREEN_MODE.code);
  mug(ctx, 0.06, y, 0.28, C.cream, 0.5);
  mug(ctx, -0.02, y, -0.33, C.terracotta, 2.4);
  b.push().move(0.24, y, 0.2).yaw(0.4);
  for (let i = 0; i < 3; i++) { b.push().move(i * 0.02, i * 0.003, -i * 0.05).yaw(i * 0.3); b.box([0, 0.003, 0], [0.085, 0.004, 0.085], ['#F2D06B', '#9FD0C9', '#E8A0A0'][i]!); b.pop(); }
  b.pop();
}

/** Backpack on the floor. */
export function backpack(ctx: Ctx, col: string) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], 0.32, 0.4, 0.18, col, { r: 0.085, seg: 3 });
  b.rbox([0, 0.04, 0.095], 0.24, 0.2, 0.06, mix(col, C.ink, 0.18), { r: 0.028, seg: 2 });
  b.tube(curve([[-0.06, 0.39, 0], [-0.04, 0.45, 0], [0.04, 0.45, 0], [0.06, 0.39, 0]], 4), 0.012, C.charcoal, 6);
  b.box([0, 0.215, 0.127], [0.12, 0.012, 0.006], C.mustard);
}

export function skateboard(ctx: Ctx, col: string) {
  const b = ctx.solid;
  b.rbox([0, 0.075, 0], 0.78, 0.018, 0.2, col, { r: 0.009, cr: 0.095, seg: 3 });
  b.box([0, 0.095, 0], [0.56, 0.003, 0.16], C.ink);
  for (const sx of [-1, 1]) {
    b.box([sx * 0.26, 0.062, 0], [0.05, 0.026, 0.14], C.steel);
    for (const sz of [-1, 1]) { b.push().move(sx * 0.26, 0.034, sz * 0.085).pitch(Math.PI / 2); b.cyl([0, -0.022, 0], 0.033, 0.044, C.cream, { seg: 12, bevel: 0.008 }); b.pop(); }
  }
}

/** Floor outlet box, like a cable raceway. */
export function floorBox(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.012, 0], 0.3, 0.035, 0.16, C.charcoalLight, { r: 0.01, seg: 1 });
  ctx.glow.box([0.11, 0.05, 0], [0.018, 0.004, 0.018], hex('#F0B35A'));
}

/** Small pots on the window sill and a half-lowered blind. Origin: sill center, +z inward. */
export function windowDressing(ctx: Ctx, w: number, h: number, seed: number) {
  const b = ctx.solid;
  b.push().move(0, h - 0.06, 0.05).roll(Math.PI / 2);
  b.cyl([0, -w / 2 + 0.03, 0], 0.038, w - 0.06, C.terracotta, { seg: 12, bevel: 0.01 });
  b.pop();
  b.box([0, h - 0.19, 0.075], [w - 0.14, 0.2, 0.008], C.terracotta);
  b.box([0, h - 0.3, 0.075], [w - 0.1, 0.025, 0.018], C.walnut);
  b.push().move(-w * 0.28, 0.02, 0.06); succulent(ctx, seed, 0.9, 'cream'); b.pop();
  b.push().move(w * 0.24, 0.02, 0.06); succulent(ctx, seed + 1, 0.7, 'terracotta'); b.pop();
  b.push().move(w * 0.36, 0.02, 0.06); b.cyl([0, 0, 0], 0.04, 0.13, C.teal, { seg: 12, bevel: 0.02 }); b.pop();
}

/** Cork board hung on the partition: notes and strings. */
export function pinBoard(ctx: Ctx, w: number, h: number, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  b.box([0, 0, 0.012], [w + 0.05, h + 0.05, 0.024], C.walnutLight, { r: 0.008, seg: 1 });
  fillRect(ctx, -w / 2, -h / 2, w / 2, h / 2, C.clay, 0.026);
  const cols = ['#F2D06B', '#E8A0A0', '#9FD0C9', '#F6F0E4', '#B9C8F0'];
  const pts: Vec3[] = [];
  const n = Math.round(w * 7);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.08 + ((i + rnd() * 0.4) / n) * (w - 0.16);
    const y = (rnd() - 0.5) * (h - 0.18);
    const z = 0.028 + i * 0.0003;
    fillRect(ctx, x - 0.055, y - 0.065, x + 0.055, y + 0.055, cols[Math.floor(rnd() * cols.length)]!, z);
    scribble(ctx, x - 0.04, y, 0.08, '#55503f', z + 0.001, seed + i, 0.012);
    scribble(ctx, x - 0.04, y - 0.025, 0.06, '#55503f', z + 0.001, seed + i + 50, 0.012);
    b.ellipsoid([x, y + 0.045, z + 0.008], [0.012, 0.012, 0.008], C.terracotta, { seg: 8, rings: 4 });
    pts.push([x, y + 0.045, z + 0.012]);
  }
  for (let i = 0; i + 2 < pts.length; i += 2) stroke(ctx, pts[i]![0], pts[i]![1], pts[i + 2]![0], pts[i + 2]![1], 0.004, C.teal, 0.04);
  strokeRect(ctx, -w / 2, -h / 2, w / 2, h / 2, 0.006, C.walnut, 0.041);
}

/** Window seat: cushions and book cubbies below. Long edge is x. */
export function windowBench(ctx: Ctx, len: number, seed: number) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], len, 0.07, 0.46, C.walnut, { r: 0.012, seg: 1 });
  b.rbox([0, 0.36, 0], len, 0.05, 0.5, C.oakLight, { r: 0.014, seg: 2, cell: 0.1 });
  b.box([0, 0.215, -0.22], [len - 0.04, 0.3, 0.02], C.walnutLight);
  for (let i = 0; i < 4; i++) b.rbox([-len / 2 + 0.02 + (i * (len - 0.04)) / 3, 0.06, 0], 0.035, 0.31, 0.45, C.oak[1], { r: 0.008, seg: 1 });
  const cell = (len - 0.04) / 3;
  bookRow(ctx, -len / 2 + 0.06, 0.07, 0.05, cell * 0.8, seed, 0.25);
  b.rbox([0, 0.07, 0.03], cell * 0.72, 0.22, 0.36, C.sage, { r: 0.04, seg: 2 });
  bookRow(ctx, len / 2 - cell + 0.06, 0.07, 0.05, cell * 0.55, seed + 3, 0.24);
  // cushions and pillows
  b.rbox([0, 0.41, 0], len - 0.1, 0.09, 0.44, C.terracotta, { r: 0.042, seg: 3 });
  b.push().move(-len / 2 + 0.24, 0.65, -0.1).pitch(-0.25).roll(0.08);
  b.ellipsoid([0, 0, 0], [0.18, 0.17, 0.07], C.mustard, { seg: 14, rings: 8 });
  b.pop();
  b.push().move(len / 2 - 0.27, 0.63, -0.1).pitch(-0.3).roll(-0.14);
  b.ellipsoid([0, 0, 0], [0.17, 0.16, 0.07], C.teal, { seg: 14, rings: 8 });
  b.pop();
  b.push().move(0.14, 0.5, 0.04).yaw(0.5);
  b.rbox([0, 0, 0], 0.2, 0.035, 0.27, C.denim, { r: 0.006, seg: 1 });
  b.box([0.004, 0.018, 0], [0.19, 0.02, 0.26], C.paper);
  b.pop();
  mug(ctx, -0.12, 0.5, 0.07, C.cream, 2.2);
}

/** String of bulbs strung across the partition: length len along the x axis, hanging height y. */
export function stringLights(ctx: Ctx, len: number, y: number) {
  const b = ctx.solid;
  const spans = Math.max(1, Math.round(len / 1.3));
  const span = len / spans;
  for (let i = 0; i < spans; i++) {
    const x0 = -len / 2 + i * span;
    const sag = (t: number) => y - Math.sin(Math.PI * t) * 0.12;
    const pts: Vec3[] = [];
    for (let k = 0; k <= 8; k++) pts.push([x0 + span * (k / 8), sag(k / 8), 0.03]);
    b.tube(pts, 0.005, C.charcoal, 4);
    b.cyl([x0, y - 0.03, 0.02], 0.016, 0.05, C.brass, { seg: 6 });
    for (let k = 1; k < 5; k++) {
      const t = k / 5;
      b.cyl([x0 + span * t, sag(t) - 0.035, 0.03], 0.011, 0.03, C.charcoal, { seg: 6 });
      ctx.glow.ellipsoid([x0 + span * t, sag(t) - 0.058, 0.03], [0.024, 0.03, 0.024], hex('#FFD48F'), { seg: 8, rings: 5 });
    }
    ctx.light([x0 + span / 2, y - 0.2, 0.18], hex('#FFB968'), 1.8, 0.75);
  }
  b.cyl([len / 2, y - 0.03, 0.02], 0.016, 0.05, C.brass, { seg: 6 });
}
