/** Turns the baked office files (office.json + office.bin) into geometry. */
import * as THREE from 'three';
import { t } from '@/i18n/index.ts';
import type { LightSrc, ScreenDef, SignDef } from '../model/ctx.ts';
import type { Region } from '../model/shell.ts';

interface Span { offset: number; length: number }
interface Extra { position: Span; color: Span; uv: Span; aux: Span; index: Span }
interface Manifest {
  version: number;
  region: Region;
  solid: { position: Span; normal: Span; color: Span; bake: Span; lm: Span; index: Span };
  atlas: { w: number; h: number; data: Span };
  glass: Extra; glow: Extra; screen: Extra; sign: Extra;
  floor: { w: number; h: number; data: Span };
  lights: LightSrc[];
  signs: SignDef[];
  screens: ScreenDef[];
  steam: [number, number, number][];
}

export interface OfficeAsset {
  region: Region;
  solid: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  screen: THREE.BufferGeometry;
  sign: THREE.BufferGeometry;
  floorMap: THREE.DataTexture;
  atlas: THREE.DataTexture;
  screens: ScreenDef[];
  lights: LightSrc[];
  signs: SignDef[];
  steam: [number, number, number][];
  dispose(): void;
}

export async function loadOffice(base = `${import.meta.env.BASE_URL}office/`): Promise<OfficeAsset> {
  const get = async (name: string) => {
    const r = await fetch(base + name, { cache: 'no-cache' });
    if (!r.ok) throw new Error(t('Could not read the office file: {name} ({status}). Run "node tools/bake-office.ts".', { name, status: r.status }));
    return r;
  };
  const [man, bin] = await Promise.all([get('office.json').then((r) => r.json() as Promise<Manifest>), get('office.bin').then((r) => r.arrayBuffer())]);
  const f32 = (s: Span) => new Float32Array(bin, s.offset, s.length);
  const u32 = (s: Span) => new Uint32Array(bin, s.offset, s.length);
  const u8 = (s: Span) => new Uint8Array(bin, s.offset, s.length);

  const solid = new THREE.BufferGeometry();
  solid.setAttribute('position', new THREE.BufferAttribute(f32(man.solid.position), 3));
  solid.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, man.solid.normal.offset, man.solid.normal.length), 4, true));
  solid.setAttribute('aColor', new THREE.BufferAttribute(u8(man.solid.color), 4, true));
  solid.setAttribute('aBake', new THREE.BufferAttribute(u8(man.solid.bake), 4, true));
  solid.setAttribute('aLm', new THREE.BufferAttribute(new Uint16Array(bin, man.solid.lm.offset, man.solid.lm.length), 2, true));
  solid.setIndex(new THREE.BufferAttribute(u32(man.solid.index), 1));

  const extra = (e: Extra) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(f32(e.position), 3));
    g.setAttribute('color', new THREE.BufferAttribute(f32(e.color), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(f32(e.uv), 2));
    g.setAttribute('aux', new THREE.BufferAttribute(f32(e.aux), 2));
    g.setIndex(new THREE.BufferAttribute(u32(e.index), 1));
    g.computeVertexNormals();
    return g;
  };

  const map = (m: { w: number; h: number; data: Span }) => {
    const t = new THREE.DataTexture(u8(m.data), m.w, m.h, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const floorMap = map(man.floor);
  const atlas = map(man.atlas);

  const asset: OfficeAsset = {
    region: man.region,
    solid,
    glass: extra(man.glass),
    glow: extra(man.glow),
    screen: extra(man.screen),
    sign: extra(man.sign),
    floorMap,
    atlas,
    screens: man.screens,
    lights: man.lights,
    signs: man.signs,
    steam: man.steam,
    dispose() {
      for (const g of [asset.solid, asset.glass, asset.glow, asset.screen, asset.sign]) g.dispose();
      floorMap.dispose();
      atlas.dispose();
    },
  };
  return asset;
}
