import type { Snapshot } from '@core/api.ts';
import type { StudioEvent } from '@core/types.ts';
import { CLOSED_ANSWER } from '@core/types.ts';

/** Record lists the screens read; from the server when live, derived from events in playback. */
export type StudioData = Omit<Snapshot, 'live' | 'lastEventId'>;

/** Roster and settings are kept; all event-derived lists are emptied. */
export const emptyData = (base: Pick<StudioData, 'organization' | 'agentConfigs' | 'limits' | 'communication' | 'workflow' | 'integration'>): StudioData => ({
  organization: base.organization, agentConfigs: base.agentConfigs, limits: base.limits, communication: base.communication, workflow: base.workflow, integration: base.integration,
  projects: [], activeProject: null, tasks: [], meetings: [], decisions: [], inbox: [], commands: [],
  research: [], deliverables: [], experiments: [], risks: [], lessons: [], handoffs: [],
});

const edit = <T extends { id: string }>(list: T[], id: string | undefined, change: (item: T) => Partial<T>): T[] =>
  list.map((item) => (item.id === id ? { ...item, ...change(item) } : item));

/** Pure equivalent of the SQL views in `core/projections.ts`. Ordering matches `core/queries.ts`. */
export function project(s: StudioData, e: StudioEvent): StudioData {
  const project = e.project ?? null;
  const common = { project, by: e.actor };
  switch (e.type) {
    case 'project.created':
      return { ...s, projects: [{ id: e.data.slug, name: e.data.name, summary: e.data.summary ?? null, kind: e.data.kind, status: 'active', createdAt: e.ts, updatedAt: e.ts }, ...s.projects] };
    case 'project.status':
      return {
        ...s, projects: edit(s.projects, e.project, () => ({ status: e.data.status, updatedAt: e.ts })),
        activeProject: e.data.status === 'archived' && s.activeProject === e.project ? null : s.activeProject,
      };
    case 'project.selected':
      return { ...s, activeProject: project };

    case 'task.created': {
      const d = e.data;
      return {
        ...s, tasks: [...s.tasks, {
          id: e.task ?? '', project, title: d.title, description: d.description ?? null, acceptance: d.acceptance ?? null, status: d.status, priority: d.priority,
          assignee: d.assignee ?? null, reviewer: d.reviewer ?? null, createdBy: e.actor, deps: d.deps, revision: 0, blockedReason: null, submission: null, files: [],
          createdAt: e.ts, updatedAt: e.ts, completedAt: null,
        }],
      };
    }
    case 'task.assigned':
      return { ...s, tasks: edit(s.tasks, e.task, () => ({ assignee: e.data.assignee, updatedAt: e.ts })) };
    case 'task.status': {
      const { to, note } = e.data;
      return { ...s, tasks: edit(s.tasks, e.task, () => ({ status: to, blockedReason: to === 'blocked' ? (note ?? null) : null, completedAt: to === 'done' ? e.ts : null, updatedAt: e.ts })) };
    }
    case 'task.submitted':
      return { ...s, tasks: edit(s.tasks, e.task, () => ({ submission: e.data.summary, files: e.data.files, updatedAt: e.ts })) };
    case 'task.reviewed':
      return { ...s, tasks: edit(s.tasks, e.task, () => ({ revision: e.data.revision, updatedAt: e.ts })) };

    case 'meeting.started': {
      const d = e.data;
      return { ...s, meetings: [{ id: d.meetingId, project, title: d.title, agenda: d.agenda ?? null, room: d.room, participants: d.participants, startedAt: e.ts, endedAt: null, outcome: null, rationale: null, statements: [] }, ...s.meetings] };
    }
    case 'meeting.statement':
      return { ...s, meetings: edit(s.meetings, e.data.meetingId, (m) => ({ statements: [...m.statements, { id: e.id, actor: e.actor, stance: e.data.stance, text: e.data.text, details: e.data.details ?? null, replyTo: e.data.replyTo ?? null, ts: e.ts }] })) };
    case 'meeting.ended':
      return { ...s, meetings: edit(s.meetings, e.data.meetingId, () => ({ endedAt: e.ts, outcome: e.data.outcome, rationale: e.data.rationale ?? null })) };

    case 'decision.recorded': {
      const { decisionId, meetingId, ...d } = e.data;
      return { ...s, decisions: [{ id: decisionId, ...common, ...d, meeting: meetingId ?? null, ts: e.ts }, ...s.decisions] };
    }
    case 'inbox.asked': {
      const { inboxId, recommendation, ...d } = e.data;
      return { ...s, inbox: [{ id: inboxId, project, ...d, recommendation: recommendation ?? null, from: e.actor, createdAt: e.ts, answer: null, answerNote: null, answeredAt: null }, ...s.inbox] };
    }
    case 'inbox.answered':
      return { ...s, inbox: edit(s.inbox, e.data.inboxId, () => ({ answer: e.data.answer, answerNote: e.data.note ?? null, answeredAt: e.ts })) };
    case 'inbox.closed':
      return { ...s, inbox: edit(s.inbox, e.data.inboxId, () => ({ answer: CLOSED_ANSWER, answerNote: e.data.reason, answeredAt: e.ts })) };
    case 'command.queued':
      return { ...s, commands: [{ id: e.data.commandId, project, text: e.data.text, createdAt: e.ts, deliveredAt: null, via: null }, ...s.commands] };
    case 'command.delivered':
      return { ...s, commands: edit(s.commands, e.data.commandId, () => ({ deliveredAt: e.ts, via: e.data.via })) };

    case 'research.added': {
      const { researchId, ...d } = e.data;
      return { ...s, research: [{ id: researchId, ...common, ...d, ts: e.ts }, ...s.research] };
    }
    case 'deliverable.added': {
      const { deliverableId, ...d } = e.data;
      return { ...s, deliverables: [{ id: deliverableId, ...common, ...d, task: e.task ?? null, ts: e.ts }, ...s.deliverables] };
    }
    case 'experiment.added': {
      const { experimentId, ...d } = e.data;
      return { ...s, experiments: [{ id: experimentId, ...common, ...d, status: 'running', result: null, learning: null, createdAt: e.ts, updatedAt: e.ts }, ...s.experiments] };
    }
    case 'experiment.updated':
      return { ...s, experiments: edit(s.experiments, e.data.experimentId, (x) => ({ status: e.data.status, result: e.data.result ?? x.result, learning: e.data.learning ?? x.learning, updatedAt: e.ts })) };
    case 'risk.added': {
      const { riskId, ...d } = e.data;
      return { ...s, risks: [{ id: riskId, ...common, ...d, status: 'open', note: null, createdAt: e.ts, updatedAt: e.ts }, ...s.risks] };
    }
    case 'risk.updated':
      return { ...s, risks: edit(s.risks, e.data.riskId, () => ({ status: e.data.status, note: e.data.note ?? null, updatedAt: e.ts })) };
    case 'lesson.added': {
      const { lessonId, ...d } = e.data;
      return { ...s, lessons: [{ id: lessonId, ...common, ...d, ts: e.ts }, ...s.lessons] };
    }
    case 'handoff.saved':
      return { ...s, handoffs: [{ eventId: e.id, project, summary: e.data.summary, next: e.data.next, ts: e.ts }, ...s.handoffs] };
    default:
      return s;
  }
}
