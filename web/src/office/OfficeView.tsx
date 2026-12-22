/**
 * Virtual office: baked space, sun and sky light, isometric camera, live roster and office controls.
 * Data comes through the `source` prop; without it only the space is shown.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MapControls } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { AgentId } from '../../../core/types.ts';
import { OFFICE, ROOMS, roomAt, type Room, type RoomId } from './layout.ts';
import { roomName } from './names.ts';
import { getLocale, useT } from '@/i18n/index.ts';
import type { OfficeSource } from './source.ts';
import { loadOffice, type OfficeAsset } from './scene/asset.ts';
import { applyTheme, createUniforms, glassMaterial, glowMaterial, MAX_SCREENS, screenMaterial, signAtlas, solidMaterial } from './scene/materials.ts';
import { dropShadow, halos, steam, windowShafts } from './scene/effects.ts';
import { createLife, type Life } from './scene/life.ts';
import { assignOffice } from './assign.ts';
import { THEMES, type Theme, type ThemeName } from './scene/themes.ts';

export type Quality = 'low' | 'medium' | 'high' | 'auto';
const QUALITY = {
  low: { dpr: 0.75, shadow: 1024 },
  medium: { dpr: 1, shadow: 2048 },
  high: { dpr: 1.5, shadow: 4096 },
} as const;

/** Camera target for a close-up: a world point and a zoom relative to the fit scale. */
export interface Focus { x: number; y?: number; z: number; zoom: number }

export interface OfficeViewProps {
  source?: OfficeSource;
  theme?: ThemeName;
  quality?: Quality;
  perf?: boolean;
  focus?: Focus;
  /** Room to focus on at start. */
  room?: RoomId;
  selected?: AgentId | null;
  /** Width (px) of the panel at the top right: controls and follow stay outside this area. */
  insetRight?: number;
  onSelectAgent?: (id: AgentId) => void;
  onOpenRoute?: (route: string) => void;
}

const AZIMUTH = Math.PI / 4;
const ELEVATION = (35 * Math.PI) / 180;
const VIEW = new THREE.Vector3(Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION));
const RIGHT = new THREE.Vector3(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));
const UP = new THREE.Vector3().crossVectors(VIEW, RIGHT);

/** Camera target and scale that fit the given points on screen. */
function frame(points: [number, number, number][], width: number, height: number, margin: number) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const p = new THREE.Vector3();
  for (const c of points) { p.set(...c); const u = p.dot(RIGHT), v = p.dot(UP); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const zoom = Math.min(width / (u1 - u0), height / (v1 - v0)) * margin;
  // find the point at the image center on a plane near the floor
  const target = new THREE.Vector3().addScaledVector(RIGHT, (u0 + u1) / 2).addScaledVector(UP, (v0 + v1) / 2);
  target.addScaledVector(VIEW, (0.6 - target.y) / VIEW.y);
  return { target, zoom };
}

const officeFrame = (w: number, h: number) => {
  const { w: x1, d: z1 } = OFFICE;
  return frame([[-0.5, -0.65, z1 + 0.5], [x1 + 0.5, -0.65, z1 + 0.5], [x1 + 0.5, -0.65, -0.5], [-0.3, 3.2, 0], [-0.3, 3.2, z1], [x1, 3.2, 0], [x1 + 0.5, 0.5, z1 + 0.5]], w, h, 0.96);
};
const roomFrame = (r: Room, w: number, h: number) =>
  frame([[r.x0, 0, r.z1], [r.x1, 0, r.z1], [r.x1, 0, r.z0], [r.x0, 2.4, r.z0], [r.x0, 2.4, r.z1], [r.x1, 2.4, r.z0]], w, h, 0.84);

interface Shared { life: Life | null; hovered: AgentId | null; follow: AgentId | null; flight: boolean }

function CameraRig({ room, focus, shared, stamp, inset }: { room: RoomId | null; focus?: Focus; shared: MutableRefObject<Shared>; stamp: number; inset: number }) {
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const size = useThree((s) => s.size);
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const goal = useRef({ target: new THREE.Vector3(), zoom: 40 });
  const [fit, setFit] = useState(30);
  const first = useRef(true);

  useLayoutEffect(() => {
    const base = officeFrame(size.width, size.height);
    setFit(base.zoom);
    const r = room ? ROOMS.find((x) => x.id === room) : undefined;
    const g = r ? roomFrame(r, size.width, size.height) : base;
    if (focus) { g.target.set(focus.x, focus.y ?? 0.8, focus.z); g.zoom = base.zoom * focus.zoom; }
    goal.current = g;
    shared.current.flight = true;
    camera.near = 1;
    camera.far = 200;
    if (first.current) {
      first.current = false;
      camera.position.copy(g.target).addScaledVector(VIEW, 70);
      camera.lookAt(g.target);
      camera.zoom = g.zoom;
      controls.current?.target.copy(g.target);
      shared.current.flight = false;
    }
    camera.updateProjectionMatrix();
    controls.current?.update();
  }, [camera, size.width, size.height, room, stamp, focus?.x, focus?.y, focus?.z, focus?.zoom, shared]);

  const offset = useMemo(() => new THREE.Vector3(), []);
  const next = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    const s = shared.current;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 6);
    const followed = s.follow && s.life ? s.life.anchor(s.follow, next) : null;
    if (!followed && !s.flight) return;
    offset.copy(camera.position).sub(c.target);
    // with the panel open, keep the followed character in the middle of the visible area
    if (followed) followed.addScaledVector(RIGHT, inset / 2 / camera.zoom);
    const to = followed ?? goal.current.target;
    c.target.lerp(to, k);
    camera.position.copy(c.target).add(offset);
    if (followed) {
      const close = Math.max(camera.zoom, fit * 3.2);
      if (close - camera.zoom > 0.3) { camera.zoom += (close - camera.zoom) * k; camera.updateProjectionMatrix(); }
    } else {
      camera.zoom += (goal.current.zoom - camera.zoom) * k;
      camera.updateProjectionMatrix();
      if (c.target.distanceTo(to) < 0.02 && Math.abs(goal.current.zoom - camera.zoom) < 0.3) s.flight = false;
    }
    c.update();
  });

  return (
    <MapControls ref={controls} makeDefault enableDamping screenSpacePanning
      minPolarAngle={Math.PI / 2 - ELEVATION} maxPolarAngle={Math.PI / 2 - ELEVATION}
      minAzimuthAngle={AZIMUTH - 0.4} maxAzimuthAngle={AZIMUTH + 0.4}
      minZoom={fit * 0.8} maxZoom={fit * 9} />
  );
}

/** Mouse: hover and click on a character or room. Dragging releases the camera. */
function Picker({ shared, onAgent, onRoom, onHoverRoom, onDrag }: { shared: MutableRefObject<Shared>; onAgent: (id: AgentId) => void; onRoom: (id: RoomId) => void; onHoverRoom: (id: RoomId | null) => void; onDrag: () => void }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const cb = useRef({ onAgent, onRoom, onHoverRoom, onDrag });
  cb.current = { onAgent, onRoom, onHoverRoom, onDrag };
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v = new THREE.Vector3(), ndc = new THREE.Vector2();
    let down: [number, number] | null = null, dragged = false;
    const pick = (x: number, y: number) => {
      const box = el.getBoundingClientRect();
      const px = x - box.left, py = y - box.top;
      const life = shared.current.life;
      let agent: AgentId | null = null, best = Math.max(16, camera.zoom * 0.45);
      if (life) for (const id of life.motion().actors.keys()) {
        if (!life.anchor(id, v)) continue;
        v.project(camera);
        const d = Math.hypot(((v.x + 1) / 2) * box.width - px, ((1 - v.y) / 2) * box.height - py);
        if (d < best) { best = d; agent = id; }
      }
      ndc.set((px / box.width) * 2 - 1, -(py / box.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.ray.intersectPlane(ground, v);
      const room = hit ? roomAt(hit.x, hit.z) : undefined;
      return { agent, room: room && room.kind !== 'corridor' ? room.id : null };
    };
    const move = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 && !dragged) { dragged = true; cb.current.onDrag(); }
      const hit = pick(e.clientX, e.clientY);
      shared.current.hovered = hit.agent;
      el.style.cursor = dragged ? 'grabbing' : hit.agent ? 'pointer' : 'grab';
      cb.current.onHoverRoom(hit.agent ? null : hit.room);
    };
    const start = (e: PointerEvent) => { down = [e.clientX, e.clientY]; dragged = false; };
    const end = (e: PointerEvent) => {
      if (down && !dragged && e.button === 0) {
        const hit = pick(e.clientX, e.clientY);
        if (hit.agent) cb.current.onAgent(hit.agent);
        else if (hit.room) cb.current.onRoom(hit.room);
      }
      down = null;
      dragged = false;
    };
    const leave = () => { shared.current.hovered = null; cb.current.onHoverRoom(null); };
    const wheel = () => { shared.current.flight = false; };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: true });
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', start);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
    };
  }, [gl, camera, shared]);
  return null;
}

/** Floor outline of the hovered room and the ring of the selected character. */
function Marks({ hoverRoom, selected, shared }: { hoverRoom: RoomId | null; selected: AgentId | null; shared: MutableRefObject<Shared> }) {
  const room = hoverRoom ? ROOMS.find((r) => r.id === hoverRoom) : undefined;
  const ring = useRef<THREE.Mesh>(null);
  const outline = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uSize: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec2 uSize; varying vec2 vUv;
void main() { vec2 q = min(vUv, 1.0 - vUv) * uSize; float d = min(q.x, q.y); gl_FragColor = vec4(1.0, 0.78, 0.36, d < 0.12 ? 0.85 : 0.07); }`,
  }), []);
  useEffect(() => () => outline.dispose(), [outline]);
  if (room) outline.uniforms.uSize!.value.set(room.x1 - room.x0, room.z1 - room.z0);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const m = ring.current;
    if (!m) return;
    const at = selected && shared.current.life ? shared.current.life.anchor(selected, v) : null;
    m.visible = !!at;
    if (at) m.position.set(at.x, 0.04, at.z);
  });
  return (
    <>
      {room && (
        <mesh position={[(room.x0 + room.x1) / 2, 0.035, (room.z0 + room.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={outline} renderOrder={2}>
          <planeGeometry args={[room.x1 - room.x0, room.z1 - room.z0]} />
        </mesh>
      )}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} visible={false}>
        <ringGeometry args={[0.34, 0.44, 40]} />
        <meshBasicMaterial color="#FFC65C" transparent opacity={0.95} depthWrite={false} />
      </mesh>
    </>
  );
}

function Sun({ asset, theme, mapSize }: { asset: OfficeAsset; theme: Theme; mapSize: number }) {
  const gl = useThree((s) => s.gl);
  const light = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = light.current!;
    const { x0, z0, x1, z1 } = asset.region;
    const center = new THREE.Vector3((x0 + x1) / 2, 0.8, (z0 + z1) / 2);
    l.position.copy(center).addScaledVector(new THREE.Vector3(...theme.sunDir).normalize(), 40);
    l.target.position.copy(center);
    l.target.updateMatrixWorld();
    const r = Math.hypot(x1 - x0, z1 - z0) / 2 + 1;
    const c = l.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 8; c.far = 75;
    c.updateProjectionMatrix();
    if (l.shadow.mapSize.x !== mapSize) { l.shadow.mapSize.set(mapSize, mapSize); l.shadow.map?.dispose(); l.shadow.map = null; }
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [asset, theme, mapSize, gl]);
  return (
    <directionalLight ref={light} castShadow color={theme.sun} intensity={theme.sunIntensity}
      shadow-bias={-0.0002} shadow-normalBias={0.02} shadow-radius={mapSize > 2000 ? 3 : 2} />
  );
}

export interface PerfSample { fps: number; frameMs: number; calls: number; triangles: number; renderer: string }
declare global {
  interface Window { __perf?: PerfSample; __bench?: (frames?: number) => number }
}

/** Frame rate measurement; reports when it stays low in `auto` quality. */
function Meter({ onSample }: { onSample: (s: PerfSample) => void }) {
  const { gl, scene, camera } = useThree();
  const acc = useRef({ frames: 0, since: performance.now() });
  const name = useMemo(() => {
    const ctx = gl.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  }, [gl]);
  useEffect(() => {
    // frame cost independent of vsync: draw back to back, wait for the GPU by reading a pixel
    window.__bench = (frames = 120) => {
      const ctx = gl.getContext();
      const px = new Uint8Array(4);
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
      const t = performance.now();
      for (let i = 0; i < frames; i++) gl.render(scene, camera);
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
      return (performance.now() - t) / frames;
    };
    return () => { delete window.__bench; };
  }, [gl, scene, camera]);
  useFrame(() => {
    const a = acc.current;
    a.frames++;
    const now = performance.now();
    if (now - a.since < 1000) return;
    const s = { fps: (a.frames * 1000) / (now - a.since), frameMs: (now - a.since) / a.frames, calls: gl.info.render.calls, triangles: gl.info.render.triangles, renderer: name };
    a.frames = 0;
    a.since = now;
    window.__perf = s;
    onSample(s);
  });
  return null;
}

interface SceneProps { asset: OfficeAsset; themeName: ThemeName; mapSize: number; source?: OfficeSource; layer: HTMLDivElement | null; shared: MutableRefObject<Shared>; selected: AgentId | null; onSelect: (id: AgentId) => void; onOpen: (route: string) => void }

function Scene({ asset, themeName, mapSize, source, layer, shared, selected, onSelect, onOpen }: SceneProps) {
  useT();
  const theme = THEMES[themeName];
  const gl = useThree((s) => s.gl);
  const built = useMemo(() => {
    const u = createUniforms();
    const strength = { halo: { value: 0 }, shaft: { value: 0 }, shadow: { value: 0 } };
    const screens = { value: new Float32Array(MAX_SCREENS).fill(-1) };
    // without data the work screens stay off
    for (const s of asset.screens) if (s.id < MAX_SCREENS) screens.value[s.id] = s.owner ? 0 : 1;
    const solid = solidMaterial(asset, u);
    const glass = glassMaterial(u);
    const glow = glowMaterial(u);
    const screen = screenMaterial(u, screens);
    const atlas = signAtlas(asset);
    const sign = new THREE.MeshLambertMaterial({ map: atlas.texture, transparent: true, depthWrite: false, emissive: '#F6F0E4', emissiveMap: atlas.texture, emissiveIntensity: 0.1 });
    const fx = [dropShadow(asset, strength.shadow), halos(asset, strength.halo), steam(asset, u)];
    return { u, strength, screens, solid, glass, glow, screen, atlas, sign, fx };
  }, [asset]);

  const shafts = useMemo(() => windowShafts(asset, new THREE.Vector3(...theme.sunDir), built.strength.shaft, built.u.uTime), [asset, theme, built]);

  const callbacks = useRef({ onSelect, onOpen });
  callbacks.current = { onSelect, onOpen };
  const lang = getLocale();
  useEffect(() => { built.atlas.paint(); }, [built, lang]);
  // Room signs follow the departments that actually sit in each room.
  useEffect(() => {
    if (!source) return;
    const { relabel } = assignOffice(source.agents, source.departments);
    built.atlas.setLabels(new Map([...relabel].map(([room, names]) => [ROOMS.find((r) => r.id === room)!.name, names ? names.join(' · ') : null])));
  }, [source, built]);
  const [life, setLife] = useState<Life | null>(null);
  useEffect(() => {
    if (!source || !layer) return;
    const next = createLife(source, asset, layer, built.screens.value, { select: (id) => callbacks.current.onSelect(id), open: (r) => callbacks.current.onOpen(r) });
    shared.current.life = next;
    setLife(next);
    gl.shadowMap.needsUpdate = true;
    return () => { shared.current.life = null; setLife(null); next.dispose(); };
  }, [source, asset, layer, built, shared, gl]);

  useLayoutEffect(() => {
    applyTheme(built.u, theme);
    built.strength.halo.value = theme.halo;
    built.strength.shaft.value = theme.shaft;
    built.strength.shadow.value = theme.dropShadow;
    gl.toneMappingExposure = theme.exposure;
  }, [built, theme, gl]);

  useEffect(() => () => {
    for (const m of [built.solid, built.glass, built.glow, built.screen, built.sign]) m.dispose();
    built.atlas.texture.dispose();
    built.atlas.geometry.dispose();
    for (const f of built.fx) { f.geometry.dispose(); (f.material as THREE.Material).dispose(); }
  }, [built]);

  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const clock = useRef(0);
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    clock.current += dt;
    built.u.uTime.value = reduce ? 0 : clock.current;
    const camera = state.camera as THREE.OrthographicCamera;
    camera.updateMatrixWorld();
    life?.update(dt, clock.current, camera, state.size.width, state.size.height, { theme, selected, hovered: shared.current.hovered, zoom: camera.zoom });
  });

  return (
    <>
      <Sun asset={asset} theme={theme} mapSize={mapSize} />
      <hemisphereLight args={[theme.sky, theme.ground, theme.hemi]} />
      {/* soft fill from the camera side: front faces stay readable when the sun does not reach them */}
      <directionalLight color={theme.fill} intensity={theme.fillIntensity} position={[36, 16, 30]} />
      <mesh geometry={asset.solid} material={built.solid} castShadow receiveShadow />
      <mesh geometry={asset.glow} material={built.glow} />
      <mesh geometry={asset.screen} material={built.screen} />
      <mesh geometry={built.atlas.geometry} material={built.sign} />
      <mesh geometry={asset.glass} material={built.glass} renderOrder={1} />
      {built.fx.map((f) => <primitive key={f.uuid} object={f} />)}
      {shafts && theme.shaft > 0 && <primitive object={shafts} />}
      {life && <primitive object={life.group} />}
    </>
  );
}

const stored = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try { const v = localStorage.getItem(key) as T | null; return v && allowed.includes(v) ? v : fallback; } catch { return fallback; }
};
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window */ } };

const BTN = 'pointer-events-auto cursor-pointer rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-fg shadow-pop hover:bg-raised';
const ON = 'pointer-events-auto cursor-pointer rounded-md border border-accent bg-accent px-2.5 py-1.5 text-xs font-medium text-accent-fg shadow-pop';

export function OfficeView({ source, theme: initialTheme, quality: initialQuality, perf = false, focus, room: initialRoom, selected = null, insetRight = 0, onSelectAgent, onOpenRoute }: OfficeViewProps) {
  const relabel = useMemo(() => (source ? assignOffice(source.agents, source.departments).relabel : new Map<RoomId, string[] | null>()), [source]);
  /** Work rooms are named after the departments that sit in them. */
  const label = (id: RoomId): string => (relabel.has(id) ? (relabel.get(id)?.join(' · ') ?? t('Open desks')) : roomName(id));
  const [asset, setAsset] = useState<OfficeAsset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState<PerfSample | null>(null);
  const [themeName, setTheme] = useState<ThemeName>(() => initialTheme ?? stored('office.theme', ['day', 'night'], 'day'));
  const [quality, setQuality] = useState<Quality>(() => initialQuality ?? stored('office.quality', ['auto', 'low', 'medium', 'high'], 'auto'));
  const [autoLow, setAutoLow] = useState(false);
  const [room, setRoom] = useState<RoomId | null>(initialRoom ?? null);
  const [stamp, setStamp] = useState(0);
  const [hoverRoom, setHoverRoom] = useState<RoomId | null>(null);
  const [follow, setFollow] = useState<AgentId | null>(null);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const shared = useRef<Shared>({ life: null, hovered: null, follow: null, flight: false });
  shared.current.follow = follow;
  const slow = useRef(0);

  const level = quality === 'auto' ? (autoLow ? 'low' : 'medium') : quality;
  const q = QUALITY[level];
  const th = THEMES[themeName];
  const t = useT();

  useEffect(() => {
    let alive = true;
    let loaded: OfficeAsset | null = null;
    loadOffice().then((a) => {
      if (!alive) return a.dispose();
      loaded = a;
      setAsset(a);
    }).catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => { alive = false; loaded?.dispose(); };
  }, []);

  useEffect(() => { if (selected === null) setFollow(null); }, [selected]);

  const measure = (s: PerfSample) => {
    if (perf) setSample(s);
    if (quality !== 'auto' || autoLow || document.hidden) return;
    slow.current = s.fps < 36 ? slow.current + 1 : 0;
    if (slow.current >= 5) setAutoLow(true);
  };

  const goRoom = (id: RoomId | null) => { setFollow(null); setRoom(id); setStamp((n) => n + 1); };
  const toggleTheme = () => setTheme((v) => { const next = v === 'day' ? 'night' : 'day'; store('office.theme', next); return next; });
  const fullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen(); };
  const current = room ? ROOMS.find((r) => r.id === room) : undefined;
  const hovered = hoverRoom ? ROOMS.find((r) => r.id === hoverRoom) : undefined;
  const followName = selected && source ? source.nameOf(selected) : null;

  return (
    <div ref={root} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: th.background }}>
      {error && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#C8643C' }}>{error}</div>}
      {!asset && !error && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#8A8274', fontSize: 14 }}>{t('Loading the office…')}</div>}
      <Canvas orthographic shadows="percentage" dpr={Math.min(q.dpr, window.devicePixelRatio || 1)}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}>
        {asset && (
          <Scene asset={asset} themeName={themeName} mapSize={q.shadow} source={source} layer={layer} shared={shared} selected={selected}
            onSelect={(id) => onSelectAgent?.(id)} onOpen={(r) => onOpenRoute?.(r)} />
        )}
        {asset && <CameraRig room={room} focus={focus} shared={shared} stamp={stamp} inset={insetRight} />}
        {asset && <Marks hoverRoom={hoverRoom} selected={selected} shared={shared} />}
        {asset && (
          <Picker shared={shared} onAgent={(id) => onSelectAgent?.(id)} onRoom={goRoom} onHoverRoom={setHoverRoom}
            onDrag={() => { shared.current.flight = false; setFollow(null); }} />
        )}
        {(perf || quality === 'auto') && <Meter onSample={measure} />}
      </Canvas>
      <div ref={setLayer} style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }} />

      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
        {followName && (
          <button type="button" className={follow ? ON : BTN} aria-pressed={!!follow} onClick={() => setFollow((f) => (f ? null : selected))}>
            {follow ? t('Following {name}', { name: followName }) : t('Follow {name}', { name: followName })}
          </button>
        )}
      </div>
      <div className="pointer-events-none absolute top-3 flex items-center gap-2" style={{ right: 12 + insetRight }}>
        <button type="button" className={BTN} onClick={toggleTheme}>{themeName === 'day' ? t('Night view') : t('Day view')}</button>
        <select className={BTN} aria-label={t('Display quality')} value={quality}
          onChange={(e) => { const v = e.target.value as Quality; setQuality(v); setAutoLow(false); store('office.quality', v); }}>
          <option value="auto">{t('Quality: auto')}</option>
          <option value="low">{t('Quality: low')}</option>
          <option value="medium">{t('Quality: medium')}</option>
          <option value="high">{t('Quality: high')}</option>
        </select>
        <button type="button" className={BTN} onClick={fullscreen}>{t('Full screen')}</button>
      </div>

      <nav aria-label={t('Places')} className="pointer-events-none absolute bottom-3 left-3 flex flex-col items-center gap-2" style={{ right: 12 + insetRight }}>
        {hovered && hovered.id !== room && <span className="rounded-md bg-surface px-2 py-1 text-xs font-medium text-fg shadow-pop">{label(hovered.id)}</span>}
        {current && (
          <button type="button" className={ON} onClick={() => onOpenRoute?.(current.route)}>{t('{room}: open the related page', { room: label(current.id) })}</button>
        )}
        <div className="pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto whitespace-nowrap pb-1 [&>button]:shrink-0">
          <button type="button" className={room === null ? ON : BTN} onClick={() => goRoom(null)}>{t('Whole office')}</button>
          {ROOMS.filter((r) => r.kind !== 'corridor' && relabel.get(r.id) !== null).map((r) => (
            <button key={r.id} type="button" className={room === r.id ? ON : BTN} onClick={() => goRoom(r.id)}>{label(r.id)}</button>
          ))}
        </div>
      </nav>

      {perf && sample && (
        <pre style={{ position: 'absolute', left: 12, top: 52, margin: 0, padding: '8px 10px', borderRadius: 6, background: 'rgba(15,17,21,.82)', color: '#F3E9DC', font: '12px/1.5 "JetBrains Mono", Consolas, monospace' }}>
          {`${t('{fps} fps', { fps: sample.fps.toFixed(0) })}  ${sample.frameMs.toFixed(1)} ms\n${t('{n} draw calls', { n: sample.calls })}  ${t('{n}k triangles', { n: (sample.triangles / 1000).toFixed(0) })}`}
        </pre>
      )}
    </div>
  );
}
