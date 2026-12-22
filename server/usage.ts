import type { DatabaseSync } from 'node:sqlite';
import type { UsageBucket, UsageReport } from '../core/api.ts';

/** USD per million tokens: input, 5-min cache write, 1-hour cache write, cache read, output. */
type Price = readonly [input: number, write5m: number, write1h: number, read: number, output: number];
const PRICES: Record<string, (promptTokens: number) => Price> = {
  'opus-5-5': () => [4, 5, 8, 0.2, 20],
  'sonnet-5-5': () => [2, 2.5, 4, 0.1, 10],
  'haiku-5-5': (prompt) => (prompt <= 100_000 ? [0.1, 0.125, 0.2, 0.01, 0.5] : [0.5, 0.625, 1, 0.05, 2.5]),
  'fable-5-2': () => [8, 10, 16, 0.2, 40],
};

export interface UsageRow { messageId: string; ts: number; session: string; agent: string; model: string; input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number }
type Tokens = Pick<UsageRow, 'model' | 'input' | 'output' | 'cacheRead' | 'cacheWrite5m' | 'cacheWrite1h'>;

/** Cost at list price; null if the model is unknown. */
export function costOf(u: Tokens): number | null {
  const name = /^(?:.*\.)?claude-([a-z]+-\d+-\d+)(?:-\d{8})?(?:\[1m\])?$/.exec(u.model)?.[1] ?? '';
  if (!Object.hasOwn(PRICES, name)) return null;
  const [input, w5, w1, read, output] = PRICES[name]!(u.input + u.cacheRead + u.cacheWrite5m + u.cacheWrite1h);
  return (u.input * input + u.cacheWrite5m * w5 + u.cacheWrite1h * w1 + u.cacheRead * read + u.output * output) / 1e6;
}

/** The same message appears on several transcript lines; the largest value is kept for partial lines. */
export function saveUsage(db: DatabaseSync, u: UsageRow): void {
  db.prepare(`INSERT INTO usage(messageId, ts, session, agent, model, input, output, cacheRead, cacheWrite5m, cacheWrite1h) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(messageId) DO UPDATE SET input = max(input, excluded.input), output = max(output, excluded.output), cacheRead = max(cacheRead, excluded.cacheRead),
      cacheWrite5m = max(cacheWrite5m, excluded.cacheWrite5m), cacheWrite1h = max(cacheWrite1h, excluded.cacheWrite1h)`)
    .run(u.messageId, u.ts, u.session, u.agent, u.model, u.input, u.output, u.cacheRead, u.cacheWrite5m, u.cacheWrite1h);
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const bucket = (key: string): UsageBucket => ({ key, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, messages: 0 });

/** Report for the last `days` days including today, in the local calendar. Empty days are listed with zeros. */
export function usageReport(db: DatabaseSync, days: number, now = Date.now()): UsageReport {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const from = start.getTime();

  const total = bucket('total');
  const byDay = new Map<string, UsageBucket>(), byModel = new Map<string, UsageBucket>(), byAgent = new Map<string, UsageBucket>();
  for (const d = new Date(from); d.getTime() <= now; d.setDate(d.getDate() + 1)) byDay.set(dayKey(d), bucket(dayKey(d)));
  const unpriced = new Set<string>();
  const of = (m: Map<string, UsageBucket>, key: string) => m.get(key) ?? (m.set(key, bucket(key)), m.get(key)!);

  for (const u of db.prepare('SELECT * FROM usage WHERE ts BETWEEN ? AND ? ORDER BY ts').all(from, now) as unknown as UsageRow[]) {
    const cost = costOf(u);
    if (cost === null) unpriced.add(u.model);
    for (const b of [total, of(byDay, dayKey(new Date(u.ts))), of(byModel, u.model), of(byAgent, u.agent)]) {
      b.input += u.input; b.output += u.output; b.cacheRead += u.cacheRead; b.cacheWrite += u.cacheWrite5m + u.cacheWrite1h;
      b.costUsd += cost ?? 0; b.messages++;
    }
  }
  const sorted = (m: Map<string, UsageBucket>) => [...m.values()].sort((a, b) => b.costUsd - a.costUsd || b.output - a.output);
  return { from, to: now, total, byDay: [...byDay.values()], byModel: sorted(byModel), byAgent: sorted(byAgent), activeMs: activeTime(db, from, now), unpriced: [...unpriced] };
}

/** Time covered by tool calls; concurrent calls count once. */
function activeTime(db: DatabaseSync, from: number, to: number): Record<string, number> {
  const rows = db.prepare(`SELECT actor, type, ts, json_extract(data, '$.callId') AS callId, json_extract(data, '$.ms') AS ms
    FROM events WHERE type IN ('tool.start','tool.end','tool.fail') AND ts BETWEEN ? AND ? ORDER BY ts, id`).all(from, to) as { actor: string; type: string; ts: number; callId: string | null; ms: number | null }[];
  const starts = new Map<string, number>();
  const spans = new Map<string, [number, number][]>();
  for (const r of rows) {
    if (r.type === 'tool.start') { if (r.callId) starts.set(r.callId, r.ts); continue; }
    const begin = r.ms !== null ? r.ts - r.ms : starts.get(r.callId ?? '');
    if (begin === undefined) continue;
    const list = spans.get(r.actor) ?? [];
    list.push([Math.max(begin, from), r.ts]);
    spans.set(r.actor, list);
  }
  return Object.fromEntries([...spans].map(([actor, list]) => {
    let sum = 0, end = 0;
    for (const [a, b] of list.sort((x, y) => x[0] - y[0])) { sum += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
    return [actor, sum];
  }));
}
