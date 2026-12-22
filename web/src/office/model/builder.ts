/**
 * Procedural modeling tools. Produces pure three geometry; no DOM, also runs in Node.
 * Color is kept in vertex color (sRGB); there is a single, matte material.
 * Unit is meters, y is up. In the local frame +z is the front of the furniture (the sitter's side).
 */
import * as THREE from 'three';

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type RGB = [number, number, number];
export type Paint = string | RGB | ((p: Vec3, n: Vec3) => RGB | string);

const hexCache = new Map<string, RGB>();
export function hex(c: string): RGB {
  const hit = hexCache.get(c);
  if (hit) return hit;
  const s = c.replace('#', '');
  const v: RGB = [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
  hexCache.set(c, v);
  return v;
}
export const toRGB = (c: string | RGB): RGB => (typeof c === 'string' ? hex(c) : c);
export const mix = (a: string | RGB, b: string | RGB, t: number): RGB => {
  const x = toRGB(a), y = toRGB(b);
  return [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
};
export const shade = (a: string | RGB, k: number): RGB => {
  const x = toRGB(a);
  return [Math.min(1, x[0] * k), Math.min(1, x[1] * k), Math.min(1, x[2] * k)];
};
export const rgbHex = (c: RGB): string =>
  '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

/** Deterministic pseudo-randomness: the same input gives the same result on every bake. */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(Math.round(x * 97) | 0, 374761393) ^ Math.imul(Math.round(y * 97) | 0, 668265263) ^ Math.imul(Math.round(z * 97) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface BoxOpts { r?: number; rt?: number; rb?: number; cr?: number; seg?: number; cell?: number; bottom?: boolean; skip?: string[]; flat?: boolean }
export interface SweepOpts { capTop?: boolean; capBottom?: boolean; crease?: number; jitter?: number; radial?: boolean }
export interface Emit { uv?: Vec2[]; aux?: Vec2 }

/** Number of segments around the perimeter by on-screen size: few for thin parts, smooth for large bodies. */
export const segFor = (r: number): number => (r < 0.014 ? 4 : r < 0.03 ? 6 : r < 0.065 ? 8 : r < 0.19 ? 10 : r < 0.42 ? 16 : 24);

const N3 = new THREE.Matrix3();
const TMP = new THREE.Matrix4();
const V = new THREE.Vector3();

export class MeshBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  aux: number[] = [];
  idx: number[] = [];
  /** Per-object brightness jitter applied to vertex color (hand-painted feel). */
  jitter = 0.025;
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];

  /** Largest axis scale in the current transform. */
  private maxScale() {
    const e = this.m.elements;
    return Math.max(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!));
  }

  get vertexCount() { return this.pos.length / 3; }
  get triangleCount() { return this.idx.length / 3; }

  // ---- transform stack ----
  push() { this.stack.push(this.m.clone()); return this; }
  pop() { const m = this.stack.pop(); if (m) this.m = m; return this; }
  move(x: number, y: number, z: number) { this.m.multiply(TMP.makeTranslation(x, y, z)); return this; }
  yaw(a: number) { this.m.multiply(TMP.makeRotationY(a)); return this; }
  pitch(a: number) { this.m.multiply(TMP.makeRotationX(a)); return this; }
  roll(a: number) { this.m.multiply(TMP.makeRotationZ(a)); return this; }
  scl(x: number, y = x, z = x) { this.m.multiply(TMP.makeScale(x, y, z)); return this; }
  /** Temporary local frame: position + orientation. */
  at(x: number, y: number, z: number, yaw: number, fn: () => void) {
    this.push().move(x, y, z).yaw(yaw);
    fn();
    return this.pop();
  }
  reset() { this.m.identity(); this.stack.length = 0; return this; }
  get matrix() { return this.m; }

  // ---- low level ----
  emit(P: Vec3[], N: Vec3[], I: number[], paint: Paint, e: Emit = {}) {
    const base = this.pos.length / 3;
    N3.getNormalMatrix(this.m);
    const el = this.m.elements;
    const j = 1 + (hash3(el[12]!, el[13]!, el[14]!) - 0.5) * 2 * this.jitter;
    const fn = typeof paint === 'function' ? paint : null;
    const solid = typeof paint === 'function' ? null : toRGB(paint);
    const wp: Vec3[] = [];
    const wn: Vec3[] = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i]!, n = N[i]!;
      V.set(p[0], p[1], p[2]).applyMatrix4(this.m);
      wp.push([V.x, V.y, V.z]);
      V.set(n[0], n[1], n[2]).applyMatrix3(N3).normalize();
      wn.push([V.x, V.y, V.z]);
      const c: RGB = fn ? toRGB(fn(p, n)) : solid!;
      this.pos.push(wp[i]![0], wp[i]![1], wp[i]![2]);
      this.nrm.push(V.x, V.y, V.z);
      this.col.push(Math.min(1, c[0] * j), Math.min(1, c[1] * j), Math.min(1, c[2] * j));
      const uv = e.uv?.[i];
      this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
      this.aux.push(e.aux ? e.aux[0] : 0, e.aux ? e.aux[1] : 0);
    }
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]!, b = I[i + 1]!, c = I[i + 2]!;
      // Fix the winding by the vertex normal: an outward-facing face must be counter-clockwise.
      const pa = wp[a]!, pb = wp[b]!, pc = wp[c]!;
      const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
      const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      const na = wn[a]!, nb = wn[b]!, nc = wn[c]!;
      const d = gx * (na[0] + nb[0] + nc[0]) + gy * (na[1] + nb[1] + nc[1]) + gz * (na[2] + nb[2] + nc[2]);
      if (d >= 0) this.idx.push(base + a, base + b, base + c);
      else this.idx.push(base + a, base + c, base + b);
    }
    return this;
  }

  /** Flat-faced, optionally subdivided quad (origin point p0, edge vectors u and v). */
  private face(p0: Vec3, u: Vec3, v: Vec3, n: Vec3, cell: number, paint: Paint) {
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = Math.max(1, Math.ceil(lu / cell)), nv = Math.max(1, Math.ceil(lv / cell));
    const P: Vec3[] = [], N: Vec3[] = [], I: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv;
      P.push([p0[0] + u[0] * s + v[0] * t, p0[1] + u[1] * s + v[1] * t, p0[2] + u[2] * s + v[2] * t]);
      N.push(n);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      I.push(a, b, d, a, d, c);
    }
    this.emit(P, N, I, paint);
  }

  // ---- boxes ----
  /** Box with center (cx,cy,cz) and size (w,h,d). Edges are rounded if r>0. */
  box(c: Vec3, s: Vec3, paint: Paint, o: BoxOpts = {}) {
    const [cx, cy, cz] = c, [w, h, d] = s;
    const r = o.r ?? 0;
    if (r > 0.006 && !o.flat) return this.rbox([cx, cy - h / 2, cz], w, h, d, paint, o);
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const cell = 1e9; // detailed shadow comes from the light atlas; faces are not subdivided
    const skip = new Set(o.skip ?? []);
    if (!o.bottom) skip.add('bottom');
    if (!skip.has('top')) this.face([x0, y1, z1], [w, 0, 0], [0, 0, -d], [0, 1, 0], cell, paint);
    if (!skip.has('bottom')) this.face([x0, y0, z0], [w, 0, 0], [0, 0, d], [0, -1, 0], cell, paint);
    if (!skip.has('front')) this.face([x0, y0, z1], [w, 0, 0], [0, h, 0], [0, 0, 1], cell, paint);
    if (!skip.has('back')) this.face([x1, y0, z0], [-w, 0, 0], [0, h, 0], [0, 0, -1], cell, paint);
    if (!skip.has('right')) this.face([x1, y0, z1], [0, 0, -d], [0, h, 0], [1, 0, 0], cell, paint);
    if (!skip.has('left')) this.face([x0, y0, z0], [0, 0, d], [0, h, 0], [-1, 0, 0], cell, paint);
    return this;
  }
  /** Box from corner points (min, max). */
  boxMM(a: Vec3, b: Vec3, paint: Paint, o: BoxOpts = {}) {
    return this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])], paint, o);
  }
  /** Rounded box with the given base center. */
  rbox(base: Vec3, w: number, h: number, d: number, paint: Paint, o: BoxOpts = {}) {
    const r = Math.min(o.r ?? 0.03, w / 2 - 0.001, d / 2 - 0.001, h / 2);
    const rt = Math.min(o.rt ?? r, h / 2);
    const rb = Math.min(o.rb ?? (r >= 0.05 ? r : 0), h / 2);
    const cr = Math.min(o.cr ?? r, w / 2, d / 2);
    const seg = r < 0.05 ? 1 : (o.seg ?? 2);
    const poly = roundRectPoly(w, d, cr, seg);
    const prof: Vec2[] = [];
    if (rb > 0.002) for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; prof.push([-rb + rb * Math.sin(a), rb - rb * Math.cos(a)]); }
    else prof.push([0, 0]);
    if (rt > 0.002) for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; prof.push([-rt + rt * Math.cos(a), h - rt + rt * Math.sin(a)]); }
    else prof.push([0, h]);
    // arcs: bottom goes from (-rb, 0) to (0, rb): offset -rb+rb*sin(a), y rb-rb*cos(a)
    this.push().move(base[0], base[1], base[2]);
    const top = !(o.skip ?? []).includes('top');
    this.sweep(poly, prof, paint, { capTop: top, capBottom: !!o.bottom });
    return this.pop();
  }

  // ---- sweeps (lathe, prism, cushion) ----
  sweep(polyIn: Vec2[], profile: Vec2[], paint: Paint, o: SweepOpts = {}) {
    let poly = polyIn;
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i]!, b = poly[(i + 1) % poly.length]!; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) poly = [...poly].reverse();
    const n = poly.length;
    const creaseCos = o.crease ?? 0.75;
    // edge normals
    const en: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i]!, b = poly[(i + 1) % n]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      en.push([dz / l, -dx / l]);
    }
    interface Corner { p: Vec2; h: Vec2; m: Vec2; skip: boolean }
    const corners: Corner[] = [];
    for (let i = 0; i < n; i++) {
      const e0 = en[(i + n - 1) % n]!, e1 = en[i]!;
      const dot = e0[0] * e1[0] + e0[1] * e1[1];
      const k = 1 / Math.max(0.2, 1 + dot);
      const p = poly[i]!;
      // in a body of revolution the offset runs along the radius; otherwise thin cylinders bloat by the segment count
      const m: Vec2 = o.radial ? p : [(e0[0] + e1[0]) * k, (e0[1] + e1[1]) * k];
      if (dot < creaseCos) {
        corners.push({ p, h: e0, m, skip: true });
        corners.push({ p, h: e1, m, skip: false });
      } else {
        const hx = e0[0] + e1[0], hz = e0[1] + e1[1], hl = Math.hypot(hx, hz) || 1;
        corners.push({ p, h: [hx / hl, hz / hl], m, skip: false });
      }
    }
    // profile
    const sn: Vec2[] = [];
    for (let j = 0; j < profile.length - 1; j++) {
      const a = profile[j]!, b = profile[j + 1]!;
      const dO = b[0] - a[0], dY = b[1] - a[1];
      const l = Math.hypot(dO, dY) || 1;
      sn.push([dY / l, -dO / l]);
    }
    interface PV { off: number; y: number; no: number; ny: number; skip: boolean }
    const pvs: PV[] = [];
    for (let j = 0; j < profile.length; j++) {
      const q = profile[j]!;
      const s0 = sn[j - 1], s1 = sn[j];
      if (s0 && s1) {
        const dot = s0[0] * s1[0] + s0[1] * s1[1];
        if (dot < creaseCos) {
          pvs.push({ off: q[0], y: q[1], no: s0[0], ny: s0[1], skip: true });
          pvs.push({ off: q[0], y: q[1], no: s1[0], ny: s1[1], skip: false });
        } else {
          const x = s0[0] + s1[0], y = s0[1] + s1[1], l = Math.hypot(x, y) || 1;
          pvs.push({ off: q[0], y: q[1], no: x / l, ny: y / l, skip: false });
        }
      } else {
        const s = (s0 ?? s1)!;
        pvs.push({ off: q[0], y: q[1], no: s[0], ny: s[1], skip: false });
      }
    }
    const P: Vec3[] = [], Nn: Vec3[] = [], I: number[] = [];
    const nc = corners.length;
    for (const pv of pvs) for (const c of corners) {
      P.push([c.p[0] + c.m[0] * pv.off, pv.y, c.p[1] + c.m[1] * pv.off]);
      Nn.push([c.h[0] * pv.no, pv.ny, c.h[1] * pv.no]);
    }
    for (let a = 0; a < pvs.length - 1; a++) {
      if (pvs[a]!.skip) continue;
      for (let c = 0; c < nc; c++) {
        if (corners[c]!.skip) continue;
        const c2 = (c + 1) % nc;
        const i00 = a * nc + c, i01 = a * nc + c2, i10 = (a + 1) * nc + c, i11 = (a + 1) * nc + c2;
        I.push(i00, i01, i11, i00, i11, i10);
      }
    }
    const cap = (a: number, up: boolean) => {
      let cx = 0, cz = 0;
      const pv = pvs[a]!;
      const start = P.length;
      for (let c = 0; c < nc; c++) { const q = P[a * nc + c]!; cx += q[0]; cz += q[2]; P.push([q[0], pv.y, q[2]]); Nn.push([0, up ? 1 : -1, 0]); }
      cx /= nc; cz /= nc;
      const ctr = P.length;
      P.push([cx, pv.y, cz]); Nn.push([0, up ? 1 : -1, 0]);
      for (let c = 0; c < nc; c++) { if (corners[c]!.skip) continue; I.push(ctr, start + c, start + ((c + 1) % nc)); }
    };
    if (o.capTop) cap(pvs.length - 1, true);
    if (o.capBottom) cap(0, false);
    return this.emit(P, Nn, I, paint);
  }

  /** Prism with a flat base (the polygon need not be counter-clockwise from above; orientation is fixed automatically). */
  prism(poly: Vec2[], y0: number, y1: number, paint: Paint, o: SweepOpts & { bevel?: number } = {}) {
    const bv = o.bevel ?? 0;
    const prof: Vec2[] = bv > 0 ? [[0, y0], [0, y1 - bv], [-bv, y1]] : [[0, y0], [0, y1]];
    return this.sweep(poly, prof, paint, { capTop: true, ...o });
  }

  /** Body of revolution: profile [radius, height] points from bottom to top. */
  lathe(profile: Vec2[], paint: Paint, o: { seg?: number; capTop?: boolean; capBottom?: boolean; crease?: number } = {}) {
    let rmax = 0;
    for (const [r] of profile) rmax = Math.max(rmax, r);
    const seg = Math.min(o.seg ?? 24, segFor(rmax * this.maxScale()));
    const poly: Vec2[] = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; poly.push([Math.cos(a), Math.sin(a)]); }
    const prof: Vec2[] = profile.map(([r, y]) => [r - 1, y]);
    return this.sweep(poly, prof, paint, { capTop: o.capTop ?? false, capBottom: o.capBottom ?? false, crease: o.crease ?? 0.8, radial: true });
  }

  /** Cylinder; the base center is given. bevel is the rounding radius. */
  cyl(base: Vec3, r: number, h: number, paint: Paint, o: { bevel?: number; seg?: number; rtop?: number } = {}) {
    const bv = Math.min(o.bevel ?? 0, h / 2, r * 0.9);
    const seg = o.seg ?? 24;
    const rt = o.rtop ?? r;
    const prof: Vec2[] = [];
    const arc = bv > 0.022 ? 2 : bv > 0.004 ? 1 : 0;
    if (arc) for (let i = 0; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; prof.push([r - bv + bv * Math.sin(a), bv - bv * Math.cos(a)]); }
    else prof.push([r, 0]);
    if (arc) for (let i = 0; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; prof.push([rt - bv + bv * Math.cos(a), h - bv + bv * Math.sin(a)]); }
    else prof.push([rt, h]);
    this.push().move(base[0], base[1], base[2]);
    this.lathe(prof, paint, { seg, capTop: true, capBottom: false });
    return this.pop();
  }

  /** Ellipsoid (leaf, cushion, hair volume, fruit...). */
  ellipsoid(c: Vec3, rad: Vec3, paint: Paint, o: { seg?: number; rings?: number; yaw?: number; pitch?: number; roll?: number } = {}) {
    const size = Math.max(rad[0], rad[1], rad[2]) * this.maxScale();
    const seg = Math.min(o.seg ?? 16, size < 0.022 ? 5 : size < 0.055 ? 7 : size < 0.13 ? 10 : 14);
    const rings = Math.min(o.rings ?? 10, size < 0.022 ? 3 : size < 0.055 ? 4 : size < 0.13 ? 5 : 7);
    const prof: Vec2[] = [];
    for (let i = 0; i <= rings; i++) { const a = -Math.PI / 2 + (i / rings) * Math.PI; prof.push([Math.cos(a), Math.sin(a)]); }
    this.push().move(c[0], c[1], c[2]);
    if (o.yaw) this.yaw(o.yaw);
    if (o.pitch) this.pitch(o.pitch);
    if (o.roll) this.roll(o.roll);
    this.scl(rad[0], rad[1], rad[2]);
    this.lathe(prof, paint, { seg, crease: 0.2 });
    return this.pop();
  }

  /** Flat quad (p0,p1,p2,p3 in order). For thin surfaces like labels, diagram lines, screens. */
  quad(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, paint: Paint, e: Emit = {}) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const nn: Vec3 = [nx, ny, nz];
    return this.emit([p0, p1, p2, p3], [nn, nn, nn, nn], [0, 1, 2, 0, 2, 3], paint, { uv: e.uv ?? [[0, 0], [1, 0], [1, 1], [0, 1]], aux: e.aux });
  }

  /** Tube along a curve (cable, pipe, string). */
  tube(pts: Vec3[], radius: number, paint: Paint, seg = 6) {
    if (pts.length < 2) return this;
    seg = Math.min(seg, radius < 0.009 ? 3 : radius < 0.02 ? 4 : 5);
    const P: Vec3[] = [], N: Vec3[] = [], I: number[] = [];
    let prevN = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      let nrm = prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t)));
      if (nrm.lengthSq() < 1e-6) nrm = new THREE.Vector3(1, 0, 0).sub(t.clone().multiplyScalar(t.x));
      nrm.normalize();
      prevN = nrm;
      const bn = new THREE.Vector3().crossVectors(t, nrm);
      for (let s = 0; s < seg; s++) {
        const ang = (s / seg) * Math.PI * 2;
        const dir = nrm.clone().multiplyScalar(Math.cos(ang)).add(bn.clone().multiplyScalar(Math.sin(ang)));
        P.push([pts[i]![0] + dir.x * radius, pts[i]![1] + dir.y * radius, pts[i]![2] + dir.z * radius]);
        N.push([dir.x, dir.y, dir.z]);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < seg; s++) {
      const a = i * seg + s, b = i * seg + ((s + 1) % seg), c = (i + 1) * seg + s, d = (i + 1) * seg + ((s + 1) % seg);
      I.push(a, b, d, a, d, c);
    }
    return this.emit(P, N, I, paint);
  }

  /** Adds another builder's contents with the current transform. */
  append(other: MeshBuilder) {
    const P: Vec3[] = [], N: Vec3[] = [];
    for (let i = 0; i < other.pos.length; i += 3) { P.push([other.pos[i]!, other.pos[i + 1]!, other.pos[i + 2]!]); N.push([other.nrm[i]!, other.nrm[i + 1]!, other.nrm[i + 2]!]); }
    const colors: RGB[] = [];
    for (let i = 0; i < other.col.length; i += 3) colors.push([other.col[i]!, other.col[i + 1]!, other.col[i + 2]!]);
    const old = this.jitter;
    this.jitter = 0;
    this.emit(P, N, [...other.idx], (_p, _n) => [0, 0, 0]);
    this.jitter = old;
    // write the colors back
    const start = this.col.length - P.length * 3;
    for (let i = 0; i < colors.length; i++) { this.col[start + i * 3] = colors[i]![0]; this.col[start + i * 3 + 1] = colors[i]![1]; this.col[start + i * 3 + 2] = colors[i]![2]; }
    return this;
  }
}

// ---- polygon helpers ----
export function roundRectPoly(w: number, d: number, r: number, seg = 2): Vec2[] {
  const hw = w / 2, hd = d / 2;
  r = Math.min(r, hw, hd);
  if (r < 0.002) return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const pts: Vec2[] = [];
  const corner = (cx: number, cz: number, a0: number) => {
    for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  };
  corner(hw - r, hd - r, 0);
  corner(-hw + r, hd - r, Math.PI / 2);
  corner(-hw + r, -hd + r, Math.PI);
  corner(hw - r, -hd + r, Math.PI * 1.5);
  return pts;
}
export function circlePoly(r: number, n = 24): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return pts;
}
export function ellipsePoly(rx: number, rz: number, n = 24): Vec2[] {
  return circlePoly(1, n).map(([x, z]) => [x * rx, z * rz] as Vec2);
}
/** Samples along a Catmull-Rom curve. */
export function curve(pts: Vec3[], steps = 4): Vec3[] {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  return c.getPoints(steps * (pts.length - 1)).map((v) => [v.x, v.y, v.z] as Vec3);
}
