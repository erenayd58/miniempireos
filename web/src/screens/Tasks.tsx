import { MoveRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { TASK_STATUSES, type Priority, type Task, type TaskStatus } from '@core/types.ts';
import { useT } from '@/i18n/index.ts';
import { organization, useStudio } from '@/data/index.ts';
import { Badge, Button, Dialog, EmptyState, Field, IconButton, Input, Menu, PriorityIcon, Select, Textarea, TaskStatusIcon, taskStatusLabel, priorityLabel } from '@/ui/index.ts';
import { useDeepLink } from './deeplink.ts';
import { MOVABLE } from './fmt.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped, useUi } from './state.ts';
import { actions, readOnlyHint, run, useCanWrite } from './writes.ts';

function Card({ task, canWrite, selected }: { task: Task; canWrite: boolean; selected: boolean }) {
  const t = useT();
  const openTask = useUi((s) => s.openTask);
  const movable = canWrite && MOVABLE.includes(task.status);
  return (
    <li
      draggable={movable}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', task.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={`group relative rounded-md border bg-surface p-3 ${selected ? 'border-accent' : 'border-line'} ${movable ? 'cursor-grab' : ''}`}
    >
      <button type="button" onClick={() => openTask(task.id)} className="flex w-full flex-col gap-2 text-left">
        <span className="line-clamp-3 text-sm font-medium">{task.title}</span>
        <span className="flex items-center gap-2 text-xs text-muted">
          <span className="font-mono">{task.id}</span><PriorityIcon priority={task.priority} />
          {task.revision > 0 && <Badge tone="warning">{t('Rev {n}', { n: task.revision })}</Badge>}
        </span>
        {task.blockedReason && <span className="line-clamp-2 text-xs text-danger">{task.blockedReason}</span>}
      </button>
      {task.assignee && <div className="mt-2 text-xs"><AgentChip id={task.assignee} size={18} /></div>}
      {movable && (
        <Menu
          placement="bottom-end"
          trigger={(p) => <IconButton label={t('Move {id}', { id: task.id })} icon={MoveRight} size="sm" className="absolute right-1.5 top-1.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100" {...p} />}
          items={MOVABLE.filter((s) => s !== task.status).map((s) => ({ label: taskStatusLabel[s], onSelect: () => void run(() => actions.moveTask(task.id, s)) }))}
        />
      )}
    </li>
  );
}

function NewTask({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const project = useUi((s) => s.project);
  const projects = useStudio((s) => s.data?.projects ?? []);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [target, setTarget] = useState(project ?? projects.find((v) => v.status === 'active')?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!title.trim()) { setError(t('Title is required.')); return; }
    setBusy(true);
    const ok = await run(() => actions.createTask({ title: title.trim(), description: description.trim() || undefined, assignee: assignee || undefined, priority, project: target || undefined, status: 'todo' }), t('Task created.'));
    setBusy(false);
    if (ok) { setTitle(''); setDescription(''); onClose(); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={t('New task')} footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={busy} onClick={submit}>{t('Create')}</Button></>}>
      <div className="flex flex-col gap-3">
        <Field label={t('Title')} error={error}><Input data-autofocus value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} /></Field>
        <Field label={t('Description')}><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={t('Assignee')}><Select value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">{t('Leave unassigned')}</option>{organization.agents.filter((a) => a.id !== 'lead').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field label={t('Priority')}><Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{(['low', 'normal', 'high', 'urgent'] as const).map((p) => <option key={p} value={p}>{priorityLabel[p]}</option>)}</Select></Field>
          <Field label={t('Project')}><Select value={target} onChange={(e) => setTarget(e.target.value)}>{projects.filter((v) => v.status !== 'archived').map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
        </div>
      </div>
    </Dialog>
  );
}

export function Tasks() {
  const t = useT();
  const { tasks } = useScoped();
  const canWrite = useCanWrite();
  const panel = useUi((s) => s.panel);
  useDeepLink('task', '/tasks');
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [creating, setCreating] = useState(false);

  const drop = (status: TaskStatus, taskId: string) => {
    setOver(null);
    const task = tasks.find((x) => x.id === taskId);
    if (!task || task.status === status) return;
    if (!MOVABLE.includes(task.status) || !MOVABLE.includes(status)) return;
    void run(() => actions.moveTask(taskId, status));
  };

  return (
    <Screen wide title={t('Task Board')} description={t('You can drag tasks only between Backlog, To do and In progress; the team moves the other stages.')}
      actions={<Button variant="primary" icon={Plus} disabled={!canWrite} title={canWrite ? undefined : readOnlyHint()} onClick={() => setCreating(true)}>{t('New task')}</Button>}>
      {tasks.length === 0 ? <EmptyState title={t('No tasks yet')} text={t('The board fills up when the team opens tasks or you create one.')} /> : (
        <div className="grid min-w-[60rem] grid-cols-6 gap-3">
          {TASK_STATUSES.map((status) => {
            const list = tasks.filter((x) => x.status === status);
            const droppable = MOVABLE.includes(status) && canWrite;
            return (
              <section key={status} aria-label={taskStatusLabel[status]}
                onDragOver={(e) => { if (droppable) { e.preventDefault(); setOver(status); } }}
                onDragLeave={() => setOver((o) => (o === status ? null : o))}
                onDrop={(e) => { e.preventDefault(); drop(status, e.dataTransfer.getData('text/plain')); }}
                className={`flex min-h-48 flex-col gap-2 rounded-lg border p-2 ${over === status ? 'border-accent bg-accent/5' : 'border-line bg-bg'}`}>
                <h2 className="flex items-center gap-2 px-1 text-sm font-medium text-muted"><TaskStatusIcon status={status} />{taskStatusLabel[status]}<span className="ml-auto text-xs text-faint">{list.length}</span></h2>
                <ul className="flex flex-col gap-2">{list.map((x) => <Card key={x.id} task={x} canWrite={canWrite} selected={panel?.kind === 'task' && panel.id === x.id} />)}</ul>
              </section>
            );
          })}
        </div>
      )}
      <NewTask open={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}
