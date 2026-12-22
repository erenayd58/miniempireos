import type { StudioEvent } from '@core/types.ts';
import { nameOf } from '@/data/index.ts';
import { t } from '@/i18n/index.ts';
import { taskStatusLabel } from '@/ui/index.ts';

/** One-line description of an event for the activity feed; event types that do not belong in the feed return `null`. */
export function describeEvent(e: StudioEvent): string | null {
  const who = nameOf(e.actor);
  switch (e.type) {
    case 'task.created': return t('{who} created a task: {title}', { who, title: e.data.title });
    case 'task.status': return `${e.task}: ${taskStatusLabel[e.data.from]} → ${taskStatusLabel[e.data.to]}`;
    case 'task.submitted': return t('{who} submitted {task}', { who, task: e.task ?? '' });
    case 'task.reviewed': return e.data.verdict === 'approve' ? t('{who} approved {task}', { who, task: e.task ?? '' }) : t('{who} requested revisions on {task}', { who, task: e.task ?? '' });
    case 'meeting.started': return t('Meeting started: {title}', { title: e.data.title });
    case 'meeting.ended': return t('Meeting ended: {outcome}', { outcome: e.data.outcome });
    case 'meeting.statement': return null;
    case 'decision.recorded': return t('Decision: {choice}', { choice: e.data.choice });
    case 'inbox.asked': return t('{who} is waiting for your answer: {title}', { who, title: e.data.title });
    case 'inbox.answered': return t('Answered: {answer}', { answer: e.data.answer });
    case 'inbox.closed': return t('{id} closed without an answer: {reason}', { id: e.data.inboxId, reason: e.data.reason });
    case 'research.added': return t('{who} added research: {title}', { who, title: e.data.title });
    case 'deliverable.added': return t('{who} added a deliverable: {title}', { who, title: e.data.title });
    case 'experiment.added': return t('{who} defined an experiment', { who });
    case 'experiment.updated': return t('Experiment concluded: {status}', { status: e.data.status });
    case 'risk.added': return t('{who} added a risk: {title}', { who, title: e.data.title });
    case 'lesson.added': return t('Lesson: {text}', { text: e.data.text });
    case 'owner.prompt': return `${who}: ${e.data.text}`;
    case 'message.sent': return `${who} → ${e.target ? nameOf(e.target) : t('everyone')}: ${e.data.summary ?? e.data.text}`;
    case 'agent.spawned': return t('{who} brought in {agent}', { who, agent: nameOf(e.data.agent) });
    case 'project.created': return t('Project created: {name}', { name: e.data.name });
    case 'handoff.saved': return t('Handoff note written');
    default: return null;
  }
}
