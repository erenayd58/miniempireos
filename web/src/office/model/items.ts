/** Converts each furniture record in the layout into a model. */
import type { Item } from '../layout.ts';
import { mix, rgbHex } from './builder.ts';
import { C } from './palette.ts';
import type { AgentInfo, Ctx } from './ctx.ts';
import { bin, credenza, deskLamp, floorLamp, mug, printer, roundTable, rug, serverRack, standingBoard, stool, type BoardKind } from './furniture.ts';
import { planterBox, plantByType, succulent } from './plants.ts';
import { workstation, type WorkstationOpts } from './workstation.ts';
import { arcPendant, backpack, beanbag, huddleTop, makerBench, pinBoard, poster, shelfUnit, sideTable, signBoard, skateboard, stringLights, wallClock, windowBench } from './decor.ts';
import * as R from './rooms.ts';

const COLORS: Record<string, string> = { teal: C.teal, mustard: C.mustard, terracotta: C.terracotta, sage: C.sageDark, cream: C.cream, denim: C.denim, plum: C.plum, rose: C.rose };
const col = (v: unknown, d: string) => COLORS[String(v)] ?? d;

/** Per-desk personal variations: so the same furniture does not look duplicated. */
const STATIONS: Record<string, WorkstationOpts> = {
  'software-architect': { variant: 0 }, 'frontend-developer': { variant: 1 }, 'backend-developer': { variant: 3, mirror: true }, 'graphics-developer': { variant: 2, mirror: true },
  'devops-engineer': { variant: 3, mirror: true }, 'customer-discovery-specialist': { variant: 2 }, 'product-strategist': { variant: 2, mirror: true },
  'data-engineer': { variant: 3 }, 'growth-marketer': { variant: 1, mirror: true }, 'investment-analyst': { variant: 2 }, 'security-reviewer': { variant: 1 }, 'devils-advocate': { variant: 0 },
};

export function buildItem(ctx: Ctx, it: Item, seed: number) {
  // height of wall-mounted screens and boards comes from opts.y
  const y = Number(it.opts?.y ?? 0);
  ctx.at(it.x, y, it.z, it.yaw ?? 0, () => {
    switch (it.kind) {
      case 'workstation': {
        const id = String(it.opts?.agent);
        const info: AgentInfo = ctx.agents.get(id) ?? { id, name: id, dept: '', deskProp: '', accent: C.teal, deptColor: C.teal };
        workstation(ctx, info, seed, { ...STATIONS[id], monitors: Number(it.opts?.monitors ?? 1) });
        break;
      }
      case 'rug': {
        const [w, d] = it.size ?? [3, 2];
        rug(ctx, w, d, String(it.opts?.color ?? '#7FA39A'), C.creamShade, it.opts?.shape === 'round' ? 'round' : 'rect');
        break;
      }
      case 'whiteboard': standingBoard(ctx, (it.opts?.content as BoardKind | undefined) ?? 'diagram', seed); break;
      case 'kanban': standingBoard(ctx, 'kanban', seed); break;
      case 'rack': serverRack(ctx, seed); break;
      case 'round-table': {
        const h = Number(it.opts?.height ?? 1);
        roundTable(ctx, 0.56, h);
        huddleTop(ctx, h);
        ctx.at(0.02, h - 0.74, 0.02, 0, () => deskLamp(ctx, 0, 0, 2.3, C.mustard));
        break;
      }
      case 'stool': stool(ctx, col(it.opts?.color, C.teal), 0.6); break;
      case 'plant': plantByType(ctx, String(it.opts?.type), seed, Number(it.opts?.scale ?? 1)); break;
      case 'plant-small': succulent(ctx, seed, 1.6); break;
      case 'credenza':
        credenza(ctx);
        if (it.opts?.top === 'printer') {
          ctx.at(-0.4, 0.78, 0, 0, () => printer(ctx));
          ctx.at(0.3, 0.78, 0, 0, () => plantByType(ctx, 'fern', seed, 0.62));
          ctx.at(0.64, 0.78, 0.02, 0, () => succulent(ctx, seed + 1, 1, 'teal'));
        } else {
          ctx.at(-0.45, 0.78, 0, 0, () => deskLamp(ctx, 0, -0.04, 0.3, C.teal));
          ctx.at(0.05, 0.78, 0, 0, () => plantByType(ctx, 'snake', seed, 0.55));
          mug(ctx, 0.42, 0.78, 0.08, C.terracotta, 1);
          ctx.at(0.52, 0.78, -0.06, 0, () => succulent(ctx, seed + 2, 0.9, 'cream'));
        }
        break;
      case 'cabinet':
        credenza(ctx, 1.0, 0.5, 0.86, C.walnutLight);
        ctx.at(-0.2, 0.86, 0, 0, () => plantByType(ctx, 'succulent', seed, 1.3));
        ctx.at(0.24, 0.86, 0, 0, () => ctx.solid.rbox([0, 0, 0], 0.3, 0.2, 0.26, C.sage, { r: 0.02 }));
        break;
      case 'floor-lamp': floorLamp(ctx); break;
      case 'bin': bin(ctx); break;
      case 'window-bench': windowBench(ctx, (it.size ?? [1.7, 0.5])[0], seed); break;
      case 'string-lights': stringLights(ctx, Number(it.opts?.len ?? 4), Number(it.opts?.h ?? 1.2)); break;
      case 'planter': planterBox(ctx, (it.size ?? [0.46, 1.8])[1], seed); break;
      case 'bookcase': shelfUnit(ctx, Number(it.opts?.w ?? 1.1), 1.86, 0.34, seed); break;
      case 'sign': {
        const dept = ctx.deptColors[String(it.opts?.dept ?? '')];
        const color = dept ? rgbHex(mix(dept, C.ink, 0.38)) : String(it.opts?.color || C.teal);
        signBoard(ctx, String(it.opts?.text), color, Number(it.opts?.w ?? 1.7));
        break;
      }
      case 'poster': poster(ctx, Number(it.opts?.w ?? 0.6), Number(it.opts?.h ?? 0.8), Number(it.opts?.variant ?? 0)); break;
      case 'clock': wallClock(ctx); break;
      case 'pinboard': pinBoard(ctx, Number(it.opts?.w ?? 1.5), Number(it.opts?.h ?? 0.66), seed); break;
      case 'arc-lamp': arcPendant(ctx, Number(it.opts?.reach ?? 1.4), Number(it.opts?.height ?? 2), col(it.opts?.color, C.mustard)); break;
      case 'maker-bench': makerBench(ctx, seed); break;
      case 'beanbag': beanbag(ctx, col(it.opts?.color, C.mustard)); break;
      case 'side-table': sideTable(ctx, seed); break;
      case 'backpack': backpack(ctx, col(it.opts?.color, C.denim)); break;
      case 'skateboard': skateboard(ctx, col(it.opts?.color, C.terracotta)); break;
      case 'library-shelf': R.libraryShelf(ctx, Number(it.opts?.w ?? 1.4), 2.3, seed); break;
      case 'ladder': R.ladder(ctx); break;
      case 'reading-table': R.readingTable(ctx); break;
      case 'globe': R.globe(ctx); break;
      case 'armchair': R.armchair(ctx, col(it.opts?.color, C.teal)); break;
      case 'sofa': R.sofa(ctx, Number(it.opts?.w ?? 2.2), col(it.opts?.color, C.teal)); break;
      case 'coffee-table': R.coffeeTable(ctx, seed % 7); break;
      case 'owner-desk': R.ownerDesk(ctx); break;
      case 'trophy': R.trophyCabinet(ctx); break;
      case 'board-table': R.boardTable(ctx); break;
      case 'meeting-table': R.meetingTable(ctx); break;
      case 'round-meeting': R.roundMeeting(ctx); break;
      case 'screen-stand': R.screenStand(ctx, `room:${it.room}`); break;
      case 'wall-screen': R.wallScreen(ctx, Number(it.opts?.w ?? 2), Number(it.opts?.h ?? 1), `room:${it.room}`); break;
      case 'ops-wall': R.opsWall(ctx); break;
      case 'status-tower': R.statusTower(ctx); break;
      case 'lab-bench': R.labBench(ctx, seed); break;
      case 'sample-shelf': R.sampleShelf(ctx, (it.size ?? [1.8, 0.4])[0], seed); break;
      case 'drafting-table': R.draftingTable(ctx); break;
      case 'swatches': R.swatchBoard(ctx, seed); break;
      case 'easel': R.easel(ctx, Number(it.opts?.variant ?? 0)); break;
      case 'mannequin': R.mannequin(ctx); break;
      case 'chess-table': R.chessTable(ctx, seed); break;
      case 'coffee-bar': R.coffeeBar(ctx); break;
      case 'bar-back': R.barBack(ctx, seed); break;
      case 'fridge': R.fridge(ctx); break;
      case 'cooler': R.cooler(ctx); break;
      case 'foosball': R.foosball(ctx); break;
      case 'bench': R.bench(ctx); break;
      case 'safe': R.safe(ctx, Boolean(it.opts?.vault)); break;
      case 'device-shelf': R.deviceShelf(ctx, seed); break;
      case 'data-table': R.dataTable(ctx); break;
      case 'robot-stand': R.robotStand(ctx); break;
      case 'megaphone': R.megaphoneStand(ctx); break;
      default: throw new Error(`Modeli olmayan mobilya: ${it.kind}`);
    }
  });
}
