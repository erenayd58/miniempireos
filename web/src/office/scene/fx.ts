/** Event effects: envelope or task card along a curved light trail, confetti at the desk. Triggered only by incoming events. */
import * as THREE from 'three';

export type Token = 'letter' | 'card';

interface Flight { curve: THREE.QuadraticBezierCurve3; trail: THREE.Mesh; token: THREE.Group; t: number; dur: number; head: { value: number }; fade: { value: number } }

export interface Effects {
  group: THREE.Group;
  fly(from: THREE.Vector3, to: THREE.Vector3, color: string, token: Token): void;
  confetti(at: THREE.Vector3): void;
  /** `zoom` pixels/meter: in the far view the envelope, card and confetti grow. */
  update(dt: number, camera: THREE.Camera, zoom: number): void;
  clear(): void;
  dispose(): void;
}

const MAX_FLIGHTS = 8;
const PIECES = 270;
const COLORS = ['#C8643C', '#E2A93B', '#1F6F78', '#79A96A', '#D98E86', '#7C8CF8'];

export function createEffects(): Effects {
  const group = new THREE.Group();
  const flights: Flight[] = [];
  const cardGeo = new THREE.BoxGeometry(0.34, 0.24, 0.02);
  const flapGeo = new THREE.BufferGeometry();
  flapGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0.12, 0.012, 0, -0.015, 0.012, 0.17, 0.12, 0.012], 3));
  flapGeo.setIndex([0, 1, 2]);
  const lineGeo = new THREE.BoxGeometry(0.22, 0.022, 0.006);
  const paper = new THREE.MeshBasicMaterial({ color: '#F6F0E4' });
  const flapMat = new THREE.MeshBasicMaterial({ color: '#D9CBB2', side: THREE.DoubleSide });
  const lineMats = new Map<string, THREE.MeshBasicMaterial>();
  const lineMat = (c: string) => { let m = lineMats.get(c); if (!m) lineMats.set(c, (m = new THREE.MeshBasicMaterial({ color: c }))); return m; };

  const confettiGeo = new THREE.PlaneGeometry(0.11, 0.07);
  const confettiMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, PIECES);
  confettiMesh.frustumCulled = false;
  const tint = new THREE.Color();
  const bits = Array.from({ length: PIECES }, (_, i) => { confettiMesh.setColorAt(i, tint.set(COLORS[i % COLORS.length]!)); return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), s: new THREE.Vector3(), life: 0 }; });
  let cursor = 0;
  confettiMesh.visible = false;
  group.add(confettiMesh);

  const remove = (f: Flight) => {
    group.remove(f.trail, f.token);
    f.trail.geometry.dispose();
    (f.trail.material as THREE.Material).dispose();
  };

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), zero = new THREE.Matrix4().makeScale(0, 0, 0), size = new THREE.Vector3(1, 1, 1);

  return {
    group,
    fly(from, to, color, token) {
      if (flights.length >= MAX_FLIGHTS) remove(flights.shift()!);
      const dist = from.distanceTo(to);
      const mid = from.clone().add(to).multiplyScalar(0.5);
      mid.y += 1.2 + Math.min(4, dist * 0.18);
      const curve = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
      const head = { value: 0 }, fade = { value: 1 };
      const trail = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 48, 0.055, 6),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false,
          uniforms: { uHead: head, uFade: fade, uColor: { value: new THREE.Color(color) } },
          vertexShader: 'varying float vU; void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform float uHead; uniform float uFade; uniform vec3 uColor; varying float vU;
void main() { if (vU > uHead) discard; float a = smoothstep(uHead - 0.55, uHead, vU); gl_FragColor = vec4(uColor + a * 0.25, (0.35 + a * 0.65) * uFade);
#include <colorspace_fragment>
}`,
        }),
      );
      trail.renderOrder = 5;
      const t = new THREE.Group();
      t.add(new THREE.Mesh(cardGeo, paper));
      if (token === 'letter') {
        t.add(new THREE.Mesh(flapGeo, flapMat));
        const seal = new THREE.Mesh(lineGeo, lineMat(color));
        seal.scale.set(0.28, 2.4, 1);
        seal.position.set(0, -0.015, 0.016);
        t.add(seal);
      } else {
        for (const [y, w] of [[0.07, 1.25], [0, 1], [-0.055, 0.75]] as const) {
          const line = new THREE.Mesh(lineGeo, lineMat(color));
          line.scale.set(w, y === 0.07 ? 2 : 1, 1);
          line.position.set(-0.11 * (1 - w) * 0.5, y, 0.014);
          t.add(line);
        }
      }
      group.add(trail, t);
      flights.push({ curve, trail, token: t, t: 0, dur: 1.1 + Math.min(1.2, dist * 0.05), head, fade });
    },
    confetti(at) {
      for (let i = 0; i < 90; i++) {
        const bit = bits[cursor++ % PIECES]!;
        const a = Math.random() * Math.PI * 2, r = 1.1 + Math.random() * 2.2;
        bit.p.copy(at);
        bit.v.set(Math.cos(a) * r, 1.6 + Math.random() * 1.8, Math.sin(a) * r);
        bit.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        bit.s.set(1, 1, 1);
        bit.life = 1.5 + Math.random() * 0.6;
      }
      confettiMesh.visible = true;
    },
    update(dt, camera, zoom) {
      const far = Math.min(2.4, Math.max(1, 80 / zoom));
      for (let i = flights.length - 1; i >= 0; i--) {
        const f = flights[i]!;
        f.t += dt;
        const k = Math.min(1, f.t / f.dur);
        const e = k * k * (3 - 2 * k);
        f.head.value = e;
        f.curve.getPoint(e, f.token.position);
        f.token.quaternion.copy(camera.quaternion);
        f.token.scale.setScalar((k < 0.1 ? k * 10 : 1.15) * far);
        if (f.t > f.dur) {
          f.fade.value = Math.max(0, 1 - (f.t - f.dur) / 0.8);
          f.token.position.y += (f.t - f.dur) * 0.3;
          f.token.scale.setScalar(1.15 * far * f.fade.value);
          if (f.fade.value <= 0) { remove(f); flights.splice(i, 1); }
        }
      }
      if (!confettiMesh.visible) return;
      let alive = 0;
      bits.forEach((bit, i) => {
        if (bit.life <= 0) { confettiMesh.setMatrixAt(i, zero); return; }
        alive++;
        bit.life -= dt;
        bit.v.y -= dt * 4.2;
        bit.v.multiplyScalar(1 - dt * 1.2);
        bit.p.addScaledVector(bit.v, dt);
        if (bit.p.y < 0.06) { bit.p.y = 0.06; bit.v.set(0, 0, 0); }
        else { bit.r.x += dt * 7; bit.r.z += dt * 5; }
        confettiMesh.setMatrixAt(i, m.compose(bit.p, q.setFromEuler(bit.r), size.setScalar(far)));
      });
      confettiMesh.instanceMatrix.needsUpdate = true;
      confettiMesh.visible = alive > 0;
    },
    clear() {
      while (flights.length) remove(flights.pop()!);
      for (const bit of bits) bit.life = 0;
      confettiMesh.visible = false;
    },
    dispose() {
      while (flights.length) remove(flights.pop()!);
      for (const g of [cardGeo, flapGeo, lineGeo, confettiGeo]) g.dispose();
      for (const mat of [paper, flapMat, confettiMat, ...lineMats.values()]) mat.dispose();
      confettiMesh.dispose();
    },
  };
}
