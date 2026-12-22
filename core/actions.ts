import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { RuleError } from './errors.ts';
import { readWorkflow } from './workflow-store.ts';
import { answerCommandText } from './approval-payload.ts';
import { activeProject, inbox, limits, meetingFor, meetingMessageCount, meetings, organization, task, tasks, projects } from './queries.ts';
import { append, nextId, ROOT, setSetting, tx } from './db.ts';
import { displayPath } from './redact.ts';
import { OWNER, CLOSED_ANSWER, LEAD, PRIORITIES, TASK_STATUSES, type AgentId, type Approval, type EventData, type Origin, type Priority, type Stance, type Task, type TaskStatus, type ProjectStatus } from './types.ts';

/** A request that breaks a rule; the message is shown directly to the user or agent. */
export { RuleError };
const fail = (m: string): never => { throw new RuleError(m); };

export interface Ctx { db: DatabaseSync; actor: AgentId; origin: Origin }

const assertAgent = (id: string) => { if (id !== OWNER && !organization().agents.some((a) => a.id === id)) fail(`No such agent on the roster: ${id}`); };
const mustTask = (db: DatabaseSync, id: string): Task => task(db, id) ?? fail(`Task not found: ${id}`);
const isManager = (actor: string) => actor === LEAD || actor === OWNER;
const projectOf = (db: DatabaseSync, id?: string | null): string | null => {
  const v = id ?? activeProject(db);
  if (v && !projects(db).some((x) => x.id === v)) fail(`Project not found: ${v}`);
  return v;
};
// toLowerCase() turns 'İ' into 'i' + U+0307; the dot is dropped in slugify.
const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
export const slugify = (s: string) => s.toLowerCase().replace(/\u0307/g, '').replace(/[çğıöşü]/g, (c) => TR[c] ?? c).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

const flow = () => readWorkflow(ROOT);

export function createProject({ db, actor, origin }: Ctx, p: { name: string; summary?: string; kind?: 'internal' | 'project' }): string {
  const slug = slugify(p.name);
  if (!slug) fail('A valid project name is required.');
  if (projects(db).some((v) => v.id === slug)) fail(`This project already exists: ${slug}`);
  const dir = path.join(ROOT, 'projects', slug);
  for (const f of flow().projectFolders) fs.mkdirSync(path.join(dir, f), { recursive: true });
  const readme = path.join(dir, 'README.md');
  if (!fs.existsSync(readme)) fs.writeFileSync(readme, `# ${p.name}\n\n${p.summary ?? 'No summary yet.'}\n\nThis folder belongs to this project only. Do not put other projects' information here.\n`);
  tx(db, () => {
    append(db, { type: 'project.created', actor, origin, project: slug, data: { name: p.name, slug, kind: p.kind ?? 'project', ...(p.summary ? { summary: p.summary } : {}) } });
    selectProject({ db, actor, origin }, slug);
  });
  return slug;
}
export function selectProject({ db, actor, origin }: Ctx, id: string): void {
  const v = projects(db).find((x) => x.id === id) ?? fail(`Project not found: ${id}`);
  if (v.status === 'archived') fail('An archived project cannot be selected; reactivate it first.');
  setSetting(db, 'activeProject', id);
  append(db, { type: 'project.selected', actor, origin, project: id, data: {} });
}
export function setProjectStatus({ db, actor, origin }: Ctx, id: string, status: ProjectStatus): void {
  projectOf(db, id);
  if (!['active', 'paused', 'archived'].includes(status)) fail(`Invalid status: ${status}`);
  append(db, { type: 'project.status', actor, origin, project: id, data: { status } });
  if (status === 'archived' && activeProject(db) === id) setSetting(db, 'activeProject', null);
}

export interface NewTask { title: string; description?: string; acceptance?: string; assignee?: string; reviewer?: string; priority?: Priority; deps?: string[]; project?: string; status?: TaskStatus }
export function createTask({ db, actor, origin }: Ctx, p: NewTask): string {
  if (!p.title?.trim()) fail('Task title is required.');
  if (p.assignee) assertAgent(p.assignee);
  const reviewer = p.reviewer ?? flow().defaultReviewer;
  assertAgent(reviewer);
  if (reviewer === p.assignee && flow().requireDistinctReviewer) fail('The assignee cannot review their own task; pick a different reviewer.');
  if (p.priority && !PRIORITIES.includes(p.priority)) fail(`Invalid priority: ${p.priority}`);
  if (p.status && p.status !== 'backlog' && p.status !== 'todo') fail('A new task can only be backlog or todo.');
  const deps = p.deps ?? [];
  for (const d of deps) mustTask(db, d);
  return tx(db, () => {
    const id = nextId(db, 'T');
    append(db, {
      type: 'task.created', actor, origin, project: projectOf(db, p.project), task: id, target: p.assignee,
      data: {
        title: p.title.trim(), priority: p.priority ?? 'normal', status: p.status ?? 'todo', deps, reviewer,
        ...(p.assignee ? { assignee: p.assignee } : {}), ...(p.description ? { description: p.description } : {}), ...(p.acceptance ? { acceptance: p.acceptance } : {}),
      },
    });
    return id;
  });
}

const move = ({ db, actor, origin }: Ctx, t: Task, to: TaskStatus, note?: string) =>
  append(db, { type: 'task.status', actor, origin, project: t.project, task: t.id, target: t.assignee, data: { from: t.status, to, ...(note ? { note } : {}) } });

export function assignTask(ctx: Ctx, id: string, assignee: string): void {
  const t = mustTask(ctx.db, id);
  assertAgent(assignee);
  if (t.status === 'done') fail('A completed task cannot be reassigned.');
  if (assignee === t.reviewer && flow().requireDistinctReviewer) fail('The assignee and the reviewer cannot be the same.');
  append(ctx.db, { type: 'task.assigned', actor: ctx.actor, origin: ctx.origin, project: t.project, task: id, target: assignee, data: { assignee, ...(t.assignee ? { from: t.assignee } : {}) } });
}

/** Claims and starts a task atomically. A task with unfinished dependencies or owned by someone else cannot be started. */
export function startTask(ctx: Ctx, id: string): void {
  tx(ctx.db, () => {
    const t = mustTask(ctx.db, id);
    if (t.status === 'done' || t.status === 'review') fail(`${id} is currently ${t.status}; it cannot be started.`);
    if (t.assignee && t.assignee !== ctx.actor) fail(`${id} is assigned to ${t.assignee}.`);
    const waiting = t.deps.filter((d) => task(ctx.db, d)?.status !== 'done');
    if (waiting.length) fail(`${id} is waiting for: ${waiting.join(', ')}`);
    if (!t.assignee) assignTask(ctx, id, ctx.actor);
    if (t.status !== 'in_progress') move(ctx, { ...t, assignee: ctx.actor }, 'in_progress');
  });
}
const OWNER_TERM = '(?:owner|ceo|sahip)';
/** English and Turkish phrasings of "waiting for the owner's approval"; negations ("not required", "gerekli değil") do not match. */
const OWNER_GATE = new RegExp(
  `\\b(?:awaiting|waiting for|needs?|requires?|pending)\\b[^.\\n]{0,30}\\b${OWNER_TERM}\\b[^.\\n]{0,30}\\b(?:approval|sign-off|decision)\\b` +
  `|(?<!\\b(?:no|not)\\s)\\b${OWNER_TERM}\\b[^.\\n]{0,30}\\b(?:approval|sign-off|decision)\\b(?!\\s+(?:not|is not|isn't)\\b)[^.\\n]{0,30}?\\b(?:pending|needed|required|awaited)\\b` +
  `|\\b${OWNER_TERM}\\b[^.\\n]{0,40}onay[^.\\n]{0,40}?(?:bekliyor|bekleniyor|bekliyoruz|bekleyen|beklemede|gerekiyor|gerekir|gerekli(?!\\s+değil)|lazım(?!\\s+değil)|sunuldu|sunulmuştur)`, 'i');
/** If a submission or blocker text says it is waiting for owner approval, the question lands in the owner's inbox automatically. */
function ownerGate(ctx: Ctx, t: { id: string; title: string; project?: string | null }, text: string): void {
  if (!flow().ownerGate || !OWNER_GATE.test(text)) return;
  askOwner(ctx, { title: `${t.id} is waiting for your approval: ${t.title}`, context: text, options: ['I approve', 'I want changes'], blocking: true, ...(t.project ? { project: t.project } : {}) });
}

export function blockTask(ctx: Ctx, id: string, reason: string): void {
  const t = mustTask(ctx.db, id);
  if (!reason?.trim()) fail('A blocking reason is required.');
  if (t.status === 'done') fail('A completed task cannot be blocked.');
  if (ctx.actor !== t.assignee && !isManager(ctx.actor)) fail('Only the assignee or the lead can mark a task as blocked.');
  tx(ctx.db, () => { move(ctx, t, 'blocked', reason); ownerGate(ctx, t, reason); });
}
export function moveTask(ctx: Ctx, id: string, to: TaskStatus): void {
  const t = mustTask(ctx.db, id);
  if (!TASK_STATUSES.includes(to)) fail(`Invalid stage: ${to}`);
  if (!isManager(ctx.actor)) fail('Only the lead can move a task manually.');
  if (to === 'done' || to === 'review') fail('Review and completion happen only through the submit and review steps.');
  if (t.status !== to) move(ctx, t, to);
}
export function submitTask(ctx: Ctx, id: string, summary: string, files: string[] = []): void {
  tx(ctx.db, () => {
    const t = mustTask(ctx.db, id);
    if (t.assignee !== ctx.actor) fail('Only the assignee can submit the task.');
    if (t.status !== 'in_progress') fail(`The task must be in_progress to be submitted (currently ${t.status}).`);
    if (!summary?.trim()) fail('A submission summary is required.');
    const missing = files.filter((f) => !fs.existsSync(path.resolve(ROOT, f)));
    if (missing.length) fail(`Submitted file not found: ${missing.join(', ')}`);
    append(ctx.db, { type: 'task.submitted', actor: ctx.actor, origin: ctx.origin, project: t.project, task: id, target: t.reviewer, data: { summary, files: files.map((f) => displayPath(f, ROOT)) } });
    move(ctx, t, 'review');
    ownerGate(ctx, t, summary);
  });
}

/** Approves a submission or sends it back for revision. Once the limit is exceeded only the lead can decide, so there is no endless loop. */
export function reviewTask(ctx: Ctx, id: string, verdict: 'approve' | 'revise', note: string): { status: TaskStatus; revision: number; limitReached: boolean } {
  return tx(ctx.db, () => {
    const t = mustTask(ctx.db, id);
    if (t.status !== 'review') fail(`${id} is not in review (currently ${t.status}).`);
    if (ctx.actor === t.assignee) fail('You cannot approve your own work.');
    if (ctx.actor !== t.reviewer && !isManager(ctx.actor)) fail(`The reviewer of this task is ${t.reviewer}.`);
    if (!note?.trim()) fail('A review rationale is required.');
    const max = limits(ctx.db).maxRevisions;
    const revision = verdict === 'revise' ? t.revision + 1 : t.revision;
    const limitReached = verdict === 'revise' && revision > max;
    if (limitReached && !isManager(ctx.actor)) fail(`The revision limit (${max}) for ${id} has been reached. ${LEAD} must decide.`);
    append(ctx.db, { type: 'task.reviewed', actor: ctx.actor, origin: ctx.origin, project: t.project, task: id, target: t.assignee, data: { verdict, note, revision } });
    const to: TaskStatus = verdict === 'approve' ? 'done' : 'in_progress';
    move(ctx, t, to);
    return { status: to, revision, limitReached };
  });
}
export function commentTask(ctx: Ctx, id: string, text: string): void {
  const t = mustTask(ctx.db, id);
  append(ctx.db, { type: 'task.comment', actor: ctx.actor, origin: ctx.origin, project: t.project, task: id, data: { text } });
}

export function startMeeting({ db, actor, origin }: Ctx, p: { title: string; room?: 'board' | 'meeting-a' | 'meeting-b'; participants: string[]; agenda?: string; project?: string }): string {
  const participants = [...new Set([actor, ...p.participants])];
  if (participants.length < 2) fail('A meeting needs at least two participants.');
  participants.forEach(assertAgent);
  const room = p.room ?? 'meeting-a';
  if (!['board', 'meeting-a', 'meeting-b'].includes(room)) fail(`Invalid room: ${room}`);
  if (meetings(db).some((m) => m.endedAt === null && m.room === room)) fail(`A meeting is already in progress in ${room}.`);
  return tx(db, () => {
    const id = nextId(db, 'M');
    append(db, { type: 'meeting.started', actor, origin, project: projectOf(db, p.project), data: { meetingId: id, title: p.title, room, participants, ...(p.agenda ? { agenda: p.agenda } : {}) } });
    return id;
  });
}
/**
 * A meeting statement: a short message (`text`), optionally the full reasoning (`details`), and optionally the statement it
 * answers (`replyTo`: a statement number, or a participant's id for their latest statement). Nobody can answer a view they
 * cannot see yet, so replies wait until round one is over.
 */
export function speak({ db, actor, origin }: Ctx, id: string, stance: Stance, text: string, opts: { details?: string; replyTo?: string } = {}): void {
  const m = meetings(db).find((x) => x.id === id) ?? fail(`Meeting not found: ${id}`);
  if (m.endedAt !== null) fail('The meeting has ended.');
  if (!m.participants.includes(actor)) fail('You are not a participant of this meeting.');
  if (!['support', 'object', 'alternative', 'question', 'info'].includes(stance)) fail(`Invalid stance: ${stance}`);
  if (!text?.trim()) fail('Statement text is required.');
  const max = limits(db).maxMeetingMessages;
  if (actor !== LEAD && meetingMessageCount(db, m, actor) >= max) fail(`You have used all ${max} messages for this meeting. Leave the rest to the lead's summary.`);
  let replyTo: number | undefined;
  if (opts.replyTo) {
    const target = /^\d+$/.test(opts.replyTo) ? m.statements.find((s) => s.id === Number(opts.replyTo)) : m.statements.filter((s) => s.actor === opts.replyTo).at(-1);
    if (!target) return fail(`No statement to reply to: ${opts.replyTo}`);
    if (target.actor === actor) fail('You cannot reply to your own statement.');
    if (meetingFor(m, actor).sealed) fail('Round one is still independent: replies open once everyone has spoken.');
    replyTo = target.id;
  }
  const details = opts.details?.trim();
  append(db, { type: 'meeting.statement', actor, origin, project: m.project, data: { meetingId: id, stance, text, ...(details ? { details } : {}), ...(replyTo ? { replyTo } : {}) } });
}
export function endMeeting({ db, actor, origin }: Ctx, id: string, outcome: string, rationale?: string): void {
  const m = meetings(db).find((x) => x.id === id) ?? fail(`Meeting not found: ${id}`);
  if (m.endedAt !== null) fail('The meeting has already ended.');
  if (!outcome?.trim()) fail('A meeting outcome is required.');
  append(db, { type: 'meeting.ended', actor, origin, project: m.project, data: { meetingId: id, outcome, ...(rationale ? { rationale } : {}) } });
}

export function askOwner({ db, actor, origin }: Ctx, p: { title: string; context: string; options: string[]; recommendation?: string; blocking?: boolean; project?: string }): string {
  if (!p.title || !p.context) fail('Title and context are required.');
  return tx(db, () => {
    const id = nextId(db, 'Q');
    append(db, {
      type: 'inbox.asked', actor, origin, target: OWNER, project: projectOf(db, p.project),
      data: { inboxId: id, title: p.title, context: p.context, options: p.options, blocking: p.blocking ?? false, ...(p.recommendation ? { recommendation: p.recommendation } : {}) },
    });
    return id;
  });
}

/** The lead withdraws an open question (including ones from the team). Produces no owner decision and queues no message. */
export function closeQuestion({ db, actor, origin }: Ctx, id: string, reason: string): void {
  if (actor !== LEAD) fail(`Only ${LEAD} can close a question.`);
  if (!reason?.trim()) fail('A reason for closing is required.');
  tx(db, () => {
    const q = inbox(db).find((x) => x.id === id) ?? fail(`Decision topic not found: ${id}`);
    if (q.answeredAt !== null) fail('This topic has already been answered or closed.');
    append(db, { type: 'inbox.closed', actor, origin, target: OWNER, project: q.project, data: { inboxId: id, reason: reason.trim() } });
  });
}

/** Queues an owner message for delivery to the lead. The text travels as data and is never executed as a command. */
export function queueCommand({ db, origin }: Ctx, text: string, project?: string | null, approval?: Approval): string {
  if (!text?.trim()) fail('The message cannot be empty.');
  if (text.length > 8000) fail('The message can be at most 8000 characters.');
  return tx(db, () => {
    const id = nextId(db, 'C');
    append(db, { type: 'command.queued', actor: OWNER, target: LEAD, origin, project: projectOf(db, project), data: { commandId: id, text: text.trim(), ...(approval ? { approval } : {}) } });
    return id;
  });
}

/** Records the owner's decision and forwards it to the lead. */
export function answerOwner(ctx: Ctx, id: string, answer: string, note?: string, approval?: Approval): void {
  if (ctx.actor !== OWNER) fail('Only the owner can make this decision.');
  if (answer === CLOSED_ANSWER) fail('This phrase cannot be used as an answer.');
  tx(ctx.db, () => {
    const q = inbox(ctx.db).find((x) => x.id === id) ?? fail(`Decision topic not found: ${id}`);
    if (q.answeredAt !== null) fail('This topic has already been answered.');
    if (!answer?.trim()) fail('A decision is required.');
    append(ctx.db, { type: 'inbox.answered', actor: OWNER, target: q.from, origin: ctx.origin, project: q.project, data: { inboxId: id, answer, ...(note ? { note } : {}), ...(approval ? { approval } : {}) } });
    queueCommand(ctx, answerCommandText(id, q.title, answer, note), q.project, approval);
  });
}

type Recorded = { decision: 'decision.recorded'; research: 'research.added'; deliverable: 'deliverable.added'; experiment: 'experiment.added'; risk: 'risk.added'; lesson: 'lesson.added' };
const RECORDS = {
  decision: ['D', 'decisionId'], research: ['R', 'researchId'], deliverable: ['F', 'deliverableId'],
  experiment: ['E', 'experimentId'], risk: ['K', 'riskId'], lesson: ['L', 'lessonId'],
} as const;

/** Adds a persistent work record with a generated id. */
export function record<K extends keyof Recorded>({ db, actor, origin }: Ctx, kind: K, data: Omit<EventData[Recorded[K]], (typeof RECORDS)[K][1]>, opts: { project?: string; task?: string } = {}): string {
  const [prefix, key] = RECORDS[kind];
  const type = (kind === 'decision' ? 'decision.recorded' : `${kind}.added`) as Recorded[K];
  let body: Record<string, unknown> = { ...data };
  if (kind === 'deliverable') {
    const p = body.path as string | undefined;
    if (!p || !fs.existsSync(path.resolve(ROOT, p))) fail(`File not found: ${p}`);
    const shown = displayPath(p as string, ROOT);
    if (shown.startsWith('[')) fail('Only non-sensitive files inside the project can be delivered.');
    body = { ...body, path: shown };
  }
  return tx(db, () => {
    const id = nextId(db, prefix);
    append(db, { type, actor, origin, project: projectOf(db, opts.project), task: opts.task, data: { ...body, [key]: id } as unknown as EventData[Recorded[K]] });
    return id;
  });
}

export function saveHandoff({ db, actor, origin }: Ctx, summary: string, next: string[], project?: string): string | null {
  if (!summary?.trim()) fail('A handoff summary is required.');
  const v = projectOf(db, project);
  append(db, { type: 'handoff.saved', actor, origin, project: v, data: { summary, next } });
  if (!v) return null;
  const open = tasks(db).filter((t) => t.project === v && t.status !== 'done');
  const file = path.join(ROOT, 'projects', v, 'HANDOFF.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [
    '# Handoff note', new Date().toLocaleString('en-US'), summary,
    '## Next steps', next.map((n) => `- ${n}`).join('\n') || '- Not specified',
    '## Open tasks', open.map((t) => `- ${t.id} [${t.status}] ${t.title} (${t.assignee ?? 'unassigned'})`).join('\n') || '- None',
  ].join('\n\n') + '\n');
  return displayPath(file, ROOT);
}
