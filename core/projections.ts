import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { CLOSED_ANSWER, type StudioEvent } from './types.ts';

/** Applies one event to the read tables. Looks at nothing but the event data, which keeps it reproducible. */
export function project(db: DatabaseSync, e: StudioEvent): void {
  const run = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args);
  const json = JSON.stringify;
  const project = e.project ?? null;
  const task = e.task ?? null;

  switch (e.type) {
    case 'project.created':
      run("INSERT OR IGNORE INTO projects VALUES(?,?,?,?,'active',?,?)", e.data.slug, e.data.name, e.data.summary ?? null, e.data.kind, e.ts, e.ts);
      break;
    case 'project.status':
      run('UPDATE projects SET status = ?, updatedAt = ? WHERE id = ?', e.data.status, e.ts, project);
      break;

    case 'task.created': {
      const d = e.data;
      run('INSERT OR IGNORE INTO tasks(id, project, title, description, acceptance, status, priority, assignee, reviewer, createdBy, deps, nativeId, createdAt, updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        task, project, d.title, d.description ?? null, d.acceptance ?? null, d.status, d.priority, d.assignee ?? null, d.reviewer ?? null, e.actor, json(d.deps), d.nativeId ?? null, e.ts, e.ts);
      break;
    }
    case 'task.assigned':
      run('UPDATE tasks SET assignee = ?, updatedAt = ? WHERE id = ?', e.data.assignee, e.ts, task);
      break;
    case 'task.status':
      run('UPDATE tasks SET status = ?, blockedReason = ?, completedAt = ?, updatedAt = ? WHERE id = ?',
        e.data.to, e.data.to === 'blocked' ? (e.data.note ?? null) : null, e.data.to === 'done' ? e.ts : null, e.ts, task);
      break;
    case 'task.submitted':
      run('UPDATE tasks SET submission = ?, files = ?, updatedAt = ? WHERE id = ?', e.data.summary, json(e.data.files), e.ts, task);
      break;
    case 'task.reviewed':
      run('UPDATE tasks SET revision = ?, updatedAt = ? WHERE id = ?', e.data.revision, e.ts, task);
      break;

    case 'meeting.started': {
      const d = e.data;
      run('INSERT OR IGNORE INTO meetings(id, project, title, agenda, room, participants, startedAt) VALUES(?,?,?,?,?,?,?)', d.meetingId, project, d.title, d.agenda ?? null, d.room, json(d.participants), e.ts);
      break;
    }
    case 'meeting.statement':
      run('INSERT OR IGNORE INTO statements VALUES(?,?,?,?,?,?)', e.id, e.data.meetingId, e.actor, e.data.stance, e.data.text, e.ts);
      break;
    case 'meeting.ended':
      run('UPDATE meetings SET endedAt = ?, outcome = ?, rationale = ? WHERE id = ?', e.ts, e.data.outcome, e.data.rationale ?? null, e.data.meetingId);
      break;

    case 'decision.recorded': {
      const d = e.data;
      run('INSERT OR IGNORE INTO decisions VALUES(?,?,?,?,?,?,?,?,?)', d.decisionId, project, d.title, d.choice, d.rationale, json(d.alternatives), e.actor, d.meetingId ?? null, e.ts);
      break;
    }
    case 'inbox.asked': {
      const d = e.data;
      run('INSERT OR IGNORE INTO inbox(id, project, title, context, options, recommendation, blocking, from_, createdAt) VALUES(?,?,?,?,?,?,?,?,?)', d.inboxId, project, d.title, d.context, json(d.options), d.recommendation ?? null, d.blocking ? 1 : 0, e.actor, e.ts);
      break;
    }
    case 'inbox.answered':
      run('UPDATE inbox SET answer = ?, answerNote = ?, answeredAt = ? WHERE id = ?', e.data.answer, e.data.note ?? null, e.ts, e.data.inboxId);
      break;
    case 'inbox.closed':
      run('UPDATE inbox SET answer = ?, answerNote = ?, answeredAt = ? WHERE id = ? AND answeredAt IS NULL', CLOSED_ANSWER, e.data.reason, e.ts, e.data.inboxId);
      break;
    case 'command.queued':
      run('INSERT OR IGNORE INTO commands(id, project, text, createdAt) VALUES(?,?,?,?)', e.data.commandId, project, e.data.text, e.ts);
      break;
    case 'command.delivered':
      run('UPDATE commands SET deliveredAt = ?, via = ? WHERE id = ?', e.ts, e.data.via, e.data.commandId);
      break;

    case 'research.added': {
      const d = e.data;
      run('INSERT OR IGNORE INTO research VALUES(?,?,?,?,?,?,?,?,?,?,?)', d.researchId, project, d.title, d.summary, d.confidence, d.verified ? 1 : 0, d.kind, json(d.sources), d.path ?? null, e.actor, e.ts);
      break;
    }
    case 'deliverable.added':
      run('INSERT OR IGNORE INTO deliverables VALUES(?,?,?,?,?,?,?,?)', e.data.deliverableId, project, task, e.data.title, e.data.path, e.data.kind, e.actor, e.ts);
      break;
    case 'experiment.added':
      run("INSERT OR IGNORE INTO experiments VALUES(?,?,?,?,?,'running',NULL,NULL,?,?,?)", e.data.experimentId, project, e.data.hypothesis, e.data.success, e.data.method ?? null, e.actor, e.ts, e.ts);
      break;
    case 'experiment.updated':
      run('UPDATE experiments SET status = ?, result = COALESCE(?, result), learning = COALESCE(?, learning), updatedAt = ? WHERE id = ?', e.data.status, e.data.result ?? null, e.data.learning ?? null, e.ts, e.data.experimentId);
      break;
    case 'risk.added':
      run("INSERT OR IGNORE INTO risks VALUES(?,?,?,?,?,?,'open',NULL,?,?,?)", e.data.riskId, project, e.data.title, e.data.impact, e.data.likelihood, e.data.mitigation ?? null, e.actor, e.ts, e.ts);
      break;
    case 'risk.updated':
      run('UPDATE risks SET status = ?, note = ?, updatedAt = ? WHERE id = ?', e.data.status, e.data.note ?? null, e.ts, e.data.riskId);
      break;
    case 'lesson.added':
      run('INSERT OR IGNORE INTO lessons VALUES(?,?,?,?,?,?)', e.data.lessonId, project, e.data.text, e.data.scope, e.actor, e.ts);
      break;
    case 'handoff.saved':
      run('INSERT OR IGNORE INTO handoffs VALUES(?,?,?,?,?)', e.id, project, e.data.summary, json(e.data.next), e.ts);
      break;
  }
  if (project) run('UPDATE projects SET updatedAt = ? WHERE id = ?', e.ts, project);
}
