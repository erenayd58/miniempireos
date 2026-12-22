import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../core/actions.ts';
import { append, eventsAfter, openDb, PROJECTION_TABLES, rebuild, ROOT, setSetting } from '../core/db.ts';
const REPO = path.resolve(import.meta.dirname, '..');
import * as Q from '../core/queries.ts';
import { displayPath, redact } from '../core/redact.ts';
import { OWNER, LEAD } from '../core/types.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

let n = 0;
let file = '';
let db: ReturnType<typeof openDb>;
const as = (actor: string): A.Ctx => ({ db, actor, origin: 'cli' });
afterEach(() => db.close());
beforeEach(() => { file = path.join(dir, `${++n}.db`); db = openDb(file); });

/** Runs a hook script as a real process against the test database. */
const hook = (script: string, input: object) =>
  spawnSync('node', [path.join(REPO, 'hooks', script)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, STUDIO_DB: file } });

describe('task flow', () => {
  it('follows the assign, submit, revise and approve steps', () => {
    const id = A.createTask(as(LEAD), { title: 'API', assignee: 'backend-developer', reviewer: 'qa-engineer' });
    A.startTask(as('backend-developer'), id);
    A.submitTask(as('backend-developer'), id, 'done', ['package.json']);
    expect(A.reviewTask(as('qa-engineer'), id, 'revise', 'tests missing')).toEqual({ status: 'in_progress', revision: 1, limitReached: false });
    A.submitTask(as('backend-developer'), id, 'tests added');
    A.reviewTask(as('qa-engineer'), id, 'approve', 'ok');
    expect(Q.task(db, id)).toMatchObject({ status: 'done', revision: 1, assignee: 'backend-developer' });
  });

  it('blocks approving your own work, unauthorized submission and completion without review', () => {
    expect(() => A.createTask(as(LEAD), { title: 'x', assignee: 'qa-engineer', reviewer: 'qa-engineer' })).toThrow(A.RuleError);
    const id = A.createTask(as(LEAD), { title: 'x', assignee: 'qa-engineer' });
    expect(() => A.startTask(as('backend-developer'), id)).toThrow('is assigned to');
    A.startTask(as('qa-engineer'), id);
    expect(() => A.submitTask(as('backend-developer'), id, 'I did it')).toThrow('assignee');
    expect(() => A.submitTask(as('qa-engineer'), id, 'x', ['missing.txt'])).toThrow('not found');
    expect(() => A.moveTask(as(LEAD), id, 'done')).toThrow(A.RuleError);
  });

  it('leaves the decision to the lead after the revision limit', () => {
    const id = A.createTask(as(LEAD), { title: 'x', assignee: 'frontend-developer', reviewer: 'product-manager' });
    A.startTask(as('frontend-developer'), id);
    for (let i = 0; i < 2; i++) { A.submitTask(as('frontend-developer'), id, 's'); A.reviewTask(as('product-manager'), id, 'revise', 'n'); }
    A.submitTask(as('frontend-developer'), id, 's');
    expect(() => A.reviewTask(as('product-manager'), id, 'revise', 'n')).toThrow('revision limit');
    expect(A.reviewTask(as(LEAD), id, 'revise', 'scope narrowed').limitReached).toBe(true);
  });

  it('a task awaiting owner approval lands in the owner\'s inbox automatically (English and Turkish phrasings)', () => {
    const id = A.createTask(as(LEAD), { title: 'corner' });
    A.blockTask(as(LEAD), id, 'CEO görsel onayı bekliyor');
    A.blockTask(as(LEAD), A.createTask(as(LEAD), { title: 'y' }), 'bağımlılık bekliyor');
    const asked = () => (db.prepare("SELECT COUNT(*) n FROM events WHERE type = 'inbox.asked'").get() as { n: number }).n;
    expect(asked()).toBe(1);
    const block = (reason: string) => A.blockTask(as(LEAD), A.createTask(as(LEAD), { title: reason }), reason);
    for (const plain of ['CEO onayı akışı yazıldı', 'CEO onayı gerekmiyor', 'CEO onayı lazım değil', 'CEO onayı gerekli değil']) block(plain);
    expect(asked()).toBe(1);
    block('CEO onayı gerekiyor');
    block('CEO onayı lazım');
    expect(asked()).toBe(3);
    for (const plain of ['owner approval not needed', 'owner approval flow written', 'no owner sign-off required']) block(plain);
    expect(asked()).toBe(3);
    block('waiting for owner approval on pricing');
    block('owner sign-off is required before launch');
    expect(asked()).toBe(5);
  });

  it('does not start a task whose dependency is unfinished', () => {
    const a = A.createTask(as(LEAD), { title: 'a' });
    const b = A.createTask(as(LEAD), { title: 'b', deps: [a] });
    expect(() => A.startTask(as('qa-engineer'), b)).toThrow('is waiting for');
  });

  it('gives the same task to only one of the processes requesting it concurrently', () => {
    const id = A.createTask(as(LEAD), { title: 'race' });
    const code = ['backend-developer', 'frontend-developer', 'qa-engineer'].map((a) => `run(['cli/studio.ts','task','start','${id}','--as','${a}'])`).join(',');
    const r = spawnSync('node', ['-e', `const{execFile}=require('child_process');const run=a=>new Promise(r=>execFile('node',a,e=>r(e?0:1)));Promise.all([${code}]).then(x=>console.log(x.reduce((a,b)=>a+b)))`], { cwd: REPO, encoding: 'utf8', env: { ...process.env, STUDIO_DB: file } });
    expect(r.stdout.trim()).toBe('1');
  });
});

describe('record integrity', () => {
  it('views are rebuilt exactly from events', () => {
    const id = A.createTask(as(LEAD), { title: 'a', assignee: 'qa-engineer' });
    A.startTask(as('qa-engineer'), id);
    A.blockTask(as('qa-engineer'), id, 'no information');
    const m = A.startMeeting(as(LEAD), { title: 'Board', room: 'board', participants: ['security-reviewer'] });
    A.speak(as('security-reviewer'), m, 'object', 'weak evidence');
    A.endMeeting(as(LEAD), m, 'postponed');
    const q = A.askOwner(as(LEAD), { title: 't', context: 'c', options: ['A', 'B'] });
    A.answerOwner({ db, actor: OWNER, origin: 'ui' }, q, 'A');
    const dump = () => PROJECTION_TABLES.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
    const before = dump();
    rebuild(db);
    expect(dump()).toEqual(before);
  });

  it('persists across close and reopen, and past events cannot be modified', () => {
    A.createTask(as(LEAD), { title: 'persistent' });
    db.close();
    db = openDb(file);
    expect(Q.tasks(db)).toHaveLength(1);
    expect(() => db.exec("UPDATE events SET actor = 'x'")).toThrow();
  });

  it('records the owner decision and queues it for delivery to the lead', () => {
    const q = A.askOwner(as(LEAD), { title: 'Budget', context: 'c', options: [] });
    expect(() => A.answerOwner(as(LEAD), q, 'yes')).toThrow('Only the owner');
    A.answerOwner({ db, actor: OWNER, origin: 'ui' }, q, 'yes');
    expect(Q.pendingCommands(db)[0]?.text).toContain('yes');
  });

  it('records the same tool call from two sources once', () => {
    const send = { session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'SendMessage', tool_use_id: 'c1', tool_input: { to: 'qa-engineer', message: 'hello' } };
    hook('capture.ts', send);
    hook('capture.ts', send);
    expect(eventsAfter(db, 0).map((e) => e.type).sort()).toEqual(['message.sent', 'tool.end']);
  });

  it('caps what one person says in a meeting (a ceiling, not a quota) and checks replies', () => {
    const m = A.startMeeting(as(LEAD), { title: 'x', participants: ['qa-engineer', 'devils-advocate'] });
    A.speak(as('qa-engineer'), m, 'support', 'first', { details: 'the long reasoning' });
    expect(() => A.speak(as('qa-engineer'), m, 'info', 'reply', { replyTo: 'devils-advocate' })).toThrow('No statement');
    A.speak(as('devils-advocate'), m, 'object', 'no');
    A.speak(as('qa-engineer'), m, 'alternative', 'answer', { replyTo: 'devils-advocate' });
    const st = Q.meetings(db).find((x) => x.id === m)!.statements;
    expect(st[0]!.details).toBe('the long reasoning');
    expect(st[2]!.replyTo).toBe(st[1]!.id);
    expect(() => A.speak(as('qa-engineer'), m, 'info', 'x', { replyTo: 'qa-engineer' })).toThrow('own statement');
    for (let i = 0; i < 4; i++) A.speak(as('qa-engineer'), m, 'info', String(i));
    expect(() => A.speak(as('qa-engineer'), m, 'support', 'one too many')).toThrow('all 6 messages');
    expect(() => A.speak(as('backend-developer'), m, 'support', 'x')).toThrow('not a participant');
  });
});

describe('privacy', () => {
  it('masks secret values', () => {
    const key = `sk-ant-${'a1B2'.repeat(8)}`;
    expect(redact(`key ${key}`)).not.toContain(key);
    expect(redact('DB_PASSWORD=verysecret123 end')).toBe('DB_PASSWORD=[redacted] end');
    expect(redact('postgres://u:p4ss@host/db')).toBe('postgres://[redacted]@host/db');
    expect(redact('şifre: gizli1234 Şifre=abcd5678')).not.toMatch(/gizli1234|abcd5678/);
    expect(displayPath('projects/x/prod.env', ROOT)).toBe('[sensitive file]');
    expect(redact('Token usage went up')).toBe('Token usage went up');
  });
  it('does not show paths outside the project or sensitive paths', () => {
    expect(displayPath(process.platform === 'win32' ? 'C:/Users/x/a.txt' : '/home/x/a.txt', ROOT)).toBe('[outside project]'); // audit-ignore (fake fixture)
    expect(displayPath('.env.local', ROOT)).toBe('[sensitive file]');
    expect(displayPath('core/db.ts', ROOT)).toBe('core/db.ts');
  });
});

describe('hook scripts', () => {
  const base = { session_id: 's1', cwd: ROOT };
  const mate = { agent_id: 'a1', agent_type: 'backend-developer' };

  it('records a message with sender and recipient, and a command without its text', () => {
    hook('capture.ts', { ...base, ...mate, hook_event_name: 'PostToolUse', tool_name: 'SendMessage', tool_input: { to: 'main', message: 'API ready' } });
    hook('capture.ts', { ...base, ...mate, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'curl -H "x: cokgizli"', description: 'Tries the endpoint' } });
    const events = eventsAfter(db, 0);
    expect(events.find((e) => e.type === 'message.sent')).toMatchObject({ actor: 'backend-developer', target: LEAD, data: { text: 'API ready', native: true } });
    expect(JSON.stringify(events)).not.toContain('cokgizli');
  });

  it('records the owner prompt and does not attribute a team message to the owner', () => {
    for (const prompt of ['Another Claude session sent a message:\n<teammate-message teammate_id="x">', '<task-notification>done', '<pasted_content id="1">\nCarry on\n</pasted_content>'])
      hook('capture.ts', { ...base, hook_event_name: 'UserPromptSubmit', prompt });
    expect(eventsAfter(db, 0).filter((e) => e.type === 'owner.prompt').map((e) => e.data)).toEqual([{ text: 'Carry on' }]);
  });

  it('rejects recording as another agent and starting agents above the limit', () => {
    const forged = hook('guard.ts', { ...base, ...mate, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'node cli/studio.ts task start T-1 --as qa-engineer' } });
    expect(forged.stdout).toContain('"deny"');
    setSetting(db, 'limits', { maxConcurrentAgents: 1 });
    expect(hook('guard.ts', { ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'qa-engineer', name: 'qa-engineer' } }).stdout).toContain('no open task');
    A.createTask(as(LEAD), { title: 'test', assignee: 'qa-engineer' });
    const spawn = { ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'qa-engineer', name: 'qa-engineer' } };
    expect(hook('guard.ts', spawn).stdout).toBe('');
    hook('capture.ts', { ...base, ...mate, hook_event_name: 'SubagentStart' });
    expect(hook('guard.ts', spawn).stdout).toContain('At most 1 specialists');

    const message = (to: string) => hook('guard.ts', { ...base, ...mate, hook_event_name: 'PreToolUse', tool_name: 'SendMessage', tool_input: { to, message: 'x' } }).stdout;
    expect(message('main')).toBe('');
    expect(message('frontend-developer')).toContain('task comment');
    // A later-imported older event does not change the agent's current working state.
    append(db, { type: 'agent.idle', actor: 'backend-developer', origin: 'transcript', session: 's1', ts: Date.now() - 60_000, data: {} });
    expect(hook('guard.ts', spawn).stdout).toContain('At most 1 specialists');
  });

  it('keeps round one of a meeting independent and caps each person\'s messages', () => {
    const qa = { agent_id: 'a2', agent_type: 'qa-engineer' };
    const m = A.startMeeting(as(LEAD), { title: 'Release', participants: [LEAD, 'backend-developer', 'qa-engineer'] });
    const send = (who: object, to: string, message: string) => hook('guard.ts', { ...base, ...who, hook_event_name: 'PreToolUse', tool_name: 'SendMessage', tool_input: { to, message } }).stdout;
    const close = (who: object, last: string, again = false) => hook('seal.ts', { ...base, ...who, hook_event_name: 'SubagentStop', last_assistant_message: last, stop_hook_active: again }).stdout;
    // Before speaking a participant may ask the lead, but not another participant.
    expect(send(mate, 'main', 'Is the deadline fixed?')).toBe('');
    expect(send(mate, 'qa-engineer', 'What do you think?')).toContain('still independent');
    A.speak(as('backend-developer'), m, 'support', 'The release is ready once the migration has a rollback path.');
    // Having spoken, they neither report the view to the lead nor carry it in their closing message.
    expect(send(mate, 'main', 'I recorded my view.')).toContain('recorded');
    expect(close(mate, 'Done: the release is ready once the migration has a rollback path.')).toContain('"block"');
    expect(close(mate, 'I recorded my round-one view.')).toBe('');
    expect(close(mate, 'x'.repeat(400), true)).toBe('');
    // The lead does not pass one participant's words to another.
    expect(send({}, 'qa-engineer', 'Backend says the release is ready once the migration has a rollback path. Agree?')).toContain('repeats');
    expect(send({}, 'qa-engineer', 'Please give your own view on the release.')).toBe('');
    A.speak(as('qa-engineer'), m, 'object', 'Not before the load test.');
    // Round one is over: a real exchange, up to the ceiling.
    setSetting(db, 'limits', { maxMeetingMessages: 3 });
    expect(send(qa, 'backend-developer', 'Can the rollback run without downtime?')).toBe('');
    hook('capture.ts', { ...base, ...qa, hook_event_name: 'PostToolUse', tool_name: 'SendMessage', tool_input: { to: 'backend-developer', message: 'Can the rollback run without downtime?' } });
    hook('capture.ts', { ...base, ...qa, hook_event_name: 'PostToolUse', tool_name: 'SendMessage', tool_input: { to: 'main', message: 'One more point.' } });
    expect(send(qa, 'backend-developer', 'And another one.')).toContain('all 3 messages');
    expect(close(qa, 'x'.repeat(400))).toBe('');
  });

  it('delivers an owner message to the lead only once', () => {
    A.queueCommand({ db, actor: OWNER, origin: 'ui' }, 'Summarize the status');
    const first = hook('context.ts', { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'x' });
    expect(first.stdout).toContain('Summarize the status');
    expect(hook('context.ts', { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'x' }).stdout).toBe('');
  });

  it('wakes an idle session with an owner message', () => {
    A.queueCommand({ db, actor: OWNER, origin: 'ui' }, 'Wake up');
    const r = hook('wake.ts', { ...base, hook_event_name: 'Stop' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('Wake up');
  });

  it('leaves a single waiter; exits when the session or Claude Code closes', async () => {
    const start = (owner: number, session = 's1') => {
      const p = spawn('node', [path.join(REPO, 'hooks', 'wake.ts')], { env: { ...process.env, STUDIO_DB: file, CLAUDE_PID: String(owner) } });
      p.stdin.end(JSON.stringify({ ...base, session_id: session, hook_event_name: 'Stop' }));
      return { exit: new Promise<number | null>((r) => p.on('exit', r)), running: () => p.exitCode === null };
    };
    const owns = (n: number) => expect.poll(() => (db.prepare("SELECT COUNT(DISTINCT value) c FROM settings WHERE key = 'waker' AND value <> 'null'").get() as { c: number }).c, { timeout: 8000 }).toBe(n);
    const first = start(process.pid);
    await owns(1);
    const second = start(process.pid);
    expect(await first.exit).toBe(0);
    expect(second.running()).toBe(true);
    hook('capture.ts', { ...base, hook_event_name: 'SessionEnd' });
    expect(await second.exit).toBe(0);

    const claude = spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
    const third = start(claude.pid as number);
    await owns(1);
    claude.kill();
    expect(await third.exit).toBe(0);
    await owns(0);
  });

  it('does not stop the session on malformed input', () => {
    const r = spawnSync('node', [path.join(REPO, 'hooks', 'guard.ts')], { input: '{malformed', encoding: 'utf8', env: { ...process.env, STUDIO_DB: file } });
    expect(r.status).toBe(0);
  });
});
