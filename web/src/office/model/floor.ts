/** Floor: individual planks (honey-colored oak) or tile. Shadow and AO come from the floor light texture. */
import { hex, mulberry, shade, type RGB, type Vec2, type Vec3 } from './builder.ts';
import { C } from './palette.ts';
import type { Ctx } from './ctx.ts';
import type { Room } from '../layout.ts';

export function floor(ctx: Ctx, room: Room, seed: number) {
  const b = ctx.solid;
  const old = b.jitter;
  b.jitter = 0;
  const rnd = mulberry(seed);
  const { x0, z0, x1, z1 } = room;
  const flat = (ax: number, az: number, bx: number, bz: number, y: number, col: RGB, flag: number) => {
    const uv: Vec2[] = [[flag, 0], [flag, 0], [flag, 0], [flag, 0]];
    const P: Vec3[] = [[ax, y, bz], [bx, y, bz], [bx, y, az], [ax, y, az]];
    b.quad(P[0]!, P[1]!, P[2]!, P[3]!, col, { uv });
  };
  if (room.floor === 'tile') {
    flat(x0, z0, x1, z1, -0.004, shade(C.creamShade, 0.82), 0);
    const t = 0.6;
    for (let i = 0; x0 + i * t < x1 - 0.01; i++) for (let j = 0; z0 + j * t < z1 - 0.01; j++) {
      const col = shade((i + j) % 2 ? '#E7D9C3' : '#DCCBB0', 0.97 + rnd() * 0.06);
      flat(x0 + i * t + 0.006, z0 + j * t + 0.006, Math.min(x1, x0 + (i + 1) * t) - 0.006, Math.min(z1, z0 + (j + 1) * t) - 0.006, 0, col, 0);
    }
  } else {
    const alongX = room.floor === 'planks-x';
    flat(x0, z0, x1, z1, -0.004, shade(C.oak[1], 0.72), 0);
    const u0 = alongX ? x0 : z0, u1 = alongX ? x1 : z1, v0 = alongX ? z0 : x0, v1 = alongX ? z1 : x1;
    const wid = 0.23;
    let row = 0;
    for (let v = v0; v < v1 - 0.01; v += wid, row++) {
      let u = u0 - rnd() * 1.2;
      while (u < u1) {
        const len = 1.0 + rnd() * 1.4;
        const a = Math.max(u0, u), e = Math.min(u1, u + len);
        u += len;
        if (e - a < 0.02) continue;
        const pick = rnd();
        const col = shade(hex(pick < 0.46 ? C.oak[0] : pick < 0.74 ? C.oak[1] : C.oak[2]), 0.955 + rnd() * 0.09);
        const ve = Math.min(v1, v + wid);
        if (alongX) flat(a + 0.003, v + 0.003, e - 0.003, ve - 0.003, 0, col, 0.5);
        else flat(v + 0.003, a + 0.003, ve - 0.003, e - 0.003, 0, col, 1);
      }
    }
  }
  b.jitter = old;
}
