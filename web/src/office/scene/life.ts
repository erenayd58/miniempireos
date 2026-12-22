/**
 * The scene's live layer: advances the behavior director every frame, turns screens on only during real work,
 * turns events into effects and speech bubbles, and keeps name tags (DOM) above the characters.
 */
import * as THREE from 'three';
import { agentLive, presenceAt } from '../../../../core/live.ts';
import { OWNER, type ActivityCategory, type AgentId, type Stance, type StudioEvent } from '../../../../core/types.ts';
import { SCREEN_MODE } from '../model/ctx.ts';
import { getLocale, t, tn } from '@/i18n/index.ts';
import { assignOffice } from '../assign.ts';
import { SEATS } from '../layout.ts';
import { Nav } from '../nav.ts';
import { createMemory, createMotion, goals, snap, step, type Goal, type Memory, type Motion } from '../sim/director.ts';
import type { OfficeSource } from '../source.ts';
import type { OfficeAsset } from './asset.ts';
import { createBoards } from './boards.ts';
import { createCast } from './cast.ts';
import { createEffects } from './fx.ts';
import { MAX_SCREENS } from './materials.ts';
import type { Theme } from './themes.ts';

const STANCE: Record<Stance, string> = { support: '#4F8A5B', object: '#C8503C', alternative: '#1F6F78', question: '#B7862A', info: '#5F6B80' };
/** Evaluated at call time so it follows the current language. */
const stanceName = (s: Stance): string => ({ support: t('Support'), object: t('Objection'), alternative: t('Alternative'), question: t('Question'), info: t('Info') })[s];
const MODE: Record<ActivityCategory, number> = {
  coding: SCREEN_MODE.code, terminal: SCREEN_MODE.term, reading: SCREEN_MODE.doc, research: SCREEN_MODE.doc,
  communicating: SCREEN_MODE.doc, delegating: SCREEN_MODE.doc, planning: SCREEN_MODE.doc, other: SCREEN_MODE.code,
};
const CEO_DESK = new THREE.Vector3(12.5, 1.0, 1.65);
const BUBBLE_MS = 4200;

interface Tag { el: HTMLButtonElement; dot: HTMLElement; name: HTMLElement; state: HTMLElement; bubble: HTMLElement; bubbleUntil: number; key: string }

const css = (el: HTMLElement, text: string) => { el.style.cssText = text; return el; };
const short = (text: string, n = 84) => { const s = text.replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

export interface Life {
  group: THREE.Group;
  motion(): Motion;
  anchor(id: AgentId, out: THREE.Vector3): THREE.Vector3 | null;
  triangles: number;
  update(dt: number, time: number, camera: THREE.Camera, width: number, height: number, ui: { theme: Theme; selected: AgentId | null; hovered: AgentId | null; zoom: number }): void;
  dispose(): void;
}

export function createLife(source: OfficeSource, asset: OfficeAsset, layer: HTMLElement, screens: Float32Array, on: { select(id: AgentId): void; open(route: string): void }): Life {
  const group = new THREE.Group();
  const nav = new Nav();
  const assignment = assignOffice(source.agents, source.departments);
  const cast = createCast(source.agents, source.departments, asset, assignment);
  const fx = createEffects();
  const boards = createBoards();
  group.add(cast.group, fx.group, boards.group);
  const ids = source.agents.map((a) => a.id);
  const deskOf = (id: AgentId) => assignment.deskSeat.get(id) ?? null;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const colorOf = (id: AgentId) => source.departments.find((d) => d.id === source.agents.find((a) => a.id === id)?.department)?.color ?? '#8A91A0';

  let memory: Memory = createMemory();
  let motion: Motion = createMotion();
  let targets = new Map<AgentId, Goal>();
  let epoch = -1;
  let since = 1;

  const tags = new Map<AgentId, Tag>();
  for (const agent of source.agents) {
    const el = document.createElement('button');
    el.type = 'button';
    el.setAttribute('aria-label', t('{name}, open details', { name: agent.name }));
    css(el, 'position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:0;padding:0;cursor:pointer;pointer-events:auto;white-space:nowrap;will-change:transform');
    const bubble = css(document.createElement('span'), 'display:none;max-width:230px;white-space:normal;text-align:left;padding:6px 9px;border-radius:10px;background:#FBF6EC;color:#2A2622;font:500 12px/1.35 Inter Variable,Segoe UI,sans-serif;box-shadow:0 4px 14px rgba(30,20,10,.28);border-left:4px solid #E2A93B');
    const chip = css(document.createElement('span'), 'display:flex;align-items:center;gap:5px;padding:2px 7px;border-radius:999px;background:rgba(22,20,24,.74);color:#F6F0E4;font:600 11px/1.45 Inter Variable,Segoe UI,sans-serif');
    const dot = css(document.createElement('i'), `width:7px;height:7px;border-radius:50%;flex:none;background:${colorOf(agent.id)}`);
    const name = document.createElement('span');
    name.textContent = agent.name;
    const state = css(document.createElement('span'), 'font-weight:500;opacity:.78;max-width:220px;overflow:hidden;text-overflow:ellipsis');
    chip.append(dot, name, state);
    el.append(bubble, chip);
    el.addEventListener('click', () => on.select(agent.id));
    layer.append(el);
    tags.set(agent.id, { el, dot, name, state, bubble, bubbleUntil: 0, key: '' });
  }
  const ownerMark = css(document.createElement('button'), 'position:absolute;display:none;transform:translate(-50%,-100%);padding:5px 10px;border-radius:999px;border:0;background:#E8A33D;color:#2A1D08;font:700 12px/1.3 Inter Variable,Segoe UI,sans-serif;box-shadow:0 0 0 4px rgba(232,163,61,.3),0 6px 16px rgba(30,20,10,.3);cursor:pointer;pointer-events:auto;white-space:nowrap') as HTMLButtonElement;
  ownerMark.type = 'button';
  ownerMark.addEventListener('click', () => on.open('/decisions'));
  layer.append(ownerMark);

  const say = (id: AgentId, text: string, color = '#E2A93B', talk = true) => {
    const tag = tags.get(id);
    if (!tag || !text) return;
    tag.bubble.textContent = short(text);
    tag.bubble.style.borderLeftColor = color;
    tag.bubbleUntil = performance.now() + BUBBLE_MS;
    if (talk) memory.talkUntil.set(id, source.now() + BUBBLE_MS * Math.max(1, source.rate()));
    since = 1;
  };

  const point = (id: AgentId | undefined): THREE.Vector3 | null => (!id ? null : id === OWNER ? CEO_DESK.clone() : cast.anchor(id, new THREE.Vector3()));
  const fly = (a: AgentId | undefined, b: AgentId | undefined, color: string, token: 'letter' | 'card') => {
    if (reduce || !a || !b || a === b) return;
    const from = point(a), to = point(b);
    if (from && to) fx.fly(from, to, color, token);
  };

  const onEvent = (e: StudioEvent, late: boolean) => {
    since = 1;
    if (late) return;
    const actor = e.actor as AgentId;
    switch (e.type) {
      case 'message.sent':
        fly(actor, e.target, '#E2A93B', 'letter');
        say(actor, e.data.summary || e.data.text);
        break;
      case 'owner.prompt':
        fly(OWNER, 'lead', '#E8A33D', 'letter');
        break;
      case 'task.created':
        fly(actor, e.data.assignee, '#1F6F78', 'card');
        break;
      case 'task.assigned':
        fly(actor, e.data.assignee, '#1F6F78', 'card');
        break;
      case 'agent.spawned':
        fly(actor, e.data.agent, '#1F6F78', 'card');
        break;
      case 'task.status': {
        if (e.data.to !== 'done') break;
        // the task's owner is looked up from the records (the event writer may be the reviewer); the celebration is at the owner's desk
        const owner = source.tasks().find((task) => task.id === e.task)?.assignee ?? e.target ?? actor;
        const desk = SEATS.find((s) => s.kind === 'desk' && s.agent === assignment.slotOf.get(owner));
        if (desk && !reduce) fx.confetti(new THREE.Vector3(desk.x + Math.sin(desk.yaw) * 0.6, 1.2, desk.z + Math.cos(desk.yaw) * 0.6));
        say(owner, t('✓ {task} completed', { task: e.task ?? t('Task') }), '#4F8A5B', false);
        break;
      }
      case 'task.reviewed': {
        const assignee = source.tasks().find((task) => task.id === e.task)?.assignee ?? e.target;
        const revise = e.data.verdict === 'revise';
        fly(actor, assignee ?? undefined, revise ? '#E8793C' : '#4F8A5B', 'card');
        say(actor, revise ? t('{task}: changes requested. {note}', { task: e.task ?? t('Task'), note: e.data.note }) : t('{task}: approved. {note}', { task: e.task ?? t('Task'), note: e.data.note }), revise ? '#E8793C' : '#4F8A5B');
        break;
      }
      case 'meeting.statement':
        say(actor, `${stanceName(e.data.stance)}: ${e.data.text}`, STANCE[e.data.stance]);
        break;
      case 'inbox.asked':
        say(actor, t('Question for the owner: {title}', { title: e.data.title }), '#E8A33D', false);
        break;
    }
  };
  const unsubscribe = source.subscribe(onEvent);

  const v = new THREE.Vector3();
  const project = (p: THREE.Vector3, camera: THREE.Camera, w: number, h: number): [number, number] => {
    v.copy(p).project(camera);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  };

  const updateScreens = (now: number) => {
    const live = source.live();
    for (const s of asset.screens) {
      if (s.id >= MAX_SCREENS) break;
      if (!s.owner) { screens[s.id] = SCREEN_MODE.desktop; continue; }
      const sitter = assignment.occupant.get(s.owner); // s.owner is the desk's slot; vacant desks keep their screens dark
      if (!sitter) { screens[s.id] = SCREEN_MODE.off; continue; }
      const a = motion.actors.get(sitter);
      const atDesk = !!a && a.phase === 'seated' && a.place === `desk:${s.owner}`;
      const state = agentLive(live, sitter);
      const presence = presenceAt(state, now);
      if (!atDesk) screens[s.id] = SCREEN_MODE.off;
      else if (presence !== 'working' && presence !== 'waiting') screens[s.id] = SCREEN_MODE.desktop;
      else if (s.mode === SCREEN_MODE.design) screens[s.id] = SCREEN_MODE.design;
      else screens[s.id] = state.activity ? MODE[state.activity.category] : SCREEN_MODE.desktop;
    }
  };

  const order: { tag: Tag; x: number; y: number; w: number }[] = [];
  const head = new THREE.Vector3();

  return {
    group,
    motion: () => motion,
    anchor: (id, out) => cast.anchor(id, out),
    triangles: cast.triangles,
    update(dt, time, camera, width, height, ui) {
      const now = source.now();
      if (source.epoch() !== epoch) {
        epoch = source.epoch();
        memory = createMemory();
        motion = createMotion();
        fx.clear();
        for (const tag of tags.values()) tag.bubbleUntil = 0;
        targets = goals(ids, source.live(), now, memory, deskOf);
        for (const [id, goal] of targets) snap(motion, id, goal, nav);
        since = 0;
      }
      since += dt;
      const refresh = since > 0.2;
      if (refresh) {
        since = 0;
        targets = goals(ids, source.live(), now, memory, deskOf);
        if (reduce) for (const [id, goal] of targets) if (motion.actors.get(id)?.place !== goal.place) snap(motion, id, goal, nav);
      }
      step(motion, targets, nav, dt, Math.min(4, Math.max(1, source.rate())));
      cast.update(motion, dt, reduce ? 0 : time, ui.theme);
      fx.update(dt, camera, ui.zoom);
      if (refresh) { updateScreens(now); boards.update(source); }

      // ---- tags
      const live = source.live();
      const wall = performance.now();
      order.length = 0;
      for (const [id, tag] of tags) {
        const a = motion.actors.get(id);
        if (!a || !cast.anchor(id, head, (a.sit > 0.5 ? a.seatHeight + 1.05 : 1.57))) { tag.el.style.display = 'none'; continue; }
        const [x, y] = project(head, camera, width, height);
        if (x < -80 || y < -40 || x > width + 80 || y > height + 80) { tag.el.style.display = 'none'; continue; }
        const state = agentLive(live, id);
        const presence = presenceAt(state, now);
        const focus = ui.selected === id || ui.hovered === id;
        const talking = tag.bubbleUntil > wall;
        const status = presence === 'waiting' ? t('waiting for reply')
          : state.meetingId && live.meetings[state.meetingId] && presence !== 'offline' ? t('in a meeting')
          : focus ? (presence === 'working' ? state.activity?.summary ?? t('working') : presence === 'idle' ? t('idle') : t('offline'))
          : presence === 'offline' ? t('offline')
          : presence === 'working' && ui.zoom > 55 ? state.activity?.summary ?? '' : '';
        const key = `${getLocale()}|${status}|${presence}|${focus}|${talking}`;
        if (key !== tag.key) {
          tag.key = key;
          tag.el.setAttribute('aria-label', t('{name}, open details', { name: source.nameOf(id) }));
          tag.state.textContent = status ? short(status, 40) : '';
          tag.bubble.style.display = talking ? 'block' : 'none';
          tag.el.style.opacity = focus || talking || presence === 'working' || presence === 'waiting' ? '1' : presence === 'idle' ? '.85' : '.56';
          tag.el.style.zIndex = talking ? '3' : focus ? '4' : presence === 'offline' ? '1' : '2';
          tag.dot.style.boxShadow = presence === 'working' ? '0 0 0 2px rgba(127,214,160,.9)' : presence === 'waiting' ? '0 0 0 3px #E8A33D' : 'none';
        }
        tag.el.style.display = 'flex';
        order.push({ tag, x, y, w: 24 + tag.name.textContent!.length * 7 + (status ? Math.min(40, status.length) * 6 : 0) });
      }
      // overlapping tags are shifted upward
      order.sort((a, b) => b.y - a.y);
      for (let i = 0; i < order.length; i++) {
        const entry = order[i]!;
        for (let pass = 0; pass < 3; pass++) for (let j = 0; j < i; j++) {
          const o = order[j]!;
          if (Math.abs(entry.x - o.x) < (entry.w + o.w) / 2 && Math.abs(entry.y - o.y) < 19) entry.y = o.y - 19;
        }
        entry.tag.el.style.transform = `translate3d(${Math.round(entry.x)}px,${Math.round(entry.y)}px,0) translate(-50%,-100%)`;
      }
      const pending = Object.keys(live.questions).length;
      ownerMark.style.display = pending ? 'block' : 'none';
      if (pending) {
        const [x, y] = project(head.set(CEO_DESK.x, 2.3, CEO_DESK.z), camera, width, height);
        ownerMark.textContent = tn(pending, '{n} question awaits your answer', '{n} questions await your answer');
        ownerMark.style.left = `${Math.round(x)}px`;
        ownerMark.style.top = `${Math.round(y)}px`;
      }
    },
    dispose() {
      unsubscribe();
      layer.replaceChildren();
      cast.dispose();
      fx.dispose();
      boards.dispose();
    },
  };
}
