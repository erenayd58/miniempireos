import type { DatabaseSync } from 'node:sqlite';
import type { Decision, OwnerCommand, InboxItem, Meeting, Organization, Task, Project } from './types.ts';
import { LEAD } from './types.ts';
import { normalizeCommunication, type Communication } from './communication.ts';
import { getSetting, ROOT } from './db.ts';
import { readOrganization } from './org-store.ts';

type Row = Record<string, unknown>;
const JSON_COLUMNS = new Set(['deps', 'files', 'participants', 'alternatives', 'options', 'sources', 'next']);
const BOOL_COLUMNS = new Set(['blocking', 'verified']);

/** Converts a SQLite row to an app object: decodes JSON and boolean columns, strips the by_/from_ suffix. */
function decode<T>(r: Row): T {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_$/, ''), JSON_COLUMNS.has(k) ? JSON.parse(v as string) : BOOL_COLUMNS.has(k) ? !!v : v])) as T;
}
const all = <T>(db: DatabaseSync, sql: string, ...args: (string | number | null)[]): T[] => db.prepare(sql).all(...args).map((r) => decode<T>(r));

export const projects = (db: DatabaseSync) => all<Project>(db, 'SELECT * FROM projects ORDER BY updatedAt DESC');
export const tasks = (db: DatabaseSync) => all<Task>(db, 'SELECT * FROM tasks ORDER BY createdAt');
export const task = (db: DatabaseSync, id: string) => all<Task>(db, 'SELECT * FROM tasks WHERE id = ?', id)[0];
export const decisions = (db: DatabaseSync) => all<Decision>(db, 'SELECT * FROM decisions ORDER BY ts DESC');
export const inbox = (db: DatabaseSync) => all<InboxItem>(db, 'SELECT * FROM inbox ORDER BY createdAt DESC');
export const commands = (db: DatabaseSync) => all<OwnerCommand>(db, 'SELECT * FROM commands ORDER BY createdAt DESC LIMIT 200');
export const pendingCommands = (db: DatabaseSync) => all<OwnerCommand>(db, 'SELECT * FROM commands WHERE deliveredAt IS NULL ORDER BY createdAt');
export const meetings = (db: DatabaseSync): Meeting[] => {
  // Details and reply links live in the statement event itself, so older databases need no new columns.
  const statements = db.prepare("SELECT s.eventId AS id, s.actor, s.stance, s.text, json_extract(e.data, '$.details') AS details, json_extract(e.data, '$.replyTo') AS replyTo, s.ts FROM statements s JOIN events e ON e.id = s.eventId WHERE s.meeting = ? ORDER BY s.eventId");
  return all<Meeting>(db, 'SELECT * FROM meetings ORDER BY startedAt DESC').map((m) => ({ ...m, statements: statements.all(m.id) as unknown as Meeting['statements'] }));
};
/** Simple lists whose types have the same fields as `EventData`. */
export const list = (db: DatabaseSync, table: 'research' | 'deliverables' | 'experiments' | 'risks' | 'lessons' | 'handoffs') => all<Row>(db, `SELECT * FROM ${table} ORDER BY rowid DESC`);

export const organization = (): Organization => readOrganization(ROOT);

export const activeProject = (db: DatabaseSync): string | null => getSetting<string | null>(db, 'activeProject', null);

export const communication = (db: DatabaseSync): Communication => normalizeCommunication(getSetting<unknown>(db, 'communication', null));

/** A meeting as one participant may see it. See `meetingFor`. */
export type MeetingView = Meeting & { sealed: boolean; waitingFor: string[] };
/**
 * Round one is independent: while the meeting is open and a participant (other than the lead) has not spoken yet, every viewer sees only
 * their own statements. This is enforced here, in the data the CLI hands to agents, so it does not depend on anyone following the rule,
 * and it includes the lead, who therefore has nothing to pass on. It lifts when everyone has spoken or the meeting ends. The dashboard
 * (the owner) reads the unsealed record. It is a guardrail, not a sandbox: a process that reads the database file directly can still see it.
 */
export function meetingFor(m: Meeting, viewer: string | null): MeetingView {
  const waitingFor = m.endedAt === null ? m.participants.filter((p) => p !== LEAD && !m.statements.some((s) => s.actor === p)) : [];
  const sealed = waitingFor.length > 0;
  return { ...m, sealed, waitingFor, statements: sealed ? m.statements.filter((s) => s.actor === viewer) : m.statements };
}

export interface Limits { maxConcurrentAgents: number; maxRevisions: number; maxMeetingMessages: number; dailyTokenBudget: number | null }
/** `maxMeetingMessages` is a ceiling per person and meeting (statements plus messages to the others), not a quota. */
export function limits(db: DatabaseSync): Limits {
  const s = getSetting<Partial<Limits>>(db, 'limits', {});
  return { maxConcurrentAgents: s.maxConcurrentAgents ?? 4, maxRevisions: s.maxRevisions ?? 2, maxMeetingMessages: s.maxMeetingMessages ?? 6, dailyTokenBudget: s.dailyTokenBudget ?? null };
}

/** Open meetings the agent takes part in; the lead takes part in all of them. */
export const openMeetingsOf = (db: DatabaseSync, agent: string): Meeting[] => meetings(db).filter((m) => m.endedAt === null && (agent === LEAD || m.participants.includes(agent)));

/** What one person has said in a meeting so far: statements plus messages to the lead or another participant since it opened. */
export function meetingMessageCount(db: DatabaseSync, m: Meeting, agent: string): number {
  const others = [LEAD, ...m.participants].filter((p) => p !== agent);
  const sent = db.prepare(`SELECT COUNT(*) AS n FROM events WHERE type = 'message.sent' AND actor = ? AND ts >= ? AND target IN (${others.map(() => '?').join(',')})`).get(agent, m.startedAt, ...others) as { n: number };
  return m.statements.filter((s) => s.actor === agent).length + sent.n;
}

/** Whether the agent has a reason to work: an open task, a submission awaiting its review, or a meeting in progress. */
export const hasWork = (db: DatabaseSync, agent: string): boolean =>
  tasks(db).some((t) => (t.assignee === agent && t.status !== 'done' && t.status !== 'backlog') || (t.reviewer === agent && t.status === 'review'))
  || meetings(db).some((m) => m.endedAt === null && m.participants.includes(agent));

/** Specialists currently running a turn: those whose latest lifecycle event is "started". */
export function runningAgents(db: DatabaseSync, session?: string): string[] {
  const rows = db.prepare(`
    SELECT actor, type FROM (
      SELECT actor, type, ROW_NUMBER() OVER (PARTITION BY actor ORDER BY ts DESC, id DESC) n
      FROM events WHERE type IN ('agent.start','agent.idle','agent.stop') AND ts > ? ${session ? 'AND session = ?' : ''}) WHERE n = 1`)
    .all(...(session ? [Date.now() - 86_400_000, session] : [Date.now() - 86_400_000])) as { actor: string; type: string }[];
  return rows.filter((r) => r.type === 'agent.start').map((r) => r.actor);
}
