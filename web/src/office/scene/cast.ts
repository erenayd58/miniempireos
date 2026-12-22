/**
 * The roster in the scene: one SkinnedMesh per agent, swivel chairs, contact shadows and hand-held items.
 * Poses are procedural; bone angles ease toward the target (at least 200 ms transition).
 */
import * as THREE from 'three';
import type { AgentProfile, AgentId, Department } from '../../../../core/types.ts';
import type { OfficeAssignment } from '../assign.ts';
import { SEATS } from '../layout.ts';
import { BONES, buildCharacter, JOINTS, PARENT, type BoneName } from '../model/character.ts';
import { mix, rgbHex, type MeshBuilder } from '../model/builder.ts';
import { C } from '../model/palette.ts';
import { Ctx } from '../model/ctx.ts';
import { mug, swivelChair } from '../model/furniture.ts';
import type { Actor, Motion } from '../sim/director.ts';
import type { OfficeAsset } from './asset.ts';
import type { Theme } from './themes.ts';

/** Converts sRGB vertex-color builder output into the linear-color geometry three expects. */
function geometry(pos: ArrayLike<number>, nrm: ArrayLike<number>, col: ArrayLike<number>, idx: ArrayLike<number>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(pos), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(nrm), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(col, (v) => Math.pow(v, 2.2)), 3));
  g.setIndex(Array.from(idx));
  return g;
}
const fromBuilder = (b: MeshBuilder) => geometry(b.pos, b.nrm, b.col, b.idx);

interface Rig {
  group: THREE.Group;
  mesh: THREE.SkinnedMesh;
  bones: Record<BoneName, THREE.Bone>;
  lamp: { value: THREE.Color };
  angles: Float32Array;
  hipsY: number;
  cup: THREE.Mesh;
  book: THREE.Mesh;
  seed: number;
}

const HEAD_SCALE = 1.15;
const N = BONES.length;
const target = new Float32Array(N * 3);
const set = (bone: BoneName, x: number, y = 0, z = 0) => { const i = BONES.indexOf(bone) * 3; target[i] = x; target[i + 1] = y; target[i + 2] = z; };
const HIPS = JOINTS.hips[1];

/** Bone angles of a pose; returns the hip height. */
function poseTargets(a: Actor, t: number, atLibrary: boolean): number {
  target.fill(0);
  const seated = a.sit > 0.5;
  let hips = HIPS;
  const breathe = Math.sin(t * 1.8) * 0.018;
  set('chest', breathe);
  set('armL', 0, 0, 0.09);
  set('armR', 0, 0, -0.09);
  set('foreL', -0.12);
  set('foreR', -0.12);
  if (a.pose === 'walk') {
    const p = a.stride, s = Math.sin(p), c = Math.cos(p);
    set('thighL', -s * 0.6); set('thighR', s * 0.6);
    set('shinL', Math.max(0, c) * 0.95 + 0.05); set('shinR', Math.max(0, -c) * 0.95 + 0.05);
    set('armL', s * 0.5, 0, 0.1); set('armR', -s * 0.5, 0, -0.1);
    set('foreL', -0.35); set('foreR', -0.35);
    set('chest', 0.07, s * 0.09);
    set('head', -0.03, -s * 0.05);
    return HIPS + Math.abs(c) * 0.028 - 0.012;
  }
  if (seated) {
    const thigh = a.seatHeight > 0.5 ? -1.05 : -1.34;
    hips = a.seatHeight + 0.072;
    set('thighL', thigh, 0, 0.06); set('thighR', thigh, 0, -0.06);
    set('shinL', -thigh); set('shinR', -thigh);
    set('chest', 0.04 + breathe);
    set('armL', -0.3, 0, 0.1); set('armR', -0.3, 0, -0.1);
    set('foreL', -0.95, 0, -0.18); set('foreR', -0.95, 0, 0.18);
  }
  switch (a.pose) {
    case 'type': {
      const k = t * 14;
      // hands just above the keyboard; keystrokes only move upward (never into the desk)
      set('chest', 0.14 + breathe);
      set('head', 0.07 + Math.sin(t * 0.7) * 0.03, Math.sin(t * 0.43) * 0.12);
      set('armL', -1.0, 0, 0.04); set('armR', -1.0, 0, -0.04);
      set('foreL', -1.3 - Math.max(0, Math.sin(k)) * 0.1, 0, -0.14); set('foreR', -1.3 - Math.max(0, Math.sin(k + 2.6)) * 0.1, 0, 0.14);
      break;
    }
    case 'read':
      if (atLibrary) {
        // book in hand
        set('chest', 0.06 + breathe);
        set('head', 0.26, Math.sin(t * 0.6) * 0.07);
        set('armL', -0.45, 0, 0.04); set('armR', -0.45, 0, -0.04);
        set('foreL', -1.5, 0, -0.3); set('foreR', -1.5 + (Math.sin(t * 0.35) > 0.97 ? -0.2 : 0), 0, 0.3);
      } else {
        set('chest', 0.24 + breathe);
        set('head', 0.04, Math.sin(t * 0.8) * 0.16);
        set('armL', -0.95, 0, 0.12); set('foreL', -1.35, 0, -0.3);
        set('armR', -1.02 + Math.sin(t * 1.3) * 0.04, 0, -0.12); set('foreR', -1.25, 0, Math.sin(t * 2.1) * 0.08);
      }
      break;
    case 'talk':
      set('head', Math.sin(t * 3.1) * 0.08, Math.sin(t * 1.1) * 0.28, Math.sin(t * 0.9) * 0.05);
      set('armR', -0.55 + Math.sin(t * 3.7) * 0.22, 0, -0.35 + Math.sin(t * 2.3) * 0.12);
      set('foreR', -1.25 + Math.sin(t * 4.9) * 0.3);
      if (!seated) { set('armL', -0.15, 0, 0.14); set('foreL', -0.5); }
      break;
    case 'listen':
      set('head', Math.max(0, Math.sin(t * 1.9)) * 0.05, Math.sin(t * 0.45) * 0.35);
      // listening: hands in lap, under the desk
      set('armL', -0.28, 0, 0.06); set('armR', -0.28, 0, -0.06);
      set('foreL', -0.95, 0, -0.3); set('foreR', -0.95, 0, 0.3);
      break;
    case 'wait':
      // raises a hand: waiting for a reply from the user
      set('head', -0.1, Math.sin(t * 0.8) * 0.2);
      set('armR', -0.2, 0, -2.55);
      set('foreR', 0, 0, -0.3 + Math.sin(t * 5) * 0.22);
      break;
    case 'coffee': {
      const sip = Math.pow(Math.max(0, Math.sin(t * 0.55)), 6);
      set('head', -0.12 * sip, Math.sin(t * 0.37) * 0.25 * (1 - sip));
      set('armR', -0.35 - 0.55 * sip, 0, -0.08 + 0.02 * sip);
      set('foreR', -1.45 - 0.75 * sip, 0, 0.28 * sip);
      break;
    }
    case 'play': {
      const j = Math.sin(t * 7) * Math.max(0, Math.sin(t * 0.9));
      set('chest', 0.22, j * 0.08);
      set('head', 0.2);
      set('armL', -0.62 + j * 0.16, 0, 0.12); set('armR', -0.62 - j * 0.16, 0, -0.12);
      set('foreL', -0.85); set('foreR', -0.85);
      break;
    }
    case 'browse': {
      const reach = Math.pow(Math.max(0, Math.sin(t * 0.5)), 3);
      set('head', -0.08 - 0.1 * reach, Math.sin(t * 0.33) * 0.3);
      set('armR', -0.3 - 1.7 * reach, 0, -0.1);
      set('foreR', -0.35);
      break;
    }
    case 'sit':
      set('head', 0, Math.sin(t * 0.33) * 0.35);
      break;
    case 'stand':
      set('head', 0, Math.sin(t * 0.29) * 0.4);
      break;
  }
  return hips;
}

function characterMaterial(lamp: { value: THREE.Color }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLampLocal = lamp;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLampLocal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.indirectDiffuse += diffuseColor.rgb * uLampLocal;
reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.16 * pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.0);`);
  };
  m.customProgramCacheKey = () => 'ofis-karakter';
  return m;
}

export interface Cast {
  group: THREE.Group;
  triangles: number;
  update(motion: Motion, dt: number, time: number, theme: Theme): void;
  /** Center of the character's torso (world). */
  anchor(id: AgentId, out: THREE.Vector3, y?: number): THREE.Vector3 | null;
  dispose(): void;
}

export function createCast(agents: AgentProfile[], departments: Department[], asset: OfficeAsset, assignment: OfficeAssignment): Cast {
  const group = new THREE.Group();
  const rigs = new Map<AgentId, Rig>();
  const disposables: { dispose(): void }[] = [];
  let triangles = 0;
  const colorOf = (dept: string) => departments.find((d) => d.id === dept)?.color ?? '#8FA693';

  // hand-held items
  const prop = (fn: (ctx: Ctx) => void) => { const ctx = new Ctx(); ctx.solid.jitter = 0; fn(ctx); const g = fromBuilder(ctx.solid); disposables.push(g); return g; };
  const cupGeo = prop((ctx) => mug(ctx, 0, -0.045, 0, C.terracotta, Math.PI));
  const bookGeo = prop((ctx) => {
    for (const s of [-1, 1]) {
      ctx.solid.push().move(s * 0.062, 0, 0).roll(s * 0.22);
      ctx.solid.box([0, 0, 0], [0.125, 0.016, 0.18], C.teal, { bottom: true });
      ctx.solid.box([0, 0.012, 0], [0.11, 0.008, 0.165], C.paper);
      ctx.solid.pop();
    }
  });
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(propMat);

  agents.forEach((agent, n) => {
    const data = buildCharacter(agent.look);
    const g = geometry(data.pos, data.nrm, data.col, data.idx);
    const count = data.bone.length;
    const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { skinIndex[i * 4] = data.bone[i]!; skinWeight[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    triangles += data.idx.length / 3;

    const bones = {} as Record<BoneName, THREE.Bone>;
    for (const name of BONES) {
      const bone = new THREE.Bone();
      const parent = PARENT[name];
      const p = JOINTS[name], q = parent ? JOINTS[parent] : [0, 0, 0];
      bone.position.set(p[0] - q[0]!, p[1] - q[1]!, p[2] - q[2]!);
      bones[name] = bone;
      // art direction: about 2.6 heads tall (grows around the neck; accessories scale with it)
      if (name === 'head') bone.scale.setScalar(HEAD_SCALE);
      if (parent) bones[parent].add(bone);
    }
    const lamp = { value: new THREE.Color() };
    const material = characterMaterial(lamp);
    const mesh = new THREE.SkinnedMesh(g, material);
    mesh.add(bones.hips);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(BONES.map((b) => bones[b])));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const cup = new THREE.Mesh(cupGeo, propMat);
    cup.position.set(-0.012, -0.17, 0.045);
    const book = new THREE.Mesh(bookGeo, propMat);
    book.position.set(0.168, -0.17, 0.035);
    book.rotation.set(1.3, 0, 0);
    cup.visible = book.visible = false;
    bones.foreR.add(cup);
    bones.foreR.add(book);

    const holder = new THREE.Group();
    holder.add(mesh);
    group.add(holder);
    disposables.push(g, material, mesh.skeleton);
    rigs.set(agent.id, { group: holder, mesh, bones, lamp, angles: new Float32Array(N * 3), hipsY: HIPS, cup, book, seed: n * 1.7 });
  });

  // ---------------------------------------------------------------- swivel chairs
  const chairCtx = new Ctx();
  chairCtx.solid.jitter = 0;
  swivelChair(chairCtx, '#E9E2D6', C.charcoalLight);
  const chairGeo = fromBuilder(chairCtx.solid);
  const chairMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chairSeats = SEATS.filter((s) => s.chair);
  const chairs = new THREE.InstancedMesh(chairGeo, chairMat, chairSeats.length);
  const tint = new THREE.Color();
  chairSeats.forEach((s, i) => {
    const agent = agents.find((a) => a.id === (s.agent ? assignment.occupant.get(s.agent) : undefined));
    const hue = agent ? colorOf(agent.department) : s.room === 'board' ? '#8C5A3C' : s.room === 'owner' ? '#C8643C' : s.room === 'library' ? '#5F7F9E' : '#4C8A86';
    chairs.setColorAt(i, tint.set(rgbHex(mix(hue, C.charcoal, 0.2))));
  });
  chairs.castShadow = true;
  chairs.receiveShadow = true;
  chairs.frustumCulled = false;
  group.add(chairs);
  disposables.push(chairGeo, chairMat, chairs);
  triangles += (chairGeo.index!.count / 3) * chairSeats.length;

  // ---------------------------------------------------------------- contact shadow
  const blobGeo = new THREE.PlaneGeometry(0.66, 0.66);
  blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; void main() { float d = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(0.12, 0.08, 0.07, d * d * 0.62); }',
  });
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, agents.length);
  blobs.frustumCulled = false;
  blobs.renderOrder = 1;
  group.add(blobs);
  disposables.push(blobGeo, blobMat, blobs);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const floor = asset.floorMap.image as { data: Uint8Array; width: number; height: number };
  const { x0, z0, x1, z1 } = asset.region;

  return {
    group,
    triangles,
    update(motion, dt, time, theme) {
      let i = 0;
      for (const [id, rig] of rigs) {
        const a = motion.actors.get(id);
        rig.group.visible = !!a;
        if (!a) { m.makeScale(0, 0, 0); blobs.setMatrixAt(i++, m); continue; }
        const t = time + rig.seed;
        const hips = poseTargets(a, t, a.place.startsWith('library'));
        const k = 1 - Math.exp(-dt * (a.pose === 'walk' ? 20 : 11));
        for (let j = 0; j < N * 3; j++) rig.angles[j]! += (target[j]! - rig.angles[j]!) * k;
        rig.hipsY += (hips - rig.hipsY) * (1 - Math.exp(-dt * 14));
        BONES.forEach((name, b) => rig.bones[name].rotation.set(rig.angles[b * 3]!, rig.angles[b * 3 + 1]!, rig.angles[b * 3 + 2]!));
        rig.bones.hips.position.y = rig.hipsY;
        rig.group.position.set(a.x, 0, a.z);
        rig.group.rotation.y = a.yaw;
        rig.cup.visible = a.pose === 'coffee';
        rig.book.visible = a.pose === 'read' && a.place.startsWith('library');
        // the baked lamp light at its position also falls on the character
        const fx = Math.min(floor.width - 1, Math.max(0, Math.floor(((a.x - x0) / (x1 - x0)) * floor.width)));
        const fz = Math.min(floor.height - 1, Math.max(0, Math.floor(((a.z - z0) / (z1 - z0)) * floor.height)));
        const o = (fz * floor.width + fx) * 4;
        const lamp = (v: number) => (v / 255) ** 2 * 4 * theme.lamp * 0.9 + theme.night * 0.05;
        rig.lamp.value.setRGB(lamp(floor.data[o]!), lamp(floor.data[o + 1]!), lamp(floor.data[o + 2]!));
        m.compose(p.set(a.x, 0.028, a.z), q.identity(), one);
        blobs.setMatrixAt(i++, m);
      }
      blobs.instanceMatrix.needsUpdate = true;
      chairSeats.forEach((s, j) => {
        m.compose(p.set(s.x, 0, s.z), q.setFromAxisAngle(up, motion.chairs.get(s.id) ?? s.yaw), one);
        chairs.setMatrixAt(j, m);
      });
      chairs.instanceMatrix.needsUpdate = true;
    },
    anchor(id, out, y) {
      const rig = rigs.get(id);
      if (!rig || !rig.group.visible) return null;
      return out.set(rig.group.position.x, y ?? rig.hipsY + 0.3, rig.group.position.z);
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
