/** Atmosphere: lamp halos, window light shafts, mug steam, the model's soft shadow underneath. */
import * as THREE from 'three';
import { WALLS } from '../layout.ts';
import type { OfficeAsset } from './asset.ts';
import type { Uniforms } from './materials.ts';

/** Soft warm halo around lamps: a single draw call, camera-facing quads. */
export function halos(asset: OfficeAsset, strength: { value: number }): THREE.Mesh {
  const src = asset.lights.filter((l) => l.intensity >= 0.85);
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(src.flatMap((l) => [l.x, l.y - 0.06, l.z, l.intensity > 1.2 ? 1.5 : 0.95])), 4));
  g.instanceCount = src.length;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uStrength: strength },
    vertexShader: `attribute vec4 iPos; varying vec2 vP;
void main() { vP = position.xy * 2.0; vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); mv.xy += position.xy * iPos.w; mv.z += 0.45; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uStrength; varying vec2 vP;
void main() { float d = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(vec3(1.0, 0.68, 0.34), d * d * d * uStrength); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

/** Light shaft falling to the floor from the west window (daytime only). */
export function windowShafts(asset: OfficeAsset, sunDir: THREE.Vector3, strength: { value: number }, uTime: { value: number }): THREE.Mesh | null {
  const { region } = asset;
  const dir = sunDir.clone().normalize().negate();
  if (dir.y >= -0.05) return null;
  const pos: number[] = [], k: number[] = [], idx: number[] = [];
  for (const w of WALLS) {
    if (w.kind !== 'outer' || w.x0 !== w.x1 || Math.abs(w.x0 - region.x0) > 0.01) continue;
    for (const o of w.openings) {
      if (o.type !== 'window' || o.at < region.z0 || o.at > region.z1) continue;
      const sill = o.sill ?? 0.9, top = sill + (o.h ?? 1.5) - 0.25;
      const corners = [[o.at - o.w / 2 + 0.08, sill], [o.at + o.w / 2 - 0.08, sill], [o.at + o.w / 2 - 0.08, top], [o.at - o.w / 2 + 0.08, top]] as const;
      const base = pos.length / 3;
      for (const [z, y] of corners) { pos.push(w.x0, y, z); k.push(1); }
      for (const [z, y] of corners) { const t = y / -dir.y; pos.push(w.x0 + dir.x * t, 0.02, z + dir.z * t); k.push(0); }
      for (let i = 0; i < 4; i++) {
        const a = base + i, b = base + ((i + 1) % 4);
        idx.push(a, b, b + 4, a, b + 4, a + 4);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uStrength: strength, uTime },
    vertexShader: `attribute float k; varying float vK; varying vec3 vW;
void main() { vK = k; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uStrength; uniform float uTime; varying float vK; varying vec3 vW;
void main() {
  float band = 0.8 + 0.2 * sin(vW.z * 9.0 + vW.y * 4.0 + uTime * 0.25);
  gl_FragColor = vec4(vec3(1.0, 0.82, 0.55), uStrength * (0.1 + 0.9 * vK * vK) * band);
}`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 2;
  return mesh;
}

/** Hot drink steam. */
export function steam(asset: OfficeAsset, u: Uniforms): THREE.Mesh {
  const pts: number[] = [];
  asset.steam.forEach((p, i) => { for (let j = 0; j < 3; j++) pts.push(p[0], p[1], p[2], (i * 0.37 + j / 3) % 1); });
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pts), 4));
  g.instanceCount = pts.length / 4;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: u.uTime, uNight: u.uNight },
    vertexShader: `attribute vec4 iPos; uniform float uTime; varying vec2 vP; varying float vA;
void main() {
  float t = fract(uTime * 0.28 + iPos.w);
  vec4 mv = viewMatrix * vec4(iPos.xyz + vec3(sin(t * 6.0 + iPos.w * 20.0) * 0.025, t * 0.24, 0.0), 1.0);
  mv.xy += position.xy * vec2(0.05, 0.1) * (0.6 + t);
  vP = position.xy * 2.0; vA = sin(t * 3.14159);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uNight; varying vec2 vP; varying float vA;
void main() { float d = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(mix(vec3(1.0), vec3(0.75, 0.75, 0.9), uNight), d * vA * 0.3); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** Soft shadow the model casts on the ground. */
export function dropShadow(asset: OfficeAsset, strength: { value: number }): THREE.Mesh {
  const { x0, z0, x1, z1 } = asset.region;
  const w = x1 - x0 + 1.1, d = z1 - z0 + 1.1, soft = 1.6;
  const g = new THREE.PlaneGeometry(w + soft * 2, d + soft * 2);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uStrength: strength, uHalf: { value: new THREE.Vector2(w / 2, d / 2) }, uSize: { value: new THREE.Vector2(w + soft * 2, d + soft * 2) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uStrength; uniform vec2 uHalf; uniform vec2 uSize; varying vec2 vUv;
void main() {
  vec2 q = abs((vUv - 0.5) * uSize) - uHalf + 0.3;
  float dist = length(max(q, 0.0)) - 0.3;
  float a = 1.0 - smoothstep(-0.35, ${soft.toFixed(2)}, dist);
  gl_FragColor = vec4(0.13, 0.09, 0.08, a * a * uStrength);
}`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set((x0 + x1) / 2 + 0.45, -0.63, (z0 + z1) / 2 - 0.15);
  mesh.renderOrder = -1;
  return mesh;
}
