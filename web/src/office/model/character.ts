/**
 * Agent character: generated from the roster's `look` data (same identity as the web/src/ui/AgentAvatar.tsx portraits),
 * a small body (head scaled up 1.15 in the scene, about 2.7 heads tall). Each part is bound to one bone; joints overlap via round ends. Pure geometry.
 */
import type { AgentProfile } from '../../../../core/types.ts';
import { curve, MeshBuilder, mix, shade, type RGB, type Vec3 } from './builder.ts';

type Look = AgentProfile['look'];

export const BONES = ['hips', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR'] as const;
export type BoneName = (typeof BONES)[number];
export const PARENT: Record<BoneName, BoneName | null> = {
  hips: null, chest: 'hips', head: 'chest', armL: 'chest', foreL: 'armL', armR: 'chest', foreR: 'armR',
  thighL: 'hips', shinL: 'thighL', thighR: 'hips', shinR: 'thighR',
};
/** Joint positions in the bind pose (world, standing; face looks toward +z). L = +x (the character's left). */
export const JOINTS: Record<BoneName, Vec3> = {
  hips: [0, 0.54, 0], chest: [0, 0.62, 0], head: [0, 0.9, 0],
  armL: [0.168, 0.85, 0], foreL: [0.19, 0.685, 0], armR: [-0.168, 0.85, 0], foreR: [-0.19, 0.685, 0],
  thighL: [0.082, 0.52, 0], shinL: [0.085, 0.29, 0], thighR: [-0.082, 0.52, 0], shinR: [-0.085, 0.29, 0],
};
export const HEAD_TOP = 1.4;

export interface CharacterGeometry { pos: Float32Array; nrm: Float32Array; col: Float32Array; idx: Uint32Array; bone: Uint16Array }

const HEAD: Vec3 = [0, 1.13, 0.005];
const RX = 0.228, RY = 0.22, RZ = 0.212;
const INK = '#241f20';
const SHIRT = '#ece8e0';

export function buildCharacter(look: Look): CharacterGeometry {
  const b = new MeshBuilder();
  b.jitter = 0;
  const ranges: [number, number, number][] = [];
  const part = (bone: BoneName, fn: () => void) => {
    const from = b.vertexCount;
    fn();
    ranges.push([from, b.vertexCount, BONES.indexOf(bone)]);
  };
  const has = (a: Look['accessories'][number]) => look.accessories.includes(a);
  const skin = look.skin, hair = look.hair, top = look.top, accent = look.accent;
  const style = look.topStyle;
  const torso = style === 'overalls' ? accent : top;
  const sleeve = style === 'vest' ? SHIRT : style === 'overalls' ? accent : top;
  const short = style === 'tshirt';
  const hijab = look.hairStyle === 'hijab';

  /** Limb with round ends between two points. */
  const limb = (a: Vec3, c: Vec3, r0: number, r1: number, col: string | RGB) => {
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    b.push().move(a[0], a[1], a[2]);
    // the y axis (down) is rotated onto the a->c direction
    b.roll(Math.atan2(dx, -dy)).pitch(-Math.asin(dz / len));
    b.lathe([[0.001, -len - r1 * 0.8], [r1 * 0.75, -len - r1 * 0.5], [r1, -len], [r0, 0], [r0 * 0.75, r0 * 0.5], [0.001, r0 * 0.8]], col, { seg: 8, crease: 0.1 });
    b.pop();
  };

  // ---------------------------------------------------------------- legs
  for (const [s, thigh, shin] of [[1, 'thighL', 'shinL'], [-1, 'thighR', 'shinR']] as const) {
    part(thigh, () => limb(JOINTS[thigh], JOINTS[shin], 0.078, 0.064, style === 'overalls' ? top : look.bottom));
    part(shin, () => {
      limb(JOINTS[shin], [s * 0.086, 0.09, 0], 0.064, 0.052, style === 'overalls' ? top : look.bottom);
      b.rbox([s * 0.088, 0.0, 0.035], 0.12, 0.085, 0.2, look.shoes, { r: 0.04, seg: 1 });
      b.box([s * 0.088, 0.012, 0.035], [0.126, 0.022, 0.206], shade(look.shoes, 0.6));
    });
  }

  // ---------------------------------------------------------------- hip and torso
  part('hips', () => {
    b.push().move(0, 0.47, 0).scl(1, 1, 0.76);
    b.lathe([[0.001, 0], [0.11, 0.01], [0.145, 0.06], [0.14, 0.13], [0.001, 0.15]], style === 'overalls' ? top : look.bottom, { seg: 14, crease: 0.2 });
    b.pop();
  });
  part('chest', () => {
    b.push().move(0, 0.57, 0).scl(1, 1, 0.74);
    b.lathe([[0.138, 0], [0.148, 0.08], [0.165, 0.22], [0.155, 0.29], [0.095, 0.335], [0.001, 0.34]], torso, { seg: 16, crease: 0.2 });
    b.pop();
    if (!hijab) b.cyl([0, 0.885, 0], 0.055, 0.075, shade(skin, 0.92), { seg: 10 });
    const front = 0.113;
    if (style === 'blazer' || style === 'vest' || style === 'labcoat') {
      b.quad([-0.05, 0.89, front], [0, 0.72, front + 0.014], [0.001, 0.72, front + 0.014], [0.05, 0.89, front], SHIRT);
      for (const s of [-1, 1]) {
        const lapel = style === 'labcoat' ? mix(top, '#FFFFFF', 0.25) : shade(top, 0.78);
        b.quad([s * 0.05, 0.894, front + 0.004], [s * 0.1, 0.86, front], [s * 0.012, 0.71, front + 0.018], [s * 0.004, 0.73, front + 0.018], lapel);
      }
      if (style === 'blazer') b.box([0, 0.67, front + 0.012], [0.016, 0.016, 0.006], '#C9A25A');
    }
    if (style === 'labcoat') {
      // skirts down to the knees and a pocket
      for (const s of [-1, 1]) b.rbox([s * 0.092, 0.34, 0.006], 0.11, 0.25, 0.23, top, { r: 0.03, seg: 1 });
      b.box([0.085, 0.72, front + 0.006], [0.055, 0.045, 0.006], shade(top, 0.82));
    }
    if (style === 'shirt') {
      for (const s of [-1, 1]) b.quad([s * 0.008, 0.892, front], [s * 0.075, 0.9, front - 0.022], [s * 0.052, 0.835, front + 0.012], [s * 0.012, 0.85, front + 0.014], mix(top, '#FFFFFF', 0.35));
      for (let i = 0; i < 3; i++) b.box([0, 0.79 - i * 0.07, front + 0.014], [0.012, 0.012, 0.005], shade(top, 0.6));
    }
    if (style === 'hoodie') {
      b.ellipsoid([0, 0.875, -0.095], [0.13, 0.07, 0.085], shade(top, 0.82));
      b.rbox([0, 0.62, front - 0.005], 0.16, 0.07, 0.02, shade(top, 0.86), { r: 0.009 });
      for (const s of [-1, 1]) b.box([s * 0.028, 0.8, front + 0.012], [0.009, 0.1, 0.006], mix(top, '#FFFFFF', 0.65));
    }
    if (style === 'sweater') {
      const ring: Vec3[] = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([Math.cos(a) * 0.082, 0.895 - Math.max(0, Math.sin(a)) * 0.014, Math.sin(a) * 0.068]); }
      b.tube(ring, 0.018, mix(top, '#FFFFFF', 0.16), 5);
      b.box([0, 0.585, 0], [0.27, 0.035, 0.2], shade(top, 0.82));
    }
    if (style === 'overalls') {
      b.rbox([0, 0.585, front - 0.006], 0.17, 0.2, 0.022, top, { r: 0.01 });
      for (const s of [-1, 1]) b.tube([[s * 0.072, 0.77, front + 0.004], [s * 0.095, 0.875, front - 0.035], [s * 0.09, 0.88, -0.07], [s * 0.05, 0.66, -0.118]], 0.014, top, 4);
      for (const s of [-1, 1]) b.ellipsoid([s * 0.064, 0.762, front + 0.02], [0.012, 0.012, 0.008], '#C9A25A');
      b.box([0, 0.675, front + 0.007], [0.075, 0.05, 0.006], shade(top, 0.85));
    }
    if (style === 'vest') b.box([0, 0.63, front + 0.012], [0.012, 0.13, 0.006], shade(top, 0.6));
    if (has('tie')) {
      b.quad([-0.018, 0.875, front + 0.012], [-0.03, 0.74, front + 0.028], [0.03, 0.74, front + 0.028], [0.018, 0.875, front + 0.012], accent);
      b.quad([-0.03, 0.74, front + 0.028], [0, 0.695, front + 0.03], [0.001, 0.695, front + 0.03], [0.03, 0.74, front + 0.028], accent);
    }
    if (has('badge')) {
      for (const s of [-1, 1]) b.tube([[s * 0.065, 0.89, front - 0.03], [0.05, 0.755, front + 0.022]], 0.007, accent, 3);
      b.box([0.05, 0.72, front + 0.024], [0.055, 0.07, 0.008], '#f4f1ea');
      b.box([0.05, 0.745, front + 0.029], [0.055, 0.018, 0.004], accent);
    }
    if (has('scarf')) {
      const ring: Vec3[] = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([Math.cos(a) * 0.092, 0.9 - Math.max(0, Math.sin(a)) * 0.025, Math.sin(a) * 0.082]); }
      b.tube(ring, 0.034, accent, 6);
      b.rbox([0.045, 0.71, front + 0.004], 0.065, 0.17, 0.028, shade(accent, 0.82), { r: 0.012 });
    }
  });

  // ---------------------------------------------------------------- arms
  for (const [s, arm, fore] of [[1, 'armL', 'foreL'], [-1, 'armR', 'foreR']] as const) {
    part(arm, () => limb(JOINTS[arm], JOINTS[fore], 0.056, 0.045, sleeve));
    part(fore, () => {
      const wrist: Vec3 = [s * 0.197, 0.545, 0.004];
      limb(JOINTS[fore], wrist, 0.045, 0.037, short ? skin : sleeve);
      b.ellipsoid([s * 0.2, 0.505, 0.008], [0.046, 0.05, 0.042], skin, { seg: 10, rings: 6 });
      b.ellipsoid([s * 0.172, 0.522, 0.03], [0.017, 0.022, 0.017], skin);
      if (has('watch') && s === 1) { b.cyl([wrist[0], wrist[1] + 0.008, wrist[2]], 0.043, 0.024, INK, { seg: 10 }); b.box([wrist[0] + 0.043, wrist[1] + 0.02, wrist[2]], [0.008, 0.02, 0.026], '#C9A25A'); }
    });
  }

  // ---------------------------------------------------------------- head and face
  part('head', () => {
    const [hx, hy, hz] = HEAD;
    const face = hijab ? mix(skin, skin, 0) : skin;
    if (!hijab) {
      b.ellipsoid([hx, hy, hz], [RX, RY, RZ], face, { seg: 14, rings: 10 });
      for (const s of [-1, 1]) b.ellipsoid([s * (RX - 0.004), hy - 0.015, hz], [0.028, 0.042, 0.026], shade(skin, 0.9));
    } else {
      // cover: face opening at the front
      b.ellipsoid([hx, hy, hz + 0.028], [RX * 0.86, RY * 0.9, RZ * 0.88], face, { seg: 14, rings: 10 });
    }
    /** z of the point (u,v) on the face surface. */
    const fz = (x: number, y: number) => hz + (hijab ? 0.028 + RZ * 0.88 * Math.sqrt(Math.max(0, 1 - (x / (RX * 0.86)) ** 2 - (y / (RY * 0.9)) ** 2)) : RZ * Math.sqrt(Math.max(0, 1 - (x / RX) ** 2 - (y / RY) ** 2)));
    for (const s of [-1, 1]) {
      const ex = s * 0.078, ey = 0.002;
      b.ellipsoid([ex, hy + ey, fz(ex, ey) - 0.004], [0.022, 0.031, 0.012], INK, { seg: 10, rings: 6 });
      b.ellipsoid([ex + 0.007, hy + ey + 0.012, fz(ex, ey) + 0.006], [0.007, 0.007, 0.004], '#FFF6EC');
      const by = 0.058;
      b.push().move(ex, hy + by, fz(ex, by) + 0.001).roll(-s * 0.12);
      b.box([0, 0, 0], [0.062, 0.014, 0.012], shade(hair, 0.72));
      b.pop();
    }
    b.ellipsoid([0, hy - 0.038, fz(0, -0.038)], [0.022, 0.018, 0.02], shade(skin, 0.91));
    if (!has('beard')) b.tube(curve([[-0.032, hy - 0.084, fz(0.032, -0.084) + 0.002], [0, hy - 0.098, fz(0, -0.098) + 0.003], [0.032, hy - 0.084, fz(0.032, -0.084) + 0.002]], 4), 0.0065, shade(skin, 0.6), 3);
    else {
      // beard: shell wrapping the lower half of the chin, plus mustache
      b.push().move(0, hy - 0.038, hz + 0.012);
      const prof: [number, number][] = [];
      for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i / 5) * (Math.PI * 0.42); prof.push([Math.max(0.001, Math.cos(a)), Math.sin(a)]); }
      b.scl(RX * 0.99, RY * 0.93, RZ * 1.01);
      b.lathe(prof, hair, { seg: 16, crease: 0.1 });
      b.pop();
      b.ellipsoid([0, hy - 0.072, fz(0, -0.072) + 0.004], [0.058, 0.02, 0.018], hair);
      b.box([0, hy - 0.092, fz(0, -0.092) + 0.008], [0.04, 0.01, 0.008], shade(skin, 0.72));
    }

    // ---- hair
    const cap = !has('beanie') && !has('cap');
    /** Dome wrapping the head: from latitude `from` to the top; leaning back raises the front hairline. */
    const dome = (grow: number, from: number, tilt: number, col: string | RGB = hair, dz = 0) => {
      b.push().move(hx, hy, hz - 0.006 + dz).pitch(-tilt);
      b.scl(RX * grow, RY * grow, RZ * grow);
      const prof: [number, number][] = [];
      for (let i = 0; i <= 6; i++) { const a = from + (i / 6) * (Math.PI / 2 - from); prof.push([Math.max(0.001, Math.cos(a)), Math.sin(a)]); }
      b.lathe(prof, col, { seg: 18, crease: 0.1 });
      b.pop();
    };
    const ball = (x: number, y: number, z: number, r: number, col: string | RGB = hair) => b.ellipsoid([x, hy + y, hz + z], [r, r, r], col, { seg: 8, rings: 5 });
    const backHair = (y: number, h: number, w: number, depth: number) => b.ellipsoid([0, hy + y, hz - 0.085], [w, h, depth], hair, { seg: 14, rings: 9 });
    switch (look.hairStyle) {
      case 'short':
        dome(1.075, 0.06, 0.5);
        b.ellipsoid([0.02, hy + 0.165, hz + 0.1], [0.17, 0.055, 0.1], hair);
        backHair(0.01, 0.15, 0.2, 0.14);
        break;
      case 'sidepart':
        dome(1.07, 0.06, 0.5);
        b.push().move(-0.035, hy + 0.17, hz + 0.095).roll(-0.22);
        b.ellipsoid([0, 0, 0], [0.19, 0.062, 0.115], hair);
        b.pop();
        b.ellipsoid([0.13, hy + 0.13, hz + 0.09], [0.075, 0.07, 0.085], hair);
        backHair(0.01, 0.15, 0.2, 0.14);
        break;
      case 'buzz':
        dome(1.028, 0.12, 0.52);
        break;
      case 'bob':
        dome(1.1, -0.02, 0.46);
        backHair(-0.04, 0.19, 0.245, 0.15);
        for (const s of [-1, 1]) b.ellipsoid([s * 0.205, hy - 0.055, hz - 0.012], [0.062, 0.16, 0.115], hair);
        if (cap) b.ellipsoid([-0.05, hy + 0.17, hz + 0.11], [0.15, 0.052, 0.085], hair);
        break;
      case 'long':
        dome(1.1, -0.02, 0.48);
        backHair(-0.05, 0.2, 0.235, 0.14);
        b.rbox([0, hy - 0.42, hz - 0.165], 0.34, 0.36, 0.11, hair, { r: 0.052, seg: 2 });
        for (const s of [-1, 1]) b.ellipsoid([s * 0.205, hy - 0.11, hz - 0.01], [0.055, 0.21, 0.09], hair);
        break;
      case 'bun':
        dome(1.07, 0.06, 0.5);
        backHair(0.0, 0.15, 0.2, 0.14);
        ball(0, 0.27, -0.05, 0.098);
        b.cyl([0, hy + 0.19, hz - 0.045], 0.062, 0.022, accent, { seg: 12 });
        break;
      case 'curly': {
        dome(1.05, 0.02, 0.48);
        backHair(-0.01, 0.17, 0.21, 0.14);
        for (let i = 0; i < 30; i++) {
          const u = 1 - ((i + 0.5) / 30) * 1.02, rr = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.399963;
          const x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = u;
          if (z > 0.45 && y < 0.55) continue;
          ball(x * RX * 1.04, y * RY * 1.03 + 0.015, z * RZ * 1.04, 0.062, i % 4 ? hair : mix(hair, skin, 0.14));
        }
        break;
      }
      case 'ponytail':
        dome(1.07, 0.04, 0.5);
        backHair(0.0, 0.16, 0.2, 0.14);
        b.cyl([0, hy + 0.075, hz - 0.225], 0.05, 0.05, accent, { seg: 10 });
        b.tube(curve([[0, hy + 0.1, hz - 0.21], [0, hy + 0.09, hz - 0.3], [0, hy - 0.05, hz - 0.33], [0, hy - 0.2, hz - 0.29]], 4), 0.058, hair, 5);
        ball(0, -0.22, -0.285, 0.052);
        break;
      case 'afro':
        b.ellipsoid([0, hy + 0.085, hz - 0.075], [0.3, 0.27, 0.235], hair, { seg: 16, rings: 11 });
        dome(1.055, 0.2, 0.55);
        for (let i = 0; i < 26; i++) {
          const u = 1 - ((i + 0.5) / 26) * 1.35, rr = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.399963;
          ball(Math.cos(a) * rr * 0.28, 0.085 + u * 0.255, -0.075 + Math.min(0.4, Math.sin(a) * rr) * 0.22, 0.05);
        }
        break;
      case 'hijab': {
        const cloth = hair;
        b.push().move(hx, hy + 0.004, hz - 0.012).pitch(-0.62);
        b.scl(RX * 1.13, RY * 1.14, RZ * 1.15);
        const prof: [number, number][] = [];
        for (let i = 0; i <= 8; i++) { const a = -0.02 + (i / 8) * (Math.PI / 2 + 0.02); prof.push([Math.max(0.001, Math.cos(a)), Math.sin(a)]); }
        b.lathe(prof, cloth, { seg: 20, crease: 0.1 });
        b.pop();
        backHair(-0.04, 0.2, 0.25, 0.17);
        for (const s of [-1, 1]) b.ellipsoid([s * 0.19, hy - 0.07, hz + 0.0], [0.072, 0.17, 0.12], cloth);
        b.ellipsoid([0, hy - 0.19, hz + 0.035], [0.17, 0.07, 0.13], cloth);
        b.lathe([[0.2, 0.79], [0.165, 0.87], [0.1, 0.945], [0.001, 0.95]], shade(cloth, 0.92), { seg: 16, crease: 0.2 });
        break;
      }
    }

    // ---- accessories
    if (has('glasses')) {
      const frame = '#22252d';
      const gz = fz(0.078, 0) + 0.02;
      for (const s of [-1, 1]) {
        const ring: Vec3[] = [];
        for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([s * 0.078 + Math.cos(a) * 0.052, hy + 0.002 + Math.sin(a) * 0.048, gz - Math.cos(a) * s * 0.012]); }
        b.tube(ring, 0.0078, frame, 3);
        b.tube([[s * 0.13, hy + 0.012, gz - 0.014], [s * (RX + 0.006), hy + 0.008, hz + 0.02]], 0.0065, frame, 3);
      }
      b.tube([[-0.027, hy + 0.012, gz + 0.008], [0.027, hy + 0.012, gz + 0.008]], 0.0065, frame, 3);
    }
    if (has('earrings') && !hijab) for (const s of [-1, 1]) b.ellipsoid([s * (RX + 0.012), hy - 0.07, hz + 0.02], [0.019, 0.024, 0.019], '#f0d080');
    if (has('beanie')) {
      dome(1.13, 0.1, 0.4, accent);
      b.push().move(hx, hy + 0.01, hz - 0.006).pitch(-0.4).scl(RX * 1.14, RY, RZ * 1.14);
      b.lathe([[1.0, 0.1], [1.04, 0.16], [1.02, 0.34], [0.94, 0.38]], shade(accent, 0.8), { seg: 18, crease: 0.4 });
      b.pop();
    }
    if (has('cap')) {
      dome(1.095, 0.22, 0.34, accent);
      b.push().move(0, hy + 0.125, hz + 0.19).pitch(0.14);
      b.scl(0.155, 0.018, 0.125);
      b.lathe([[0.001, -1], [1, -0.4], [1, 0.4], [0.001, 1]], shade(accent, 0.72), { seg: 16, crease: 0.3 });
      b.pop();
      ball(0, 0.245, -0.075, 0.022, shade(accent, 0.72));
    }
    if (has('headphones')) {
      const arc: Vec3[] = [];
      const reach = look.hairStyle === 'afro' ? 0.34 : 0.27;
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arc.push([Math.cos(a) * (RX + 0.03), hy + Math.sin(a) * reach, hz - 0.02]); }
      b.tube(arc, 0.019, '#2a2d36', 5);
      for (const s of [-1, 1]) {
        b.ellipsoid([s * (RX + 0.028), hy - 0.012, hz - 0.012], [0.044, 0.072, 0.062], accent, { seg: 12, rings: 7 });
        b.ellipsoid([s * (RX + 0.002), hy - 0.012, hz - 0.012], [0.026, 0.066, 0.056], '#2a2d36');
      }
    }
  });

  const bone = new Uint16Array(b.vertexCount);
  for (const [from, to, i] of ranges) bone.fill(i, from, to);
  return { pos: new Float32Array(b.pos), nrm: new Float32Array(b.nrm), col: new Float32Array(b.col), idx: new Uint32Array(b.idx), bone };
}
