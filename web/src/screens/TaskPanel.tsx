import type { StudioEvent } from '@core/types.ts';
import { t, useT } from '@/i18n/index.ts';
import { useNow, useStudio } from '@/data/index.ts';
import { Badge, Drawer, PriorityIcon, RelativeTime, Section, Skeleton, TaskStatusIcon, priorityLabel, taskStatusLabel } from '@/ui/index.ts';
import { Markdown } from '@/ui/index.ts';
import { fmtFull } from './fmt.ts';
import { AgentChip } from './parts.tsx';
import { useHistory } from './load.ts';
import { useUi } from './state.ts';

const eventLabel = (): Partial<Record<StudioEvent['type'], string>> => ({
  'task.created': t('Created'), 'task.assigned': t('Assigned'), 'task.status': t('Status changed'), 'task.submitted': t('Submitted'), 'task.reviewed': t('Reviewed'), 'task.comment': t('Comment'),
});

export function TaskPanel({ id }: { id: string }) {
  const t = useT();
  const LABEL = eventLabel();
  const close = useUi((s) => s.closePanel);
  const openTask = useUi((s) => s.openTask);
  const task = useStudio((s) => s.data?.tasks.find((x) => x.id === id));
  const all = useStudio((s) => s.data?.tasks);
  const now = useNow(5000);
  const { value, failed } = useHistory({ task: id, types: ['task.created', 'task.assigned', 'task.status', 'task.submitted', 'task.reviewed', 'task.comment'] });
  const events = value ?? (failed ? [] : null);
  if (!task) return <Drawer title={t('Task not found')} onClose={close}><p className="p-4 text-sm text-muted">{t('This task is not in the selected project or record.')}</p></Drawer>;
  const deps = task.deps.map((d) => all?.find((x) => x.id === d)).filter((x) => x !== undefined);
  return (
    <Drawer title={task.title} subtitle={task.id} leading={<TaskStatusIcon status={task.status} size={20} />} onClose={close}>
      <div className="flex flex-col gap-5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{taskStatusLabel[task.status]}</Badge>
          <Badge icon={undefined}><PriorityIcon priority={task.priority} />{priorityLabel[task.priority]}</Badge>
          {task.revision > 0 && <Badge tone="warning">{t('Revision {n}', { n: task.revision })}</Badge>}
        </div>
        {task.blockedReason && <p className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{t('Blocked: {reason}', { reason: task.blockedReason })}</p>}
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted">{t('Assignee')}</dt><dd>{task.assignee ? <AgentChip id={task.assignee} /> : t('Unassigned')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Reviewer')}</dt><dd>{task.reviewer ? <AgentChip id={task.reviewer} /> : '—'}</dd></div>
          <div><dt className="text-xs text-muted">{t('Created by')}</dt><dd>{task.createdBy === 'owner' ? t('You') : <AgentChip id={task.createdBy} />}</dd></div>
          <div><dt className="text-xs text-muted">{t('Created')}</dt><dd>{fmtFull(task.createdAt)}</dd></div>
        </dl>
        {task.description && <Section title={t('Description')}><Markdown text={task.description} /></Section>}
        {task.acceptance && <Section title={t('Acceptance criteria')}><Markdown text={task.acceptance} /></Section>}
        {deps.length > 0 && <Section title={t('Dependencies')}><ul className="flex flex-col gap-1">{deps.map((d) => <li key={d.id}><button type="button" onClick={() => openTask(d.id)} className="flex items-center gap-2 text-sm hover:text-accent-text"><TaskStatusIcon status={d.status} />{d.title}</button></li>)}</ul></Section>}
        {task.submission && <Section title={t('Submission summary')}><Markdown text={task.submission} />{task.files.length > 0 && <ul className="mt-2 font-mono text-xs text-muted">{task.files.map((f) => <li key={f} className="truncate">{f}</li>)}</ul>}</Section>}
        <Section title={t('History')}>
          {!events ? <Skeleton lines={3} /> : events.length === 0 ? <p className="text-sm text-muted">{t('No events recorded.')}</p> : (
            <ol className="flex flex-col gap-2 text-sm">{events.slice().reverse().map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 border-l-2 border-line pl-3">
                <span className="flex items-center gap-2"><span className="font-medium">{LABEL[e.type] ?? e.type}</span><RelativeTime ts={e.ts} now={now} className="text-xs text-faint" /></span>
                <span className="text-muted">{describe(e)}</span>
              </li>))}</ol>
          )}
        </Section>
      </div>
    </Drawer>
  );
}

function describe(e: StudioEvent): string {
  switch (e.type) {
    case 'task.status': return `${taskStatusLabel[e.data.from]} → ${taskStatusLabel[e.data.to]}${e.data.note ? `: ${e.data.note}` : ''}`;
    case 'task.reviewed': return `${e.data.verdict === 'approve' ? t('Approved') : t('Revisions requested')}: ${e.data.note}`;
    case 'task.submitted': return e.data.summary;
    case 'task.comment': return e.data.text;
    case 'task.assigned': return t('Assigned to: {name}', { name: e.data.assignee });
    case 'task.created': return e.data.title;
    default: return '';
  }
}
