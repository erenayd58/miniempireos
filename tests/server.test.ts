import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../core/actions.ts';
import { append, openDb, setSetting } from '../core/db.ts';
import { createApp } from '../server/app.ts';
import { OWNER, LEAD, type StudioEvent } from '../core/types.ts';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-srv-'));
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

let n = 0;
let root = '';
let db: ReturnType<typeof openDb>;
let studio: ReturnType<typeof createApp>;
const H = { host: '127.0.0.1:4317' };
const JSON_H = { ...H, 'content-type': 'application/json' };

beforeEach(() => {
  const home = path.join(base, String(++n));
  root = path.join(home, 'project');
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'projects', 'v1'), { recursive: true });
  fs.mkdirSync(path.join(root, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'note.md'), '# Note\nhello');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(root, 'outside.txt'), 'outside');
  fs.mkdirSync(path.join(root, 'company'), { recursive: true });
  fs.copyFileSync(path.join(import.meta.dirname, '..', 'templates', 'venture-studio', 'organization.json'), path.join(root, 'company', 'organization.json'));
  fs.writeFileSync(path.join(root, '.claude', 'agents', 'qa-engineer.md'), '---\nname: qa-engineer\nmodel: sonnet\ndescription: Test\n---\nbody text\n');
  db = openDb(path.join(home, 'studio.db'));
  studio = createApp({ db, root, pollMs: 20 });
});
afterEach(() => { studio.stop(); db.close(); });

const get = (url: string, headers: Record<string, string> = H) => studio.app.request(`http://127.0.0.1:4317${url}`, { headers });
const send = (method: string, url: string, body?: unknown, headers: Record<string, string> = JSON_H) =>
  studio.app.request(`http://127.0.0.1:4317${url}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const ev = (type: 'tool.start' | 'agent.idle', actor = LEAD, extra: object = {}) =>
  append(db, type === 'tool.start'
    ? { type, actor, origin: 'hook', data: { tool: 'Grep', category: 'reading', summary: 'search' }, ...extra }
    : { type, actor, origin: 'hook', data: {}, ...extra })!;

describe('localhost redirect and workspace id', () => {
  it('sends page loads on 127.0.0.1 to localhost (WebAuthn needs the name) but leaves API calls alone', async () => {
    const page = await get('/office?x=1', { host: '127.0.0.1:4317', accept: 'text/html' });
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('http://localhost:4317/office?x=1');
    expect((await get('/office', { host: 'localhost:4317', accept: 'text/html' })).status).not.toBe(302);
    expect((await get('/api/usage', { host: '127.0.0.1:4317', accept: 'text/html' })).status).toBe(200);
  });
  it('reports a stable workspace id that does not contain the path', async () => {
    const a = await (await get('/api/workspace')).json() as { id: string };
    expect(a.id).toMatch(/^[0-9a-f]{16}$/);
    expect(((await (await get('/api/workspace')).json()) as { id: string }).id).toBe(a.id);
  });
});

describe('security: Host and Origin', () => {
  it('rejects a non-local Host header as DNS rebinding', async () => {
    for (const host of ['evil.example', 'evil.example:4317', '127.0.0.1.evil.example', 'localhost.evil.example:80']) {
      const r = await get('/api/snapshot', { host });
      expect(r.status, host).toBe(403);
    }
    for (const host of ['127.0.0.1:4317', 'localhost:4317', '[::1]:4317', 'LOCALHOST']) expect((await get('/api/usage', { host })).status, host).toBe(200);
  });

  it('rejects a non-local Origin and cross-site requests on writes; only the same origin is accepted', async () => {
    const body = { text: 'hello' };
    expect((await send('POST', '/api/commands', body, { ...JSON_H, origin: 'http://evil.example' })).status).toBe(403);
    expect((await send('POST', '/api/commands', body, { ...JSON_H, origin: 'null' })).status).toBe(403);
    expect((await send('POST', '/api/commands', body, { ...JSON_H, origin: 'http://localhost.evil.example' })).status).toBe(403);
    expect((await send('POST', '/api/commands', body, { ...JSON_H, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await send('POST', '/api/commands', body, { ...JSON_H, origin: 'http://localhost:5173' })).status).toBe(403); // another local app
    expect((await send('POST', '/api/commands', body, { ...JSON_H, host: '127.0.0.1:4317', origin: 'http://127.0.0.1:4317' })).status).toBe(200);
    expect((await send('POST', '/api/commands', body)).status).toBe(200); // no Origin: CLI, curl
    expect((db.prepare("SELECT COUNT(*) AS c FROM commands").get() as { c: number }).c).toBe(2);
  });

  it('rejects a non-JSON body, malformed JSON and an oversized body', async () => {
    expect((await send('POST', '/api/commands', undefined, { ...H, 'content-type': 'text/plain' })).status).toBe(400);
    const plain = await studio.app.request('http://127.0.0.1:4317/api/commands', { method: 'POST', headers: { ...H, 'content-type': 'text/plain' }, body: '{"text":"x"}' });
    expect(plain.status).toBe(400);
    const broken = await studio.app.request('http://127.0.0.1:4317/api/commands', { method: 'POST', headers: JSON_H, body: '{malformed' });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toEqual({ error: 'Invalid JSON body.' });
    const big = await studio.app.request('http://127.0.0.1:4317/api/commands', { method: 'POST', headers: JSON_H, body: JSON.stringify({ text: 'a'.repeat(300_000) }) });
    expect(big.status).toBe(413);
    expect((await send('POST', '/api/commands', [1])).status).toBe(400);
  });
});

describe('/api/file', () => {
  const file = async (p: string) => get(`/api/file?path=${encodeURIComponent(p)}`);

  it('serves text from an allowed folder', async () => {
    const r = await file('docs/note.md');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ path: 'docs/note.md', content: '# Note\nhello', truncated: false });
  });

  it('rejects a .. escape, an absolute path, and sensitive and non-allowed files', async () => {
    for (const p of ['../outside.txt', 'docs/../../outside.txt', 'docs/..\\..\\outside.txt', path.join(root, 'docs', 'note.md'), '.env', 'outside.txt', 'docs/../.env', 'C:\\Windows\\win.ini', 'docs/note.md:ads', '']) {
      expect((await file(p)).status, p).toBe(403);
    }
    expect((await file('docs/missing.md')).status).toBe(404);
  });

  it('rejects a symlink that leaves the allowed folder', async () => {
    const link = path.join(root, 'docs', 'link.txt');
    try { fs.symlinkSync(path.join(root, 'outside.txt'), link, 'file'); } catch { return; } // skip if there is no privilege
    expect((await file('docs/link.txt')).status).toBe(403);
  });

  it('serves a file with a delivery record even outside the allowed folders', async () => {
    fs.writeFileSync(path.join(root, 'summary.md'), 'delivered');
    expect((await file('summary.md')).status).toBe(403);
    db.prepare('INSERT INTO deliverables(id, project, task, title, path, kind, by_, ts) VALUES(?,?,?,?,?,?,?,?)').run('F-1', null, null, 'Summary', 'summary.md', 'doc', LEAD, 1);
    expect((await file('summary.md')).status).toBe(200);
  });
});

describe('read endpoints', () => {
  it('the snapshot is consistent: live and lastEventId come from the same instant', async () => {
    ev('tool.start', 'qa-engineer');
    const s = (await (await get('/api/snapshot')).json()) as { lastEventId: number; live: { lastEventId: number; agents: Record<string, { presence: string }> }; limits: object; integration: object; organization: { agents: unknown[] } };
    expect(s.lastEventId).toBe(1);
    expect(s.live.lastEventId).toBe(1);
    expect(s.live.agents['qa-engineer']!.presence).toBe('working');
    expect(s.organization.agents.length).toBeGreaterThan(5);
    expect(s.integration).toMatchObject({ transcripts: false, hooks: true, wake: false });
  });

  it('integration: hook activity derives from the event log, the waiter from the waker setting and process liveness', async () => {
    const integ = async () => ((await (await get('/api/snapshot')).json()) as { integration: { hooks: boolean; wake: boolean } }).integration;
    expect(await integ()).toMatchObject({ hooks: false, wake: false });
    setSetting(db, 'waker', { pid: process.pid, session: 's' });
    expect((await integ()).wake).toBe(true);
    setSetting(db, 'waker', { pid: 2 ** 22 + 12345, session: 's' });
    expect((await integ()).wake).toBe(false);
    append(db, { type: 'agent.idle', actor: 'qa-engineer', origin: 'transcript', data: {} });
    expect((await integ()).hooks).toBe(false); // a transcript record does not count as a hook
  });

  it('event filters: from/to inclusive, after, types, actor, agent, last', async () => {
    const t = 1_700_000_000_000;
    const ids = [
      append(db, { type: 'agent.idle', actor: 'qa-engineer', origin: 'hook', ts: t, data: {} })!.id,
      append(db, { type: 'message.sent', actor: LEAD, target: 'qa-engineer', origin: 'hook', ts: t + 10, data: { text: 'a', native: true } })!.id,
      append(db, { type: 'tool.start', actor: 'qa-engineer', origin: 'hook', ts: t + 20, task: 'T-9', data: { tool: 'Grep', category: 'reading', summary: 's' } })!.id,
      append(db, { type: 'agent.idle', actor: 'frontend-developer', origin: 'hook', ts: t + 30, data: {} })!.id,
    ];
    const q = async (qs: string) => ((await (await get(`/api/events?${qs}`)).json()) as StudioEvent[]).map((e) => e.id);
    expect(await q('')).toEqual(ids);
    expect(await q(`from=${t + 10}&to=${t + 20}`)).toEqual([ids[1], ids[2]]);
    expect(await q(`after=${ids[1]}`)).toEqual([ids[2], ids[3]]);
    expect(await q('types=message.sent,tool.start')).toEqual([ids[1], ids[2]]);
    expect(await q('actor=qa-engineer')).toEqual([ids[0], ids[2]]);
    expect(await q('agent=qa-engineer')).toEqual([ids[0], ids[1], ids[2]]);
    expect(await q('task=T-9')).toEqual([ids[2]]);
    expect(await q('last=2')).toEqual([ids[2], ids[3]]);
    expect(await q('agent=qa-engineer&last=2')).toEqual([ids[1], ids[2]]);
    expect(await q(`after=${ids[0]}&limit=1`)).toEqual([ids[1]]);
    expect((await get('/api/events?after=abc')).status).toBe(400);
  });

  it('splits work periods at 30 minutes of silence, newest first', async () => {
    const now = Date.now();
    append(db, { type: 'agent.start', actor: 'qa-engineer', origin: 'hook', ts: now - 3 * 3_600_000, data: {} });
    append(db, { type: 'agent.idle', actor: 'qa-engineer', origin: 'hook', ts: now - 3 * 3_600_000 + 60_000, data: {} });
    append(db, { type: 'owner.prompt', actor: OWNER, target: LEAD, origin: 'hook', ts: now - 60_000, data: { text: 'hi' } });
    const periods = (await (await get('/api/periods?days=1')).json()) as { events: number; agents: string[]; highlights: StudioEvent[] }[];
    expect(periods.map((p) => p.events)).toEqual([1, 2]);
    expect(periods[0]!.highlights[0]!.type).toBe('owner.prompt');
    expect(periods[1]!.agents).toEqual(['qa-engineer']);
  });

  it('usage report: includes empty days, the day count is bounded', async () => {
    const r = (await (await get('/api/usage?days=3')).json()) as { byDay: unknown[]; total: { messages: number } };
    expect(r.byDay.length).toBe(3);
    expect(r.total.messages).toBe(0);
    expect((await get('/api/usage?days=zzz')).status).toBe(400);
  });
});

describe('write endpoints', () => {
  it('queues an owner message, rejects an empty message and overlong text', async () => {
    const r = await send('POST', '/api/commands', { text: '  Hello  ' });
    expect(await r.json()).toEqual({ id: 'C-1' });
    expect(db.prepare('SELECT text FROM commands').get()).toEqual({ text: 'Hello' });
    expect((await send('POST', '/api/commands', { text: '   ' })).status).toBe(400);
    expect((await send('POST', '/api/commands', { text: 5 })).status).toBe(400);
    expect((await send('POST', '/api/commands', { text: 'a'.repeat(9000) })).status).toBe(400);
  });

  it('creates a task; rejects an invalid field and a rule violation with an error message', async () => {
    const ok = await send('POST', '/api/tasks', { title: 'New task', assignee: 'qa-engineer', reviewer: 'backend-developer', priority: 'high', deps: [] });
    expect(ok.status).toBe(200);
    const { id } = (await ok.json()) as { id: string };
    expect(db.prepare('SELECT createdBy, priority FROM tasks WHERE id = ?').get(id)).toEqual({ createdBy: 'owner', priority: 'high' });
    for (const bad of [{}, { title: 3 }, { title: 'x', priority: 'asap' }, { title: 'x', deps: 'T-1' }, { title: 'x', status: 'done' }, { title: 'x', assignee: 'qa-engineer', reviewer: 'qa-engineer' }, { title: 'x', assignee: 'no-such-person' }]) {
      const r = await send('POST', '/api/tasks', bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(typeof ((await r.json()) as { error: string }).error).toBe('string');
    }
  });

  it('moves a task only to the backlog, todo and in_progress stages', async () => {
    const id = A.createTask({ db, actor: LEAD, origin: 'cli' }, { title: 'x', assignee: 'qa-engineer' });
    expect((await send('POST', `/api/tasks/${id}/move`, { to: 'in_progress' })).status).toBe(200);
    expect(db.prepare('SELECT status FROM tasks WHERE id = ?').get(id)).toEqual({ status: 'in_progress' });
    for (const to of ['done', 'review', 'blocked', 'x', undefined]) expect((await send('POST', `/api/tasks/${id}/move`, { to })).status, String(to)).toBe(400);
    expect((await send('POST', '/api/tasks/T-999/move', { to: 'todo' })).status).toBe(400);
  });

  it('answers a decision topic and rejects a second answer', async () => {
    const q = A.askOwner({ db, actor: LEAD, origin: 'cli' }, { title: 'Title', context: 'context', options: ['a', 'b'] });
    expect((await send('POST', `/api/inbox/${q}/answer`, { answer: 'a', note: 'reason' })).status).toBe(200);
    expect(db.prepare('SELECT answer FROM inbox WHERE id = ?').get(q)).toEqual({ answer: 'a' });
    expect((await send('POST', `/api/inbox/${q}/answer`, { answer: 'b' })).status).toBe(400);
    expect((await send('POST', '/api/inbox/Q-99/answer', { answer: 'b' })).status).toBe(400);
  });

  it('validates and saves limits and writes a settings.changed event', async () => {
    const r = await send('PUT', '/api/limits', { maxConcurrentAgents: 3, dailyTokenBudget: 1_000_000 });
    expect(await r.json()).toMatchObject({ maxConcurrentAgents: 3, maxRevisions: 2, dailyTokenBudget: 1_000_000 });
    expect((await send('PUT', '/api/limits', { dailyTokenBudget: null })).status).toBe(200);
    for (const bad of [{}, { maxConcurrentAgents: 0 }, { maxConcurrentAgents: 2.5 }, { maxRevisions: '3' }, { unknown: 1 }, { maxConcurrentAgents: null }]) expect((await send('PUT', '/api/limits', bad)).status, JSON.stringify(bad)).toBe(400);
    const changed = (db.prepare("SELECT data FROM events WHERE type = 'settings.changed' ORDER BY id").all() as { data: string }[]).map((e) => JSON.parse(e.data).keys);
    expect(changed).toEqual([['limits.maxConcurrentAgents', 'limits.dailyTokenBudget'], ['limits.dailyTokenBudget']]);
  });

  it('changes only model and effort and keeps the prompt', async () => {
    expect((await send('PUT', '/api/agents/qa-engineer/config', { model: 'opus', effort: 'high' })).status).toBe(200);
    const file = fs.readFileSync(path.join(root, '.claude', 'agents', 'qa-engineer.md'), 'utf8');
    expect(file).toMatch(/^---\nname: qa-engineer\n[\s\S]*\nmodel: opus\neffort: high\n---\n/);
    expect(file.trim().endsWith('body text')).toBe(true);
    for (const bad of [{ model: 'gpt', effort: 'high' }, { model: 'opus', effort: 'max' }, {}]) expect((await send('PUT', '/api/agents/qa-engineer/config', bad)).status).toBe(400);
    expect((await send('PUT', '/api/agents/..%2Fx/config', { model: 'opus', effort: 'low' })).status).toBe(400);
    expect((await send('PUT', '/api/agents/nobody/config', { model: 'opus', effort: 'low' })).status).toBe(400);
    expect(db.prepare("SELECT data FROM events WHERE type = 'settings.changed'").get()).toEqual({ data: '{"keys":["agents.qa-engineer"]}' });
  });

  it('an unknown api path returns 404 and JSON', async () => {
    const r = await get('/api/missing');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: 'No such endpoint.' });
  });
});

describe('UI files', () => {
  it('serves the built UI, falls back to the SPA and does not leave the folder', async () => {
    const dist = path.join(root, 'dist');
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.html'), '<html>app</html>');
    fs.writeFileSync(path.join(dist, 'assets', 'a.js'), 'x');
    fs.writeFileSync(path.join(root, 'hidden.txt'), 'hidden');
    studio.stop();
    studio = createApp({ db, root, webDist: dist });
    expect(await (await get('/tasks/T-1')).text()).toBe('<html>app</html>');
    expect((await get('/assets/a.js')).headers.get('content-type')).toContain('javascript');
    expect((await get('/assets/missing.js')).status).toBe(404);
    for (const p of ['/..%2Fhidden.txt', '/%2e%2e/hidden.txt', '/assets/..%2F..%2Fhidden.txt']) expect(await (await get(p)).text(), p).not.toContain('hidden');
    expect((await get('/api/snapshot')).headers.get('content-type')).toContain('json');
  });
});

/** fetch does not allow changing the Host header; a raw request is sent. */
const statusWithHost = (port: number, host: string) => new Promise<number>((resolve, reject) => {
  const req = http.request({ port, host: '127.0.0.1', path: '/api/stream', headers: { host } }, (res) => { res.destroy(); resolve(res.statusCode ?? 0); });
  req.on('error', reject);
  req.end();
});

describe('live stream (SSE)', () => {
  /** Reads the stream over real HTTP; stops once `count` events arrive. */
  async function listen(port: number, qs: string, headers: Record<string, string>, count: number, run?: () => void): Promise<{ id: number; type: string }[]> {
    const abort = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/stream${qs}`, { headers, signal: abort.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const out: { id: number; type: string }[] = [];
    let buffer = '';
    run?.();
    const timeout = setTimeout(() => abort.abort(), 5000);
    try {
      while (out.length < count) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let i: number;
        while ((i = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, i);
          buffer = buffer.slice(i + 2);
          if (!frame.includes('event: studio')) continue;
          const data = JSON.parse(frame.split('\n').find((l) => l.startsWith('data: '))!.slice(6)) as StudioEvent;
          out.push({ id: data.id, type: data.type });
        }
      }
    } finally { clearTimeout(timeout); abort.abort(); }
    return out.slice(0, count);
  }

  it('replays events missed during a drop using Last-Event-ID and delivers new events immediately', async () => {
    studio.start();
    const server = serve({ fetch: studio.app.fetch, port: 0, hostname: '127.0.0.1' });
    await new Promise((r) => server.once('listening', r));
    const port = (server.address() as AddressInfo).port;
    try {
      const ids = [ev('tool.start').id, ev('agent.idle').id, ev('tool.start').id];
      // The first connection saw only the first event and dropped; the rest were missed.
      expect((await listen(port, `?after=${ids[0]! - 1}`, {}, 1)).map((e) => e.id)).toEqual([ids[0]]);
      // Reconnect: Last-Event-ID takes precedence over the after in the query.
      const replay = await listen(port, '?after=0', { 'last-event-id': String(ids[0]) }, 3, () => setTimeout(() => ev('agent.idle'), 50));
      expect(replay.map((e) => e.id)).toEqual([ids[1], ids[2], ids[2]! + 1]);
      // Without after, only later events arrive.
      const live = await listen(port, '', {}, 1, () => setTimeout(() => ev('tool.start'), 50));
      expect(live[0]!.id).toBe(ids[2]! + 2);
      expect((await fetch(`http://127.0.0.1:${port}/api/stream?after=x`)).status).toBe(400);
      expect(await statusWithHost(port, 'evil.example')).toBe(403);
    } finally { (server as import('node:http').Server).closeAllConnections(); server.close(); }
  });

  it('notices an event written by another process by polling and builds live state by time order', async () => {
    studio.start();
    const other = openDb(db.location()!); // a separate connection, like the CLI or a hook
    try {
      const now = Date.now();
      // A late-written older event: id order does not match time order.
      append(other, { type: 'tool.start', actor: 'qa-engineer', origin: 'hook', ts: now, data: { tool: 'Grep', category: 'reading', summary: 'new' } });
      append(other, { type: 'agent.idle', actor: 'qa-engineer', origin: 'transcript', ts: now - 60_000, data: {} });
      await new Promise((r) => setTimeout(r, 120));
      const s = (await (await get('/api/snapshot')).json()) as { lastEventId: number; live: { agents: Record<string, { presence: string; activity: { summary: string } | null }> } };
      expect(s.lastEventId).toBe(2);
      expect(s.live.agents['qa-engineer']).toMatchObject({ presence: 'working', activity: { summary: 'new' } });
    } finally { other.close(); }
  });
});
