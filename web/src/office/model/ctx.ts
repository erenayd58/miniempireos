import * as THREE from 'three';
import { MeshBuilder, type RGB, type Vec3 } from './builder.ts';

export interface LightSrc { x: number; y: number; z: number; color: RGB; radius: number; intensity: number }
export interface ScreenDef { id: number; mode: number; owner?: string; kind: string }
export interface SignDef { text: string; color: string; index: number }

/** Screen modes: hard-coded; the same numbers are used by the shell and the runtime. */
export const SCREEN_MODE = { off: 0, desktop: 1, code: 2, doc: 3, chart: 4, map: 5, wall: 6, term: 7, design: 8, board: 9 } as const;

export interface AgentInfo { id: string; name: string; dept: string; deskProp: string; accent: string; deptColor: string }

/** Context that keeps all builders in the same local frame. */
export class Ctx {
  /** Matte body: single material, vertex color + baked AO/light. */
  solid = new MeshBuilder();
  /** Glass with slight reflection. */
  glass = new MeshBuilder();
  /** Emissive surfaces: lamp domes, LEDs, window light. */
  glow = new MeshBuilder();
  /** Screens: identity and default mode live in aux. */
  screen = new MeshBuilder();
  /** Sign text: atlas UV. */
  sign = new MeshBuilder();
  lights: LightSrc[] = [];
  screens: ScreenDef[] = [];
  signs: SignDef[] = [];
  /** Steam-emitting points (mug, machine). */
  steam: Vec3[] = [];
  /** Obstacles that affect floor AO but are not drawn themselves are not needed; the body is enough. */
  agents = new Map<string, AgentInfo>();
  deptColors: Record<string, string> = {};

  private all(): MeshBuilder[] { return [this.solid, this.glass, this.glow, this.screen, this.sign]; }
  push() { for (const b of this.all()) b.push(); return this; }
  pop() { for (const b of this.all()) b.pop(); return this; }
  move(x: number, y: number, z: number) { for (const b of this.all()) b.move(x, y, z); return this; }
  yaw(a: number) { for (const b of this.all()) b.yaw(a); return this; }
  pitch(a: number) { for (const b of this.all()) b.pitch(a); return this; }
  roll(a: number) { for (const b of this.all()) b.roll(a); return this; }
  at(x: number, y: number, z: number, yaw: number, fn: () => void) {
    this.push().move(x, y, z).yaw(yaw);
    fn();
    return this.pop();
  }
  /** Converts a point in the current local frame to world coordinates. */
  world(p: Vec3): Vec3 {
    const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(this.solid.matrix);
    return [v.x, v.y, v.z];
  }
  light(p: Vec3, color: RGB, radius = 3, intensity = 1) {
    const [x, y, z] = this.world(p);
    this.lights.push({ x, y, z, color, radius, intensity });
  }
  addScreen(mode: number, kind: string, owner?: string): ScreenDef {
    const s = { id: this.screens.length, mode, owner, kind };
    this.screens.push(s);
    return s;
  }
  signIndex(text: string, color: string): number {
    const hit = this.signs.find((s) => s.text === text && s.color === color);
    if (hit) return hit.index;
    const s = { text, color, index: this.signs.length };
    this.signs.push(s);
    return s.index;
  }
}
