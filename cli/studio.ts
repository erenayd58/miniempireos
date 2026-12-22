/**
 * Studio CLI: the single door agents use to write to the shared task board and company memory.
 * Usage: node cli/studio.ts <group> <action> [positional args] [--flag value] --as <agent-id>
 */
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import * as A from '../core/actions.ts';
import { approvalLabel, quote, verifyAnswer, verifyCommand } from '../core/approval.ts';
import { append, openDb, rebuild } from '../core/db.ts';
import { brief } from '../core/brief.ts';
import * as Q from '../core/queries.ts';
import { displayPath } from '../core/redact.ts';
import { OWNER, CLOSED_ANSWER, LEAD, type Priority, type Stance, type TaskStatus, type ProjectStatus } from '../core/types.ts';

const HELP = `Studio CLI (add --as <agent-id> to everything; for long text use --text-file <path> instead of --text)
  brief [--project id]                          status summary
  project create --name --summary | list | use <id> | status <id> active|paused|archived
  task create --title --desc --accept --assignee --reviewer --priority low|normal|high|urgent --deps T-1,T-2 [--backlog]
  task list [--mine] [--all] | show <id> | start <id> | comment <id> --text
  task submit <id> --text "summary" --files a,b    (the assignee submits)
  task review <id> approve|revise --text "rationale"
  task block <id> --text "reason" | assign <id> --assignee | move <id> backlog|todo|in_progress
  meeting start --title --room board|meeting-a|meeting-b --with a,b --agenda
  meeting say <id> support|object|alternative|question|info --text "1-4 sentences" [--details "full reasoning"] [--reply-to <agent-id>] | show <id>
  meeting end <id> --text "outcome" --why "rationale"
  decision add --title --choice --why --alternatives "A|B" [--meeting M-1]
  ask --title --text "context" --options "A|B" --recommend --blocking     puts it to the owner for a decision
  ask close <id> --text "rationale"              the lead closes an open question (including the team's) without an answer
  research add --title --text --confidence low|medium|high --kind finding|competitor|report [--verified] --sources "Title;url|Title;url" [--path]
  deliverable add --title --path --kind report|code|design|document [--task]
  experiment add --hypothesis --success --method | update <id> running|validated|invalidated|inconclusive --result --learning
  risk add --title --impact --likelihood --mitigation | update <id> open|mitigated|accepted|closed --text
  lesson add --text --scope company|project
  handoff --text "summary" --next "step|step"
  inbox                                          owner messages and answers`;

const S = { type: 'string' } as const;
const B = { type: 'boolean' } as const;
const { values: f, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    as: S, project: S, name: S, summary: S, title: S, desc: S, accept: S, assignee: S, reviewer: S, priority: S, deps: S, backlog: B,
    text: S, 'text-file': S, files: S, mine: B, all: B, room: S, with: S, agenda: S, why: S, choice: S, alternatives: S, meeting: S, details: S, 'reply-to': S,
    options: S, recommend: S, blocking: B, confidence: S, kind: S, verified: B, sources: S, path: S, task: S, hypothesis: S, success: S,
    method: S, result: S, learning: S, impact: S, likelihood: S, mitigation: S, scope: S, next: S, internal: B,
  },
});

const split = (s: string | undefined, by: string) => (s ?? '').split(by).map((x) => x.trim()).filter(Boolean);
const stop = (m: string): never => { throw new A.RuleError(m); };
const need = (v: string | undefined, flag: string): string => v?.trim() || stop(`${flag} is required.`);
const oneOf = <T extends string>(v: string | undefined, allowed: readonly T[], flag: string): T =>
  allowed.includes(v as T) ? (v as T) : stop(`${flag} must be one of: ${allowed.join(', ')}`);
/** Adds only the flags that were given to the object. */
const opt = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: NonNullable<T[K]> };
const LEVELS = ['low', 'medium', 'high'] as const;
const out = (s: unknown) => console.log(typeof s === 'string' ? s : JSON.stringify(s, null, 1));

const quoteId = (v: string) => (/^[A-Za-z0-9-]+$/.test(v) ? v : quote(v));

const db = openDb();
try {
  if (process.argv.filter((a) => a === '--as' || a.startsWith('--as=')).length > 1) stop('The identity flag can be given only once.');
  const actor = f.as ?? LEAD;
  if (actor === OWNER) stop("Nothing can be done in the owner's name through the CLI; the owner uses the UI.");
  if (!Q.organization().agents.some((a) => a.id === actor)) stop(`No such agent on the roster: ${actor}`);
  const ctx: A.Ctx = { db, actor, origin: 'cli' };
  if (f['text-file'] && displayPath(f['text-file'], process.cwd()) === '[sensitive file]') stop('A sensitive file cannot be recorded.');
  const text = f['text-file'] ? fs.readFileSync(f['text-file'], 'utf8') : f.text;
  const single = ['brief', 'ask', 'handoff', 'inbox', 'help'].includes(pos[0] ?? 'help') && !(pos[0] === 'ask' && pos[1] === 'close');
  const [command, id = '', arg = ''] = single ? [pos[0] ?? 'help'] : [`${pos[0]} ${pos[1] ?? ''}`, pos[2], pos[3]];
  const where = opt({ project: f.project, task: f.task });
  const project = f.project ?? Q.activeProject(db);

  switch (command) {
    case 'help': out(HELP); break;
    case 'brief': out(brief(db, f.project)); break;
    case 'inbox':
      for (const c of Q.commands(db).slice(0, 15)) out(`${quoteId(c.id)} ${c.deliveredAt ? 'delivered' : 'PENDING'} [${approvalLabel(verifyCommand(db, c))}]: ${quote(c.text)}`);
      for (const q of Q.inbox(db)) {
        const state = q.answer === null ? 'AWAITING ANSWER'
          : q.answer === CLOSED_ANSWER ? `${CLOSED_ANSWER}: ${quote(q.answerNote ?? '')}`
          : `answer [${approvalLabel(verifyAnswer(db, q.id, q.answer, q.answerNote))}]: ${quote(q.answer)}`;
        out(`${quoteId(q.id)} ${state} / ${quote(q.title)}`);
      }
      break;

    case 'project create': out(A.createProject(ctx, { name: need(f.name, '--name'), kind: f.internal ? 'internal' : 'project', ...opt({ summary: f.summary }) })); break;
    case 'project list': for (const v of Q.projects(db)) out(`${v.id} [${v.status}] ${v.name}`); break;
    case 'project use': A.selectProject(ctx, id); out(`Active project: ${id}`); break;
    case 'project status': A.setProjectStatus(ctx, id, arg as ProjectStatus); out('OK'); break;

    case 'task create':
      out(A.createTask(ctx, {
        title: need(f.title, '--title'), deps: split(f.deps, ','), status: f.backlog ? 'backlog' : 'todo', priority: (f.priority ?? 'normal') as Priority,
        ...opt({ description: f.desc ?? text, acceptance: f.accept, assignee: f.assignee, reviewer: f.reviewer, project: f.project }),
      }));
      break;
    case 'task list':
      for (const t of Q.tasks(db)) {
        if (!f.all && (t.status === 'done' || (project && t.project !== project))) continue;
        if (f.mine && t.assignee !== actor) continue;
        out(`${t.id} [${t.status}] ${t.title} / ${t.assignee ?? 'unassigned'} / reviewer ${t.reviewer}${t.deps.length ? ` / waits for ${t.deps.join(',')}` : ''}`);
      }
      break;
    case 'task show': {
      const t = Q.task(db, id) ?? stop(`Task not found: ${id}`);
      const log = db.prepare("SELECT actor, type, data FROM events WHERE task = ? AND type IN ('task.reviewed','task.comment') ORDER BY id").all(id) as { actor: string; type: string; data: string }[];
      out({ ...t, history: log.map((r) => ({ actor: r.actor, type: r.type, ...(JSON.parse(r.data) as object) })) });
      break;
    }
    case 'task start': A.startTask(ctx, id); out(`${id} started`); break;
    case 'task submit': A.submitTask(ctx, id, need(text, '--text'), split(f.files, ',')); out(`${id} sent for review; reviewer: ${Q.task(db, id)?.reviewer}`); break;
    case 'task review': out(A.reviewTask(ctx, id, oneOf(arg, ['approve', 'revise'], 'verdict'), need(text, '--text'))); break;
    case 'task block': A.blockTask(ctx, id, need(text, '--text')); out(`${id} blocked`); break;
    case 'task assign': A.assignTask(ctx, id, need(f.assignee, '--assignee')); out('OK'); break;
    case 'task move': A.moveTask(ctx, id, arg as TaskStatus); out('OK'); break;
    case 'task comment': A.commentTask(ctx, id, need(text, '--text')); out('OK'); break;

    case 'meeting start':
      out(A.startMeeting(ctx, { title: need(f.title, '--title'), participants: split(f.with, ','), ...opt({ room: f.room as 'board' | undefined, agenda: f.agenda, project: f.project }) }));
      break;
    case 'meeting say': A.speak(ctx, id, arg as Stance, need(text, '--text'), { ...opt({ details: f.details, replyTo: f['reply-to'] }) }); out('Saved'); break;
    case 'meeting show': {
      // Round one is independent: until every participant has spoken, a caller sees only their own statements.
      const found = Q.meetings(db).find((m) => m.id === id);
      out(found ? Q.meetingFor(found, ctx.actor) : stop('Meeting not found'));
      break;
    }
    case 'meeting end': A.endMeeting(ctx, id, need(text, '--text'), f.why); out('Meeting ended'); break;

    case 'decision add':
      out(A.record(ctx, 'decision', { title: need(f.title, '--title'), choice: need(f.choice, '--choice'), rationale: need(f.why, '--why'), alternatives: split(f.alternatives, '|'), ...opt({ meetingId: f.meeting }) }, where));
      break;
    case 'ask':
      out(A.askOwner(ctx, { title: need(f.title, '--title'), context: need(text, '--text'), options: split(f.options, '|'), blocking: !!f.blocking, ...opt({ recommendation: f.recommend, project: f.project }) }));
      break;
    case 'ask close': A.closeQuestion(ctx, id, need(text, '--text')); out(`${id} closed`); break;
    case 'research add': {
      const sources = split(f.sources, '|').map((s) => { const [title = '', url = ''] = s.split(';').map((x) => x.trim()); return { title: title || url, url }; });
      if (sources.some((s) => !/^https?:\/\//.test(s.url))) stop('Sources must be in the form "Title;https://...".');
      if (f.verified && sources.length < 2) stop('Verified information needs at least two independent sources.');
      out(A.record(ctx, 'research', {
        title: need(f.title, '--title'), summary: need(text, '--text'), confidence: oneOf(f.confidence ?? 'medium', LEVELS, '--confidence'), verified: !!f.verified,
        kind: oneOf(f.kind ?? 'finding', ['finding', 'competitor', 'report'], '--kind'), sources, ...opt({ path: f.path }),
      }, where));
      break;
    }
    case 'deliverable add': out(A.record(ctx, 'deliverable', { title: need(f.title, '--title'), path: need(f.path, '--path'), kind: f.kind ?? 'document' }, where)); break;
    case 'experiment add': out(A.record(ctx, 'experiment', { hypothesis: need(f.hypothesis, '--hypothesis'), success: need(f.success, '--success'), ...opt({ method: f.method }) }, where)); break;
    case 'experiment update':
      append(db, { type: 'experiment.updated', actor, origin: 'cli', project, data: { experimentId: id, status: oneOf(arg, ['running', 'validated', 'invalidated', 'inconclusive'], 'status'), ...opt({ result: f.result, learning: f.learning }) } });
      out('OK');
      break;
    case 'risk add': out(A.record(ctx, 'risk', { title: need(f.title, '--title'), impact: oneOf(f.impact, LEVELS, '--impact'), likelihood: oneOf(f.likelihood, LEVELS, '--likelihood'), ...opt({ mitigation: f.mitigation }) }, where)); break;
    case 'risk update':
      append(db, { type: 'risk.updated', actor, origin: 'cli', project, data: { riskId: id, status: oneOf(arg, ['open', 'mitigated', 'accepted', 'closed'], 'status'), ...opt({ note: text }) } });
      out('OK');
      break;
    case 'lesson add': out(A.record(ctx, 'lesson', { text: need(text, '--text'), scope: oneOf(f.scope ?? 'project', ['company', 'project'], '--scope') }, where)); break;
    case 'handoff': out(A.saveHandoff(ctx, need(text, '--text'), split(f.next, '|'), f.project) ?? 'Saved'); break;
    case 'admin rebuild': out(`views rebuilt from ${rebuild(db)} events`); break;
    default: stop(`Unknown command: ${command}\n${HELP}`);
  }
} catch (error) {
  if (!(error instanceof A.RuleError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
