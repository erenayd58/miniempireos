import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { append, openDb } from '../core/db.ts';
import { rowToEvent } from '../core/db.ts';
import { usageReport, costOf } from '../server/usage.ts';
import { defaultProjectsDir, projectDirName, TranscriptWatcher } from '../server/transcripts.ts';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-tr-'));
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

let n = 0;
let dir = '';
let db: ReturnType<typeof openDb>;
let watcher: TranscriptWatcher;
beforeEach(() => {
  const home = path.join(base, String(++n));
  dir = path.join(home, 'projects');
  fs.mkdirSync(path.join(dir, 'sess-1', 'subagents'), { recursive: true });
  db = openDb(path.join(home, 'studio.db'));
  watcher = new TranscriptWatcher(db, dir);
});
afterEach(() => db.close());

const T0 = Date.parse('2026-12-19T10:00:00.000Z');
const iso = (offsetSec: number) => new Date(T0 + offsetSec * 1000).toISOString();
const line = (o: object) => `${JSON.stringify(o)}\n`;
const main = () => path.join(dir, 'sess-1.jsonl');
const sub = (name = 'agent-abackend-developer-0123456789abcdef.jsonl') => path.join(dir, 'sess-1', 'subagents', name);

const USAGE = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 300, cache_creation: { ephemeral_5m_input_tokens: 100, ephemeral_1h_input_tokens: 200 } };
const assistant = (sec: number, id: string, content: object[], extra: { stop?: string; model?: string; usage?: object } = {}) =>
  line({ type: 'assistant', timestamp: iso(sec), sessionId: 'sess-1', message: { id, model: extra.model ?? 'claude-opus-5-5', role: 'assistant', content, stop_reason: extra.stop ?? 'tool_use', usage: extra.usage ?? USAGE } });
const toolUse = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const result = (sec: number, id: string, isError?: boolean) =>
  line({ type: 'user', timestamp: iso(sec), sessionId: 'sess-1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'SECRET-TOOL-RESULT', ...(isError ? { is_error: true } : {}) }] } });
const events = () => (db.prepare('SELECT * FROM events ORDER BY id').all() as Record<string, unknown>[]).map(rowToEvent);
const ofType = (t: string) => events().filter((e) => e.type === t);

describe('transcript reader', () => {
  it('derives the project folder name like Claude Code', () => {
    if (process.platform === 'win32') expect(projectDirName('D:\\ProjectStudio')).toBe('D--ProjectStudio');
    else expect(projectDirName('/home/x/ProjectStudio')).toBe('-home-x-ProjectStudio'); // audit-ignore (fake fixture)
    expect(defaultProjectsDir('/a/b')).toContain(projectDirName('/a/b'));
  });

  it('produces tool calls with the record\'s own time, duration and summary; stores no secret content', () => {
    fs.writeFileSync(main(),
      assistant(0, 'm1', [{ type: 'thinking', thinking: 'SECRET-THOUGHT' }, toolUse('c1', 'Bash', { command: 'echo SECRET-COMMAND', description: 'Running tests' })])
      + result(2, 'c1')
      + assistant(3, 'm2', [toolUse('c2', 'Read', { file_path: path.join(base, 'outside.txt') })]) + result(4, 'c2', true));
    const r = watcher.poll();
    expect(r.events).toBeGreaterThan(0);
    const [start1, start2] = ofType('tool.start');
    expect(start1).toMatchObject({ actor: 'lead', origin: 'transcript', ts: T0, session: 'sess-1', data: { tool: 'Bash', category: 'terminal', summary: 'Running tests', callId: 'c1' } });
    expect(ofType('tool.end')[0]).toMatchObject({ ts: T0 + 2000, data: { callId: 'c1', ms: 2000 } });
    expect(ofType('tool.fail')[0]).toMatchObject({ ts: T0 + 4000, data: { callId: 'c2' } });
    expect(start2!.data).toMatchObject({ file: '[outside project]' });
    const dump = JSON.stringify(db.prepare('SELECT data FROM events').all());
    for (const secret of ['SECRET-THOUGHT', 'SECRET-COMMAND', 'SECRET-TOOL-RESULT']) expect(dump).not.toContain(secret);
  });

  it('separates messages, delegation, going idle and the owner prompt', () => {
    fs.writeFileSync(main(),
      line({ type: 'user', timestamp: iso(0), sessionId: 'sess-1', origin: { kind: 'human' }, message: { role: 'user', content: '<system-reminder>hidden</system-reminder>Hello team' } })
      + line({ type: 'user', timestamp: iso(1), sessionId: 'sess-1', message: { role: 'user', content: '<teammate-message teammate_id="x">hi</teammate-message>' } })
      + line({ type: 'user', timestamp: iso(1), sessionId: 'sess-1', message: { role: 'user', content: 'Another Claude session sent a message: hi' } })
      + line({ type: 'user', timestamp: iso(2), sessionId: 'sess-1', isMeta: true, message: { role: 'user', content: 'meta' } })
      + line({ type: 'user', timestamp: iso(3), sessionId: 'sess-1', origin: { kind: 'task-notification' }, message: { role: 'user', content: 'notification' } })
      + assistant(4, 'm1', [toolUse('a1', 'Agent', { name: 'frontend-developer', subagent_type: 'frontend-developer', description: 'T-3', prompt: 'x' }), toolUse('s1', 'SendMessage', { to: 'main', message: 'Hello, done', summary: 'done' })])
      + assistant(5, 'm2', [{ type: 'text', text: 'last' }], { stop: 'end_turn' })
      + assistant(5, 'm2', [{ type: 'text', text: 'last' }], { stop: 'end_turn' }));
    watcher.poll();
    expect(ofType('owner.prompt').map((e) => e.data)).toEqual([{ text: 'Hello team' }]);
    expect(ofType('owner.prompt')[0]).toMatchObject({ actor: 'owner', target: 'lead' });
    expect(ofType('agent.start').length).toBe(4); // owner prompt, two team/session messages, notification; the meta line does not count
    expect(ofType('agent.spawned')[0]).toMatchObject({ target: 'frontend-developer', data: { agent: 'frontend-developer', callId: 'a1' } });
    expect(ofType('message.sent')[0]).toMatchObject({ actor: 'lead', target: 'lead', data: { text: 'Hello, done', native: true, callId: 's1' } });
    expect(ofType('agent.idle').length).toBe(1); // a repeated line of the same message counts once
  });

  it('limits the owner prompt to 600 characters and masks the secret key', () => {
    fs.writeFileSync(main(), line({ type: 'user', timestamp: iso(0), sessionId: 's', origin: { kind: 'human' }, message: { role: 'user', content: `key sk-ant-abcdefghijklmnopqrstuvwxyz0123 ${'a'.repeat(900)}` } })); // audit-ignore (fake fixture)
    watcher.poll();
    const text = (ofType('owner.prompt')[0]!.data as { text: string }).text;
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text).not.toContain('sk-ant-abcdefghijklmnop'); // audit-ignore (fake fixture)
  });

  it('does not count team and other-session messages as owner prompts; takes only the human-marked record', () => {
    const user = (sec: number, content: string, extra: object = {}) => line({ type: 'user', timestamp: iso(sec), sessionId: 'sess-1', message: { role: 'user', content }, ...extra });
    fs.writeFileSync(main(),
      user(0, 'Another Claude session sent a message: <teammate-message>x</teammate-message>')
      + user(1, '<teammate-message teammate_id="a">x</teammate-message>', { origin: { kind: 'human' } })
      + user(2, 'Free text but unmarked')
      + user(3, 'Real prompt', { origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' }));
    watcher.poll();
    expect(ofType('owner.prompt').map((e) => e.data)).toEqual([{ text: 'Real prompt' }]);
  });

  it('produces no transcript activity after a session\'s first hook event but still reads usage', () => {
    append(db, { type: 'agent.start', actor: 'lead', origin: 'hook', session: 'sess-1', ts: T0 + 1500, data: {} });
    fs.writeFileSync(main(), assistant(0, 'm1', [toolUse('c1', 'Grep', {})]) + assistant(3, 'm2', [toolUse('c2', 'Grep', {})]));
    watcher.poll();
    expect(ofType('tool.start').map((e) => (e.data as { callId: string }).callId)).toEqual(['c1']);
    expect((db.prepare('SELECT COUNT(*) AS c FROM usage').get() as { c: number }).c).toBe(2);
  });

  it('resolves a team member\'s identity from the adjacent meta file', () => {
    const file = sub('agent-abackend-developer-0123456789abcdef.jsonl');
    fs.writeFileSync(file.replace('.jsonl', '.meta.json'), JSON.stringify({ name: 'qa-engineer', agentType: 'qa-engineer' }));
    fs.writeFileSync(file, line({ type: 'user', timestamp: iso(0), sessionId: 'sess-1', message: { role: 'user', content: 'task' } }) + assistant(1, 'x1', [toolUse('k1', 'Grep', { pattern: 'a' })]));
    const noMeta = sub('agent-afrontend-developer-fedcba9876543210.jsonl');
    fs.writeFileSync(noMeta, assistant(2, 'x2', [toolUse('k2', 'Grep', { pattern: 'a' })]));
    watcher.poll();
    const byCall = Object.fromEntries(ofType('tool.start').map((e) => [(e.data as { callId: string }).callId, e.actor]));
    expect(byCall).toEqual({ k1: 'qa-engineer', k2: 'frontend-developer' });
    expect(ofType('agent.start')[0]).toMatchObject({ actor: 'qa-engineer', ts: T0 });
  });

  it('deduplicates usage by message id, keeps the largest value and computes the price', () => {
    const partial = { ...USAGE, output_tokens: 5 };
    fs.writeFileSync(main(),
      assistant(0, 'dup', [{ type: 'text', text: 'a' }], { usage: partial, stop: 'x' }) + assistant(1, 'dup', [toolUse('u1', 'Grep', {})], { usage: USAGE })
      + assistant(2, 'other', [{ type: 'text', text: 'b' }], { usage: USAGE, model: 'claude-new-9-9', stop: 'end_turn' }));
    watcher.poll();
    expect((db.prepare('SELECT COUNT(*) AS c FROM usage').get() as { c: number }).c).toBe(2);
    expect(db.prepare("SELECT output, cacheWrite5m, cacheWrite1h FROM usage WHERE messageId = 'dup'").get()).toMatchObject({ output: 20, cacheWrite5m: 100, cacheWrite1h: 200 });
    const rep = usageReport(db, 1, T0 + 60_000);
    expect(rep.total.messages).toBe(2);
    expect(rep.unpriced).toEqual(['claude-new-9-9']);
    // opus: 10*4 + 100*5 + 200*8 + 1000*0.2 + 20*20 = 2740 / 1e6
    expect(costOf({ model: 'claude-opus-5-5', input: 10, output: 20, cacheRead: 1000, cacheWrite5m: 100, cacheWrite1h: 200 })).toBeCloseTo(0.00274, 8);
    expect(rep.byAgent[0]!.key).toBe('lead');
  });

  it('haiku pricing moves to the upper tier when the prompt exceeds 100k tokens', () => {
    const low = costOf({ model: 'claude-haiku-5-5', input: 1_000_000, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 });
    const high = costOf({ model: 'claude-haiku-5-5', input: 100_001, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 });
    expect(high).toBeCloseTo(100_001 * 0.5 / 1e6, 8);
    expect(low).toBeCloseTo(1 * 0.5, 8); // 1M input is in the upper tier
    expect(costOf({ model: 'claude-haiku-5-5', input: 1000, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 })).toBeCloseTo(1000 * 0.1 / 1e6, 10);
  });

  it('resumes where it left off after a restart, waits for a partial line and does not reproduce events', () => {
    const first = assistant(0, 'm1', [toolUse('c1', 'Grep', {})]);
    const second = result(1, 'c1');
    fs.writeFileSync(main(), first + second.slice(0, 40)); // the second line is partial
    watcher.poll();
    expect(events().map((e) => e.type)).toEqual(['tool.start']);

    const again = new TranscriptWatcher(db, dir); // the process restarted
    expect(again.poll().events).toBe(0);
    fs.appendFileSync(main(), second.slice(40)); // the line was completed
    again.poll();
    again.poll();
    expect(events().map((e) => e.type)).toEqual(['tool.start', 'tool.end']);
    expect(ofType('tool.end')[0]).toMatchObject({ data: { ms: 1000, summary: 'searching project files' } });
    expect((db.prepare('SELECT COUNT(*) AS c FROM usage').get() as { c: number }).c).toBe(1);
  });

  it('completes a result arriving in another poll from a start that is not in memory', () => {
    fs.writeFileSync(main(), assistant(0, 'm1', [toolUse('c9', 'Read', { file_path: path.join(base, 'x.md') })]));
    watcher.poll();
    fs.appendFileSync(main(), result(3, 'c9'));
    new TranscriptWatcher(db, dir).poll();
    expect(ofType('tool.end')[0]).toMatchObject({ data: { callId: 'c9', tool: 'Read', ms: 3000 } });
  });

  it('does not write the same call (callId) and message twice with the hook', () => {
    append(db, { type: 'tool.start', actor: 'lead', origin: 'hook', data: { tool: 'Grep', category: 'reading', summary: 'x', callId: 'h1' } });
    append(db, { type: 'tool.end', actor: 'lead', origin: 'hook', data: { tool: 'Grep', category: 'reading', summary: 'x', callId: 'h1' } });
    append(db, { type: 'message.sent', actor: 'lead', target: 'qa-engineer', origin: 'hook', data: { text: 'hi', native: true, callId: 'h2' } });
    fs.writeFileSync(main(), assistant(0, 'm1', [toolUse('h1', 'Grep', {}), toolUse('h2', 'SendMessage', { to: 'qa-engineer', message: 'hi' })]) + result(1, 'h1'));
    watcher.poll();
    expect(ofType('tool.start').filter((e) => (e.data as { callId?: string }).callId === 'h1').length).toBe(1);
    expect(ofType('tool.end').length).toBe(1);
    expect(ofType('message.sent').length).toBe(1);
    expect(ofType('tool.start').length).toBe(2); // only h2 is new
  });

  it('skips malformed lines and unknown record types', () => {
    fs.writeFileSync(main(), `{malformed\n${line({ type: 'api-request-blob', message: { role: 'user' } })}${line({ type: 'assistant', timestamp: 'yesterday', message: {} })}${assistant(0, 'ok', [toolUse('z', 'Glob', {})])}`);
    expect(() => watcher.poll()).not.toThrow();
    expect(ofType('tool.start').length).toBe(1);
  });

  it('returns empty silently when the transcript folder does not exist', () => {
    expect(new TranscriptWatcher(db, path.join(base, 'missing')).poll()).toEqual({ events: 0, usage: 0, more: false });
  });

  it('attaches events to a task by the assignee\'s timeline', () => {
    append(db, { type: 'task.created', actor: 'lead', task: 'T-1', origin: 'cli', ts: T0 - 5000, data: { title: 'x', priority: 'normal', status: 'todo', deps: [], assignee: 'lead' } });
    append(db, { type: 'task.status', actor: 'lead', target: 'lead', task: 'T-1', origin: 'cli', ts: T0 + 500, data: { from: 'todo', to: 'in_progress' } });
    fs.writeFileSync(main(), assistant(0, 'm1', [toolUse('t1', 'Grep', {})]) + assistant(1, 'm2', [toolUse('t2', 'Grep', {})]));
    watcher.poll();
    const tasks = Object.fromEntries(ofType('tool.start').map((e) => [(e.data as { callId: string }).callId, e.task ?? null]));
    expect(tasks).toEqual({ t1: null, t2: 'T-1' });
  });
});
