/** Department and shared-space furniture. Local frame: origin at floor center, +z front. */
import { curve, hex, mix, mulberry, rgbHex, shade, type Vec3 } from './builder.ts';
import { C } from './palette.ts';
import { SCREEN_MODE, type Ctx } from './ctx.ts';
import { deskLamp, fillRect, mug, scribble, stroke, strokeRect } from './furniture.ts';
import { bookRow } from './decor.ts';
import { fern, succulent } from './plants.ts';

const TAU = Math.PI * 2;
const NOTE = ['#F2D06B', '#E8A0A0', '#9FD0C9', '#F0B987', '#B9C8F0'];

/** Screen face: in the z plane, center (x,y,z). */
export function screenQuad(ctx: Ctx, x: number, y: number, z: number, w: number, h: number, mode: number, kind: string, owner?: string) {
  const s = ctx.addScreen(mode, kind, owner);
  ctx.screen.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], [1, 1, 1], { aux: [s.id, mode] });
}

export function wallScreen(ctx: Ctx, w: number, h: number, kind: string) {
  ctx.solid.rbox([0, -h / 2 - 0.05, 0.03], w + 0.1, h + 0.1, 0.06, C.charcoal, { r: 0.02, seg: 1 });
  screenQuad(ctx, 0, 0, 0.064, w, h, SCREEN_MODE.wall, kind);
}

/** Presentation screen on wheels. */
export function screenStand(ctx: Ctx, kind: string) {
  const b = ctx.solid;
  for (const s of [-1, 1]) {
    b.rbox([s * 0.5, 0.03, 0], 0.08, 0.05, 0.46, C.charcoal, { r: 0.02, seg: 1 });
    b.rbox([s * 0.5, 0.07, 0], 0.05, 1.0, 0.05, C.charcoalLight, { r: 0.015, seg: 1 });
  }
  b.rbox([0, 0.4, 0], 1.0, 0.04, 0.2, C.walnut, { r: 0.012, seg: 1 });
  ctx.push().move(0, 1.38, 0.02);
  wallScreen(ctx, 1.35, 0.76, kind);
  ctx.pop();
}

/** Operations wall: large frame with status lamps beside it. Content is drawn at runtime from real records. */
export function opsWall(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, -0.82, 0.04], 5.56, 1.64, 0.08, C.walnut, { r: 0.03, seg: 1 });
  b.rbox([0, -0.74, 0.07], 5.4, 1.48, 0.04, C.charcoal, { r: 0.02, seg: 1 });
  b.rbox([0, -0.98, 0.1], 5.0, 0.06, 0.16, C.oakLight, { r: 0.015, seg: 1 });
  ctx.light([0, -0.2, 0.6], hex('#8FB8E0'), 2.6, 0.7);
}

export function statusTower(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.16, 0.04, C.charcoal, { bevel: 0.012 });
  b.cyl([0, 0.03, 0], 0.025, 1.3, C.steel);
  for (const [i, col] of ['#E2A93B', '#7FD6A0', '#8FB8E0'].entries()) {
    ctx.glow.cyl([0, 1.33 + i * 0.13, 0], 0.07, 0.1, hex(col), { bevel: 0.02 });
    b.cyl([0, 1.43 + i * 0.13, 0], 0.075, 0.025, C.charcoal);
  }
}

// ---------------------------------------------------------------- library
export function libraryShelf(ctx: Ctx, w: number, h: number, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  const d = 0.4;
  for (const s of [-1, 1]) b.box([s * (w / 2 - 0.025), h / 2, 0], [0.05, h, d], C.walnut);
  b.box([0, h / 2, -d / 2 + 0.01], [w - 0.06, h, 0.02], shade(C.walnut, 0.85));
  const rows = 5, gap = (h - 0.14) / rows;
  b.box([0, 0.05, 0.01], [w - 0.06, 0.1, d - 0.02], C.walnut);
  for (let i = 0; i <= rows; i++) b.rbox([0, 0.1 + i * gap - 0.02, 0.005], w - 0.06, 0.03, d - 0.02, C.walnutLight, { r: 0.006, seg: 1 });
  for (let i = 0; i < rows; i++) {
    const y = 0.11 + i * gap;
    const len = (w - 0.14) * (0.62 + rnd() * 0.36);
    const left = rnd() > 0.5;
    bookRow(ctx, left ? -w / 2 + 0.07 : w / 2 - 0.07 - len, y, 0.03, len, seed * 11 + i, gap * 0.82);
    const rest = w - 0.14 - len;
    if (rest > 0.22) {
      const ox = left ? w / 2 - 0.07 - rest / 2 : -w / 2 + 0.07 + rest / 2;
      if (i % 2) { b.push().move(ox, y, 0.03); succulent(ctx, seed + i, 0.75, 'cream'); b.pop(); }
      else b.rbox([ox, y, 0.02], rest * 0.7, gap * 0.55, d - 0.12, i % 4 ? C.sage : C.terracotta, { r: 0.012, seg: 1 });
    }
  }
  b.rbox([0, h, 0.01], w + 0.04, 0.06, d + 0.04, C.walnut, { r: 0.016, seg: 1 });
}

export function ladder(ctx: Ctx) {
  const b = ctx.solid;
  b.push().pitch(-0.19);
  for (const s of [-1, 1]) b.box([s * 0.2, 1.05, 0], [0.04, 2.1, 0.05], C.oakLight);
  for (let i = 1; i < 8; i++) b.box([0, i * 0.26, 0], [0.38, 0.03, 0.08], C.oak[1]);
  b.pop();
}

export function readingTable(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.68, 0], 2.0, 0.06, 1.1, C.walnutLight, { r: 0.02, seg: 1 });
  for (const sx of [-1, 1]) {
    b.rbox([sx * 0.82, 0, 0], 0.09, 0.68, 0.7, C.walnut, { r: 0.02, seg: 1 });
  }
  b.box([0, 0.3, 0], [1.6, 0.05, 0.08], C.walnut);
  b.box([0, 0.742, 0], [1.7, 0.004, 0.8], '#3F6B57');
  for (const s of [-1, 1]) {
    // banker's lamp
    b.cyl([s * 0.62, 0.74, 0], 0.08, 0.02, C.brass, { bevel: 0.006 });
    b.cyl([s * 0.62, 0.76, 0], 0.012, 0.2, C.brass);
    b.rbox([s * 0.62, 0.95, 0], 0.3, 0.07, 0.14, '#2F6B4F', { r: 0.034, seg: 2 });
    ctx.glow.box([s * 0.62, 0.948, 0], [0.24, 0.008, 0.09], hex('#FFD9A0'));
    ctx.light([s * 0.62, 0.9, 0], hex('#FFC07A'), 2.6, 1.6);
  }
  const book = (x: number, z: number, yaw: number, col: string) => {
    b.push().move(x, 0.745, z).yaw(yaw);
    b.box([0, 0.008, 0], [0.32, 0.012, 0.22], col);
    for (const s of [-1, 1]) b.box([s * 0.077, 0.02, 0], [0.15, 0.014, 0.205], C.paper);
    b.pop();
  };
  book(-0.55, -0.33, 0.1, C.terracotta);
  book(0.5, 0.33, -0.15, C.teal);
  for (let i = 0; i < 4; i++) b.box([0.08, 0.755 + i * 0.035, -0.05], [0.26 - i * 0.02, 0.033, 0.19], [C.denim, C.mustard, C.plum, C.sageDark][i]!);
  mug(ctx, -0.12, 0.74, 0.18, C.cream, 1);
}

export function globe(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.2, 0.04, C.walnut, { bevel: 0.014 });
  b.cyl([0, 0.03, 0], 0.025, 0.56, C.brass);
  b.push().move(0, 0.86, 0).roll(0.4);
  b.ellipsoid([0, 0, 0], [0.24, 0.24, 0.24], (_p, n) => (Math.sin(n[0] * 5 + n[2] * 3) * Math.cos(n[1] * 4 + n[2] * 2) > 0.18 ? '#7FA06A' : '#4C8A99'), { seg: 16, rings: 10 });
  const ring: Vec3[] = [];
  for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU * 0.75 - 1; ring.push([Math.cos(a) * 0.265, Math.sin(a) * 0.265, 0]); }
  b.tube(ring, 0.012, C.brass);
  b.pop();
}

// ---------------------------------------------------------------- seating
export function armchair(ctx: Ctx, col: string) {
  const b = ctx.solid;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * 0.3, 0, sz * 0.28], 0.025, 0.12, C.walnut);
  b.rbox([0, 0.1, 0], 0.78, 0.19, 0.74, shade(col, 0.88), { r: 0.05, seg: 2 });
  b.rbox([0, 0.28, 0.05], 0.54, 0.12, 0.62, col, { r: 0.055, seg: 2 });
  b.rbox([0, 0.26, -0.29], 0.66, 0.6, 0.18, col, { r: 0.085, seg: 2 });
  for (const s of [-1, 1]) b.rbox([s * 0.36, 0.24, 0.02], 0.15, 0.3, 0.72, shade(col, 0.95), { r: 0.07, seg: 2 });
}

export function sofa(ctx: Ctx, w: number, col: string) {
  const b = ctx.solid;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * (w / 2 - 0.12), 0, sz * 0.3], 0.03, 0.12, C.walnut);
  b.rbox([0, 0.1, 0], w, 0.2, 0.82, shade(col, 0.85), { r: 0.05, seg: 2 });
  const inner = w - 0.3;
  const n = Math.max(2, Math.round(inner / 0.72));
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + (inner / n) * (i + 0.5);
    b.rbox([x, 0.28, 0.07], inner / n - 0.015, 0.12, 0.66, col, { r: 0.055, seg: 2 });
    b.push().move(x, 0.38, -0.27).pitch(-0.14);
    b.rbox([0, 0, 0], inner / n - 0.02, 0.42, 0.17, mix(col, C.cream, 0.08), { r: 0.08, seg: 2 });
    b.pop();
  }
  b.box([0, 0.42, -0.38], [w - 0.1, 0.4, 0.08], shade(col, 0.82));
  for (const s of [-1, 1]) b.rbox([s * (w / 2 - 0.08), 0.24, 0.0], 0.17, 0.32, 0.82, shade(col, 0.93), { r: 0.075, seg: 2 });
  b.push().move(-w / 2 + 0.34, 0.54, -0.14).pitch(-0.3).roll(0.12);
  b.ellipsoid([0, 0, 0], [0.17, 0.16, 0.065], mix(C.mustard, col, 0.15));
  b.pop();
}

export function coffeeTable(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * 0.4, 0, sz * 0.2], 0.022, 0.32, C.walnut);
  b.rbox([0, 0.32, 0], 1.05, 0.05, 0.62, C.oakLight, { r: 0.022, seg: 1 });
  b.box([0, 0.14, 0], [0.82, 0.025, 0.42], C.walnutLight);
  for (let i = 0; i < 3; i++) {
    b.push().move(-0.24, 0.374 + i * 0.022, -0.04).yaw(0.25 * i + seed);
    b.box([0, 0, 0], [0.24, 0.02, 0.17], [C.teal, C.terracotta, C.cream][i]!);
    b.pop();
  }
  mug(ctx, 0.18, 0.37, 0.1, C.teal, 0.6);
  b.cyl([0.3, 0.37, -0.1], 0.09, 0.035, C.cream, { bevel: 0.01 });
  for (let i = 0; i < 3; i++) b.ellipsoid([0.28 + i * 0.03, 0.42, -0.1 + (i % 2) * 0.03], [0.035, 0.035, 0.035], i === 1 ? C.mustard : C.terracotta);
}

// ---------------------------------------------------------------- CEO
export function ownerDesk(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.68, 0], 2.3, 0.07, 1.05, C.walnut, { r: 0.028, seg: 2 });
  for (const s of [-1, 1]) {
    b.rbox([s * 0.82, 0.05, 0], 0.52, 0.63, 0.86, C.walnutLight, { r: 0.02, seg: 1 });
    b.box([s * 0.82, 0.02, 0], [0.54, 0.05, 0.88], C.walnut);
    for (let i = 0; i < 3; i++) b.box([s * 0.82, 0.18 + i * 0.18, 0.44], [0.16, 0.018, 0.018], C.brass);
  }
  b.box([0, 0.4, -0.4], [1.14, 0.55, 0.04], C.walnut);
  b.box([0, 0.752, 0.16], [0.96, 0.004, 0.5], '#2F5D52');
  // laptop: facing the sitter (+z)
  b.rbox([0, 0.754, 0.14], 0.36, 0.014, 0.25, C.steelLight, { r: 0.006, seg: 1 });
  ctx.push().move(0, 0.766, 0.02).pitch(-0.28);
  b.rbox([0, 0, -0.008], 0.36, 0.24, 0.012, C.steelLight, { r: 0.005, seg: 1 });
  screenQuad(ctx, 0, 0.12, 0.0005, 0.32, 0.2, SCREEN_MODE.desktop, 'owner');
  ctx.pop();
  // nameplate
  b.push().move(0.0, 0.752, -0.42);
  b.rbox([0, 0, 0], 0.4, 0.09, 0.07, C.brass, { r: 0.015, seg: 1 });
  fillRect(ctx, -0.15, 0.03, 0.15, 0.065, C.walnut, -0.037);
  b.pop();
  deskLamp(ctx, -0.82, -0.18, 0.8, C.mustard);
  b.push().move(0.8, 0.752, -0.2); succulent(ctx, 7, 0.95, 'walnut'); b.pop();
  for (let i = 0; i < 4; i++) b.box([0.72, 0.76 + i * 0.012, 0.22], [0.24, 0.01, 0.31], i % 2 ? C.paper : C.creamShade);
  mug(ctx, -0.62, 0.752, 0.28, C.teal, 2);
}

export function trophyCabinet(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.08, 0], 1.8, 0.66, 0.44, C.walnutLight, { r: 0.018, seg: 1 });
  b.box([0, 0.04, 0], [1.7, 0.08, 0.38], C.walnut);
  for (let i = 0; i < 4; i++) {
    b.box([-0.66 + i * 0.44, 0.42, 0.226], [0.4, 0.52, 0.012], mix(C.walnutLight, C.oak[1], 0.45));
    b.box([-0.52 + i * 0.44 - (i % 2) * 0.28, 0.45, 0.24], [0.012, 0.11, 0.012], C.brass);
  }
  b.rbox([0, 0.74, 0], 1.86, 0.045, 0.48, C.walnut, { r: 0.014, seg: 1 });
  // mug, model maquette, frame
  b.push().move(-0.55, 0.785, 0);
  b.cyl([0, 0, 0], 0.07, 0.035, C.walnut);
  b.cyl([0, 0.03, 0], 0.018, 0.08, C.brass);
  b.lathe([[0.02, 0.11], [0.075, 0.15], [0.09, 0.25], [0.08, 0.25], [0.02, 0.15]], C.brass, { seg: 16 });
  b.pop();
  b.rbox([0.0, 0.785, 0], 0.42, 0.04, 0.26, C.creamShade, { r: 0.012, seg: 1 });
  for (const [x, h, col] of [[-0.12, 0.09, C.terracotta], [0.0, 0.14, C.teal], [0.12, 0.07, C.mustard]] as const) b.rbox([x, 0.825, 0], 0.09, h, 0.14, col, { r: 0.012, seg: 1 });
  b.push().move(0.56, 0.785, -0.02).yaw(-0.25).pitch(-0.12);
  b.box([0, 0.14, 0], [0.24, 0.28, 0.025], C.brass);
  fillRect(ctx, -0.09, 0.04, 0.09, 0.24, C.sageDark, 0.015);
  b.pop();
}

// ---------------------------------------------------------------- meeting
function tableSet(ctx: Ctx, x: number, z: number, yaw: number, seed: number) {
  const b = ctx.solid;
  ctx.push().move(x, 0.73, z).yaw(yaw);
  if (seed % 3 === 0) {
    b.rbox([0, 0, 0], 0.32, 0.014, 0.22, C.steelLight, { r: 0.006, seg: 1 });
    ctx.push().move(0, 0.012, -0.105).pitch(-0.3);
    b.box([0, 0.105, -0.006], [0.32, 0.215, 0.012], C.steelLight);
    screenQuad(ctx, 0, 0.108, 0.0015, 0.29, 0.18, SCREEN_MODE.off, 'laptop');
    ctx.pop();
  } else {
    b.box([0, 0.005, 0.02], [0.19, 0.01, 0.26], seed % 2 ? C.paper : NOTE[seed % 5]!);
    b.box([0.13, 0.008, 0.04], [0.012, 0.012, 0.17], C.ink);
  }
  if (seed % 2) mug(ctx, 0.24, 0, -0.04, [C.teal, C.terracotta, C.cream][seed % 3]!, seed);
  else b.cyl([0.24, 0, -0.04], 0.032, 0.11, '#BFD6EA', { bevel: 0.008 });
  ctx.pop();
}

export function boardTable(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.66, 0], 5.2, 0.07, 1.6, C.walnut, { r: 0.032, cr: 0.55, seg: 4 });
  b.rbox([0, 0.728, 0], 4.3, 0.006, 0.7, C.walnutLight, { r: 0.002, cr: 0.3, seg: 3 });
  for (const s of [-1, 1]) {
    b.rbox([s * 1.6, 0, 0], 0.22, 0.66, 0.8, shade(C.walnut, 0.85), { r: 0.06, seg: 2 });
    b.rbox([s * 1.6, 0, 0], 0.5, 0.05, 1.0, C.walnut, { r: 0.02, seg: 1 });
  }
  let k = 0;
  for (const x of [-1.9, -0.65, 0.65, 1.9]) { tableSet(ctx, x, -0.52, Math.PI, k++); tableSet(ctx, x, 0.52, 0, k++); }
  tableSet(ctx, -2.3, 0, -Math.PI / 2, k++);
  tableSet(ctx, 2.3, 0, Math.PI / 2, k++);
  b.cyl([-0.45, 0.73, 0], 0.17, 0.025, C.charcoal, { bevel: 0.008 });
  ctx.glow.cyl([-0.45, 0.756, 0], 0.03, 0.006, hex('#7FD6A0'));
  b.push().move(0.55, 0.73, 0); fern(ctx, 12, 0.62, 'terracotta'); b.pop();
  ctx.light([0, 1.9, 0], hex('#FFBE74'), 3.6, 1.6);
}

export function meetingTable(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.67, 0], 1.3, 0.06, 2.9, C.oakLight, { r: 0.028, cr: 0.3, seg: 3 });
  for (const s of [-1, 1]) b.rbox([0, 0, s * 0.9], 0.6, 0.67, 0.1, C.walnut, { r: 0.03, seg: 1 });
  b.box([0, 0.34, 0], [0.08, 0.06, 1.8], C.walnut);
  let k = 3;
  for (const z of [-0.95, 0, 0.95]) { tableSet(ctx, -0.36, z, -Math.PI / 2, k++); tableSet(ctx, 0.36, z, Math.PI / 2, k++); }
  b.push().move(0, 0.73, -0.48); succulent(ctx, 3, 1.1, 'teal'); b.pop();
  ctx.light([0, 1.8, 0], hex('#FFBE74'), 3.0, 1.4);
}

export function roundMeeting(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.5, 0.05, C.walnut, { bevel: 0.018 });
  b.cyl([0, 0.04, 0], 0.11, 0.63, C.walnutLight);
  b.cyl([0, 0.66, 0], 1.05, 0.065, C.oakLight, { bevel: 0.024 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.PI / 6; tableSet(ctx, Math.sin(a) * 0.74, Math.cos(a) * 0.74, a, i + 1); }
  b.cyl([0, 0.726, 0], 0.3, 0.006, C.terracotta);
  b.push().move(0, 0.73, 0); succulent(ctx, 9, 1.25, 'cream'); b.pop();
  ctx.light([0, 1.8, 0], hex('#FFBE74'), 3.0, 1.4);
}

// ---------------------------------------------------------------- laboratory
function microscope(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], 0.2, 0.035, 0.26, C.cream, { r: 0.016, seg: 1 });
  b.tube([[0, 0.03, -0.09], [0, 0.2, -0.11], [0, 0.31, -0.05], [0, 0.33, 0.02]], 0.028, C.cream);
  b.rbox([0, 0.13, 0.02], 0.14, 0.018, 0.14, C.charcoal, { r: 0.006, seg: 1 });
  b.push().move(0, 0.34, 0.035).pitch(0.45);
  b.cyl([0, -0.14, 0], 0.035, 0.16, C.charcoalLight);
  b.cyl([0, 0.02, 0], 0.024, 0.08, C.charcoal);
  b.cyl([0, -0.17, 0], 0.016, 0.035, C.brass);
  b.pop();
  ctx.glow.box([0, 0.042, 0.03], [0.05, 0.008, 0.05], hex('#BFE8FF'));
}

function flask(ctx: Ctx, col: string) {
  const b = ctx.solid;
  b.lathe([[0.05, 0.005], [0.072, 0.02], [0.028, 0.12], [0.024, 0.17], [0.03, 0.175]], (p) => (p[1] < 0.07 ? col : '#DCE9EE'), { seg: 12, crease: 0.3 });
}

export function labBench(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  b.rbox([0, 0.06, -0.02], 3.55, 0.7, 0.64, C.creamShade, { r: 0.02, seg: 1 });
  b.box([0, 0.03, -0.02], [3.4, 0.06, 0.56], C.charcoal);
  for (let i = 0; i < 6; i++) {
    const x = -1.48 + i * 0.59;
    b.box([x, 0.41, 0.308], [0.52, 0.6, 0.012], i % 3 === 1 ? '#9FC6D6' : C.cream);
    b.box([x, 0.62, 0.322], [0.16, 0.018, 0.016], C.steel);
  }
  b.rbox([0, 0.76, 0], 3.65, 0.05, 0.72, '#8FA9B8', { r: 0.016, seg: 1 });
  const top = 0.81;
  b.push().move(-1.3, top, 0.02); microscope(ctx); b.pop();
  // sample tubes
  b.rbox([-0.55, top, 0], 0.5, 0.06, 0.16, C.walnutLight, { r: 0.01, seg: 1 });
  const tube = ['#C8643C', '#3E8F96', '#E2A93B', '#79A96A', '#7C5C7E'];
  for (let i = 0; i < 8; i++) {
    b.cyl([-0.76 + i * 0.06, top + 0.02, 0], 0.017, 0.13, '#DCE9EE');
    b.cyl([-0.76 + i * 0.06, top + 0.025, 0], 0.019, 0.04 + ((seed + i) % 3) * 0.02, tube[i % 5]!);
  }
  for (const [x, z, col] of [[0.05, 0.05, '#3E8F96'], [0.25, -0.12, '#E2A93B'], [0.42, 0.06, '#C8643C']] as const) { b.push().move(x, top, z); flask(ctx, col); b.pop(); }
  // centrifuge and analyzer
  b.cyl([0.86, top, 0], 0.17, 0.14, C.cream, { bevel: 0.05 });
  b.cyl([0.86, top + 0.13, 0], 0.1, 0.035, C.charcoalLight, { bevel: 0.012 });
  b.rbox([1.42, top, -0.02], 0.46, 0.3, 0.34, C.cream, { r: 0.04, seg: 2 });
  screenQuad(ctx, 1.36, top + 0.17, 0.153, 0.24, 0.14, SCREEN_MODE.chart, 'lab');
  ctx.glow.box([1.57, top + 0.2, 0.152], [0.03, 0.03, 0.004], hex('#7FD6A0'));
  ctx.light([0, 1.45, 0.4], hex('#DCEBFF'), 2.4, 0.9);
}

export function sampleShelf(ctx: Ctx, w: number, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  for (const s of [-1, 1]) b.box([s * (w / 2 - 0.02), 0.82, -0.02], [0.03, 1.64, 0.3], C.steelLight);
  for (let i = 0; i < 4; i++) {
    const y = 0.28 + i * 0.42;
    b.box([0, y, -0.02], [w - 0.02, 0.03, 0.32], C.cream);
    for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.2 + rnd() * 0.08) {
      const col = ['#C8643C', '#3E8F96', '#E2A93B', '#79A96A', '#B9C8F0'][Math.floor(rnd() * 5)]!;
      if (rnd() > 0.45) {
        b.cyl([x, y + 0.015, 0], 0.06, 0.15, '#DCE9EE', { bevel: 0.012 });
        b.cyl([x, y + 0.02, 0], 0.062, 0.05 + rnd() * 0.06, col);
        b.cyl([x, y + 0.165, 0], 0.045, 0.035, C.walnut);
      } else b.box([x, y + 0.09, 0], [0.13, 0.15, 0.2], col);
    }
  }
}

// ---------------------------------------------------------------- design
export function draftingTable(ctx: Ctx) {
  const b = ctx.solid;
  for (const s of [-1, 1]) {
    b.box([s * 0.58, 0.4, 0], [0.06, 0.8, 0.06], C.walnut);
    b.box([s * 0.58, 0.02, 0], [0.09, 0.04, 0.7], C.walnut);
  }
  b.push().move(0, 0.86, 0).pitch(0.32);
  b.rbox([0, -0.025, 0], 1.4, 0.05, 0.9, C.oakLight, { r: 0.016, seg: 1 });
  b.box([0, 0.028, -0.02], [1.0, 0.004, 0.66], C.paper);
  b.push().move(0, 0.032, 0).pitch(-Math.PI / 2);
  strokeRect(ctx, -0.42, -0.2, -0.1, 0.22, 0.008, C.ink, 0);
  strokeRect(ctx, 0.02, -0.02, 0.4, 0.22, 0.008, C.teal, 0);
  for (let i = 0; i < 4; i++) scribble(ctx, 0.04, -0.09 - i * 0.05, 0.3, C.ink, 0, i + 3);
  fillRect(ctx, -0.36, 0.02, -0.16, 0.16, '#E07BA8', 0.001);
  b.pop();
  b.box([0, 0.04, 0.44], [1.3, 0.03, 0.03], C.walnut);
  b.pop();
  deskLamp(ctx, -0.6, -0.36, 0.8, C.rose);
}

export function swatchBoard(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  b.box([0, 0, 0.012], [1.86, 0.74, 0.024], C.walnutLight, { r: 0.008 });
  fillRect(ctx, -0.9, -0.34, 0.9, 0.34, C.paper, 0.026);
  const cols = ['#C8643C', '#E2A93B', '#1F6F78', '#8FA693', '#E07BA8', '#7C8CF8', '#4F8A5B', '#D98E86', '#5F7F9E', '#7C5C7E'];
  const rnd = mulberry(seed);
  for (let i = 0; i < 10; i++) {
    const x = -0.84 + i * 0.116;
    fillRect(ctx, x, 0.06, x + 0.095, 0.28, cols[i]!, 0.028);
    fillRect(ctx, x, -0.01, x + 0.095, 0.045, shade(cols[i]!, 1.25), 0.028);
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.84 + i * 0.4;
    fillRect(ctx, x, -0.3, x + 0.32, -0.07, cols[Math.floor(rnd() * cols.length)]!, 0.028);
    b.ellipsoid([x + 0.16, -0.085, 0.036], [0.018, 0.018, 0.01], C.brass);
  }
  fillRect(ctx, 0.4, 0.08, 0.82, 0.28, '#D7A0B4', 0.029);
}

export function easel(ctx: Ctx, variant: number) {
  const b = ctx.solid;
  b.push().move(0, 0, 0.02);
  for (const s of [-1, 1]) { b.push().move(s * 0.34, 0, 0.14).roll(s * 0.2).pitch(-0.12); b.box([0, 0.78, 0], [0.04, 1.58, 0.04], C.oak[1]); b.pop(); }
  b.push().move(0, 0, -0.34).pitch(0.22); b.box([0, 0.75, 0], [0.04, 1.52, 0.04], C.oak[1]); b.pop();
  b.box([0, 0.62, 0.1], [0.66, 0.05, 0.1], C.walnutLight);
  b.push().move(0, 1.02, 0.07).pitch(-0.11);
  b.box([0, 0, 0], [0.66, 0.78, 0.04], C.paper);
  const z = 0.022;
  if (variant === 0) {
    fillRect(ctx, -0.3, -0.36, 0.3, 0.36, '#F0D9B0', z);
    b.push().move(0.1, 0.14, z + 0.002).pitch(Math.PI / 2); b.cyl([0, 0, 0], 0.13, 0.002, C.terracotta); b.pop();
    fillRect(ctx, -0.3, -0.36, 0.3, -0.12, C.teal, z + 0.001);
    fillRect(ctx, -0.3, -0.16, 0.06, -0.02, C.sageDark, z + 0.002);
  } else {
    fillRect(ctx, -0.26, 0.02, 0.02, 0.3, '#E07BA8', z);
    fillRect(ctx, -0.06, -0.2, 0.26, 0.1, C.mustard, z + 0.001);
    fillRect(ctx, -0.22, -0.31, 0.08, -0.12, C.denim, z + 0.002);
    stroke(ctx, -0.24, -0.02, 0.24, 0.3, 0.018, C.ink, z + 0.004);
  }
  b.pop();
  b.cyl([0.25, 0.645, 0.12], 0.035, 0.09, C.teal);
  for (let i = 0; i < 3; i++) { b.push().move(0.25, 0.7, 0.12).roll((i - 1) * 0.25); b.cyl([0, 0, 0], 0.005, 0.14, C.walnut); b.pop(); }
  b.pop();
}

export function mannequin(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.17, 0.035, C.walnut, { bevel: 0.012 });
  b.cyl([0, 0.03, 0], 0.018, 0.7, C.brass);
  b.lathe([[0.1, 0.7], [0.15, 0.82], [0.11, 0.96], [0.165, 1.12], [0.15, 1.24], [0.05, 1.3], [0.045, 1.36], [0.001, 1.37]], '#E6CDA3', { seg: 16, crease: 0.3 });
  b.box([0.0, 1.02, 0.13], [0.04, 0.36, 0.05], '#E07BA8');
}

// ---------------------------------------------------------------- product
export function chessTable(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.24, 0.035, C.walnut, { bevel: 0.012 });
  b.cyl([0, 0.03, 0], 0.04, 0.68, C.walnutLight);
  b.rbox([0, 0.7, 0], 0.68, 0.05, 0.68, C.walnut, { r: 0.016, seg: 1 });
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const x = -0.245 + i * 0.07, z = -0.245 + j * 0.07;
    b.quad([x - 0.035, 0.7515, z + 0.035], [x + 0.035, 0.7515, z + 0.035], [x + 0.035, 0.7515, z - 0.035], [x - 0.035, 0.7515, z - 0.035], (i + j) % 2 ? C.walnutLight : C.birch);
  }
  const rnd = mulberry(seed);
  for (let i = 0; i < 14; i++) {
    const x = -0.245 + Math.floor(rnd() * 8) * 0.07, z = -0.245 + Math.floor(rnd() * 8) * 0.07;
    const col = i % 2 ? C.cream : C.ink;
    const tall = rnd() > 0.6;
    b.cyl([x, 0.752, z], 0.016, tall ? 0.07 : 0.045, col, { rtop: 0.008 });
  }
}

// ---------------------------------------------------------------- coffee area
export function coffeeBar(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.06, 0], 3.5, 0.86, 0.62, C.sageDark, { r: 0.03, seg: 1 });
  b.box([0, 0.03, -0.02], [3.3, 0.06, 0.52], C.charcoal);
  for (let i = 0; i < 9; i++) b.box([-1.6 + i * 0.4, 0.49, 0.318], [0.045, 0.82, 0.022], mix(C.sageDark, C.walnut, 0.35));
  b.rbox([0, 0.92, 0.04], 3.72, 0.07, 0.78, C.walnutLight, { r: 0.024, seg: 2 });
  const top = 0.99;
  // espresso machine: chrome body, group heads, steam wand, cups on top
  b.push().move(-0.95, top, -0.08);
  b.rbox([0, 0.02, 0], 0.66, 0.34, 0.42, '#D4CDC0', { r: 0.06, seg: 2 });
  b.rbox([0, 0.36, 0], 0.7, 0.04, 0.46, C.terracotta, { r: 0.018, seg: 1 });
  b.box([0, 0.09, 0.19], [0.54, 0.16, 0.05], C.charcoal);
  for (const s of [-1, 1]) {
    b.cyl([s * 0.15, 0.17, 0.25], 0.05, 0.07, '#B8B3AA', { bevel: 0.012 });
    b.box([s * 0.15, 0.16, 0.33], [0.035, 0.03, 0.13], C.walnut);
    b.cyl([s * 0.15, 0.025, 0.24], 0.03, 0.055, C.cream, { bevel: 0.006 });
    ctx.steam.push(ctx.world([s * 0.15, 0.1, 0.24]));
  }
  b.rbox([0, 0, 0.23], 0.56, 0.025, 0.14, C.steel, { r: 0.008, seg: 1 });
  b.tube([[0.31, 0.26, 0.12], [0.38, 0.24, 0.17], [0.38, 0.08, 0.2]], 0.014, C.steel);
  for (const s of [-1, 1]) { b.push().move(s * 0.16, 0.265, 0.214).pitch(Math.PI / 2); b.cyl([0, 0, 0], 0.038, 0.012, C.paper); b.cyl([0, 0.012, 0], 0.008, 0.004, C.terracotta); b.pop(); }
  for (let i = 0; i < 6; i++) b.cyl([-0.25 + (i % 3) * 0.11 + (i > 2 ? 0.3 : 0), 0.4, -0.06 + (i % 2) * 0.11], 0.038, 0.06, i % 2 ? C.cream : C.teal, { bevel: 0.006 });
  b.pop();
  // grinder
  b.push().move(-0.32, top, -0.1);
  b.rbox([0, 0, 0], 0.2, 0.3, 0.22, C.terracotta, { r: 0.045, seg: 2 });
  b.cyl([0, 0.3, 0], 0.08, 0.17, '#6B4A32', { rtop: 0.11, bevel: 0.012 });
  b.cyl([0, 0.47, 0], 0.115, 0.025, C.charcoal, { bevel: 0.01 });
  b.pop();
  // pastry display dome, jars, fruit bowl
  b.cyl([0.35, top, 0.02], 0.2, 0.03, C.walnut, { bevel: 0.01 });
  for (let i = 0; i < 4; i++) b.ellipsoid([0.28 + (i % 2) * 0.14, top + 0.065, -0.04 + Math.floor(i / 2) * 0.12], [0.06, 0.035, 0.05], i % 2 ? '#C9914E' : '#A9672F');
  for (let i = 0; i < 3; i++) {
    b.cyl([0.75 + i * 0.17, top, -0.16], 0.065, 0.16, '#DCE9EE', { bevel: 0.015 });
    b.cyl([0.75 + i * 0.17, top + 0.005, -0.16], 0.068, 0.09, ['#6B4A32', '#E2A93B', '#C98E6B'][i]!);
    b.cyl([0.75 + i * 0.17, top + 0.16, -0.16], 0.055, 0.03, C.walnut);
  }
  for (let i = 0; i < 5; i++) b.ellipsoid([1.36 + Math.cos(i * 1.3) * 0.09, top + 0.11 + (i === 4 ? 0.05 : 0), Math.sin(i * 1.3) * 0.09], [0.06, 0.058, 0.06], i % 2 ? C.mustard : C.terracotta);
  b.push().move(1.36, 0, 0);
  b.lathe([[0.08, top], [0.2, top + 0.09], [0.21, top + 0.1]], C.teal, { seg: 16, crease: 0.4 });
  b.pop();
  ctx.light([-0.6, 2.0, 0.2], hex('#FFBE74'), 2.8, 1.5);
  ctx.light([0.9, 2.0, 0.2], hex('#FFBE74'), 2.8, 1.5);
}

/** Shelved panel behind the bar. */
export function barBack(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  b.rbox([0, 0, -0.1], 3.8, 2.05, 0.14, C.walnut, { r: 0.03, seg: 1 });
  for (let i = 0; i < 13; i++) b.box([-1.8 + i * 0.3, 1.0, -0.025], [0.02, 1.9, 0.012], C.walnutLight);
  for (const y of [1.05, 1.45]) {
    b.rbox([0, y, 0.06], 3.4, 0.04, 0.24, C.oakLight, { r: 0.01, seg: 1 });
    for (let x = -1.55; x < 1.6; x += 0.17 + rnd() * 0.1) {
      const col = [C.cream, C.teal, C.terracotta, C.mustard, C.sage][Math.floor(rnd() * 5)]!;
      const h = 0.09 + rnd() * 0.14;
      if (rnd() > 0.4) b.cyl([x, y + 0.04, 0.06], 0.045, h, col, { bevel: 0.01 });
      else b.box([x, y + 0.04 + h / 2, 0.06], [0.1, h, 0.09], col);
    }
  }
}

export function fridge(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0.04, 0], 0.76, 1.7, 0.66, C.cream, { r: 0.09, seg: 3 });
  b.box([0, 1.16, 0.332], [0.72, 0.016, 0.006], C.steel);
  for (const y of [0.78, 1.32]) b.rbox([0.27, y, 0.35], 0.035, 0.28, 0.035, C.steel, { r: 0.015, seg: 1 });
  for (let i = 0; i < 5; i++) fillRect(ctx, -0.27 + (i % 3) * 0.14, 1.3 + Math.floor(i / 3) * 0.18, -0.17 + (i % 3) * 0.14, 1.41 + Math.floor(i / 3) * 0.18, NOTE[i]!, 0.336);
  for (const s of [-1, 1]) b.cyl([s * 0.3, 0, 0.24], 0.025, 0.05, C.ink);
}

export function cooler(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], 0.34, 0.86, 0.32, C.cream, { r: 0.04, seg: 2 });
  b.box([0, 0.66, 0.165], [0.22, 0.2, 0.008], C.charcoalLight);
  for (const [s, col] of [[-1, C.teal], [1, C.terracotta]] as const) b.cyl([s * 0.06, 0.66, 0.18], 0.018, 0.05, col);
  b.cyl([0, 0.86, 0], 0.13, 0.3, '#A9CBE0', { bevel: 0.07 });
  b.cyl([0, 1.14, 0], 0.05, 0.04, C.denim);
}

export function foosball(ctx: Ctx) {
  const b = ctx.solid;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rbox([sx * 0.62, 0, sz * 0.32], 0.09, 0.6, 0.09, C.walnut, { r: 0.022, seg: 1 });
  b.rbox([0, 0.54, 0], 1.44, 0.2, 0.84, C.walnutLight, { r: 0.03, seg: 2 });
  b.box([0, 0.742, 0], [1.28, 0.008, 0.68], '#4F8A5B');
  b.box([0, 0.748, 0], [0.012, 0.004, 0.68], C.cream);
  for (const sx of [-1, 1]) b.box([sx * 0.66, 0.78, 0], [0.06, 0.08, 0.76], C.walnut);
  for (const sz of [-1, 1]) b.box([0, 0.78, sz * 0.38], [1.38, 0.08, 0.06], C.walnut);
  for (let i = 0; i < 6; i++) {
    const x = -0.52 + i * 0.208;
    b.push().move(x, 0.85, 0).pitch(Math.PI / 2); b.cyl([0, -0.6, 0], 0.012, 1.2, '#D4CDC0'); b.pop();
    const n = i === 0 || i === 5 ? 1 : 3;
    const col = i % 2 ? C.terracotta : C.teal;
    for (let k = 0; k < n; k++) {
      const z = n === 1 ? 0 : -0.2 + k * 0.2;
      b.box([x, 0.82, z], [0.045, 0.1, 0.055], col);
      b.ellipsoid([x, 0.9, z], [0.028, 0.028, 0.028], C.birch);
    }
    b.push().move(x, 0.85, i % 2 ? 0.62 : -0.62).pitch(Math.PI / 2); b.cyl([0, -0.06, 0], 0.028, 0.12, C.ink, { bevel: 0.01 }); b.pop();
  }
  b.ellipsoid([0.1, 0.765, 0.05], [0.022, 0.022, 0.022], C.cream);
}

export function bench(ctx: Ctx) {
  const b = ctx.solid;
  for (const s of [-1, 1]) b.rbox([s * 0.6, 0, 0], 0.08, 0.34, 0.38, C.walnut, { r: 0.02, seg: 1 });
  b.rbox([0, 0.33, 0], 1.5, 0.06, 0.44, C.oakLight, { r: 0.02, seg: 1 });
  b.rbox([-0.3, 0.39, 0], 0.55, 0.07, 0.36, C.sageDark, { r: 0.033, seg: 2 });
}

// ---------------------------------------------------------------- finance and quality
export function safe(ctx: Ctx, vault: boolean) {
  const b = ctx.solid;
  const body = vault ? '#59606E' : '#4F6B57';
  b.rbox([0, 0.05, 0], 0.74, vault ? 1.25 : 0.94, 0.62, body, { r: 0.05, seg: 2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * 0.28, 0, sz * 0.22], 0.045, 0.06, C.ink);
  const cy = vault ? 0.72 : 0.54;
  b.rbox([0, cy - 0.36, 0.31], 0.6, 0.72, 0.035, shade(body, 1.14), { r: 0.014, seg: 1 });
  b.push().move(0, cy, 0.33).pitch(Math.PI / 2);
  b.cyl([0, 0, 0], vault ? 0.19 : 0.1, 0.035, C.brass, { bevel: 0.008 });
  b.cyl([0, 0.035, 0], 0.035, 0.035, C.charcoal);
  b.pop();
  const spokes = vault ? 6 : 3;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU, r = vault ? 0.22 : 0.13;
    b.tube([[0, cy, 0.37], [Math.cos(a) * r, cy + Math.sin(a) * r, 0.37]], 0.012, C.brass);
  }
  if (!vault) {
    // stacks of coins on top
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3 + i * 2; k++) b.cyl([-0.18 + i * 0.13, 0.99 + k * 0.022, 0.05], 0.05, 0.018, k % 2 ? C.brass : C.mustard);
  } else ctx.glow.box([0.24, 1.14, 0.317], [0.05, 0.03, 0.004], hex('#F0B35A'));
}

export function deviceShelf(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  for (const s of [-1, 1]) b.box([s * 0.77, 0.75, -0.02], [0.05, 1.5, 0.34], C.walnut);
  for (let i = 0; i < 4; i++) {
    const y = 0.16 + i * 0.42;
    b.box([0, y, -0.02], [1.54, 0.035, 0.36], C.oakLight);
    for (let x = -0.6; x < 0.66; x += 0.3) {
      if (i === 0) { b.rbox([x, y + 0.02, 0], 0.24, 0.2, 0.26, rnd() > 0.5 ? C.sage : C.clay, { r: 0.02, seg: 1 }); continue; }
      const h = 0.14 + rnd() * 0.14;
      b.push().move(x, y + 0.02, 0.02).pitch(-0.14);
      b.box([0, h / 2, 0], [rnd() > 0.5 ? 0.12 : 0.22, h, 0.02], C.charcoal);
      fillRect(ctx, -0.045, 0.02, 0.045, h - 0.02, rnd() > 0.3 ? '#3E8F96' : '#E35D6A', 0.012);
      b.pop();
    }
  }
}

// ---------------------------------------------------------------- AI and data
/** Data desk: glowing globe and rings on top (holographic map). */
export function dataTable(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.45, 0.06, C.charcoal, { bevel: 0.02 });
  b.cyl([0, 0.05, 0], 0.2, 0.55, '#59517A');
  b.cyl([0, 0.6, 0], 0.66, 0.09, C.charcoal, { bevel: 0.03 });
  b.cyl([0, 0.69, 0], 0.56, 0.006, '#4A4170');
  for (let k = 0; k < 3; k++) {
    const r = 0.2 + k * 0.14;
    const ring: Vec3[] = [];
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU; ring.push([Math.cos(a) * r, 0.7, Math.sin(a) * r]); }
    ctx.glow.tube(ring, 0.006, hex(k === 1 ? '#8FE0D0' : '#B7A0F0'), 3);
  }
  const rnd = mulberry(91);
  const R = 0.23;
  for (let i = 0; i < 90; i++) {
    const u = 1 - ((i + 0.5) / 90) * 2, rr = Math.sqrt(1 - u * u), a = i * 2.399963;
    ctx.glow.box([Math.cos(a) * rr * R, 1.08 + u * R, Math.sin(a) * rr * R], [0.018, 0.018, 0.018], hex(rnd() > 0.7 ? '#8FE0D0' : '#B7A0F0'));
  }
  b.cyl([0, 0.69, 0], 0.07, 0.09, C.brass, { bevel: 0.02 });
  ctx.light([0, 1.1, 0], hex('#B7A0F0'), 2.6, 1.2);
}

/** Small robot arm on a pedestal. */
export function robotStand(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], 0.7, 0.55, 0.7, C.walnutLight, { r: 0.03, seg: 1 });
  b.rbox([0, 0.55, 0], 0.76, 0.05, 0.76, C.charcoal, { r: 0.016, seg: 1 });
  b.cyl([0, 0.6, 0], 0.14, 0.09, C.mustard, { bevel: 0.025 });
  const joint = (p: Vec3) => b.ellipsoid(p, [0.075, 0.075, 0.075], C.charcoalLight);
  const p0: Vec3 = [0, 0.7, 0], p1: Vec3 = [-0.06, 1.05, -0.08], p2: Vec3 = [0.14, 1.24, 0.12], p3: Vec3 = [0.24, 1.08, 0.24];
  joint(p0); b.tube([p0, p1], 0.05, C.mustard); joint(p1); b.tube([p1, p2], 0.042, C.mustard); joint(p2); b.tube([p2, p3], 0.032, C.cream);
  for (const s of [-1, 1]) b.tube([p3, [p3[0] + s * 0.05, p3[1] - 0.06, p3[2] + 0.02], [p3[0] + s * 0.02, p3[1] - 0.12, p3[2] + 0.03]], 0.012, C.charcoal);
  for (const [x, col] of [[-0.2, C.terracotta], [0.22, C.teal]] as const) b.rbox([x, 0.6, 0.2], 0.11, 0.11, 0.11, col, { r: 0.014, seg: 1 });
}

export function megaphoneStand(ctx: Ctx) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.18, 0.04, C.charcoal, { bevel: 0.012 });
  b.cyl([0, 0.03, 0], 0.02, 1.0, C.steel);
  b.push().move(0, 1.1, 0).pitch(Math.PI / 2 - 0.25);
  b.lathe([[0.06, -0.2], [0.07, -0.05], [0.12, 0.08], [0.2, 0.2], [0.185, 0.2], [0.1, 0.07]], C.terracotta, { seg: 16, crease: 0.4 });
  b.cyl([0, -0.27, 0], 0.062, 0.07, C.cream, { bevel: 0.02 });
  b.pop();
  b.box([0, 0.98, 0], [0.045, 0.13, 0.05], C.ink);
  b.push().move(-0.16, 0, 0.12).yaw(0.5);
  b.rbox([0, 0, 0], 0.2, 0.28, 0.2, C.sage, { r: 0.02, seg: 1 });
  for (let i = 0; i < 3; i++) { b.push().move(-0.05 + i * 0.05, 0.28, 0).roll((i - 1) * 0.16); b.cyl([0, 0, 0], 0.016, 0.22, [C.paper, '#F2D06B', C.paper][i]!); b.pop(); }
  b.pop();
}

/** Small desktop prop helper: cable coil. */
export function cable(ctx: Ctx, a: Vec3, c: Vec3, col: string) {
  ctx.solid.tube(curve([a, [(a[0] + c[0]) / 2 + 0.08, a[1], (a[2] + c[2]) / 2], c], 4), 0.006, col);
}
export const tint = (a: string, t: number) => rgbHex(mix(a, C.cream, t));
