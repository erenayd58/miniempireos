/** Furniture functions. Local frame: origin at floor center, +z front. The caller places them with `ctx.at`. */
import { mix, shade, mulberry, hash3, hex, rgbHex, type RGB, type Vec3 } from './builder.ts';
import { C, wood } from './palette.ts';
import { SCREEN_MODE, type Ctx } from './ctx.ts';

// ---------------------------------------------------------------- thin lines (board, pin board)
/** Thin strip in the z plane (local): (x0,y0) -> (x1,y1). */
export function stroke(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, col: string | RGB, z: number) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
  const nx = (-dy / l) * (w / 2), ny = (dx / l) * (w / 2);
  const o = ctx.solid.jitter;
  ctx.solid.jitter = 0;
  ctx.solid.quad([x0 - nx, y0 - ny, z], [x1 - nx, y1 - ny, z], [x1 + nx, y1 + ny, z], [x0 + nx, y0 + ny, z], col);
  ctx.solid.jitter = o;
}
export function strokeRect(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, col: string | RGB, z: number) {
  stroke(ctx, x0 - w / 2, y0, x1 + w / 2, y0, w, col, z);
  stroke(ctx, x0 - w / 2, y1, x1 + w / 2, y1, w, col, z);
  stroke(ctx, x0, y0, x0, y1, w, col, z);
  stroke(ctx, x1, y0, x1, y1, w, col, z);
}
export function fillRect(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, col: string | RGB, z: number) {
  const o = ctx.solid.jitter;
  ctx.solid.jitter = 0;
  ctx.solid.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col);
  ctx.solid.jitter = o;
}
/** Scribble in place of writing: short lines of random length. */
export function scribble(ctx: Ctx, x: number, y: number, len: number, col: string | RGB, z: number, seed: number, lh = 0.02) {
  const rnd = mulberry(seed);
  let cx = x;
  while (cx < x + len) {
    const wlen = 0.025 + rnd() * 0.07;
    const e = Math.min(x + len, cx + wlen);
    fillRect(ctx, cx, y, e, y + lh * 0.55, col, z);
    cx = e + 0.02 + rnd() * 0.02;
  }
}

// ---------------------------------------------------------------- chair
/**
 * Swivel chair. Seat surface y=0.40; the back is on the -z side (the sitter faces +z).
 * Drawn separately while working: upholstery is light-colored, the department color is given via instance color.
 */
export function swivelChair(ctx: Ctx, color: string, frame: string = C.charcoal) {
  const b = ctx.solid;
  // 5-arm base and foot ring (short legs rest here)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.push().yaw(a);
    b.rbox([0.13, 0.05, 0], 0.26, 0.03, 0.045, frame, { r: 0.012, seg: 1 });
    b.cyl([0.245, 0.0, 0], 0.025, 0.055, C.ink, { seg: 6 });
    b.pop();
  }
  const ring: Vec3[] = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; ring.push([Math.cos(a) * 0.24, 0.1, Math.sin(a) * 0.24]); }
  b.tube(ring, 0.012, frame, 4);
  b.cyl([0, 0.07, 0], 0.03, 0.26, C.steel, { seg: 8 });
  b.rbox([0, 0.315, 0], 0.48, 0.085, 0.46, color, { r: 0.04, seg: 1 });
  // back: leaning slightly backward
  b.push().move(0, 0.38, -0.23).pitch(-0.12);
  b.rbox([0, 0.0, 0], 0.44, 0.48, 0.07, color, { r: 0.03, seg: 1 });
  b.box([0, -0.02, 0.0], [0.06, 0.12, 0.03], frame);
  b.pop();
  for (const s of [-1, 1]) {
    b.box([s * 0.255, 0.44, -0.04], [0.035, 0.14, 0.035], frame);
    b.rbox([s * 0.255, 0.505, -0.01], 0.055, 0.032, 0.24, frame, { r: 0.015, seg: 1 });
  }
}

export function stool(ctx: Ctx, color: string, h = 0.62) {
  const b = ctx.solid;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.push().move(Math.sin(a) * 0.11, 0, Math.cos(a) * 0.11).yaw(a).pitch(0.17);
    b.cyl([0, 0, 0], 0.013, h - 0.04, C.walnutLight, { seg: 6 });
    b.pop();
  }
  b.cyl([0, h * 0.4, 0], 0.17, 0.014, C.walnutLight, { seg: 12 });
  b.cyl([0, h - 0.07, 0], 0.2, 0.08, color, { seg: 16, bevel: 0.03 });
}

// ---------------------------------------------------------------- monitor and desktop
export function monitor(ctx: Ctx, x: number, z: number, w: number, h: number, mode: number, kind: string, owner?: string, yawA = 0, standH = 0.12) {
  const b = ctx.solid;
  ctx.push().move(x, 0.74, z).yaw(yawA);
  b.rbox([0, 0, 0], 0.2, 0.014, 0.15, C.charcoal, { r: 0.006, seg: 1 });
  b.rbox([0, 0.01, -0.03], 0.04, standH + 0.05, 0.022, C.charcoalLight, { r: 0.008, seg: 1 });
  ctx.push().move(0, standH + 0.05 + h / 2, -0.03).pitch(-0.07);
  b.rbox([0, -h / 2 - 0.01, 0], w + 0.025, h + 0.025, 0.03, C.charcoal, { r: 0.01, seg: 1 });
  const s = ctx.addScreen(mode, kind, owner);
  ctx.screen.quad([-w / 2, -h / 2, 0.0165], [w / 2, -h / 2, 0.0165], [w / 2, h / 2, 0.0165], [-w / 2, h / 2, 0.0165], [1, 1, 1], { aux: [s.id, mode] });
  ctx.pop();
  ctx.pop();
}

export function keyboard(ctx: Ctx, x: number, z: number, yawA = 0, col: string = C.steelLight) {
  const b = ctx.solid;
  ctx.push().move(x, 0.74, z).yaw(yawA);
  b.rbox([0, 0, 0], 0.4, 0.016, 0.14, col, { r: 0.008, seg: 1 });
  b.box([0, 0.0165, 0.0], [0.36, 0.004, 0.105], shade(col, 0.82));
  for (let i = -1; i <= 1; i++) b.box([0, 0.0195, i * 0.032], [0.35, 0.003, 0.022], shade(col, 1.08), { r: 0.0 });
  ctx.pop();
}
export function mouse(ctx: Ctx, x: number, z: number, col: string = C.steelLight) {
  const b = ctx.solid;
  b.rbox([x - 0.01, 0.74, z + 0.01], 0.22, 0.004, 0.18, C.charcoalLight, { r: 0.004, seg: 1 });
  b.rbox([x, 0.744, z], 0.055, 0.026, 0.095, col, { r: 0.012, seg: 2 });
}
export function mug(ctx: Ctx, x: number, y: number, z: number, col: string, yawA = 0) {
  const b = ctx.solid;
  b.push().move(x, y, z).yaw(yawA);
  b.cyl([0, 0, 0], 0.04, 0.09, col, { seg: 12, bevel: 0.008 });
  b.cyl([0, 0.085, 0], 0.031, 0.007, '#4A2E1E', { seg: 10 });
  ctx.steam.push(ctx.world([x, y + 0.11, z]));
  b.tube([[0.04, 0.07, 0], [0.065, 0.065, 0], [0.068, 0.04, 0], [0.04, 0.025, 0]], 0.0075, col, 5);
  b.pop();
}
export function deskLamp(ctx: Ctx, x: number, z: number, yawA: number, shadeCol: string = C.terracotta) {
  const b = ctx.solid;
  ctx.push().move(x, 0.74, z).yaw(yawA);
  b.cyl([0, 0, 0], 0.07, 0.018, C.charcoal, { seg: 12, bevel: 0.006 });
  b.tube([[0, 0.015, 0], [0, 0.2, 0.0], [0.04, 0.34, 0.06]], 0.007, C.steel, 5);
  b.push().move(0.04, 0.34, 0.06).pitch(0.5);
  b.lathe([[0.02, 0.0], [0.05, -0.02], [0.095, -0.1], [0.087, -0.1], [0.045, -0.025]], shadeCol, { seg: 12, crease: 0.5 });
  ctx.glow.push().move(0.04, 0.34, 0.06).pitch(0.5);
  ctx.glow.lathe([[0.0, -0.09], [0.075, -0.098]], hex('#FFD9A0'), { seg: 10, capTop: false });
  ctx.glow.pop();
  b.pop();
  ctx.light([0.04, 0.3, 0.12], hex('#FFC07A'), 2.7, 2.1);
  ctx.pop();
}
export function notebook(ctx: Ctx, x: number, z: number, yawA: number, col: string) {
  const b = ctx.solid;
  b.push().move(x, 0.74, z).yaw(yawA);
  b.rbox([0, 0, 0], 0.17, 0.016, 0.23, col, { r: 0.004, seg: 1 });
  b.box([0.004, 0.0165, 0], [0.15, 0.006, 0.21], C.paper);
  b.pop();
}
export function penCup(ctx: Ctx, x: number, z: number, col: string) {
  const b = ctx.solid;
  b.cyl([x, 0.74, z], 0.03, 0.09, col, { seg: 10, bevel: 0.004 });
  const cols = [C.terracotta, C.teal, C.mustard, C.ink];
  for (let i = 0; i < 4; i++) {
    b.push().move(x + (i - 1.5) * 0.009, 0.74 + 0.08, z).roll((i - 1.5) * 0.12).pitch((i % 2) * 0.1 - 0.05);
    b.cyl([0, 0, 0], 0.004, 0.08, cols[i]!, { seg: 4 });
    b.pop();
  }
}
export function paperStack(ctx: Ctx, x: number, z: number, yawA: number, n = 8) {
  const b = ctx.solid;
  b.push().move(x, 0.74, z).yaw(yawA);
  b.box([0, n * 0.0015, 0], [0.21, n * 0.003, 0.297], C.paper);
  b.box([0, n * 0.003 + 0.001, 0], [0.2, 0.0008, 0.288], C.creamShade);
  b.pop();
}

// ---------------------------------------------------------------- desk
export interface DeskOpts { w?: number; d?: number; mirror?: boolean; top?: string; frame?: string }
/** Writing desk with drawers and panel legs. Top surface y=0.74. */
export function desk(ctx: Ctx, o: DeskOpts = {}) {
  const b = ctx.solid;
  const W = o.w ?? 1.6, D = o.d ?? 0.8, H = 0.74, T = 0.04;
  const m = o.mirror ? -1 : 1;
  const top = o.top ?? C.oakLight;
  const frame = o.frame ?? C.walnut;
  b.rbox([0, H - T, 0], W, T, D, (p) => mix(top, shade(top, 0.93), (p[0] / W + 0.5) * 0.6), { r: 0.014, seg: 2, cell: 0.075 });
  // side panel leg (left)
  b.rbox([-m * (W / 2 - 0.045), 0, 0], 0.045, H - T, D - 0.12, frame, { r: 0.01, seg: 1 });
  // drawer unit (right)
  const px = m * (W / 2 - 0.27);
  b.rbox([px, 0.04, -0.01], 0.46, H - T - 0.04, D - 0.1, C.oak[1], { r: 0.012, seg: 1 });
  b.rbox([px, 0.0, -0.01], 0.48, 0.045, D - 0.08, C.walnut, { r: 0.008, seg: 1 });
  const fh = (H - T - 0.1) / 3;
  for (let i = 0; i < 3; i++) {
    const y = 0.07 + i * (fh + 0.006);
    b.rbox([px, y, D / 2 - 0.055], 0.42, fh, 0.014, i === 1 ? C.oakLight : mix(C.oakLight, C.oak[0], 0.5), { r: 0.006, seg: 1 });
    b.box([px, y + fh / 2, D / 2 - 0.04], [0.09, 0.012, 0.012], C.brass, { r: 0.005, seg: 1 });
  }
  // back modesty panel
  b.box([-m * 0.1, 0.28, -D / 2 + 0.05], [W - 0.62, 0.34, 0.016], C.walnut, { r: 0.004, seg: 1 });
  // power cable: from the desk to the floor
  b.tube([[-m * 0.3, H - T, -D / 2 + 0.08], [-m * 0.3, 0.45, -D / 2 + 0.06], [-m * 0.28, 0.04, -D / 2 + 0.12], [-m * 0.4, 0.01, -D / 2 + 0.55], [-m * 0.7, 0.01, -D / 2 + 0.9]], 0.007, C.ink, 4);
}

// ---------------------------------------------------------------- pin board and whiteboard
export type BoardKind = 'diagram' | 'kanban' | 'network' | 'checklist';
export function standingBoard(ctx: Ctx, kind: BoardKind, seed: number, w = 1.6) {
  const b = ctx.solid;
  const bh = 1.0, y0 = 0.82;
  // legs: two T-base posts
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.06);
    b.rbox([x, 0.05, 0], 0.07, 0.035, 0.46, C.charcoal, { r: 0.012, seg: 1 });
    b.cyl([x, 0.0, 0.17], 0.026, 0.055, C.ink, { seg: 8, bevel: 0.008 });
    b.cyl([x, 0.0, -0.17], 0.026, 0.055, C.ink, { seg: 8, bevel: 0.008 });
    b.rbox([x, 0.08, 0], 0.04, 1.85, 0.04, C.steelLight, { r: 0.015, seg: 1 });
  }
  // frame + surface
  b.rbox([0, y0 - 0.03, 0], w + 0.1, bh + 0.06, 0.05, C.steelLight, { r: 0.012, seg: 1 });
  b.rbox([0, y0, 0.0], w, bh, 0.06, C.paper, { r: 0.004, seg: 1 });
  // pen tray
  b.rbox([0, y0 - 0.05, 0.05], w * 0.8, 0.02, 0.07, C.steel, { r: 0.008, seg: 1 });
  const cols = [C.terracotta, C.teal, C.ink];
  for (let i = 0; i < 3; i++) { b.push().move(-0.1 + i * 0.09, y0 - 0.034, 0.05).pitch(Math.PI / 2); b.cyl([0, 0, 0], 0.0085, 0.1, cols[i]!, { seg: 6 }); b.pop(); }
  const zf = 0.0305;
  const x0 = -w / 2, ytop = y0 + bh;
  if (kind === 'diagram') {
    const ink = C.teal, red = C.terracotta, dark = '#3A3631';
    const bx = (cx: number, cy: number, bw: number, bh2: number, col: string) => { strokeRect(ctx, cx - bw / 2, cy - bh2 / 2, cx + bw / 2, cy + bh2 / 2, 0.012, col, zf); };
    bx(x0 + 0.3, ytop - 0.22, 0.32, 0.2, ink);
    bx(x0 + 0.85, ytop - 0.22, 0.32, 0.2, ink);
    bx(x0 + 1.35, ytop - 0.22, 0.3, 0.2, red);
    bx(x0 + 0.58, ytop - 0.6, 0.4, 0.2, dark);
    bx(x0 + 1.2, ytop - 0.6, 0.36, 0.2, ink);
    stroke(ctx, x0 + 0.46, ytop - 0.22, x0 + 0.69, ytop - 0.22, 0.01, dark, zf);
    stroke(ctx, x0 + 1.01, ytop - 0.22, x0 + 1.2, ytop - 0.22, 0.01, dark, zf);
    stroke(ctx, x0 + 0.3, ytop - 0.32, x0 + 0.5, ytop - 0.5, 0.01, dark, zf);
    stroke(ctx, x0 + 0.85, ytop - 0.32, x0 + 0.7, ytop - 0.5, 0.01, dark, zf);
    stroke(ctx, x0 + 0.78, ytop - 0.6, x0 + 1.02, ytop - 0.6, 0.01, dark, zf);
    stroke(ctx, x0 + 1.35, ytop - 0.32, x0 + 1.25, ytop - 0.5, 0.01, red, zf);
    for (let i = 0; i < 4; i++) scribble(ctx, x0 + 0.12, ytop - 0.82 - i * 0.045, 0.5 + (i % 2) * 0.3, dark, zf, seed + i);
    scribble(ctx, x0 + 0.1, ytop - 0.11, 0.35, red, zf, seed + 9);
  } else if (kind === 'network') {
    // neural network drawing
    const layers = [3, 4, 4, 2];
    const at = (l: number, i: number): [number, number] => [x0 + 0.22 + l * ((w - 0.44) / 3), ytop - 0.14 - (i + 0.5 + (4 - layers[l]!) / 2) * 0.17];
    for (let l = 0; l < 3; l++) for (let i = 0; i < layers[l]!; i++) for (let j = 0; j < layers[l + 1]!; j++) {
      const a = at(l, i), c = at(l + 1, j);
      stroke(ctx, a[0], a[1], c[0], c[1], 0.004, C.steel, zf);
    }
    for (let l = 0; l < 4; l++) for (let i = 0; i < layers[l]!; i++) {
      const [x, y] = at(l, i);
      fillRect(ctx, x - 0.035, y - 0.035, x + 0.035, y + 0.035, l === 0 ? C.teal : l === 3 ? C.terracotta : '#7C5CB0', zf + 0.002);
    }
    for (let i = 0; i < 2; i++) scribble(ctx, x0 + 0.12, y0 + 0.14 - i * 0.05, 0.6, '#3A3631', zf, seed + i);
  } else if (kind === 'checklist') {
    for (let i = 0; i < 6; i++) {
      const y = ytop - 0.18 - i * 0.135;
      strokeRect(ctx, x0 + 0.12, y - 0.035, x0 + 0.19, y + 0.035, 0.01, '#3A3631', zf);
      if (i < 4) { stroke(ctx, x0 + 0.13, y, x0 + 0.15, y - 0.025, 0.014, C.plantDark, zf + 0.001); stroke(ctx, x0 + 0.15, y - 0.025, x0 + 0.21, y + 0.045, 0.014, C.plantDark, zf + 0.001); }
      scribble(ctx, x0 + 0.27, y - 0.01, 0.5 + ((i * 7 + seed) % 5) * 0.13, i === 4 ? C.terracotta : '#3A3631', zf, seed + i, 0.03);
    }
  } else if (kind === 'kanban') {
    const colw = (w - 0.12) / 3;
    const heads = [C.tealLight, C.mustard, C.plantLight];
    const rnd = mulberry(seed);
    const notes = ['#F2D06B', '#E8A0A0', '#9FD0C9', '#F0B987', '#B9C8F0'];
    for (let c = 0; c < 3; c++) {
      const cx0 = x0 + 0.06 + c * colw;
      fillRect(ctx, cx0 + 0.02, ytop - 0.14, cx0 + colw - 0.02, ytop - 0.05, heads[c]!, zf);
      stroke(ctx, cx0 + colw, y0 + 0.05, cx0 + colw, ytop - 0.17, 0.006, C.steel, zf);
      const nn = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < nn; i++) {
        const nx = cx0 + 0.05 + (i % 2) * (colw * 0.45), ny = ytop - 0.3 - Math.floor(i / 2) * 0.2 - rnd() * 0.03;
        ctx.solid.push().move(nx + 0.05, ny, zf + 0.002).roll((rnd() - 0.5) * 0.14);
        ctx.solid.jitter = 0;
        ctx.solid.box([0, 0, 0], [0.12, 0.12, 0.004], notes[Math.floor(rnd() * notes.length)]!);
        ctx.solid.jitter = 0.025;
        ctx.solid.pop();
        scribble(ctx, nx + 0.005, ny + 0.01, 0.08, '#55503f', zf + 0.005, seed + c * 10 + i, 0.014);
      }
    }
  }
}

// ---------------------------------------------------------------- server rack
export function serverRack(ctx: Ctx, seed: number) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  const W = 0.62, H = 1.85, D = 0.8;
  b.rbox([0, 0.08, 0], W, H - 0.08, D, '#515864', { r: 0.02, seg: 2 });
  // vent slits and department stripe on the side
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.box([s * (W / 2 + 0.002), 0.3 + i * 0.05, -0.08], [0.004, 0.018, 0.42], C.charcoal);
  for (const s of [-1, 1]) b.box([s * (W / 2 + 0.003), 1.45, 0], [0.005, 0.07, D - 0.14], C.tealLight);
  b.rbox([0, 0, 0], W + 0.02, 0.09, D + 0.02, C.ink, { r: 0.012, seg: 1 });
  // front-face units
  const unitH = 0.1;
  const fz = D / 2 + 0.026;
  for (let i = 0; i < 12; i++) {
    const y = 0.16 + i * (unitH + 0.036);
    const kind = i === 2 || i === 9 ? 'patch' : i % 4 === 0 ? 'blank' : 'server';
    b.rbox([0, y, fz - 0.03], W - 0.07, unitH, 0.03, kind === 'blank' ? '#6C727E' : mix('#8B919C', '#B8B3AA', rnd() * 0.6), { r: 0.006, seg: 1 });
    if (kind === 'server') {
      for (let v = 0; v < 6; v++) b.box([-0.13 + v * 0.025, y + 0.05, fz - 0.012], [0.012, 0.06, 0.004], C.ink);
      for (let l = 0; l < 3; l++) {
        const col = rnd() > 0.35 ? '#7FD6A0' : '#F0B35A';
        ctx.glow.box([0.17 + l * 0.045 - 0.04, y + 0.06, fz - 0.009], [0.024, 0.024, 0.006], hex(col));
      }
    } else if (kind === 'patch') {
      for (let v = 0; v < 12; v++) {
        b.box([-0.2 + v * 0.036, y + 0.05, fz - 0.012], [0.022, 0.026, 0.006], C.ink);
        ctx.glow.box([-0.2 + v * 0.036, y + 0.075, fz - 0.011], [0.008, 0.006, 0.003], hex(rnd() > 0.5 ? '#7FD6A0' : '#C8643C'));
      }
      const cc = [C.terracotta, C.tealLight, C.mustard, C.plantLight];
      for (let v = 0; v < 4; v++) b.tube([[-0.2 + v * 0.07, y + 0.045, fz], [-0.2 + v * 0.07, y - 0.02, fz + 0.06], [-0.18 + v * 0.07 + 0.05, y - 0.12, fz + 0.05]], 0.006, cc[v]!, 4);
    }
  }
  ctx.light([0, 1.0, D / 2 + 0.25], hex('#8FE0B0'), 1.6, 0.45);
  b.rbox([0, H - 0.01, 0], W + 0.03, 0.035, D + 0.05, '#636B78', { r: 0.012, seg: 1 });
  b.rbox([-0.08, H + 0.02, -0.05], 0.3, 0.07, 0.24, C.cream, { r: 0.02, seg: 2 });
  for (const s of [-1, 1]) { b.cyl([-0.08 + s * 0.11, H + 0.08, -0.14], 0.007, 0.18, C.charcoal, { seg: 6 }); }
  ctx.glow.box([-0.08, H + 0.06, 0.072], [0.09, 0.012, 0.004], hex('#7FD6A0'));
  // front corner posts
  for (const s of [-1, 1]) b.rbox([s * (W / 2 - 0.02), 0.09, D / 2 + 0.012], 0.035, H - 0.11, 0.045, '#636B78', { r: 0.01, seg: 1 });
}

// ---------------------------------------------------------------- round standing table
export function roundTable(ctx: Ctx, r = 0.5, h = 1.0, col: string = C.oakLight) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.28, 0.035, C.walnut, { seg: 20, bevel: 0.012 });
  b.cyl([0, 0.03, 0], 0.045, h - 0.08, C.walnutLight, { seg: 10 });
  b.cyl([0, h - 0.05, 0], r, 0.05, col, { seg: 28, bevel: 0.018 });
}

// ---------------------------------------------------------------- side cabinet (credenza)
export function credenza(ctx: Ctx, w = 1.6, d = 0.5, h = 0.78, body: string = C.oak[1]) {
  const b = ctx.solid;
  const legH = 0.12;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07)], 0.02, legH + 0.01, C.walnut, { seg: 6 });
  b.rbox([0, legH, 0], w, h - legH - 0.04, d, body, { r: 0.015, seg: 2, cell: 0.4 });
  b.rbox([0, h - 0.04, 0], w + 0.04, 0.04, d + 0.03, C.oakLight, { r: 0.012, seg: 2, cell: 0.075 });
  const n = Math.max(2, Math.round(w / 0.55));
  const dw = (w - 0.06) / n;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + 0.03 + dw * (i + 0.5);
    b.rbox([cx, legH + 0.04, d / 2 - 0.01], dw - 0.025, h - legH - 0.13, 0.014, i % 2 ? mix(body, C.sage, 0.35) : mix(body, '#FFFFFF', 0.08), { r: 0.006, seg: 1 });
    b.cyl([cx + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), h * 0.5, d / 2 + 0.004], 0.011, 0.014, C.brass, { seg: 8 });
  }
}

export function printer(ctx: Ctx) {
  const b = ctx.solid;
  b.rbox([0, 0, 0], 0.5, 0.2, 0.4, C.cream, { r: 0.03, seg: 2 });
  b.rbox([0, 0.2, -0.03], 0.46, 0.05, 0.3, C.creamShade, { r: 0.015, seg: 1 });
  b.box([0, 0.12, 0.2], [0.34, 0.012, 0.01], C.ink);
  b.box([0, 0.215, 0.12], [0.22, 0.004, 0.2], C.paper);
  ctx.glow.box([0.19, 0.17, 0.2], [0.02, 0.02, 0.004], hex('#7FD6A0'));
}

// ---------------------------------------------------------------- rug
export function rug(ctx: Ctx, w: number, d: number, col: string, accent: string, shape: 'rect' | 'round' = 'rect') {
  const b = ctx.solid;
  const base = hex(col);
  const nz = (p: Vec3) => 1 + (hash3(p[0] * 3.1, 0, p[2] * 3.1) - 0.5) * 0.07;
  const paint = (p: Vec3): RGB => [base[0] * nz(p), base[1] * nz(p), base[2] * nz(p)];
  if (shape === 'round') {
    b.cyl([0, 0, 0], w / 2, 0.016, paint, { seg: 36 });
    b.cyl([0, 0.016, 0], w / 2 - 0.12, 0.003, shade(accent, 0.95), { seg: 36 });
    b.cyl([0, 0.019, 0], w / 2 - 0.22, 0.003, paint, { seg: 36 });
    return;
  }
  b.box([0, 0.008, 0], [w, 0.016, d], paint, { cell: 0.3 });
  const ins = 0.16;
  // edge stripe: four thin bands
  const t = 0.07, y = 0.0178;
  const st = (cx: number, cz: number, sw: number, sd: number) => b.box([cx, y, cz], [sw, 0.003, sd], accent, { cell: 0.5 });
  st(0, -(d / 2 - ins), w - ins * 2 + t, t);
  st(0, d / 2 - ins, w - ins * 2 + t, t);
  st(-(w / 2 - ins), 0, t, d - ins * 2);
  st(w / 2 - ins, 0, t, d - ins * 2);
  // fringe
  const fr = hex(C.cream);
  for (const s of [-1, 1]) for (let i = 0; i < Math.floor((d - 0.06) / 0.13); i++) {
    const zz = -d / 2 + 0.07 + i * 0.13, xa = s * (w / 2), xb = s * (w / 2 + 0.07);
    b.quad([Math.min(xa, xb), 0.008, zz + 0.018], [Math.max(xa, xb), 0.008, zz + 0.018], [Math.max(xa, xb), 0.008, zz - 0.018], [Math.min(xa, xb), 0.008, zz - 0.018], fr);
  }
}

// ---------------------------------------------------------------- floor lamp, trash can
export function floorLamp(ctx: Ctx, col: string = C.cream) {
  const b = ctx.solid;
  b.cyl([0, 0, 0], 0.17, 0.025, C.walnut, { seg: 16, bevel: 0.01 });
  b.cyl([0, 0.02, 0], 0.014, 1.45, C.brass, { seg: 8 });
  b.lathe([[0.14, 1.48], [0.16, 1.5], [0.2, 1.75], [0.18, 1.75], [0.12, 1.5]], col, { seg: 18, crease: 0.5 });
  ctx.glow.lathe([[0.0, 1.62], [0.17, 1.62]], hex('#FFD9A0'), { seg: 14 });
  ctx.glow.lathe([[0.0, 1.68], [0.12, 1.68]], hex('#FFE4B8'), { seg: 14 });
  ctx.light([0, 1.6, 0], hex('#FFC07A'), 4.6, 2.3);
}
export function bin(ctx: Ctx, col: string = C.sageDark) {
  ctx.solid.lathe([[0.1, 0], [0.13, 0.28], [0.14, 0.3], [0.125, 0.3]], col, { seg: 14, crease: 0.4 });
  ctx.solid.cyl([0, 0.02, 0], 0.11, 0.01, C.ink, { seg: 12 });
}

export { wood, rgbHex, SCREEN_MODE };
