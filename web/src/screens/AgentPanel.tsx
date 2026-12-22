import { Pencil } from 'lucide-react';
import { useMemo } from 'react';
import { t, useT } from '@/i18n/index.ts';
import { readOnlyHint, useCanWrite } from './writes.ts';
import type { Task } from '@core/types.ts';
import { agentLive } from '@core/live.ts';
import { agentById, colorOf, departmentById, useNow, useStudio } from '@/data/index.ts';
import { AgentAvatar, Badge, Button, Drawer, RelativeTime, Section, Skeleton, StatusDot, TaskStatusIcon, presenceText, taskStatusLabel } from '@/ui/index.ts';
import { fmtDuration } from './fmt.ts';
import { AgentChip, usePresence } from './parts.tsx';
import { useHistory } from './load.ts';
import { useUi } from './state.ts';

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);

export function AgentPanel({ id }: { id: string }) {
  useT();
  const close = useUi((s) => s.closePanel);
  const openEditor = useUi((s) => s.openEditor);
  const canWrite = useCanWrite();
  const openTask = useUi((s) => s.openTask);
  const agent = agentById(id);
  const data = useStudio((s) => s.data);
  // Not called inside the selector: for an agent with no record it returns a new object each time and causes an endless render loop.
  const live = agentLive(useStudio((s) => s.live), id);
  const config = data?.agentConfigs[id];
  const presence = usePresence(id);
  const now = useNow(5000);
  const { value: events, failed } = useHistory({ agent: id, last: 120 });
  const tasks = useMemo(() => (data?.tasks ?? []).filter((t) => t.assignee === id), [data, id]);
  if (!agent) return <Drawer title={t('Unknown agent')} onClose={close}><p className="p-4 text-sm text-muted">{t('This id is not on the roster.')}</p></Drawer>;

  const current = live.taskId ? data?.tasks.find((t) => t.id === live.taskId) : undefined;
  const done = tasks.filter((t) => t.status === 'done');
  const firstPass = done.length ? Math.round((done.filter((t) => t.revision === 0).length / done.length) * 100) : null;
  const durations = done.filter((t) => t.completedAt).map((t) => (t.completedAt as number) - t.createdAt);
  const ops = (events ?? []).filter((e) => e.type === 'tool.end' || e.type === 'tool.fail').slice(-8).reverse();
  const msgs = (events ?? []).filter((e) => e.type === 'message.sent' && (e.actor === id || e.target === id)).slice(-6).reverse();
  const files = [...new Set(tasks.flatMap((t) => t.files))];
  const failures = (events ?? []).filter((e) => e.type === 'tool.fail').length;

  return (
    <Drawer
      title={agent.name}
      subtitle={`${agent.title} · ${departmentById(agent.department).name}`}
      leading={<AgentAvatar agent={agent} color={colorOf(id)} presence={presence} size={44} decorative />}
      actions={<Button size="sm" icon={Pencil} disabled={!canWrite} title={canWrite ? undefined : readOnlyHint()} onClick={() => openEditor({ kind: 'agent', id })}>{t('Edit')}</Button>}
      onClose={close}
    >
      <div className="flex flex-col gap-5 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusDot presence={presence} /> <span>{presenceText(presence)}</span>
          {live.activity && presence !== 'offline' && <span className="min-w-0 truncate text-muted">· {live.activity.summary}</span>}
          {config && <Badge>{config.model}{config.effort ? ` · ${config.effort}` : ''}</Badge>}
        </div>
        <p className="text-sm text-muted">{agent.tagline}</p>
        <Section title={t('Authority')}><p className="text-sm">{agent.authority}</p></Section>
        <Section title={t('Current task')}>
          {current ? <TaskLine task={current} onOpen={() => openTask(current.id)} /> : <p className="text-sm text-muted">{t('No task at the moment.')}</p>}
        </Section>
        <Section title={t('Metrics')} actions={<span className="text-xs text-faint">{t('from the record only')}</span>}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Metric label={t('Completed tasks')} value={String(done.length)} />
            <Metric label={t('First-pass approval')} value={firstPass === null ? '—' : t('{n}%', { n: firstPass })} />
            <Metric label={t('Total revisions')} value={String(tasks.reduce((n, t) => n + t.revision, 0))} />
            <Metric label={t('Median task time')} value={median(durations) === null ? '—' : fmtDuration(median(durations) as number)} />
            <Metric label={t('Failed tool calls')} value={events ? String(failures) : '—'} hint={events ? t('in the last {n} events', { n: events.length }) : undefined} />
          </dl>
        </Section>
        <Section title={t('Recent operations')} count={ops.length}>
          {failed ? <p className="text-sm text-danger">{t('Could not load operations.')}</p> : !events ? <Skeleton lines={3} /> : ops.length === 0 ? <p className="text-sm text-muted">{t('No operations recorded.')}</p> : (
            <ul className="flex flex-col gap-1.5 text-sm">{ops.map((e) => <li key={e.id} className="flex gap-2"><span className="min-w-0 flex-1 truncate">{'summary' in e.data ? e.data.summary : e.type}</span><RelativeTime ts={e.ts} now={now} className="shrink-0 text-xs text-faint" /></li>)}</ul>
          )}
        </Section>
        <Section title={t('Messages')} count={msgs.length}>
          {!events ? <Skeleton lines={2} /> : msgs.length === 0 ? <p className="text-sm text-muted">{t('No messages.')}</p> : (
            <ul className="flex flex-col gap-2 text-sm">{msgs.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1 text-xs text-muted"><AgentChip id={e.actor} size={16} /> → {e.target ? <AgentChip id={e.target} size={16} /> : t('everyone')}</span>
                <span className="line-clamp-3">{'text' in e.data ? e.data.text : ''}</span>
              </li>))}</ul>
          )}
        </Section>
        <Section title={t('Task history')} count={tasks.length}>
          {tasks.length === 0 ? <p className="text-sm text-muted">{t('No assigned tasks.')}</p> : <ul className="flex flex-col gap-1.5">{tasks.slice().reverse().slice(0, 10).map((t) => <li key={t.id}><TaskLine task={t} onOpen={() => openTask(t.id)} /></li>)}</ul>}
        </Section>
        <Section title={t('Files')} count={files.length}>
          {files.length === 0 ? <p className="text-sm text-muted">{t('No delivered files.')}</p> : <ul className="flex flex-col gap-1 text-sm">{files.slice(0, 10).map((f) => <li key={f} className="truncate font-mono text-xs text-muted">{f}</li>)}</ul>}
        </Section>
      </div>
    </Drawer>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="text-base font-medium">{value}</dd>{hint && <dd className="text-xs text-faint">{hint}</dd>}</div>;
}

export function TaskLine({ task, onOpen }: { task: Task; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-raised">
      <TaskStatusIcon status={task.status} /><span className="min-w-0 flex-1 truncate">{task.title}</span><span className="shrink-0 text-xs text-faint">{taskStatusLabel[task.status]}</span>
    </button>
  );
}
