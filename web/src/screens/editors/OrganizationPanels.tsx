import { Download, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { slugId } from '@core/org.ts';
import type { Department, Organization } from '@core/types.ts';
import type { Workflow } from '@core/workflow.ts';
import { studio } from '@/data/index.ts';
import { t, useT } from '@/i18n/index.ts';
import { Button, Field, IconButton, Input, Panel, Select, Switch } from '@/ui/index.ts';
import { actions, readOnlyHint, run } from '../writes.ts';
import { downloadText } from './download.ts';

/** Organization name, owner and departments. */
export function OrganizationPanel({ organization, canWrite }: { organization: Organization; canWrite: boolean }) {
  useT();
  const [company, setCompany] = useState(organization.company);
  const [ownerName, setOwnerName] = useState(organization.owner.name);
  const [ownerTitle, setOwnerTitle] = useState(organization.owner.title);
  const [busy, setBusy] = useState(false);
  const dirty = company !== organization.company || ownerName !== organization.owner.name || ownerTitle !== organization.owner.title;
  const save = async () => {
    setBusy(true);
    await run(() => actions.updateOrganization({ company, owner: { name: ownerName, title: ownerTitle } }), t('Organization saved.'));
    setBusy(false);
  };
  const exportTeam = async () => {
    const { bundle, redacted } = await studio.exportBundle({ kind: 'team', meta: { name: organization.company } });
    downloadText(`${slugId(organization.company) || 'team'}.team.json`, JSON.stringify(bundle, null, 2));
    if (redacted.length) window.alert(t('Some prompts contained something that looked like a secret. It was masked in the export.'));
  };
  return (
    <Panel title={t('Organization')}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={t('Organization name')}><Input disabled={!canWrite} value={company} maxLength={80} onChange={(e) => setCompany(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Your name')}><Input disabled={!canWrite} value={ownerName} maxLength={60} onChange={(e) => setOwnerName(e.target.value)} /></Field>
          <Field label={t('Your title')}><Input disabled={!canWrite} value={ownerTitle} maxLength={60} onChange={(e) => setOwnerTitle(e.target.value)} /></Field>
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" loading={busy} disabled={!canWrite || !dirty} title={canWrite ? undefined : readOnlyHint()}>{t('Save')}</Button>
          <Button icon={Download} onClick={() => void exportTeam().catch((e: Error) => run(() => Promise.reject(e)))}>{t('Export team')}</Button>
        </div>
      </form>
    </Panel>
  );
}

export function DepartmentsPanel({ organization, canWrite }: { organization: Organization; canWrite: boolean }) {
  useT();
  const [name, setName] = useState('');
  const add = async () => {
    const id = slugId(name);
    if (!id) return;
    if (await run(() => actions.createDepartment({ id, name: name.trim(), color: '#8a91a0', description: '' }), t('Department added.'))) setName('');
  };
  return (
    <Panel title={t('Departments')} padded={false}>
      <ul className="divide-y divide-line">
        {organization.departments.map((d) => <DepartmentRow key={`${d.id}:${d.name}:${d.color}`} department={d} members={organization.agents.filter((a) => a.department === d.id).length} canWrite={canWrite} />)}
      </ul>
      <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Input aria-label={t('New department')} placeholder={t('New department')} disabled={!canWrite} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" icon={Plus} disabled={!canWrite || !slugId(name)} title={canWrite ? undefined : readOnlyHint()}>{t('Add')}</Button>
      </form>
    </Panel>
  );
}

function DepartmentRow({ department, members, canWrite }: { department: Department; members: number; canWrite: boolean }) {
  const [name, setName] = useState(department.name);
  const [color, setColor] = useState(department.color);
  const dirty = name.trim() !== department.name || color !== department.color;
  const save = () => run(() => actions.updateDepartment({ ...department, name: name.trim(), color }), t('Department saved.'));
  const remove = () => run(() => actions.deleteDepartment(department.id), t('Department removed.'));
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)_auto_auto] items-center gap-2 px-4 py-1.5 text-sm">
      <input type="color" aria-label={t('Department color')} disabled={!canWrite} value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-8 cursor-pointer rounded border border-line bg-raised" />
      <Input aria-label={t('Department name')} disabled={!canWrite} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      {dirty ? <Button size="sm" variant="primary" disabled={!canWrite || !name.trim()} onClick={() => void save()}>{t('Save')}</Button> : <span className="text-xs text-faint">{members === 1 ? t('1 agent') : t('{n} agents', { n: members })}</span>}
      <IconButton label={members ? t('Move or delete its agents first') : t('Delete department')} icon={Trash2} disabled={!canWrite || members > 0} onClick={() => void remove()} />
    </li>
  );
}

/** Rules that shape how the team works. */
export function WorkflowPanel({ workflow, agents, canWrite }: { workflow: Workflow; agents: { id: string; name: string }[]; canWrite: boolean }) {
  useT();
  const [draft, setDraft] = useState(workflow);
  const [folders, setFolders] = useState(workflow.projectFolders.join(', '));
  const [busy, setBusy] = useState(false);
  const next = { ...draft, projectFolders: folders.split(',').map((f) => f.trim()).filter(Boolean) };
  const dirty = JSON.stringify(next) !== JSON.stringify(workflow);
  const save = async () => { setBusy(true); await run(() => actions.updateWorkflow(next), t('Workflow saved.')); setBusy(false); };
  return (
    <Panel title={t('Workflow')}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Switch disabled={!canWrite} label={t('A task’s reviewer must differ from its assignee')} checked={draft.requireDistinctReviewer} onChange={(v) => setDraft({ ...draft, requireDistinctReviewer: v })} />
        <Switch disabled={!canWrite} label={t('Send tasks that wait for the owner’s approval to the decision inbox')} checked={draft.ownerGate} onChange={(v) => setDraft({ ...draft, ownerGate: v })} />
        <Field label={t('Default reviewer')}><Select disabled={!canWrite} value={draft.defaultReviewer} onChange={(e) => setDraft({ ...draft, defaultReviewer: e.target.value })}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label={t('Folders created in every new project')} hint={t('Comma separated folder names.')}><Input disabled={!canWrite} value={folders} onChange={(e) => setFolders(e.target.value)} /></Field>
        <Button type="submit" variant="primary" className="self-start" loading={busy} disabled={!canWrite || !dirty} title={canWrite ? undefined : readOnlyHint()}>{t('Save')}</Button>
      </form>
    </Panel>
  );
}
