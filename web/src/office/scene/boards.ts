/** Text surfaces drawn from real records: the operations wall and the meeting-room screens. */
import * as THREE from 'three';
import { getLocale, t, tn } from '@/i18n/index.ts';
import { presenceAt, agentLive } from '../../../../core/live.ts';
import { ITEMS } from '../layout.ts';
import type { OfficeSource } from '../source.ts';

interface Board { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; key: string }

function board(w: number, h: number, px: number): Board {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * px);
  canvas.height = Math.round(h * px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  return { mesh, canvas, texture, key: '' };
}

const FONT = 'Inter Variable, Inter, "Segoe UI", system-ui, sans-serif';
function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

export interface Boards { group: THREE.Group; update(source: OfficeSource): void; dispose(): void }

export function createBoards(): Boards {
  const group = new THREE.Group();
  const ops = board(5.3, 1.4, 170);
  const opsItem = ITEMS.find((i) => i.kind === 'ops-wall')!;
  ops.mesh.position.set(opsItem.x, Number(opsItem.opts!.y), 0.096);
  group.add(ops.mesh);

  // meeting-room screens; visible only while a meeting is in that room
  const rooms = new Map<string, Board>();
  for (const it of ITEMS) {
    if (it.kind !== 'screen-stand' && !(it.kind === 'wall-screen' && it.room === 'board')) continue;
    if (!['board', 'meeting-a', 'meeting-b'].includes(it.room)) continue;
    const stand = it.kind === 'screen-stand';
    const b = board(stand ? 1.35 : 3, stand ? 0.76 : 1.3, stand ? 300 : 190);
    const yaw = it.yaw ?? 0;
    const off = stand ? 0.089 : 0.069;
    b.mesh.position.set(it.x + Math.sin(yaw) * off, stand ? 1.38 : Number(it.opts!.y), it.z + Math.cos(yaw) * off);
    b.mesh.rotation.y = yaw;
    b.mesh.visible = false;
    rooms.set(it.room, b);
    group.add(b.mesh);
  }

  return {
    group,
    update(source) {
      const live = source.live(), now = source.now();
      const tasks = source.tasks();
      const count = (s: string) => tasks.filter((task) => task.status === s).length;
      const cells: [string, number, string][] = [
        [t('To do'), count('todo'), '#8FB8E0'], [t('In progress'), count('in_progress'), '#E2A93B'], [t('In review'), count('review'), '#B7A0F0'],
        [t('Blocked'), count('blocked'), '#E3836D'], [t('Done'), count('done'), '#8FCB9B'],
      ];
      const working = source.agents.filter((a) => presenceAt(agentLive(live, a.id), now) === 'working').length;
      const questions = Object.keys(live.questions).length;
      const current = tasks.filter((task) => task.status === 'in_progress').slice(0, 3);
      const key = `${getLocale()}|${cells.map((c) => c[1]).join()}|${working}|${questions}|${current.map((task) => task.id + task.title).join()}`;
      if (key !== ops.key) {
        ops.key = key;
        const g = ops.canvas.getContext('2d')!;
        const W = ops.canvas.width, H = ops.canvas.height;
        g.fillStyle = '#1D212B';
        g.fillRect(0, 0, W, H);
        g.textBaseline = 'alphabetic';
        g.fillStyle = '#F3E9DC';
        g.font = `600 30px ${FONT}`;
        g.fillText(t('Operations'), 28, 44);
        g.textAlign = 'right';
        g.fillStyle = questions ? '#E8A33D' : '#8A91A0';
        g.fillText(`${tn(working, '{n} agent working', '{n} agents working')} · ${tn(questions, '{n} question awaiting the owner', '{n} questions awaiting the owner')}`, W - 28, 44);
        g.textAlign = 'left';
        const cw = (W - 56) / 5;
        cells.forEach(([label, n, color], i) => {
          const x = 28 + i * cw;
          g.fillStyle = '#272C38';
          g.fillRect(x + 4, 62, cw - 8, 96);
          g.fillStyle = color;
          g.fillRect(x + 4, 62, 6, 96);
          g.font = `700 52px ${FONT}`;
          g.fillText(String(n), x + 26, 118);
          g.fillStyle = '#B8BECC';
          g.font = `500 22px ${FONT}`;
          g.fillText(label, x + 26, 146);
        });
        g.font = `500 22px ${FONT}`;
        current.forEach((task, i) => {
          g.fillStyle = '#E2A93B';
          g.fillText(task.id, 28, 186 + i * 20);
          g.fillStyle = '#D8DCE6';
          g.fillText(fit(g, task.title, W - 130), 100, 186 + i * 20);
        });
        ops.texture.needsUpdate = true;
      }

      for (const [room, b] of rooms) {
        const meeting = Object.values(live.meetings).find((m) => m.room === room);
        b.mesh.visible = !!meeting;
        if (!meeting) { b.key = ''; continue; }
        const k = `${meeting.id}|${meeting.title}`;
        if (k === b.key) continue;
        b.key = k;
        const g = b.canvas.getContext('2d')!;
        const W = b.canvas.width, H = b.canvas.height;
        g.fillStyle = '#F6F0E4';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#C8643C';
        g.fillRect(0, 0, W, H * 0.09);
        g.fillStyle = '#2A2622';
        const size = Math.round(H * 0.13);
        g.font = `700 ${size}px ${FONT}`;
        const words = meeting.title.split(' ');
        const lines: string[] = [''];
        for (const w of words) {
          const next = `${lines.at(-1)} ${w}`.trim();
          if (g.measureText(next).width > W * 0.88 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = next;
        }
        lines.slice(0, 3).forEach((l, i) => g.fillText(fit(g, l, W * 0.9), W * 0.06, H * 0.3 + i * size * 1.2));
        g.font = `500 ${Math.round(H * 0.075)}px ${FONT}`;
        g.fillStyle = '#6A6258';
        g.fillText(fit(g, meeting.participants.map((p) => source.nameOf(p)).join(' · '), W * 0.9), W * 0.06, H * 0.9);
        b.texture.needsUpdate = true;
      }
    },
    dispose() {
      for (const b of [ops, ...rooms.values()]) { b.mesh.geometry.dispose(); (b.mesh.material as THREE.Material).dispose(); b.texture.dispose(); }
    },
  };
}
