/**
 * Baking: ambient occlusion (AO) and lamp light. Large flat surfaces bake into a light atlas, small parts into vertex color,
 * the floor into a separate texture, so geometry is never split. Pure computation; runs in Node (tools/bake-office.ts).
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { hash3, type MeshBuilder } from './builder.ts';
import type { LightSrc } from './ctx.ts';
import type { Region } from './shell.ts';
import { FLOOR_Y } from './bake.constants.ts';

export { FLOOR_Y };

/** Sample job: position (3), normal (3). Result: ao, r, g, b, valid. */
export const JOB = 6;
export const OUT = 5;

function hemisphere(n: number): THREE.Vector3[] {
  // cosine-weighted Fibonacci distribution (around the z axis)
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, r = Math.sqrt(u), a = i * 2.399963;
    out.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)));
  }
  return out;
}

export interface SamplerInput { pos: Float32Array; idx: Uint32Array; lights: LightSrc[]; rays: number }

export class Sampler {
  private bvh: MeshBVH;
  private lights: (LightSrc & { lin: THREE.Color })[];
  private grid = new Map<number, (LightSrc & { lin: THREE.Color })[]>();
  private ray = new THREE.Ray();
  private dirs: THREE.Vector3[];
  private t = new THREE.Vector3();
  private bt = new THREE.Vector3();
  private n = new THREE.Vector3();
  private d = new THREE.Vector3();

  constructor(input: SamplerInput) {
    this.dirs = hemisphere(input.rays);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(input.pos, 3));
    g.setIndex(new THREE.BufferAttribute(input.idx, 1));
    this.bvh = new MeshBVH(g);
    this.lights = input.lights.map((l) => ({ ...l, lin: new THREE.Color().setRGB(l.color[0], l.color[1], l.color[2], THREE.SRGBColorSpace) }));
    // lights are binned into 4 m cells: each sample only checks the ones nearby
    for (const l of this.lights) {
      for (let i = Math.floor((l.x - l.radius) / 4); i <= Math.floor((l.x + l.radius) / 4); i++)
        for (let j = Math.floor((l.z - l.radius) / 4); j <= Math.floor((l.z + l.radius) / 4); j++) {
          const k = i * 1000 + j;
          const list = this.grid.get(k);
          if (list) list.push(l); else this.grid.set(k, [l]);
        }
    }
  }

  run(jobs: Float32Array): Float32Array {
    const out = new Float32Array((jobs.length / JOB) * OUT);
    for (let i = 0, o = 0; i < jobs.length; i += JOB, o += OUT) this.sample(jobs, i, out, o);
    return out;
  }

  private sample(job: Float32Array, at: number, out: Float32Array, o: number) {
    const px = job[at]!, py = job[at + 1]!, pz = job[at + 2]!;
    const maxD = 0.8;
    const n = this.n.set(job[at + 3]!, job[at + 4]!, job[at + 5]!).normalize();
    this.t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
    this.bt.crossVectors(n, this.t);
    const rot = hash3(px, py, pz) * Math.PI * 2;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const org = this.ray.origin.set(px + n.x * 0.006, py + n.y * 0.006, pz + n.z * 0.006);
    let occ = 0, inside = 0;
    for (const s of this.dirs) {
      const lx = s.x * cr - s.y * sr, ly = s.x * sr + s.y * cr;
      this.ray.direction.set(0, 0, 0).addScaledVector(this.t, lx).addScaledVector(this.bt, ly).addScaledVector(n, s.z).normalize();
      const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, maxD);
      if (!hit) continue;
      if (hit.face && hit.face.normal.dot(this.ray.direction) > 0 && hit.distance < 0.12) inside++;
      occ += 1 - (hit.distance / maxD) ** 0.8;
    }
    const ao = Math.max(0, 1 - (occ / this.dirs.length) * 1.35);

    let r = 0, g = 0, b = 0;
    const near = this.grid.get(Math.floor(px / 4) * 1000 + Math.floor(pz / 4));
    if (near) for (const l of near) {
      const dx = l.x - org.x, dy = l.y - org.y, dz = l.z - org.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= l.radius * l.radius) continue;
      const dist = Math.sqrt(d2) || 1e-3;
      const ndl = (n.x * dx + n.y * dy + n.z * dz) / dist;
      const wrap = Math.max(0, (ndl + 0.25) / 1.25);
      if (wrap <= 0) continue;
      const fall = (1 - d2 / (l.radius * l.radius)) ** 2 / (1 + d2 * 0.9);
      const k = l.intensity * fall * wrap;
      if (k < 0.006) continue;
      let vis = 0;
      const S = k < 0.05 ? 2 : 6;
      for (let i = 0; i < S; i++) {
        const a = (i / S) * Math.PI * 2 + rot;
        this.d.set(dx + Math.cos(a) * 0.09, dy + (i % 2 ? 0.04 : -0.04), dz + Math.sin(a) * 0.09);
        const len = this.d.length();
        this.ray.direction.copy(this.d).divideScalar(len);
        // the lampshade right around the light counts as translucent
        const reach = len - 0.24;
        if (reach <= 0 || !this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0.01, reach)) vis++;
      }
      const v = (vis / S) * k;
      r += l.lin.r * v; g += l.lin.g * v; b += l.lin.b * v;
    }
    out[o] = ao; out[o + 1] = r; out[o + 2] = g; out[o + 3] = b;
    out[o + 4] = inside < this.dirs.length * 0.3 ? 1 : 0;
  }
}

/** Light is sqrt-encoded (0..4), AO is linear. */
function encode(v: Float32Array, i: number, out: Uint8Array, o: number) {
  const q = (x: number) => Math.round(Math.sqrt(Math.min(1, x / 4)) * 255);
  out[o] = q(v[i + 1]!); out[o + 1] = q(v[i + 2]!); out[o + 2] = q(v[i + 3]!); out[o + 3] = Math.round(v[i]! * 255);
}

/** Fills invalid (buried or empty) texels from neighbors, then smooths out ray-sampling grain. */
function cleanGrid(data: Float32Array, valid: Uint8Array, w: number, h: number, x0: number, y0: number, gw: number, gh: number, dilate: number, blur: number) {
  const at = (i: number, j: number) => (y0 + j) * w + (x0 + i);
  void h;
  for (let pass = 0; pass < dilate; pass++) {
    const fill: [number, number, number, number, number][] = [];
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = at(i, j);
      if (valid[k]) continue;
      let n = 0, a = 0, r = 0, g = 0, b = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = i + di, y = j + dj;
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const s = at(x, y);
        if (!valid[s]) continue;
        n++; a += data[s * OUT]!; r += data[s * OUT + 1]!; g += data[s * OUT + 2]!; b += data[s * OUT + 3]!;
      }
      if (n) fill.push([k, a / n, r / n, g / n, b / n]);
    }
    if (!fill.length) break;
    for (const [k, a, r, g, b] of fill) { data[k * OUT] = a; data[k * OUT + 1] = r; data[k * OUT + 2] = g; data[k * OUT + 3] = b; valid[k] = 1; }
  }
  const tmp = new Float32Array(gw * gh * 4);
  for (let pass = 0; pass < blur; pass++) {
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      let n = 0, a = 0, r = 0, g = 0, b = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di, y = j + dj;
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const s = at(x, y);
        if (!valid[s]) continue;
        const wt = (di ? 1 : 2) * (dj ? 1 : 2);
        n += wt; a += data[s * OUT]! * wt; r += data[s * OUT + 1]! * wt; g += data[s * OUT + 2]! * wt; b += data[s * OUT + 3]! * wt;
      }
      const k = (j * gw + i) * 4;
      if (n) { tmp[k] = a / n; tmp[k + 1] = r / n; tmp[k + 2] = g / n; tmp[k + 3] = b / n; }
    }
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const s = at(i, j);
      if (!valid[s]) continue;
      for (let c = 0; c < 4; c++) data[s * OUT + c] = tmp[(j * gw + i) * 4 + c]!;
    }
  }
}

interface Chart {
  tris: number[];
  o: [number, number, number]; u: [number, number, number]; v: [number, number, number]; n: [number, number, number];
  u0: number; v0: number; u1: number; v1: number; texel: number;
  w: number; h: number; x: number; y: number;
}

export interface BakePlan {
  /** Body with vertices split for the atlas. */
  pos: Float32Array; nrm: Float32Array; col: Float32Array; flag: Float32Array; idx: Uint32Array;
  /** Per-vertex atlas coordinate (0..65535); 0,0 = use vertex light. */
  lm: Uint16Array;
  atlas: { w: number; h: number };
  floor: { w: number; h: number };
  /** Geometry the sampler casts rays against (ground plane added). */
  blockers: { pos: Float32Array; idx: Uint32Array };
  jobs: Float32Array;
  resolve(results: Float32Array): { bake: Uint8Array; atlas: Uint8Array; floor: Uint8Array };
}

const ATLAS_W = 2048;

export function planBake(src: MeshBuilder, region: Region, o: { floorTexel: number; texel: number }): BakePlan {
  const P = src.pos, I = src.idx;
  const triCount = I.length / 3;
  const { x0, z0, x1, z1 } = region;

  // ---- planar clusters: triangles on the same plane that share a vertex
  const parent = new Int32Array(triCount).map((_, i) => i);
  const find = (a: number): number => { while (parent[a] !== a) a = parent[a] = parent[parent[a]!]!; return a; };
  const normals = new Float32Array(triCount * 3);
  const areas = new Float32Array(triCount);
  const seen = new Map<string, number>();
  for (let t = 0; t < triCount; t++) {
    const a = I[t * 3]! * 3, b = I[t * 3 + 1]! * 3, c = I[t * 3 + 2]! * 3;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    areas[t] = l / 2;
    if (l < 1e-9) continue;
    nx /= l; ny /= l; nz /= l;
    normals.set([nx, ny, nz], t * 3);
    const floorTri = ny > 0.9 && P[a + 1]! < FLOOR_Y && P[b + 1]! < FLOOR_Y && P[c + 1]! < FLOOR_Y;
    if (floorTri || ny < -0.5) { areas[t] = 0; continue; }
    const plane = `${Math.round(nx * 200)},${Math.round(ny * 200)},${Math.round(nz * 200)},${Math.round((nx * P[a]! + ny * P[a + 1]! + nz * P[a + 2]!) * 400)}`;
    for (const k of [a, b, c]) {
      const key = `${plane}|${Math.round(P[k]! * 500)},${Math.round(P[k + 1]! * 500)},${Math.round(P[k + 2]! * 500)}`;
      const hit = seen.get(key);
      if (hit === undefined) seen.set(key, t); else parent[find(t)] = find(hit);
    }
  }
  const groups = new Map<number, { tris: number[]; area: number }>();
  for (let t = 0; t < triCount; t++) {
    if (!areas[t]) continue;
    const r = find(t);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = { tris: [], area: 0 }));
    g.tris.push(t);
    g.area += areas[t]!;
  }

  const charts: Chart[] = [];
  for (const g of groups.values()) {
    if (g.area < 0.06) continue;
    const t = g.tris[0]!;
    const n: [number, number, number] = [normals[t * 3]!, normals[t * 3 + 1]!, normals[t * 3 + 2]!];
    const flat = Math.abs(n[1]) > 0.85;
    const U = new THREE.Vector3(flat ? 1 : -n[2], 0, flat ? 0 : n[0]).normalize();
    const N = new THREE.Vector3(...n);
    U.addScaledVector(N, -U.dot(N)).normalize();
    const V = new THREE.Vector3().crossVectors(N, U);
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const tri of g.tris) for (let k = 0; k < 3; k++) {
      const i = I[tri * 3 + k]! * 3;
      const u = P[i]! * U.x + P[i + 1]! * U.y + P[i + 2]! * U.z;
      const v = P[i]! * V.x + P[i + 1]! * V.y + P[i + 2]! * V.z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (u1 - u0 < 0.08 || v1 - v0 < 0.08) continue;
    const texel = Math.max(flat ? o.texel : o.texel * 1.5, Math.max(u1 - u0, v1 - v0) / (ATLAS_W - 8));
    const i = I[t * 3]! * 3;
    const off = P[i]! * n[0] + P[i + 1]! * n[1] + P[i + 2]! * n[2];
    charts.push({
      tris: g.tris, n, u: [U.x, U.y, U.z], v: [V.x, V.y, V.z], o: [n[0] * off, n[1] * off, n[2] * off],
      u0, v0, u1, v1, texel, w: Math.ceil((u1 - u0) / texel) + 1, h: Math.ceil((v1 - v0) / texel) + 1, x: 0, y: 0,
    });
  }

  // ---- shelf packing; corner (0,0) stays empty for "no atlas"
  charts.sort((a, b) => b.h - a.h || b.w - a.w);
  let cx = 4, cy = 0, rowH = 0;
  for (const c of charts) {
    if (cx + c.w + 2 > ATLAS_W) { cx = 0; cy += rowH; rowH = 0; }
    c.x = cx + 1; c.y = cy + 1;
    cx += c.w + 2;
    rowH = Math.max(rowH, c.h + 2);
  }
  const atlas = { w: ATLAS_W, h: Math.max(4, Math.ceil((cy + rowH) / 4) * 4) };

  // ---- split vertices per cluster
  const triChart = new Int32Array(triCount).fill(-1);
  charts.forEach((c, k) => { for (const t of c.tris) triChart[t] = k; });
  const map = new Map<number, number>();
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], flag: number[] = [], lm: number[] = [], idx = new Uint32Array(I.length);
  for (let t = 0; t < triCount; t++) {
    const k = triChart[t]!;
    for (let e = 0; e < 3; e++) {
      const v = I[t * 3 + e]!;
      const key = v * 8192 + (k + 1);
      let j = map.get(key);
      if (j === undefined) {
        j = pos.length / 3;
        map.set(key, j);
        pos.push(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!);
        nrm.push(src.nrm[v * 3]!, src.nrm[v * 3 + 1]!, src.nrm[v * 3 + 2]!);
        col.push(src.col[v * 3]!, src.col[v * 3 + 1]!, src.col[v * 3 + 2]!);
        flag.push(src.uv[v * 2]!);
        if (k < 0) lm.push(0, 0);
        else {
          const c = charts[k]!;
          const u = P[v * 3]! * c.u[0] + P[v * 3 + 1]! * c.u[1] + P[v * 3 + 2]! * c.u[2];
          const w = P[v * 3]! * c.v[0] + P[v * 3 + 1]! * c.v[1] + P[v * 3 + 2]! * c.v[2];
          lm.push(Math.round(((c.x + 0.5 + (u - c.u0) / c.texel) / atlas.w) * 65535), Math.round(((c.y + 0.5 + (w - c.v0) / c.texel) / atlas.h) * 65535));
        }
      }
      idx[t * 3 + e] = j;
    }
  }

  // ---- ray target: body + invisible ground plane (everything is occluded relative to the ground)
  const bpos = new Float32Array(pos.length + 12);
  bpos.set(pos);
  bpos.set([x0, -0.005, z0, x1, -0.005, z0, x1, -0.005, z1, x0, -0.005, z1], pos.length);
  const b = pos.length / 3;
  const bidx = new Uint32Array(idx.length + 6);
  bidx.set(idx);
  bidx.set([b, b + 2, b + 1, b, b + 3, b + 2], idx.length);

  // ---- jobs
  const jobs: number[] = [];
  const addJob = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { jobs.push(x, y, z, nx, ny, nz); return jobs.length / JOB - 1; };

  // vertex samples: the vertex is nudged slightly into the triangles it belongs to (no leaking along seams)
  const n = pos.length / 3;
  const push = new Float32Array(n * 3);
  for (let i = 0; i < idx.length; i += 3) {
    for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) {
      push[idx[i + e]! * 3 + k]! += (pos[idx[i]! * 3 + k]! + pos[idx[i + 1]! * 3 + k]! + pos[idx[i + 2]! * 3 + k]!) / 3 - pos[idx[i + e]! * 3 + k]!;
    }
  }
  const vjob = new Int32Array(n).fill(-1);
  const cache = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    if (lm[i * 2] || lm[i * 2 + 1]) continue;
    if (pos[i * 3 + 1]! < FLOOR_Y && nrm[i * 3 + 1]! > 0.7) continue;
    const l = Math.hypot(push[i * 3]!, push[i * 3 + 1]!, push[i * 3 + 2]!) || 1;
    const step = Math.min(0.018, l) / l;
    const x = pos[i * 3]! + push[i * 3]! * step, y = pos[i * 3 + 1]! + push[i * 3 + 1]! * step, z = pos[i * 3 + 2]! + push[i * 3 + 2]! * step;
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)},${nrm[i * 3]!.toFixed(1)},${nrm[i * 3 + 1]!.toFixed(1)},${nrm[i * 3 + 2]!.toFixed(1)}`;
    let j = cache.get(key);
    if (j === undefined) cache.set(key, (j = addJob(x, y, z, nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!)));
    vjob[i] = j;
  }

  // atlas texels: points falling inside the cluster's triangles (or right next to them)
  const texJob = new Int32Array(atlas.w * atlas.h).fill(-1);
  for (const c of charts) {
    const uv = c.tris.map((t) => [0, 1, 2].map((e) => {
      const i = I[t * 3 + e]! * 3;
      return [P[i]! * c.u[0] + P[i + 1]! * c.u[1] + P[i + 2]! * c.u[2], P[i]! * c.v[0] + P[i + 1]! * c.v[1] + P[i + 2]! * c.v[2]] as const;
    }));
    const inset = 0.012;
    for (const tri of uv) {
      const [a, b2, d] = [tri[0]!, tri[1]!, tri[2]!];
      const minU = Math.min(a[0], b2[0], d[0]), maxU = Math.max(a[0], b2[0], d[0]);
      const minV = Math.min(a[1], b2[1], d[1]), maxV = Math.max(a[1], b2[1], d[1]);
      const i0 = Math.max(0, Math.floor((minU - c.u0) / c.texel)), i1 = Math.min(c.w - 1, Math.ceil((maxU - c.u0) / c.texel));
      const j0 = Math.max(0, Math.floor((minV - c.v0) / c.texel)), j1 = Math.min(c.h - 1, Math.ceil((maxV - c.v0) / c.texel));
      const det = (b2[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b2[1] - a[1]);
      if (Math.abs(det) < 1e-10) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const at = (c.y + j) * atlas.w + c.x + i;
        if (texJob[at]! >= 0) continue;
        const u = c.u0 + i * c.texel, v = c.v0 + j * c.texel;
        const s = ((u - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (v - a[1])) / det;
        const t = ((b2[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b2[1] - a[1])) / det;
        const eps = (c.texel * 0.75) / Math.sqrt(Math.abs(det));
        if (s < -eps || t < -eps || s + t > 1 + eps) continue;
        const su = Math.min(c.u1 - inset, Math.max(c.u0 + inset, u)), sv = Math.min(c.v1 - inset, Math.max(c.v0 + inset, v));
        texJob[at] = addJob(c.o[0] + c.u[0] * su + c.v[0] * sv, c.o[1] + c.u[1] * su + c.v[1] * sv, c.o[2] + c.u[2] * su + c.v[2] * sv, c.n[0], c.n[1], c.n[2]);
      }
    }
  }

  // floor texture; row 0 = z0
  const fw = Math.ceil((x1 - x0) / o.floorTexel), fh = Math.ceil((z1 - z0) / o.floorTexel);
  const floorBase = jobs.length / JOB;
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) addJob(x0 + ((i + 0.5) / fw) * (x1 - x0), 0.024, z0 + ((j + 0.5) / fh) * (z1 - z0), 0, 1, 0);

  const resolve = (res: Float32Array) => {
    // vertex light
    const vals = new Float32Array(n * OUT);
    const ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const j = vjob[i]!;
      if (j < 0) { vals[i * OUT] = 1; ok[i] = 1; continue; }
      for (let c = 0; c < OUT; c++) vals[i * OUT + c] = res[j * OUT + c]!;
      ok[i] = res[j * OUT + 4]!;
    }
    for (let pass = 0; pass < 3; pass++) {
      const acc = new Map<number, number[]>();
      for (let i = 0; i < idx.length; i += 3) {
        const v = [idx[i]!, idx[i + 1]!, idx[i + 2]!];
        const good = v.filter((a) => ok[a]);
        if (!good.length || good.length === 3) continue;
        for (const a of v) if (!ok[a]) for (const g of good) {
          let c = acc.get(a);
          if (!c) acc.set(a, (c = [0, 0, 0, 0, 0]));
          for (let k = 0; k < 4; k++) c[k]! += vals[g * OUT + k]!;
          c[4]!++;
        }
      }
      for (const [i, c] of acc) { for (let k = 0; k < 4; k++) vals[i * OUT + k] = c[k]! / c[4]!; ok[i] = 1; }
    }
    const bake = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) encode(vals, i * OUT, bake, i * 4);

    // atlas
    const data = new Float32Array(atlas.w * atlas.h * OUT);
    const valid = new Uint8Array(atlas.w * atlas.h);
    for (let k = 0; k < texJob.length; k++) {
      const j = texJob[k]!;
      if (j < 0 || !res[j * OUT + 4]) continue;
      for (let c = 0; c < 4; c++) data[k * OUT + c] = res[j * OUT + c]!;
      valid[k] = 1;
    }
    for (const c of charts) cleanGrid(data, valid, atlas.w, atlas.h, c.x - 1, c.y - 1, c.w + 2, c.h + 2, 8, 1);
    const atlasBytes = new Uint8Array(atlas.w * atlas.h * 4);
    for (let i = 0; i < atlas.w * atlas.h; i++) if (valid[i]) encode(data, i * OUT, atlasBytes, i * 4); else atlasBytes[i * 4 + 3] = 255;

    // floor
    const fd = new Float32Array(fw * fh * OUT);
    const fv = new Uint8Array(fw * fh);
    for (let i = 0; i < fw * fh; i++) {
      const j = floorBase + i;
      if (!res[j * OUT + 4]) continue;
      for (let c = 0; c < 4; c++) fd[i * OUT + c] = res[j * OUT + c]!;
      fv[i] = 1;
    }
    cleanGrid(fd, fv, fw, fh, 0, 0, fw, fh, 6, 2);
    const floor = new Uint8Array(fw * fh * 4);
    for (let i = 0; i < fw * fh; i++) if (fv[i]) encode(fd, i * OUT, floor, i * 4); else floor[i * 4 + 3] = 76;
    return { bake, atlas: atlasBytes, floor };
  };

  return {
    pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Float32Array(col), flag: new Float32Array(flag), idx,
    lm: new Uint16Array(lm), atlas, floor: { w: fw, h: fh }, blockers: { pos: bpos, idx: bidx }, jobs: new Float32Array(jobs), resolve,
  };
}
