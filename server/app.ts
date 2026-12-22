import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import * as A from '../core/actions.ts';
import { answerTarget } from '../core/approval-payload.ts';
import * as P from '../core/approval.ts';
import type { Handoff, Limits, Snapshot, WorkPeriod } from '../core/api.ts';
import { append, eventsAfter, getSetting, rowToEvent, setSetting, tx } from '../core/db.ts';
import * as Q from '../core/queries.ts';
import * as S from '../core/org-store.ts';
import { OrgError } from '../core/org.ts';
import { validateCommunication } from '../core/communication.ts';
import { readWorkflow, writeWorkflow } from '../core/workflow-store.ts';
import { applyBundle, exportBundle, MAX_BUNDLE_BYTES, parseBundle, previewBundle } from '../core/bundle.ts';
import { OWNER, PRIORITIES, TASK_STATUSES, type Approval, type Priority, type StudioEvent, type TaskStatus, type ProjectStatus } from '../core/types.ts';
import { FileError, readProjectFile } from './files.ts';
import { LiveTracker } from './live.ts';
import { agentConfigs, hooksActive, setAgentConfig, wakerRunning } from './project.ts';
import type { TranscriptWatcher } from './transcripts.ts';
import { usageReport } from './usage.ts';

export interface AppDeps {
  db: DatabaseSync;
  /** Project root; /api/file and the agent settings are relative to it. */
  root: string;
  /** Built UI folder. Checked at request time, so a later build is served too. */
  webDist?: string;
  transcripts?: TranscriptWatcher | null;
  pollMs?: number;
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const MAX_BODY = 256 * 1024;
const KEEPALIVE_MS = 20_000;

/** Extracts the hostname from "host:port" or a full URL; null if malformed. */
function hostnameOf(value: string): string | null {
  try { return new URL(`http://${value}`).hostname.toLowerCase(); } catch { return null; }
}
const isLocal = (hostname: string | null) => hostname !== null && LOCAL_HOSTS.has(hostname);

/** Wakes sleeping streams when a new event arrives. */
class Bus {
  #waiters = new Set<() => void>();
  notify(): void { for (const w of [...this.#waiters]) w(); }
  wait(ms: number, abort: { aborted: boolean; onAbort(l: () => void): void }): Promise<boolean> {
    return new Promise((resolve) => {
      if (abort.aborted) return resolve(false);
      const done = (v: boolean) => { clearTimeout(timer); this.#waiters.delete(wake); resolve(v); };
      const wake = () => done(true);
      const timer = setTimeout(() => done(false), ms);
      this.#waiters.add(wake);
      abort.onAbort(() => done(false));
    });
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary',
};

const bad = (message: string): never => { throw new A.RuleError(message); };
const text = (v: unknown, name: string, max: number, required = false): string | undefined => {
  if (v === undefined || v === null) { if (required) bad(`${name} is required.`); return undefined; }
  if (typeof v !== 'string') return bad(`${name} must be text.`);
  if (required && !v.trim()) bad(`${name} is required.`);
  if (v.length > max) bad(`${name} can be at most ${max} characters.`);
  return v;
};
const int = (v: string | undefined, fallback: number, min: number, max: number): number => {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return bad('Invalid numeric parameter.');
  return Math.min(max, Math.max(min, Math.trunc(n)));
};

/** Key events shown for the work periods selected in history replay. */
const HIGHLIGHTS = ['owner.prompt', 'agent.spawned', 'task.status', 'task.submitted', 'task.reviewed', 'meeting.started', 'decision.recorded', 'inbox.asked', 'inbox.answered', 'command.queued'];
const PERIOD_GAP = 30 * 60_000;

export function createApp(deps: AppDeps) {
  const { db, root } = deps;
  const tracker = new LiveTracker(db);
  const bus = new Bus();
  let notified = tracker.state.lastEventId;
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  /** Notices events written by other processes (CLI, hooks). */
  const pump = () => {
    const max = (db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM events').get() as { m: number }).m;
    if (max !== notified) { notified = max; tracker.sync(); bus.notify(); }
  };
  const start = () => { stopped = false; if (!timer) { timer = setInterval(pump, deps.pollMs ?? 250); timer.unref?.(); } deps.transcripts?.start(); };
  const stop = () => { stopped = true; if (timer) clearInterval(timer); timer = null; deps.transcripts?.stop(); bus.notify(); };
  /** Wake the stream right after a write instead of waiting. */
  const changed = () => { pump(); };

  const app = new Hono();

  // --- Security: Host (DNS rebinding) and Origin (CSRF) checks ---
  app.use('*', async (c, next) => {
    const host = hostnameOf(c.req.header('host') ?? new URL(c.req.url).host);
    if (!isLocal(host)) return c.json({ error: 'Access from this address is not allowed.' }, 403);
    // WebAuthn (owner key) only works on the name `localhost`, not on an IP address: send browser page loads there. API calls keep working on 127.0.0.1.
    if (host === '127.0.0.1' && c.req.method === 'GET' && !c.req.path.startsWith('/api/') && (c.req.header('accept') ?? '').includes('text/html')) {
      const port = new URL(`http://${c.req.header('host') ?? ''}`).port;
      return c.redirect(`http://localhost${port ? `:${port}` : ''}${c.req.path}${new URL(c.req.url).search}`, 302);
    }
    const method = c.req.method;
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const origin = c.req.header('origin');
      // Only the UI's own address: local apps on other ports cannot write on the owner's behalf. The Vite proxy preserves the Host header.
      if (origin !== undefined && origin !== `http://${c.req.header('host') ?? new URL(c.req.url).host}`) return c.json({ error: 'Write requests from this origin are not accepted.' }, 403);
      const fetchSite = c.req.header('sec-fetch-site');
      if (fetchSite === 'cross-site') return c.json({ error: 'Write requests from this origin are not accepted.' }, 403);
    }
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Content-Security-Policy', "img-src 'self' data: blob:; media-src 'self'; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    c.header('Referrer-Policy', 'no-referrer');
  });
  app.use('/api/*', async (c, next) => { await next(); if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store'); });
  const smallBody = bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: 'Request body is too large.' }, 413) });
  const bundleBody = bodyLimit({ maxSize: MAX_BODY + MAX_BUNDLE_BYTES, onError: (c) => c.json({ error: 'Request body is too large.' }, 413) });
  app.use('/api/*', (c, next) => (c.req.path.startsWith('/api/bundle/') ? bundleBody(c, next) : smallBody(c, next)));

  app.onError((error, c) => {
    if (error instanceof A.RuleError || error instanceof OrgError) return c.json({ error: error.message }, 400);
    if (error instanceof FileError) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: 'An unexpected server error occurred.' }, 500);
  });

  /** The body must be a plain JSON object. An empty body counts as `{}`. */
  const json = async (c: Context): Promise<Record<string, unknown>> => {
    const raw = await c.req.text();
    if (!raw.trim()) return {};
    if (!/json/i.test(c.req.header('content-type') ?? '')) throw new A.RuleError('The body must be application/json.');
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return bad('Invalid JSON body.'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return bad('The body must be a JSON object.');
    return value as Record<string, unknown>;
  };
  const ctx = (): A.Ctx => ({ db, actor: OWNER, origin: 'ui' });

  // --- Read endpoints ---
  const snapshot = (): Snapshot => {
    // A single read transaction: live state, lastEventId and tables all come from the same instant.
    const nested = db.isTransaction;
    if (!nested) db.exec('BEGIN');
    try {
      tracker.sync();
      const list = (t: Parameters<typeof Q.list>[1]) => Q.list(db, t) as never;
      return {
        organization: Q.organization(), projects: Q.projects(db), activeProject: Q.activeProject(db), tasks: Q.tasks(db), meetings: Q.meetings(db),
        decisions: Q.decisions(db), inbox: Q.inbox(db), commands: Q.commands(db),
        research: list('research'), deliverables: list('deliverables'), experiments: list('experiments'), risks: list('risks'), lessons: list('lessons'), handoffs: list('handoffs') as Handoff[],
        agentConfigs: agentConfigs(root), limits: Q.limits(db), communication: Q.communication(db), workflow: readWorkflow(root), live: tracker.state, lastEventId: tracker.state.lastEventId,
        integration: { hooks: hooksActive(db), transcripts: !!deps.transcripts?.available, wake: wakerRunning(db) },
      };
    } finally { if (!nested) db.exec('COMMIT'); }
  };
  app.get('/api/snapshot', (c) => c.json(snapshot()));
  // Lets `npm start` tell this workspace's server apart from another MiniEmpireOS (or another program) on the same port. No path is exposed, only a hash.
  app.get('/api/workspace', (c) => c.json({ id: createHash('sha256').update(path.resolve(root)).digest('hex').slice(0, 16) }));

  app.get('/api/stream', (c) => {
    const header = c.req.header('last-event-id');
    const raw = header !== undefined && header !== '' ? header : c.req.query('after');
    let last: number;
    if (raw === undefined || raw === '') last = (db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM events').get() as { m: number }).m;
    else { last = Number(raw); if (!Number.isInteger(last) || last < 0) return c.json({ error: 'Invalid after.' }, 400); }
    c.header('X-Accel-Buffering', 'no');
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({ event: 'hello', data: String(last), retry: 2000 });
      while (!stopped && !stream.aborted && !stream.closed) {
        for (let batch: StudioEvent[]; (batch = eventsAfter(db, last, 500)).length;) {
          for (const e of batch) { await stream.writeSSE({ id: String(e.id), event: 'studio', data: JSON.stringify(e) }); last = e.id; }
        }
        // To not miss an event written between the last read and sleeping, set up the listener first, then look once more.
        const waiting = bus.wait(KEEPALIVE_MS, stream);
        if (eventsAfter(db, last, 1).length) { bus.notify(); await waiting; continue; }
        if (!(await waiting) && !stream.aborted) await stream.write(': ping\n\n');
      }
    });
  });

  app.get('/api/events', (c) => {
    const q = c.req.query();
    const where: string[] = [];
    const args: (string | number)[] = [];
    const add = (sql: string, ...a: (string | number)[]) => { where.push(sql); args.push(...a); };
    if (q.from) add('ts >= ?', int(q.from, 0, 0, Number.MAX_SAFE_INTEGER));
    if (q.to) add('ts <= ?', int(q.to, 0, 0, Number.MAX_SAFE_INTEGER));
    if (q.after) add('id > ?', int(q.after, 0, 0, Number.MAX_SAFE_INTEGER));
    if (q.types) { const t = q.types.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 60); if (t.length) add(`type IN (${t.map(() => '?').join(',')})`, ...t); }
    if (q.actor) add('actor = ?', q.actor);
    if (q.agent) add('(actor = ? OR target = ?)', q.agent, q.agent);
    if (q.task) add('task = ?', q.task);
    if (q.project) add('project = ?', q.project);
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = int(q.limit, 1000, 1, 5000);
    const rows = q.last
      ? db.prepare(`SELECT * FROM (SELECT * FROM events ${clause} ORDER BY id DESC LIMIT ?) ORDER BY id`).all(...args, int(q.last, 100, 1, 5000))
      : db.prepare(`SELECT * FROM events ${clause} ORDER BY id LIMIT ?`).all(...args, limit);
    return c.json(rows.map(rowToEvent));
  });

  app.get('/api/periods', (c) => {
    const days = int(c.req.query('days'), 14, 1, 365);
    const from = Date.now() - days * 86_400_000;
    const periods: (WorkPeriod & { ids: number[] })[] = [];
    let cur: (WorkPeriod & { ids: number[] }) | null = null;
    const rows = db.prepare('SELECT id, ts, actor, target, type FROM events WHERE ts >= ? ORDER BY ts, id').all(from) as { id: number; ts: number; actor: string; target: string | null; type: string }[];
    const isAgent = (a: string | null): a is string => !!a && a !== 'system' && a !== OWNER && !a.startsWith('ext:');
    for (const r of rows) {
      if (!cur || r.ts - cur.to > PERIOD_GAP) { cur = { from: r.ts, to: r.ts, events: 0, agents: [], highlights: [], ids: [] }; periods.push(cur); }
      cur.to = r.ts; cur.events++;
      for (const a of [r.actor, r.target]) if (isAgent(a) && !cur.agents.includes(a)) cur.agents.push(a);
      if (HIGHLIGHTS.includes(r.type) && cur.ids.length < 12) cur.ids.push(r.id);
    }
    const fetch = db.prepare('SELECT * FROM events WHERE id = ?');
    return c.json(periods.reverse().map(({ ids, ...p }) => ({ ...p, highlights: ids.map((id) => rowToEvent(fetch.get(id) as Record<string, unknown>)) })));
  });

  app.get('/api/usage', (c) => c.json(usageReport(db, int(c.req.query('days'), 7, 1, 365))));
  app.get('/api/file', (c) => c.json(readProjectFile(db, root, c.req.query('path') ?? '')));

  // --- Owner signature (docs/owner-approval.md) ---
  /** If the server restarts, pending nonces are dropped and a signature is requested again. */
  const nonces = new Map<string, number>();
  const takeNonce = (nonce: unknown, time?: unknown): void => {
    const issued = typeof nonce === 'string' ? nonces.get(nonce) : undefined;
    if (issued === undefined) bad('The signature request is invalid or already used; sign again.');
    nonces.delete(nonce as string);
    if (Date.now() - issued! > P.NONCE_TTL || (time !== undefined && time !== issued)) bad('The signature has expired or its time does not match; sign again.');
  };
  const blob = (v: unknown, name: string): string => {
    const s = text(v, name, 4000, true)!;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) bad(`${name} must be base64.`);
    return s;
  };
  /** If a signature is supplied it must be valid for this content or the request is rejected; it never silently falls back to unsigned. */
  const approvalOf = (value: unknown, signed: Pick<Approval, 'kind' | 'target' | 'text' | 'note'>): Approval | undefined => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'object') return bad('Invalid signature.');
    const v = value as Record<string, unknown>;
    takeNonce(v.nonce, v.time);
    const approval: Approval = {
      ...signed, nonce: v.nonce as string, time: v.time as number,
      authenticatorData: blob(v.authenticatorData, 'authenticatorData'), clientDataJSON: blob(v.clientDataJSON, 'clientDataJSON'), signature: blob(v.signature, 'signature'),
    };
    const problem = P.checkApproval(P.readKey(P.keyFile(root)), approval);
    if (problem) bad(`Signature rejected: ${problem}.`);
    if (!P.survivesRedaction(approval)) bad('The text contains a part that looks like a secret; it would be masked, so it cannot be signed.');
    return approval;
  };
  const keyStatus = () => {
    const key = P.readKey(P.keyFile(root));
    return key ? { registered: true, fingerprint: P.fingerprint(key), credentialId: key.credentialId } : { registered: false, fingerprint: null, credentialId: null };
  };
  app.get('/api/approval/key', (c) => c.json(keyStatus()));
  app.post('/api/approval/nonce', (c) => {
    const time = Date.now();
    for (const [k, t] of nonces) if (time - t > P.NONCE_TTL || nonces.size >= 100) nonces.delete(k);
    const nonce = randomBytes(32).toString('base64url');
    nonces.set(nonce, time);
    return c.json({ nonce, time });
  });
  app.post('/api/approval/key', async (c) => {
    const b = await json(c);
    takeNonce(b.nonce);
    const reg = { nonce: b.nonce as string, publicKey: blob(b.publicKey, 'publicKey'), authenticatorData: blob(b.authenticatorData, 'authenticatorData'), clientDataJSON: blob(b.clientDataJSON, 'clientDataJSON') };
    const credentialId = blob(b.credentialId, 'credentialId');
    const problem = P.checkRegistration(reg);
    if (problem) bad(`Registration rejected: ${problem}.`);
    const file = P.keyFile(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      // 'wx': an existing key is never overwritten under any condition.
      fs.writeFileSync(file, JSON.stringify({ credentialId, publicKey: reg.publicKey, alg: -7, createdAt: Date.now() } satisfies P.OwnerKey, null, 2), { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      return c.json({ error: 'An owner key is already registered. To renew it, remove company/owner-key.json by hand.' }, 409);
    }
    append(db, { type: 'settings.changed', actor: OWNER, origin: 'ui', data: { keys: ['ownerKey'] } });
    changed();
    return c.json(keyStatus());
  });

  // --- Write endpoints ---
  app.post('/api/commands', async (c) => {
    const b = await json(c);
    const message = text(b.text, 'Message', 8000, true)!.trim();
    const project = text(b.project, 'Project', 80) || Q.activeProject(db);
    const approval = approvalOf(b.signature, { kind: 'command', target: project ?? '', text: message, note: '' });
    const id = A.queueCommand(ctx(), message, project, approval);
    changed();
    return c.json({ id });
  });
  app.post('/api/inbox/:id/answer', async (c) => {
    const b = await json(c);
    const id = c.req.param('id');
    const answer = text(b.answer, 'Karar', 2000, true)!;
    const note = text(b.note, 'Not', 4000);
    const question = b.signature ? Q.inbox(db).find((q) => q.id === id) ?? bad(`Decision topic not found: ${id}`) : null;
    const approval = question ? approvalOf(b.signature, { kind: 'answer', target: answerTarget(id, P.questionDigest(question)), text: answer, note: note ?? '' }) : undefined;
    A.answerOwner(ctx(), id, answer, note, approval);
    changed();
    return c.json({ ok: true });
  });
  app.post('/api/tasks', async (c) => {
    const b = await json(c);
    const strings = (v: unknown, name: string): string[] | undefined => {
      if (v === undefined || v === null) return undefined;
      if (!Array.isArray(v) || v.length > 50 || v.some((x) => typeof x !== 'string' || x.length > 40)) return bad(`Invalid ${name}.`);
      return v as string[];
    };
    if (b.priority !== undefined && !PRIORITIES.includes(b.priority as Priority)) bad('Invalid priority.');
    if (b.status !== undefined && !TASK_STATUSES.includes(b.status as TaskStatus)) bad('Invalid stage.');
    const p: A.NewTask = {
      title: text(b.title, 'Title', 300, true)!,
      ...pick('description', text(b.description, 'Description', 8000)), ...pick('acceptance', text(b.acceptance, 'Acceptance criteria', 4000)),
      ...pick('assignee', text(b.assignee, 'Assignee', 80)), ...pick('reviewer', text(b.reviewer, 'Reviewer', 80)), ...pick('project', text(b.project, 'Project', 80)),
      ...pick('deps', strings(b.deps, 'Dependencies')), ...pick('priority', b.priority as Priority | undefined), ...pick('status', b.status as TaskStatus | undefined),
    };
    const id = A.createTask(ctx(), p);
    changed();
    return c.json({ id });
  });
  app.post('/api/tasks/:id/move', async (c) => {
    const to = (await json(c)).to;
    if (to !== 'backlog' && to !== 'todo' && to !== 'in_progress') bad('A task can only be moved to backlog, todo or in_progress.');
    A.moveTask(ctx(), c.req.param('id'), to as TaskStatus);
    changed();
    return c.json({ ok: true });
  });
  app.post('/api/projects', async (c) => {
    const b = await json(c);
    const id = A.createProject(ctx(), { name: text(b.name, 'Name', 120, true)!, ...pick('summary', text(b.summary, 'Summary', 2000)) });
    changed();
    return c.json({ id });
  });
  app.post('/api/projects/:id/select', async (c) => { A.selectProject(ctx(), c.req.param('id')); changed(); return c.json({ ok: true }); });
  app.post('/api/projects/:id/status', async (c) => {
    const status = (await json(c)).status;
    if (status !== 'active' && status !== 'paused' && status !== 'archived') bad('Invalid status.');
    A.setProjectStatus(ctx(), c.req.param('id'), status as ProjectStatus);
    changed();
    return c.json({ ok: true });
  });

  const LIMIT_RULES: Record<keyof Limits, [min: number, max: number, nullable: boolean]> = {
    maxConcurrentAgents: [1, 16, false], maxRevisions: [0, 10, false], maxMeetingMessages: [1, 30, false], dailyTokenBudget: [1, 1e12, true],
  };
  const LIMIT_LABELS: Record<keyof Limits, string> = { maxConcurrentAgents: 'Concurrent specialists', maxRevisions: 'Revision limit', maxMeetingMessages: 'Messages per person in a meeting', dailyTokenBudget: 'Daily token budget' };
  app.put('/api/limits', async (c) => {
    const b = await json(c);
    const patch: Partial<Limits> = {};
    for (const [key, value] of Object.entries(b)) {
      const rule = LIMIT_RULES[key as keyof Limits];
      if (!Object.hasOwn(LIMIT_RULES, key)) return bad(`Unknown limit: ${key}`);
      if (value === null && rule[2]) { (patch as Record<string, unknown>)[key] = null; continue; }
      if (typeof value !== 'number' || !Number.isInteger(value) || value < rule[0] || value > rule[1]) return bad(`${LIMIT_LABELS[key as keyof Limits]} must be an integer between ${rule[0]} and ${rule[1]}.`);
      (patch as Record<string, unknown>)[key] = value;
    }
    const keys = Object.keys(patch);
    if (!keys.length) bad('No limit to change was given.');
    tx(db, () => {
      setSetting(db, 'limits', { ...getSetting<Partial<Limits>>(db, 'limits', {}), ...patch });
      append(db, { type: 'settings.changed', actor: OWNER, origin: 'ui', data: { keys: keys.map((k) => `limits.${k}`) } });
    });
    changed();
    return c.json(Q.limits(db));
  });
  // How agents talk. Saved as a setting, then written into the managed Communication section of CLAUDE.md, which every agent reads.
  app.put('/api/communication', async (c) => {
    const next = validateCommunication(await json(c));
    tx(db, () => {
      setSetting(db, 'communication', next);
      S.syncCommunication(root, next);
      append(db, { type: 'settings.changed', actor: OWNER, origin: 'ui', data: { keys: ['communication'] } });
    });
    changed();
    return c.json(next);
  });
  app.put('/api/agents/:id/config', async (c) => {
    const b = await json(c);
    const id = c.req.param('id');
    tx(db, () => {
      setAgentConfig(root, id, b.model, b.effort);
      append(db, { type: 'settings.changed', actor: OWNER, origin: 'ui', data: { keys: [`agents.${id}`] } });
    });
    changed();
    return c.json({ ok: true });
  });

  // --- Organization editing: agents, departments, owner ---
  const audit = (keys: string[]) => append(db, { type: 'settings.changed', actor: OWNER, origin: 'ui', data: { keys } });
  const openWork = (id: string) => Q.tasks(db).filter((t) => t.status !== 'done' && (t.assignee === id || t.reviewer === id));
  app.get('/api/agents/:id', (c) => c.json(S.readRecord(root, c.req.param('id'))));
  app.post('/api/agents', async (c) => {
    const b = await json(c);
    const rec = tx(db, () => { const r = S.saveAgent(root, { profile: b.profile, definition: b.definition }, { create: true, confirmElevated: b.confirmElevated === true }); audit([`agents.${r.profile.id}`]); return r; });
    changed();
    return c.json(rec, 201);
  });
  app.put('/api/agents/:id', async (c) => {
    const b = await json(c);
    const id = c.req.param('id');
    if (!b.profile || (b.profile as { id?: unknown }).id !== id) bad('The profile id must match the URL.');
    const rec = tx(db, () => { const r = S.saveAgent(root, { profile: b.profile, definition: b.definition }, { confirmElevated: b.confirmElevated === true }); audit([`agents.${id}`]); return r; });
    changed();
    return c.json(rec);
  });
  app.delete('/api/agents/:id', (c) => {
    const id = c.req.param('id');
    const work = openWork(id);
    if (work.length) bad(`${id} still has open tasks: ${work.map((t) => t.id).join(', ')}. Reassign them first.`);
    tx(db, () => { S.deleteAgent(root, id); audit([`agents.${id}`]); });
    changed();
    return c.json({ ok: true });
  });
  app.post('/api/departments', async (c) => {
    const b = await json(c);
    const d = tx(db, () => { const r = S.saveDepartment(root, b, true); audit([`departments.${r.id}`]); return r; });
    changed();
    return c.json(d, 201);
  });
  app.put('/api/departments/:id', async (c) => {
    const b = await json(c);
    if (b.id !== c.req.param('id')) bad('The department id must match the URL.');
    const d = tx(db, () => { const r = S.saveDepartment(root, b, false); audit([`departments.${r.id}`]); return r; });
    changed();
    return c.json(d);
  });
  app.delete('/api/departments/:id', (c) => {
    const id = c.req.param('id');
    tx(db, () => { S.deleteDepartment(root, id); audit([`departments.${id}`]); });
    changed();
    return c.json({ ok: true });
  });
  // --- Sharing: export, preview and import agent or team bundles ---
  app.post('/api/bundle/export', async (c) => {
    const b = await json(c);
    const kind = b.kind === 'agent' ? 'agent' : b.kind === 'team' ? 'team' : bad('kind must be "agent" or "team".');
    const meta = (b.meta && typeof b.meta === 'object' ? b.meta : {}) as Record<string, string>;
    return c.json(exportBundle(root, { kind, agentId: typeof b.agentId === 'string' ? b.agentId : undefined, meta }));
  });
  app.post('/api/bundle/preview', async (c) => {
    const b = await json(c);
    return c.json(previewBundle(root, parseBundle(text(b.text, 'text', MAX_BUNDLE_BYTES, true)!)));
  });
  app.post('/api/bundle/apply', async (c) => {
    const b = await json(c);
    const onConflict = b.onConflict === 'replace' || b.onConflict === 'rename' ? b.onConflict : 'skip';
    const result = tx(db, () => {
      const r = applyBundle(root, parseBundle(text(b.text, 'text', MAX_BUNDLE_BYTES, true)!), { onConflict, confirmElevated: b.confirmElevated === true });
      const keys = [...r.added, ...r.replaced].map((id) => `agents.${id}`);
      if (keys.length) audit(keys);
      return r;
    });
    changed();
    return c.json(result);
  });
  app.put('/api/workflow', async (c) => {
    const b = await json(c);
    const flow = tx(db, () => { const r = writeWorkflow(root, b, Q.organization().agents.map((a) => a.id)); audit(Object.keys(b).map((k) => `workflow.${k}`)); return r; });
    changed();
    return c.json(flow);
  });
  app.put('/api/organization', async (c) => {
    const b = await json(c);
    const org = tx(db, () => { const r = S.saveOrganizationMeta(root, { company: b.company, owner: b.owner }); audit(['organization']); return r; });
    changed();
    return c.json(org);
  });

  app.all('/api/*', (c) => c.json({ error: 'No such endpoint.' }, 404));

  // --- UI (if built) ---
  app.get('*', (c) => serveStatic(c, deps.webDist));
  app.all('*', (c) => c.json({ error: 'Method not supported.' }, 405));

  return { app, tracker, bus, snapshot, start, stop, pump };
}

const pick = <K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } => (value === undefined ? {} : ({ [key]: value } as { [P in K]?: V }));

function serveStatic(c: Context, dist: string | undefined): Response {
  const index = dist ? path.join(dist, 'index.html') : '';
  if (!dist || !fs.existsSync(index)) return c.json({ error: 'The UI is not built. Run `npm run build`.' }, 404);
  let rel: string;
  try { rel = decodeURIComponent(new URL(c.req.url).pathname); } catch { return c.json({ error: 'Invalid path.' }, 400); }
  if (rel.includes('\0')) return c.json({ error: 'Invalid path.' }, 400);
  const base = fs.realpathSync.native(dist);
  const candidate = path.resolve(base, `.${rel}`);
  let file = index;
  try {
    const real = fs.realpathSync.native(candidate);
    const inside = real === base || real.startsWith(base + path.sep);
    if (inside && fs.statSync(real).isFile()) file = real;
    else if (!inside) return c.json({ error: 'Invalid path.' }, 403);
  } catch {
    // A path with an extension that does not exist is a real 404; extensionless paths belong to client-side routing.
    if (path.extname(rel)) return c.json({ error: 'Not found.' }, 404);
  }
  const ext = path.extname(file).toLowerCase();
  const body = fs.readFileSync(file);
  const cache = file === index ? 'no-cache' : rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  return new Response(c.req.method === 'HEAD' ? null : new Uint8Array(body), { headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': cache } });
}
