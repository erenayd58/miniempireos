/** Office materials: baked matte body, glass, emissive surfaces, screens. */
import * as THREE from 'three';
import { t } from '@/i18n/index.ts';
import { FLOOR_Y } from '../model/bake.constants.ts';
import type { OfficeAsset } from './asset.ts';
import type { Theme } from './themes.ts';

export interface Uniforms {
  uTime: { value: number };
  uLamp: { value: number };
  uAoTint: { value: THREE.Color };
  uGlow: { value: number };
  uNight: { value: number };
}
export const createUniforms = (): Uniforms => ({
  uTime: { value: 0 }, uLamp: { value: 0 }, uAoTint: { value: new THREE.Color() }, uGlow: { value: 1 }, uNight: { value: 0 },
});
export function applyTheme(u: Uniforms, t: Theme) {
  u.uLamp.value = t.lamp;
  u.uAoTint.value.setRGB(...t.aoTint);
  u.uGlow.value = t.glow;
  u.uNight.value = t.night;
}

const NOISE = /* glsl */ `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}`;

export function solidMaterial(asset: OfficeAsset, u: Uniforms): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  const { x0, z0, x1, z1 } = asset.region;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uFloor: { value: asset.floorMap },
      uAtlas: { value: asset.atlas },
      uRegion: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) },
      uLamp: u.uLamp, uAoTint: u.uAoTint,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aColor; attribute vec4 aBake; attribute vec2 aLm;
varying vec2 vLm;
varying vec4 vAlb; varying vec4 vBake; varying vec3 vW; varying float vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAlb = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a);
vBake = aBake; vLm = aLm; vW = position; vUp = normal.y;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uFloor; uniform sampler2D uAtlas; varying vec2 vLm; uniform vec4 uRegion; uniform float uLamp; uniform vec3 uAoTint;
varying vec4 vAlb; varying vec4 vBake; varying vec3 vW; varying float vUp;
${NOISE}`)
      .replace('#include <color_fragment>', `
diffuseColor.rgb = vAlb.rgb;
if (vAlb.a > 0.25 && vW.y < 0.01) {
  // wood grain
  vec2 q = vAlb.a > 0.75 ? vW.zx : vW.xz;
  float grain = vnoise(vec2(q.x * 2.2, q.y * 46.0)) * 0.65 + vnoise(vec2(q.x * 7.0, q.y * 130.0)) * 0.35;
  diffuseColor.rgb *= 0.87 + grain * 0.26;
} else {
  // hand-painted: a very light stain
  diffuseColor.rgb *= 0.975 + vnoise(vW.xz * 5.0 + vW.y * 7.0) * 0.05;
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
vec4 bk = vBake;
if (vLm.x + vLm.y > 0.0) bk = texture2D(uAtlas, vLm);
vec2 fuv = (vW.xz - uRegion.xy) / uRegion.zw;
if (vW.y < ${FLOOR_Y.toFixed(3)} && vW.y > -0.01 && vUp > 0.7) bk = texture2D(uFloor, fuv);
float ao = bk.a;
vec3 lamp = bk.rgb * bk.rgb * 4.0;
vec3 occ = mix(uAoTint, vec3(1.0), ao);
reflectedLight.indirectDiffuse *= occ;
reflectedLight.directDiffuse *= mix(vec3(1.0), occ, 0.4);
reflectedLight.indirectDiffuse += diffuseColor.rgb * lamp * uLamp * (0.45 + 0.55 * ao);`);
  };
  return m;
}

export function glassMaterial(u: Uniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uNight: u.uNight, uTime: u.uTime },
    vertexShader: `attribute vec2 aux; varying vec2 vUv; varying float vSky; varying vec3 vW;
void main() { vUv = uv; vSky = aux.x; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uNight; uniform float uTime; varying vec2 vUv; varying float vSky; varying vec3 vW;
${NOISE}
void main() {
  float d = vUv.x * 0.8 + vUv.y * 0.55;
  float streak = smoothstep(0.035, 0.0, abs(d - 0.52)) * 0.7 + smoothstep(0.015, 0.0, abs(d - 0.66)) * 0.5;
  if (vSky > 0.5) {
    vec3 day = mix(vec3(0.99, 0.87, 0.68), vec3(0.66, 0.80, 0.92), smoothstep(0.1, 0.95, vUv.y));
    // distant city skyline
    float col = floor(vUv.x * 11.0);
    float hgt = 0.14 + hash12(vec2(col, floor(vW.z))) * 0.24;
    float city = step(vUv.y, hgt);
    day = mix(day, vec3(0.62, 0.66, 0.72), city * 0.75);
    vec3 night = mix(vec3(0.20, 0.20, 0.39), vec3(0.07, 0.09, 0.22), vUv.y);
    night += step(0.985, hash12(floor(vUv * vec2(38.0, 30.0)) + floor(vW.z))) * (1.0 - city) * 0.55;
    night = mix(night, vec3(0.08, 0.09, 0.17), city);
    vec2 win = floor(vUv * vec2(33.0, 26.0));
    night += city * step(0.72, hash12(win + floor(vW.z))) * vec3(0.85, 0.62, 0.30) * step(0.3, fract(vUv.x * 33.0)) * step(0.35, fract(vUv.y * 26.0));
    vec3 c = mix(day, night, uNight) + streak * mix(0.16, 0.05, uNight);
    gl_FragColor = vec4(c, 1.0);
  } else {
    vec3 c = mix(vec3(0.84, 0.93, 0.95), vec3(0.45, 0.55, 0.8), uNight);
    float edge = smoothstep(0.012, 0.0, min(vUv.y, 1.0 - vUv.y));
    gl_FragColor = vec4(c, 0.12 + streak * 0.22 + edge * 0.3);
  }
}`,
  });
}

export function glowMaterial(u: Uniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: u.uGlow, uTime: u.uTime },
    side: THREE.DoubleSide,
    vertexShader: `attribute vec3 color; varying vec3 vC; varying vec3 vW;
void main() { vC = color; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uGlow; uniform float uTime; varying vec3 vC; varying vec3 vW;
${NOISE}
void main() {
  float k = uGlow;
  // green status lights blink
  if (vC.g > vC.r * 1.3) {
    float h = hash12(floor(vec2(vW.x * 31.0 + vW.z * 17.0, vW.y * 29.0)));
    k *= 0.35 + 0.9 * step(0.32, fract(h * 9.0 + uTime * (0.3 + h)));
  }
  gl_FragColor = vec4(vC * min(k, 1.0) + max(k - 1.0, 0.0) * vC * 0.45, 1.0);
}`,
  });
}

/** Per-screen state: -1 default, 0 off, others SCREEN_MODE. Only real work turns one on. */
export const MAX_SCREENS = 160;
export function screenMaterial(u: Uniforms, state: { value: Float32Array }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: u.uTime, uNight: u.uNight, uState: state },
    vertexShader: `attribute vec2 aux; varying vec2 vUv; varying vec2 vAux;
void main() { vUv = uv; vAux = aux; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uNight; uniform float uState[${MAX_SCREENS}]; varying vec2 vUv; varying vec2 vAux;
${NOISE}
vec3 pal(float h) {
  if (h < 0.25) return vec3(0.95, 0.72, 0.35);
  if (h < 0.45) return vec3(0.45, 0.80, 0.76);
  if (h < 0.62) return vec3(0.91, 0.55, 0.42);
  if (h < 0.78) return vec3(0.62, 0.79, 0.50);
  return vec3(0.78, 0.81, 0.88);
}
float box(vec2 p, vec2 a, vec2 b) { vec2 s = step(a, p) * step(p, b); return s.x * s.y; }
void main() {
  float id = floor(vAux.x + 0.5), mode = floor(vAux.y + 0.5);
  float over = uState[int(id)];
  if (over >= 0.0) mode = floor(over + 0.5);
  vec2 p = vec2(vUv.x, 1.0 - vUv.y);
  vec3 c = vec3(0.13, 0.155, 0.205);
  if (mode == 0.0) {
    c = vec3(0.085, 0.095, 0.125);
  } else if (mode == 1.0 || mode == 6.0) {
    // idle image: calm gradient and a studio mark in the middle; no motion
    c = mix(vec3(0.15, 0.20, 0.27), vec3(0.20, 0.34, 0.36), p.y);
    c = mix(c, vec3(0.89, 0.66, 0.23), box(p, vec2(0.44, 0.40), vec2(0.50, 0.60)));
    c = mix(c, vec3(0.80, 0.42, 0.27), box(p, vec2(0.51, 0.48), vec2(0.57, 0.60)));
  } else if (mode == 2.0 || mode == 7.0) {
    // code or shell: line by line, drifting slightly
    float rows = mode == 7.0 ? 11.0 : 13.0;
    float scroll = floor(uTime * (mode == 7.0 ? 1.1 : 0.45) + id * 3.0);
    float fy = p.y * rows, line = floor(fy), l = line + scroll + id * 37.0;
    float side = mode == 2.0 ? 0.2 : 0.02;
    if (mode == 2.0 && p.x < side) c = vec3(0.10, 0.12, 0.165);
    if (mode == 2.0 && p.x > 0.03 && p.x < side - 0.04 && fract(fy) > 0.3 && fract(fy) < 0.62) c = mix(c, pal(hash12(vec2(floor(line * 0.7), id))), step(p.x, 0.05 + hash12(vec2(line, id)) * 0.1) * 0.7);
    float indent = side + 0.05 + floor(hash12(vec2(l, 2.0)) * 3.0) * 0.06;
    float len = 0.15 + hash12(vec2(l, 5.0)) * 0.55;
    if (line == rows - 2.0) len *= fract(uTime * 0.6 + id);
    float x = p.x - indent;
    float word = floor(x * 14.0 + hash12(vec2(l, 7.0)) * 3.0);
    float gapw = step(0.14, fract(x * 14.0 + hash12(vec2(l, 7.0)) * 3.0));
    if (x > 0.0 && x < len && fract(fy) > 0.3 && fract(fy) < 0.68 && hash12(vec2(l, 9.0)) > 0.14) {
      vec3 tc = mode == 7.0 ? (hash12(vec2(l, 3.0)) > 0.8 ? vec3(0.95, 0.72, 0.35) : vec3(0.55, 0.84, 0.62)) : pal(hash12(vec2(word, l)));
      c = mix(c, tc, gapw * 0.92);
    }
    if (line == rows - 2.0 && x > len && x < len + 0.025 && step(0.5, fract(uTime * 1.6)) > 0.5) c = vec3(0.9);
    if (p.y < 0.07) c = vec3(0.20, 0.23, 0.30);
  } else if (mode == 8.0) {
    // design tool: canvas and layers
    c = vec3(0.90, 0.88, 0.84);
    if (p.x < 0.17) { c = vec3(0.20, 0.22, 0.29); if (fract(p.y * 9.0) < 0.35 && p.x > 0.04 && p.x < 0.13) c = vec3(0.55, 0.58, 0.66); }
    if (p.y < 0.1) c = vec3(0.16, 0.18, 0.24);
    c = mix(c, vec3(0.20, 0.50, 0.52), box(p, vec2(0.25, 0.2), vec2(0.62, 0.62)));
    c = mix(c, vec3(0.89, 0.66, 0.23), box(p, vec2(0.66, 0.2), vec2(0.93, 0.42)));
    c = mix(c, vec3(0.80, 0.42, 0.27), step(length((p - vec2(0.79, 0.68)) * vec2(1.5, 1.0)), 0.16));
    c = mix(c, vec3(0.97, 0.95, 0.9), box(p, vec2(0.3, 0.7), vec2(0.62, 0.74)) + box(p, vec2(0.3, 0.8), vec2(0.52, 0.84)));
    vec2 cur = vec2(0.5 + sin(uTime * 0.7 + id) * 0.22, 0.5 + cos(uTime * 0.53 + id) * 0.2);
    c = mix(c, vec3(0.12), step(length((p - cur) * vec2(1.6, 1.0)), 0.028));
  } else if (mode == 4.0) {
    float i = floor(p.x * 9.0);
    float h = 0.25 + 0.45 * vnoise(vec2(i * 1.7, uTime * 0.25 + id));
    if (fract(p.x * 9.0) > 0.25 && p.y > 0.92 - h && p.y < 0.92) c = pal(fract(i * 0.23));
    if (p.y > 0.08 && p.y < 0.13 && p.x > 0.08 && p.x < 0.55) c = vec3(0.85);
  } else {
    c = vec3(0.93, 0.9, 0.84);
    if (fract(p.y * 10.0) < 0.3 && p.x > 0.1 && p.x < 0.4 + hash12(vec2(floor(p.y * 10.0), id)) * 0.5) c = vec3(0.35, 0.34, 0.36);
  }
  // soft reflection on the glass
  c += smoothstep(0.55, 0.0, p.x * 0.7 + p.y) * 0.07;
  gl_FragColor = vec4(c * mix(0.96, 1.05, uNight), 1.0);
}`,
  });
}

/** Single texture atlas for sign text. `paint()` redraws it in the current language (the baked text is the English source). */
export function signAtlas(asset: OfficeAsset): { texture: THREE.CanvasTexture; geometry: THREE.BufferGeometry; paint(): void; setLabels(labels: Map<string, string | null>): void } {
  /** Baked sign text -> text to show instead (department names), or null for a room nobody uses. */
  let labels = new Map<string, string | null>();
  const n = Math.max(1, asset.signs.length);
  const cw = 640, ch = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch * n;
  const g = canvas.getContext('2d')!;
  const paint = () => {
    g.clearRect(0, 0, cw, ch * n);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#F6F0E4';
    for (const s of asset.signs) {
      const text = labels.has(s.text) ? (labels.get(s.text) ?? t('Open desks')) : t(s.text);
      let size = 76;
      do { g.font = `700 ${size}px Inter, "Segoe UI", system-ui, sans-serif`; size -= 2; } while (g.measureText(text).width > cw - 48);
      g.fillText(text, cw / 2, ch * s.index + ch / 2 + 3);
    }
    texture.needsUpdate = true;
  };
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const geometry = asset.sign.clone();
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const aux = geometry.getAttribute('aux') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (aux.getX(i) + 1 - uv.getY(i)) / n);
  paint();
  return { texture, geometry, paint, setLabels: (next) => { labels = next; paint(); } };
}
