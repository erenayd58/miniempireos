/** Workstation: desk, chair, screens, personal items. Local +z is the sitter's side. */
import { hex, mix, mulberry, curve, type Vec3 } from './builder.ts';
import { C } from './palette.ts';
import { SCREEN_MODE, type AgentInfo, type Ctx } from './ctx.ts';
import { desk, deskLamp, fillRect, keyboard, monitor, mouse, mug, notebook, paperStack, penCup, stroke, strokeRect } from './furniture.ts';
import { succulent } from './plants.ts';

const TOP = 0.74;

/** Under-desk computer case with a power light on the front. */
function tower(ctx: Ctx, x: number, z: number, col: string) {
  const b = ctx.solid;
  b.rbox([x, 0.015, z], 0.2, 0.42, 0.42, C.charcoal, { r: 0.022, seg: 2 });
  b.box([x, 0.22, z + 0.212], [0.14, 0.3, 0.006], C.charcoalLight);
  for (let i = 0; i < 5; i++) b.box([x, 0.12 + i * 0.028, z + 0.217], [0.1, 0.008, 0.004], C.ink);
  ctx.glow.box([x, 0.38, z + 0.217], [0.1, 0.01, 0.004], hex(col));
}

/** Tablet/drawing display lying flat. */
function drawingTablet(ctx: Ctx, x: number, z: number, owner: string) {
  const b = ctx.solid;
  ctx.push().move(x, TOP, z).yaw(-0.08);
  b.rbox([0, 0, 0], 0.5, 0.022, 0.34, C.charcoal, { r: 0.012, seg: 2 });
  const s = ctx.addScreen(SCREEN_MODE.design, 'tablet', owner);
  const w = 0.4, d = 0.26, y = 0.0235;
  ctx.screen.quad([-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2], [1, 1, 1], { aux: [s.id, SCREEN_MODE.design] });
  // pen
  b.push().move(0.29, 0.012, 0.02).yaw(0.4).pitch(Math.PI / 2);
  b.cyl([0, -0.08, 0], 0.007, 0.15, C.charcoalLight, { seg: 8 });
  b.cyl([0, 0.07, 0], 0.005, 0.02, C.terracotta, { seg: 6 });
  b.pop();
  ctx.pop();
}

/** Unrolled architectural drawing sheet and rolls. */
function blueprints(ctx: Ctx, x: number, z: number, seed: number) {
  const b = ctx.solid;
  const paper = '#3F6F9A', line = '#CFE0EA';
  b.push().move(x, TOP, z).yaw(0.12);
  b.box([0, 0.002, 0], [0.46, 0.004, 0.32], paper);
  b.push().move(0, 0.0046, 0).pitch(-Math.PI / 2);
  strokeRect(ctx, -0.19, -0.12, 0.19, 0.12, 0.005, line, 0);
  strokeRect(ctx, -0.14, -0.04, -0.04, 0.07, 0.004, line, 0);
  strokeRect(ctx, 0.02, 0.0, 0.14, 0.08, 0.004, line, 0);
  strokeRect(ctx, -0.06, -0.1, 0.08, -0.05, 0.004, line, 0);
  stroke(ctx, -0.04, 0.02, 0.02, 0.04, 0.004, line, 0);
  stroke(ctx, -0.09, -0.04, -0.03, -0.07, 0.004, line, 0);
  stroke(ctx, 0.08, -0.07, 0.08, 0.0, 0.004, line, 0);
  b.pop();
  // corner weights
  b.cyl([-0.2, 0.004, -0.13], 0.022, 0.022, C.brass, { seg: 10, bevel: 0.006 });
  b.cyl([0.2, 0.004, 0.13], 0.022, 0.022, C.brass, { seg: 10, bevel: 0.006 });
  b.pop();
  // rolls
  const rnd = mulberry(seed);
  for (let i = 0; i < 3; i++) {
    b.push().move(x + 0.02 + rnd() * 0.04, TOP + 0.026 + (i === 2 ? 0.042 : 0), z - 0.25 - (i === 2 ? 0.025 : i * 0.052)).roll(Math.PI / 2).pitch((rnd() - 0.5) * 0.08);
    b.cyl([0, -0.21, 0], 0.025, 0.42, i === 1 ? '#3F6F9A' : C.paper, { seg: 10, bevel: 0.004 });
    b.cyl([0, -0.03, 0], 0.027, 0.04, C.terracotta, { seg: 10 });
    b.pop();
  }
}

/** Small home server: two stacked boxes, blinking lights. */
function miniServer(ctx: Ctx, x: number, z: number) {
  const b = ctx.solid;
  for (let k = 0; k < 2; k++) {
    const y = TOP + k * 0.105;
    b.rbox([x, y, z], 0.26, 0.095, 0.22, k ? C.charcoalLight : C.charcoal, { r: 0.016, seg: 2 });
    for (let i = 0; i < 4; i++) {
      b.box([x - 0.07 + i * 0.038, y + 0.048, z + 0.112], [0.028, 0.055, 0.004], C.ink);
      ctx.glow.box([x - 0.07 + i * 0.038, y + 0.062, z + 0.115], [0.008, 0.008, 0.004], hex(i === 2 && k ? '#F0B35A' : '#7FD6A0'), {});
    }
  }
  b.tube(curve([[x + 0.1, TOP + 0.03, z - 0.11], [x + 0.18, TOP + 0.01, z - 0.2], [x + 0.14, TOP - 0.1, z - 0.36]], 5), 0.007, C.mustard, 4);
}

/** Small toy/figurine: rubber duck. */
export function duck(ctx: Ctx, x: number, y: number, z: number, yawA: number) {
  const b = ctx.solid;
  b.push().move(x, y, z).yaw(yawA);
  b.ellipsoid([0, 0.035, 0], [0.045, 0.036, 0.058], C.mustard, { seg: 10, rings: 6 });
  b.ellipsoid([0, 0.09, 0.025], [0.032, 0.032, 0.032], C.mustard, { seg: 10, rings: 6 });
  b.ellipsoid([0, 0.084, 0.06], [0.016, 0.008, 0.018], C.terracotta, { seg: 8, rings: 4 });
  for (const s of [-1, 1]) b.ellipsoid([s * 0.018, 0.1, 0.05], [0.005, 0.006, 0.004], C.ink, { seg: 6, rings: 4 });
  b.pop();
}

export function headphones(ctx: Ctx, x: number, y: number, z: number, yawA: number, col: string) {
  const b = ctx.solid;
  b.push().move(x, y, z).yaw(yawA);
  const arc: Vec3[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arc.push([Math.cos(a) * 0.085, 0.03, -Math.sin(a) * 0.1]); }
  b.tube(arc, 0.01, C.charcoal, 6);
  for (const s of [-1, 1]) {
    b.ellipsoid([s * 0.085, 0.028, 0.008], [0.028, 0.028, 0.042], col, { seg: 10, rings: 6 });
    b.ellipsoid([s * 0.064, 0.028, 0.008], [0.014, 0.024, 0.036], C.ink, { seg: 8, rings: 5 });
  }
  b.pop();
}

/** Desk item: by the roster's `look.deskProp` field; local origin is the desk point the item sits on. */
function deskProp(ctx: Ctx, kind: string, agent: AgentInfo, m: number, seed: number) {
  const b = ctx.solid;
  const x = m * 0.55, z = -0.08;
  const at = (dx: number, dz: number, yawA: number, fn: () => void) => { b.push().move(x + dx * m, TOP, z + dz).yaw(yawA); fn(); b.pop(); };
  switch (kind) {
    case 'blueprints':
      blueprints(ctx, m * 0.5, -0.02, seed);
      break;
    case 'dual-monitor':
      headphones(ctx, 0.66, TOP, -0.05, -0.5, C.terracotta);
      duck(ctx, -0.55, TOP, 0.2, 0.9);
      break;
    case 'server':
      miniServer(ctx, m * 0.54, -0.2);
      duck(ctx, m * 0.3, TOP, -0.18, -0.4);
      break;
    case 'drawing-tablet':
      drawingTablet(ctx, m * 0.5, 0.06, agent.id);
      at(0.14, -0.14, 0.4, () => b.rbox([0, 0, 0], 0.075, 0.075, 0.075, C.tealLight, { r: 0.008, seg: 1 }));
      for (let i = 0; i < 5; i++) {
        b.push().move(-m * 0.5, TOP + i * 0.002, -0.08).yaw(-0.5 + i * 0.24);
        b.box([0.07, 0.001, 0], [0.14, 0.002, 0.035], [C.terracotta, C.mustard, C.plantLight, C.tealLight, C.plum][i]!);
        b.pop();
      }
      break;
    case 'wallboard': // small task board
      at(0.02, -0.14, -0.3 * m, () => {
        b.rbox([0, 0, 0], 0.34, 0.24, 0.03, C.walnut, { r: 0.008 });
        fillRect(ctx, -0.15, 0.02, 0.15, 0.22, C.paper, 0.016);
        for (let i = 0; i < 6; i++) fillRect(ctx, -0.13 + (i % 3) * 0.095, 0.05 + Math.floor(i / 3) * 0.08, -0.06 + (i % 3) * 0.095, 0.11 + Math.floor(i / 3) * 0.08, ['#F2D06B', '#9FD0C9', '#E8A0A0'][(i + 1) % 3]!, 0.018);
      });
      break;
    case 'sticky-notes':
      for (let i = 0; i < 6; i++) at(-0.04 + (i % 3) * 0.1, -0.02 + Math.floor(i / 3) * 0.11, (i - 3) * 0.08, () => b.box([0, 0.006 + (i % 2) * 0.006, 0], [0.08, 0.012, 0.08], ['#F2D06B', '#E8A0A0', '#9FD0C9', '#F0B987', '#B9C8F0'][i % 5]!));
      break;
    case 'chess':
      at(0, -0.02, 0.2, () => {
        b.box([0, 0.012, 0], [0.26, 0.024, 0.26], C.walnut);
        for (let i = 0; i < 16; i++) b.box([-0.09 + (i % 4) * 0.06, 0.0255, -0.09 + Math.floor(i / 4) * 0.06], [0.056, 0.003, 0.056], (i + Math.floor(i / 4)) % 2 ? C.walnutLight : C.birch);
        for (let i = 0; i < 6; i++) b.cyl([-0.09 + ((i * 3) % 4) * 0.06, 0.027, -0.09 + ((i * 2) % 4) * 0.06], 0.017, 0.05 + (i % 3) * 0.015, i % 2 ? C.cream : C.ink, { rtop: 0.008 });
      });
      break;
    case 'microscope':
      at(0, -0.06, -0.6 * m, () => {
        b.rbox([0, 0, 0], 0.14, 0.025, 0.18, C.cream, { r: 0.01 });
        b.tube([[0, 0.02, -0.06], [0, 0.14, -0.08], [0, 0.22, -0.02]], 0.02, C.cream);
        b.box([0, 0.09, 0.02], [0.1, 0.014, 0.1], C.charcoal);
        b.push().move(0, 0.23, 0.01).pitch(0.45); b.cyl([0, -0.1, 0], 0.025, 0.14, C.charcoalLight); b.cyl([0, 0.03, 0], 0.016, 0.06, C.charcoal); b.pop();
      });
      break;
    case 'recorder':
      at(0, 0.04, -0.3, () => {
        b.rbox([0, 0, 0], 0.11, 0.035, 0.18, C.charcoalLight, { r: 0.012 });
        for (const s of [-1, 1]) b.cyl([s * 0.025, 0.035, -0.04], 0.02, 0.008, C.steelLight);
        ctx.glow.box([0, 0.037, 0.05], [0.014, 0.004, 0.014], hex('#E35D6A'));
      });
      at(0.02, -0.18, 0, () => { b.cyl([0, 0, 0], 0.05, 0.016, C.charcoal); b.cyl([0, 0, 0], 0.008, 0.14, C.steel); b.ellipsoid([0, 0.17, 0], [0.035, 0.05, 0.035], C.charcoal); });
      break;
    case 'phone':
      at(0, 0.02, -0.4 * m, () => {
        b.rbox([0, 0, 0], 0.17, 0.05, 0.2, C.terracotta, { r: 0.018 });
        b.rbox([-0.045, 0.05, 0], 0.05, 0.035, 0.22, C.charcoal, { r: 0.017 });
        for (let i = 0; i < 9; i++) b.box([0.02 + (i % 3) * 0.022, 0.052, -0.03 + Math.floor(i / 3) * 0.03], [0.015, 0.006, 0.018], C.cream);
        b.tube(curve([[-0.045, 0.06, 0.11], [-0.1, 0.02, 0.14], [-0.03, 0.01, 0.16]], 4), 0.006, C.ink);
      });
      break;
    case 'megaphone':
      at(0, -0.04, -1.0 * m, () => {
        b.push().move(0, 0.085, 0).pitch(Math.PI / 2 - 0.15);
        b.lathe([[0.03, -0.11], [0.04, -0.02], [0.085, 0.09], [0.07, 0.09]], C.terracotta, { crease: 0.4 });
        b.cyl([0, -0.15, 0], 0.035, 0.045, C.cream, { bevel: 0.012 });
        b.pop();
        b.box([0, 0.03, -0.02], [0.03, 0.07, 0.035], C.ink);
      });
      break;
    case 'calculator':
      at(0, 0.06, 0.2, () => {
        b.rbox([0, 0, 0], 0.15, 0.028, 0.21, C.sageDark, { r: 0.012 });
        b.box([0, 0.03, -0.065], [0.11, 0.004, 0.045], '#B9D6C0');
        for (let i = 0; i < 12; i++) b.box([-0.038 + (i % 3) * 0.038, 0.031, -0.01 + Math.floor(i / 3) * 0.031], [0.026, 0.008, 0.02], i === 11 ? C.terracotta : C.cream);
      });
      at(0.04, -0.17, -0.2, () => { for (let i = 0; i < 4; i++) b.box([0, 0.02 + i * 0.038, 0], [0.2, 0.036, 0.15], i % 2 ? C.paper : C.plantDark); });
      break;
    case 'stocks':
      at(0, -0.14, -0.35 * m, () => {
        b.rbox([0, 0, 0], 0.32, 0.22, 0.025, C.charcoal, { r: 0.008 });
        const pts = [0.06, 0.09, 0.075, 0.13, 0.115, 0.17];
        for (let i = 0; i + 1 < pts.length; i++) stroke(ctx, -0.12 + i * 0.048, pts[i]!, -0.12 + (i + 1) * 0.048, pts[i + 1]!, 0.014, '#7FD6A0', 0.014);
      });
      at(0.05, 0.1, 0.4, () => { for (let k = 0; k < 5; k++) b.cyl([0, k * 0.018, 0], 0.04, 0.014, k % 2 ? C.brass : C.mustard, { seg: 10 }); });
      break;
    case 'robot':
      at(0, -0.06, -0.6 * m, () => {
        b.rbox([0, 0.04, 0], 0.13, 0.13, 0.1, C.cream, { r: 0.03, seg: 2 });
        b.rbox([0, 0.18, 0], 0.17, 0.13, 0.13, '#9B7BEA', { r: 0.045, seg: 2 });
        for (const s of [-1, 1]) { ctx.glow.box([s * 0.04, 0.25, 0.067], [0.03, 0.03, 0.004], hex('#8FE0D0')); b.box([s * 0.04, 0.02, 0.01], [0.045, 0.045, 0.07], C.charcoal); b.box([s * 0.085, 0.09, 0], [0.028, 0.09, 0.035], C.charcoalLight); }
        b.cyl([0, 0.31, 0], 0.006, 0.05, C.steel);
        b.ellipsoid([0, 0.37, 0], [0.018, 0.018, 0.018], C.mustard);
      });
      break;
    case 'data-globe':
      at(0, -0.08, 0, () => {
        b.cyl([0, 0, 0], 0.07, 0.025, C.walnut, { bevel: 0.008 });
        b.cyl([0, 0.02, 0], 0.01, 0.07, C.brass);
        b.ellipsoid([0, 0.18, 0], [0.1, 0.1, 0.1], (_p, n) => (Math.sin(n[0] * 5 + n[2] * 3) * Math.cos(n[1] * 4) > 0.2 ? '#B7A0F0' : '#4C6C99'), { seg: 14, rings: 9 });
        for (let i = 0; i < 6; i++) ctx.glow.box([Math.cos(i * 1.1) * 0.105, 0.18 + Math.sin(i * 2.3) * 0.05, Math.sin(i * 1.1) * 0.105], [0.012, 0.012, 0.012], hex('#8FE0D0'));
      });
      break;
    case 'easel':
      at(0, -0.14, -0.3 * m, () => {
        for (const s of [-1, 1]) { b.push().move(s * 0.07, 0, 0.02).roll(s * 0.18); b.box([0, 0.14, 0], [0.012, 0.28, 0.012], C.oak[1]); b.pop(); }
        b.box([0, 0.19, 0.03], [0.22, 0.2, 0.012], C.paper);
        fillRect(ctx, -0.09, 0.11, 0.09, 0.19, C.teal, 0.038);
        fillRect(ctx, -0.02, 0.2, 0.08, 0.27, '#E07BA8', 0.038);
      });
      at(-0.02, 0.1, 0, () => { for (let i = 0; i < 6; i++) b.cyl([-0.09 + i * 0.035, 0, 0], 0.014, 0.025, [C.terracotta, C.mustard, C.teal, '#E07BA8', C.plantDark, C.denim][i]!, { seg: 8 }); });
      break;
    case 'bug-jar':
      at(0, -0.06, 0, () => {
        b.cyl([0, 0, 0], 0.075, 0.02, C.walnut);
        b.lathe([[0.072, 0.02], [0.072, 0.15], [0.05, 0.18]], (p) => (p[1] < 0.05 ? '#A9BDAD' : '#DCE9EE'), { crease: 0.3 });
        b.cyl([0, 0.18, 0], 0.055, 0.03, C.terracotta, { bevel: 0.008 });
        b.ellipsoid([0.0, 0.085, 0.072], [0.028, 0.022, 0.018], '#E35D6A');
        b.ellipsoid([0.028, 0.09, 0.072], [0.012, 0.012, 0.012], C.ink);
      });
      break;
    case 'rack':
      miniServer(ctx, m * 0.54, -0.2);
      at(0.04, 0.12, 0.3, () => { b.tube(curve([[-0.07, 0.008, 0], [0.02, 0.008, -0.06], [0.07, 0.008, 0.02], [-0.01, 0.008, 0.05], [-0.05, 0.008, 0]], 4), 0.008, C.tealLight); });
      break;
    case 'vault':
      at(0, -0.08, -0.4 * m, () => {
        b.rbox([0, 0, 0], 0.2, 0.18, 0.18, '#59606E', { r: 0.022 });
        b.push().move(0, 0.09, 0.092).pitch(Math.PI / 2); b.cyl([0, 0, 0], 0.045, 0.016, C.brass, { bevel: 0.006 }); b.pop();
        ctx.glow.box([0.065, 0.15, 0.092], [0.02, 0.014, 0.004], hex('#7FD6A0'));
      });
      break;
    case 'hourglass':
      at(0, -0.06, 0, () => {
        for (const y of [0, 0.24]) b.cyl([0, y, 0], 0.085, 0.025, C.walnut, { bevel: 0.008 });
        for (const s of [-1, 1]) b.cyl([s * 0.065, 0.02, 0], 0.008, 0.22, C.brass);
        b.lathe([[0.05, 0.025], [0.055, 0.07], [0.008, 0.13], [0.055, 0.19], [0.05, 0.24]], (p) => (p[1] < 0.06 ? C.mustard : '#DCE9EE'), { crease: 0.3 });
      });
      break;
    default:
      paperStack(ctx, m * 0.55, 0.0, 0.2);
  }
}

export interface WorkstationOpts { monitors?: number; mirror?: boolean; variant?: number }

export function workstation(ctx: Ctx, agent: AgentInfo, seed: number, o: WorkstationOpts = {}) {
  const b = ctx.solid;
  const rnd = mulberry(seed);
  const v = o.variant ?? 0;
  const mirror = o.mirror ?? false;
  const m = mirror ? -1 : 1;
  desk(ctx, { mirror });

  // desk mat in the department color
  b.rbox([0, TOP - 0.001, 0.13], 0.78, 0.005, 0.34, mix(agent.deptColor, C.charcoal, 0.45), { r: 0.002, seg: 1 });

  if ((o.monitors ?? 1) === 2) {
    monitor(ctx, -0.27, -0.17, 0.5, 0.3, SCREEN_MODE.code, 'monitor', agent.id, 0.2);
    monitor(ctx, 0.27, -0.17, 0.5, 0.3, SCREEN_MODE.design, 'monitor', agent.id, -0.2);
  } else {
    monitor(ctx, -m * 0.08, -0.2, 0.62, 0.35, SCREEN_MODE.code, 'monitor', agent.id, m * 0.04);
  }
  ctx.light([0, 1.02, 0.16], hex('#9FC4E8'), 1.5, 0.4);
  keyboard(ctx, -0.04, 0.23, (rnd() - 0.5) * 0.08, v % 2 ? C.cream : C.steelLight);
  mouse(ctx, 0.3, 0.24, v % 2 ? C.charcoal : C.cream);
  deskLamp(ctx, -m * 0.68, -0.24, m * 0.7, [C.terracotta, C.mustard, C.teal, C.sageDark][v % 4]!);
  mug(ctx, m * 0.62, TOP, 0.2, [C.teal, C.terracotta, C.cream, C.plum][v % 4]!, 0.6 + rnd());
  deskProp(ctx, agent.deskProp, agent, m, seed);
  if (v === 1) notebook(ctx, -m * 0.55, 0.18, 0.3, C.mustard);
  else if (v === 3) paperStack(ctx, -m * 0.5, 0.12, 0.15, 6);
  else if (v === 0) penCup(ctx, -m * 0.45, -0.28, C.cream);
  if (v === 2) { b.push().move(-m * 0.66, TOP, 0.14); succulent(ctx, seed, 0.85, 'teal'); b.pop(); }
  tower(ctx, -m * 0.56, -0.14, v % 2 ? '#7FD6A0' : '#F0B35A');
}

/** Personal desk note: sticky papers on the monitor edge (used on the partition). */
export function stickyNotes(ctx: Ctx, w: number, h: number, seed: number, z = 0) {
  const rnd = mulberry(seed);
  const cols = ['#F2D06B', '#E8A0A0', '#9FD0C9', '#F0B987', '#B9C8F0'];
  for (let i = 0; i < 9; i++) {
    const x = (rnd() - 0.5) * w, y = (rnd() - 0.5) * h;
    fillRect(ctx, x, y, x + 0.09, y + 0.09, cols[Math.floor(rnd() * cols.length)]!, z + i * 0.0004);
  }
}
