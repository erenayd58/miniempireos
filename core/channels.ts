/**
 * Conversation and operations log, kept apart. Messages and meeting statements are what people said; turn reports,
 * "I recorded it" notices and coordination events are how the work moved. Both come from the same append-only record:
 * these are pure functions over recorded events, nothing is rewritten, no model is called and every line keeps its raw
 * record. The rules use explicit structure only (event types, turns, recipients, record IDs). A message that does not
 * clearly fit a rule stays in the conversation, and a reply link is drawn only when the record shows one.
 */
import { LEAD, type AgentId, type Meeting, type Stance, type StudioEvent } from './types.ts';

export type LineKind = 'talk' | 'notice' | 'report';
export interface Line {
  key: string; id: number; ts: number; from: AgentId; to?: AgentId; text: string; details?: string; stance?: Stance;
  kind: LineKind; source: 'message' | 'prompt' | 'statement' | 'report'; project: string | null;
  meeting?: string; replyTo?: string; raw: unknown;
}

/** The event types `conversation` reads. */
export const CONVERSATION_TYPES = [
  'message.sent', 'owner.prompt', 'agent.start', 'agent.stop', 'task.created', 'task.submitted', 'task.reviewed',
  'meeting.statement', 'deliverable.added', 'decision.recorded', 'research.added', 'risk.added', 'experiment.added',
] as const;

type Ev = StudioEvent;
/** Records an agent writes with the CLI, and the ID a notice about them would mention. */
const RECORDS: Record<string, (e: Ev) => string | null | undefined> = {
  'meeting.statement': (e) => (e.data as { meetingId: string }).meetingId,
  'task.submitted': (e) => e.task, 'task.reviewed': (e) => e.task,
  'deliverable.added': (e) => (e.data as { deliverableId: string }).deliverableId,
  'decision.recorded': (e) => (e.data as { decisionId: string }).decisionId,
  'research.added': (e) => (e.data as { researchId: string }).researchId,
  'risk.added': (e) => (e.data as { riskId: string }).riskId,
  'experiment.added': (e) => (e.data as { experimentId: string }).experimentId,
};

/** A short message with no question, sent right after a record in the same turn, is a notice about that record. */
export const NOTICE_MAX = 300;
/** A longer one is a notice only if it names the record. */
export const NOTICE_NAMED_MAX = 600;
const QUESTION = /[?？]/;
export const mentions = (text: string, ref: string): boolean => new RegExp(`(^|[^\\w-])${ref.replace(/[-]/g, '\\-')}(?![\\w])`).test(text);

/**
 * Turns message, prompt and turn-report events into lines and classifies each one.
 * - report: the closing message of an agent's turn (Claude Code hands it to the lead by itself).
 * - notice: the first message of a turn after the sender recorded something, sent to the lead (or to the task's reviewer),
 *   with no question in it and short, or naming the record. Anything else is talk.
 * - replyTo: set only when the sender's turn began after the other person's message, that message is the latest one the
 *   sender received, and the sender had not written back to them since.
 */
export function messageLines(events: readonly Ev[]): Line[] {
  const sorted = [...events].sort((a, b) => a.id - b.id);
  const turnStart = new Map<string, number>();
  const pending = new Map<string, { type: string; ref: string | null; task: string | null }>();
  const reviewer = new Map<string, string>();
  const lastIn = new Map<string, Line>();
  const lastOut = new Map<string, number>();
  const out: Line[] = [];
  for (const e of sorted) {
    if (e.type === 'agent.start') { turnStart.set(e.actor, e.id); pending.delete(e.actor); continue; }
    if (e.type === 'task.created') { const r = (e.data as { reviewer?: string }).reviewer; if (r && e.task) reviewer.set(e.task, r); continue; }
    const ref = RECORDS[e.type];
    if (ref) { if (turnStart.has(e.actor)) pending.set(e.actor, { type: e.type, ref: ref(e) ?? null, task: e.task ?? null }); continue; }
    if (e.type === 'agent.stop') {
      const text = (e.data as { summary?: string }).summary ?? '';
      if (text.trim()) out.push({ key: `e${e.id}`, id: e.id, ts: e.ts, from: e.actor, to: LEAD, text, kind: 'report', source: 'report', project: e.project ?? null, raw: e });
      turnStart.delete(e.actor); pending.delete(e.actor);
      continue;
    }
    if (e.type !== 'message.sent' && e.type !== 'owner.prompt') continue;
    const from = e.actor;
    const to = e.target ?? undefined;
    const text = (e.data as { text: string }).text ?? '';
    const line: Line = { key: `e${e.id}`, id: e.id, ts: e.ts, from, to, text, kind: 'talk', source: e.type === 'owner.prompt' ? 'prompt' : 'message', project: e.project ?? null, raw: e };
    if (e.type === 'message.sent' && to) {
      const record = pending.get(from);
      const forLead = to === LEAD || (record?.task != null && reviewer.get(record.task) === to);
      if (record && forLead && !QUESTION.test(text) && (text.length <= NOTICE_MAX || (record.ref !== null && text.length <= NOTICE_NAMED_MAX && mentions(text, record.ref)))) line.kind = 'notice';
      const prev = lastIn.get(from);
      if (prev && prev.kind === 'talk' && prev.from === to && prev.id > (lastOut.get(`${from}>${to}`) ?? 0) && (turnStart.get(from) ?? 0) > prev.id) line.replyTo = prev.key;
      lastOut.set(`${from}>${to}`, e.id);
      pending.delete(from);
    }
    if (to) lastIn.set(to, line);
    out.push(line);
  }
  return out;
}

/** Meeting statements as lines. A reply link comes only from the speaker's own `--reply-to`. */
export function statementLines(m: Meeting): Line[] {
  return m.statements.map((s) => ({
    key: `e${s.id}`, id: s.id, ts: s.ts, from: s.actor, text: s.text, stance: s.stance, kind: 'talk' as const, source: 'statement' as const,
    project: m.project, meeting: m.id, raw: { type: 'meeting.statement', meeting: m.id, ...s },
    ...(s.details ? { details: s.details } : {}), ...(s.replyTo ? { replyTo: `e${s.replyTo}` } : {}),
  }));
}

/**
 * The meeting a message belongs to: both people take part in it (the lead runs every meeting) and it was open when the
 * message was sent. When two open meetings would both fit, the message is not linked to either.
 */
export function meetingOf(line: Pick<Line, 'from' | 'to' | 'ts' | 'project'>, meetings: readonly Meeting[]): string | undefined {
  if (!line.to) return undefined;
  const inIt = (m: Meeting, a: string) => a === LEAD || m.participants.includes(a);
  const fits = meetings.filter((m) => inIt(m, line.from) && inIt(m, line.to!) && line.ts >= m.startedAt && line.ts <= (m.endedAt ?? Infinity)
    && (!line.project || !m.project || line.project === m.project));
  return fits.length === 1 ? fits[0]!.id : undefined;
}

export interface Conversation { lines: Line[]; talk: Line[]; log: Line[] }
/** Every line in order, the conversation (talk) and the log (notices and turn reports). */
export function conversation(events: readonly Ev[], meetings: readonly Meeting[]): Conversation {
  const messages = messageLines(events).map((l) => (l.kind === 'talk' && l.source === 'message' ? { ...l, meeting: meetingOf(l, meetings) } : l));
  const lines = [...messages, ...meetings.flatMap(statementLines)].sort((a, b) => a.ts - b.ts || a.id - b.id);
  return { lines, talk: lines.filter((l) => l.kind === 'talk'), log: lines.filter((l) => l.kind !== 'talk') };
}

export interface MeetingThread { opening: Line[]; discussion: Line[] }
/** Round one (each participant's first statement) and the discussion after it: later statements and linked messages. */
export function meetingThread(m: Meeting, talk: readonly Line[]): MeetingThread {
  const spoke = new Set<string>();
  const opening: Line[] = [];
  const rest: Line[] = [];
  for (const s of statementLines(m)) {
    if (s.from !== LEAD && !spoke.has(s.from)) { spoke.add(s.from); opening.push(s); } else rest.push(s);
  }
  const linked = talk.filter((l) => l.source === 'message' && l.meeting === m.id);
  return { opening, discussion: [...rest, ...linked].sort((a, b) => a.ts - b.ts || a.id - b.id) };
}

/** Word n-grams, for spotting a view copied into another message. Case and punctuation are ignored. */
export function shingles(text: string, n: number): Set<string> {
  const words = text.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  const set = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) set.add(words.slice(i, i + n).join(' '));
  return set;
}
/** True when `text` repeats a run of `n` words from any of `sources`. */
export function repeats(text: string, sources: readonly string[], n = 6): boolean {
  const mine = shingles(text, n);
  return mine.size > 0 && sources.some((s) => [...shingles(s, n)].some((x) => mine.has(x)));
}

/** Marks a folded command inside a message: U+E000, its index, U+E001 (private-use characters, never typed by agents). */
export const commandMark = (i: number): string => `\uE000${i}\uE001`;
export const COMMAND_MARK = /\uE000(\d+)\uE001/g;
const COMMAND = /^(node|npm|npx|pnpm|yarn|git|cd|python3?|bash|sh|pwsh|powershell|curl)\s|studio\.ts|(^|\s)--[a-z][\w-]*/;
export const looksLikeCommand = (s: string): boolean => COMMAND.test(s.trim());

/**
 * Moves terminal commands out of a message's prose: code blocks and inline code that look like commands are replaced with
 * a mark and returned separately, in order. The text is otherwise unchanged; the raw record keeps the original.
 */
export function foldCommands(text: string): { text: string; commands: string[] } {
  const commands: string[] = [];
  const fold = (code: string) => { commands.push(code.trim()); return commandMark(commands.length - 1); };
  const blocks = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (all, code: string) => (code.split('\n').some(looksLikeCommand) ? fold(code) : all));
  const inline = blocks.replace(/`([^`\n]+)`/g, (all, code: string) => (looksLikeCommand(code) ? fold(code) : all));
  return { text: inline, commands };
}
