/**
 * Builds the office's static geometry, bakes AO and the night lighting, and writes to web/public/office/.
 * node tools/bake-office.ts [--room engineering]... [--fast]
 * Sampling is split across worker threads.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { buildOffice } from '../web/src/office/model/build.ts';
import { JOB, OUT, planBake, Sampler, type SamplerInput } from '../web/src/office/model/bake.ts';
import type { AgentInfo } from '../web/src/office/model/ctx.ts';
import type { MeshBuilder } from '../web/src/office/model/builder.ts';
import { ROOMS, type RoomId } from '../web/src/office/layout.ts';

if (!isMainThread) {
  const sampler = new Sampler(workerData as SamplerInput);
  parentPort!.on('message', (m: { at: number; jobs: Float32Array }) => {
    const res = sampler.run(m.jobs);
    parentPort!.postMessage({ at: m.at, res }, [res.buffer as ArrayBuffer]);
  });
} else await main();

async function sampleAll(input: SamplerInput, jobs: Float32Array): Promise<Float32Array> {
  const total = jobs.length / JOB;
  const out = new Float32Array(total * OUT);
  const threads = Math.max(1, Math.min(10, availableParallelism() - 2));
  const chunk = 6000;
  let next = 0, done = 0;
  await new Promise<void>((resolve, reject) => {
    const workers = Array.from({ length: threads }, () => new Worker(new URL(import.meta.url), { workerData: input }));
    const feed = (w: Worker) => {
      if (next >= total) return;
      const at = next;
      next += chunk;
      w.postMessage({ at, jobs: jobs.slice(at * JOB, Math.min(total, at + chunk) * JOB) });
    };
    for (const w of workers) {
      w.on('error', reject);
      w.on('message', (m: { at: number; res: Float32Array }) => {
        out.set(m.res, m.at * OUT);
        done += m.res.length / OUT;
        if (done >= total) { for (const x of workers) void x.terminate(); resolve(); } else feed(w);
      });
      feed(w);
    }
  });
  return out;
}

interface Org {
  departments: { id: string; color: string }[];
  agents: { id: string; name: string; department: string; look: { accent: string; deskProp: string } }[];
}

async function main() {
  const { values } = parseArgs({ options: { room: { type: 'string', multiple: true }, fast: { type: 'boolean' } } });
  const rooms = (values.room ?? ROOMS.map((r) => r.id)) as RoomId[];
  const root = new URL('../', import.meta.url);
  // The baked office is modeled on the Venture Studio roster (desk props, department colors), whatever team the user runs.
  const org = JSON.parse(readFileSync(new URL('templates/venture-studio/organization.json', root), 'utf8')) as Org;
  const agents: AgentInfo[] = org.agents.map((a) => {
    const deptColor = org.departments.find((d) => d.id === a.department)?.color ?? '#8FA693';
    return { id: a.id, name: a.name, dept: a.department, deskProp: a.look.deskProp, accent: a.look.accent, deptColor };
  });

  const t0 = performance.now();
  const { ctx, region } = buildOffice(rooms, agents, Object.fromEntries(org.departments.map((d) => [d.id, d.color])));
  const plan = planBake(ctx.solid, region, values.fast ? { floorTexel: 0.08, texel: 0.09 } : { floorTexel: 0.042, texel: 0.045 });
  const results = await sampleAll({ ...plan.blockers, lights: ctx.lights, rays: values.fast ? 12 : 40 }, plan.jobs);
  const light = plan.resolve(results);

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const put = (a: Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array) => {
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const at = { offset, length: a.length };
    chunks.push(bytes);
    offset += bytes.length;
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
    return at;
  };

  const n = plan.pos.length / 3;
  const normal = new Int8Array(n * 4);
  const color = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      normal[i * 4 + k] = Math.round(plan.nrm[i * 3 + k]! * 127);
      color[i * 4 + k] = Math.round(Math.max(0, Math.min(1, plan.col[i * 3 + k]!)) * 255);
    }
    color[i * 4 + 3] = Math.round(plan.flag[i]! * 255);
  }
  const extra = (b: MeshBuilder) => ({
    position: put(new Float32Array(b.pos)),
    color: put(new Float32Array(b.col)),
    uv: put(new Float32Array(b.uv)),
    aux: put(new Float32Array(b.aux)),
    index: put(new Uint32Array(b.idx)),
  });

  const manifest = {
    version: 2,
    rooms,
    region,
    solid: { position: put(plan.pos), normal: put(normal), color: put(color), bake: put(light.bake), lm: put(plan.lm), index: put(plan.idx) },
    glass: extra(ctx.glass),
    glow: extra(ctx.glow),
    screen: extra(ctx.screen),
    sign: extra(ctx.sign),
    atlas: { ...plan.atlas, data: put(light.atlas) },
    floor: { ...plan.floor, data: put(light.floor) },
    lights: ctx.lights,
    signs: ctx.signs,
    screens: ctx.screens,
    steam: ctx.steam,
  };

  const out = new URL('web/public/office/', root);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('office.bin', out), Buffer.concat(chunks));
  writeFileSync(new URL('office.json', out), JSON.stringify(manifest));
  const tris = plan.idx.length / 3, extraTris = [ctx.glass, ctx.glow, ctx.screen, ctx.sign].reduce((s, b) => s + b.idx.length / 3, 0);
  console.log(`vertices ${n}, body triangles ${tris}, other ${extraTris}, lights ${ctx.lights.length}, atlas ${plan.atlas.w}x${plan.atlas.h}, floor ${plan.floor.w}x${plan.floor.h}, samples ${plan.jobs.length / JOB}, ${(offset / 1e6).toFixed(1)} MB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
