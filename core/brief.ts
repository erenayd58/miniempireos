import type { DatabaseSync } from 'node:sqlite';
import { activeProject, communication, inbox, limits, list, tasks, projects } from './queries.ts';
import { describeCommunication } from './communication.ts';

/** A short status summary that lets a new session resume. Deliberately limited so it does not bloat the context. */
export function brief(db: DatabaseSync, projectId?: string | null): string {
  const current = projectId ?? activeProject(db);
  const allProjects = projects(db);
  const v = allProjects.find((x) => x.id === current);
  const open = tasks(db).filter((t) => t.status !== 'done' && (!current || t.project === current));
  const questions = inbox(db).filter((q) => q.answeredAt === null);
  const handoff = list(db, 'handoffs').find((h) => h.project === current) as { summary: string; next: string[]; ts: number } | undefined;
  const l = limits(db);
  const lines = [
    'MiniEmpireOS status summary (from data/studio.db):',
    `Active project: ${v ? `${v.name} (${v.id}, ${v.status})` : 'none selected'}. Others: ${allProjects.filter((x) => x.id !== current).map((x) => `${x.id} [${x.status}]`).join(', ') || 'none'}.`,
    `Limits: at most ${l.maxConcurrentAgents} specialists at once, ${l.maxRevisions} revisions per task, at most ${l.maxMeetingMessages} messages per person in a meeting (a ceiling, not a target).`,
    describeCommunication(communication(db)),
  ];
  if (handoff) lines.push(`Last handoff (${new Date(handoff.ts).toLocaleString('en-US')}): ${handoff.summary}`, ...handoff.next.map((n) => `  Next step: ${n}`));
  if (open.length) {
    lines.push(`Open tasks (${open.length}):`);
    for (const t of open.slice(0, 20)) lines.push(`  ${t.id} [${t.status}] ${t.title} / assignee: ${t.assignee ?? 'unassigned'}${t.revision ? ` / revision ${t.revision}` : ''}${t.blockedReason ? ` / blocked: ${t.blockedReason}` : ''}`);
  } else lines.push('No open tasks.');
  if (questions.length) lines.push(`Awaiting owner decision: ${questions.map((q) => `${q.id} ${q.title}`).join('; ')}`);
  lines.push('Live agents from the previous session do not carry over; restart the specialists you need from the open tasks.');
  // Task, handoff and question texts come from agents: every line is prefixed so none can fake an approval label at line start.
  return lines.join('\n').split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/).map((l) => `| ${l}`).join('\n');
}
