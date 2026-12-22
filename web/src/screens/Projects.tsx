import { Plus, Rocket } from 'lucide-react';
import { useState } from 'react';
import type { ProjectStatus } from '@core/types.ts';
import { useStudio } from '@/data/index.ts';
import { t, useT } from '@/i18n/index.ts';
import { Badge, Button, Dialog, EmptyState, Field, Input, Panel, Textarea } from '@/ui/index.ts';
import { fmtDay } from './fmt.ts';
import { Screen } from './parts.tsx';
import { useUi } from './state.ts';
import { actions, readOnlyHint, run, useCanWrite } from './writes.ts';

const statusView = () => ({ active: [t('Active'), 'success'], paused: [t('Paused'), 'warning'], archived: [t('Archived'), 'neutral'] }) as const;

export function Projects() {
  const t = useT();
  const STATUS = statusView();
  const data = useStudio((s) => s.data);
  const canWrite = useCanWrite();
  const { project: filter, setProject } = useUi();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hint = canWrite ? undefined : readOnlyHint();

  const create = async () => {
    if (!name.trim()) { setError(t('Name is required.')); return; }
    setBusy(true);
    const ok = await run(() => actions.createProject(name.trim(), summary.trim() || undefined), t('Project created.'));
    setBusy(false);
    if (ok) { setCreating(false); setName(''); setSummary(''); }
  };
  const status = (id: string, next: ProjectStatus) => void run(async () => {
    await actions.setProjectStatus(id, next);
    if (next === 'archived' && filter === id) setProject(null);
  });
  const list = data?.projects ?? [];

  return (
    <Screen title={t('Projects')} description={t('Create projects, choose the one the team works on, pause or archive them.')}
      actions={<Button variant="primary" icon={Plus} disabled={!canWrite} title={hint} onClick={() => setCreating(true)}>{t('New project')}</Button>}>
      {list.length === 0 ? <EmptyState icon={Rocket} title={t('No projects yet')} text={t('Start by creating your first project.')} /> : (
        <div className="grid gap-3 lg:grid-cols-2">{list.map((v) => (
          <Panel key={v.id}>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-medium">{v.name}</h2><Badge tone={STATUS[v.status][1]}>{STATUS[v.status][0]}</Badge>{data?.activeProject === v.id && <Badge tone="accent">{t('Team is working on this')}</Badge>}<span className="ml-auto text-xs text-faint">{fmtDay(v.createdAt)}</span></div>
              <p className="text-sm text-muted">{v.summary ?? t('No summary written.')}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!canWrite || data?.activeProject === v.id || v.status !== 'active'} title={hint} onClick={() => void run(() => actions.selectProject(v.id), t('Active project changed.'))}>{t('Select')}</Button>
                {v.status === 'active' && <Button size="sm" variant="ghost" disabled={!canWrite} title={hint} onClick={() => status(v.id, 'paused')}>{t('Pause')}</Button>}
                {v.status !== 'active' && <Button size="sm" variant="ghost" disabled={!canWrite} title={hint} onClick={() => status(v.id, 'active')}>{t('Activate')}</Button>}
                {v.status !== 'archived' && <Button size="sm" variant="ghost" disabled={!canWrite} title={hint} onClick={() => status(v.id, 'archived')}>{t('Archive')}</Button>}
              </div>
            </div>
          </Panel>
        ))}</div>
      )}
      <Dialog open={creating} onClose={() => setCreating(false)} title={t('New project')} footer={<><Button variant="ghost" onClick={() => setCreating(false)}>{t('Cancel')}</Button><Button variant="primary" loading={busy} onClick={create}>{t('Create')}</Button></>}>
        <div className="flex flex-col gap-3">
          <Field label={t('Name')} error={error}><Input data-autofocus maxLength={120} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} /></Field>
          <Field label={t('Summary')}><Textarea maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
        </div>
      </Dialog>
    </Screen>
  );
}
