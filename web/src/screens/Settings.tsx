import { useState } from 'react';
import { LOCALES, t, useLocale, useT, type Locale } from '@/i18n/index.ts';
import { CommunicationPanel } from './editors/CommunicationPanel.tsx';
import { DepartmentsPanel, OrganizationPanel, WorkflowPanel } from './editors/OrganizationPanels.tsx';
import type { AgentConfig, Limits } from '@core/api.ts';
import { registerKey, useOwnerKey } from '@/data/approval.ts';
import { useStudio } from '@/data/index.ts';
import { useTheme } from '@/shell/useTheme.ts';
import { Badge, Button, Field, Input, Panel, Select, Switch } from '@/ui/index.ts';
import { AgentChip, Screen } from './parts.tsx';
import { actions, readOnlyHint, run, useCanWrite } from './writes.ts';

const MODELS = ['inherit', 'opus', 'sonnet', 'haiku'];
const efforts = () => [['low', t('Low')], ['medium', t('Medium')], ['high', t('High')]] as const;
const limitFields = (): { key: keyof Limits; label: string; hint?: string }[] => [
  { key: 'maxConcurrentAgents', label: t('Max concurrent agents') },
  { key: 'maxRevisions', label: t('Max revision rounds') },
  { key: 'maxMeetingMessages', label: t('Max messages per person in a meeting') },
  { key: 'dailyTokenBudget', label: t('Daily token budget'), hint: t('Leave empty for no limit.') },
];
const integrations = () => [['hooks', t('Project hooks')], ['transcripts', t('Session transcripts')], ['wake', t('Lead wake-up')]] as const;

export function Settings() {
  const data = useStudio((s) => s.data);
  const canWrite = useCanWrite();
  const [theme, toggleTheme] = useTheme();
  useT();
  const [locale, setLocale] = useLocale();
  return (
    <Screen title={t('Settings')} description={t('Agent models, communication, working limits, integration status and appearance.')}>
      {data && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div className="flex flex-col gap-4">
            <OrganizationPanel organization={data.organization} canWrite={canWrite} />
            <DepartmentsPanel organization={data.organization} canWrite={canWrite} />
            <WorkflowPanel key={JSON.stringify(data.workflow)} workflow={data.workflow} agents={data.organization.agents} canWrite={canWrite} />
            <CommunicationPanel key={JSON.stringify(data.communication)} communication={data.communication} canWrite={canWrite} />
            <LimitForm key={JSON.stringify(data.limits)} limits={data.limits} canWrite={canWrite} />
            <OwnerKeyPanel canWrite={canWrite} />
            <Panel title={t('Integration')}>
              <ul className="flex flex-col gap-2 text-sm">{integrations().map(([key, label]) => <li key={key} className="flex items-center justify-between gap-2">{label}<Badge dot tone={data.integration[key] ? 'success' : 'warning'}>{data.integration[key] ? t('Enabled') : t('Disabled')}</Badge></li>)}</ul>
            </Panel>
            <Panel title={t('Appearance')}><div className="flex flex-col gap-3"><Switch label={t('Light theme')} checked={theme === 'light'} onChange={toggleTheme} /><Field label={t('Language')}><Select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>{LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field></div></Panel>
          </div>
          <Panel title={t('Model and effort level')} padded={false}>
            {!canWrite && <p className="border-b border-line px-4 py-2 text-xs text-muted">{readOnlyHint()}</p>}
            <ul className="divide-y divide-line">{data.organization.agents.map((a) => {
              const config = data.agentConfigs[a.id];
              return <AgentRow key={`${a.id}:${config?.model}:${config?.effort}`} id={a.id} name={a.name} config={config} canWrite={canWrite} />;
            })}</ul>
          </Panel>
        </div>
      )}
    </Screen>
  );
}

function OwnerKeyPanel({ canWrite }: { canWrite: boolean }) {
  const t = useT();
  const key = useOwnerKey();
  const [busy, setBusy] = useState(false);
  const register = async () => {
    setBusy(true);
    await run(registerKey, t('Owner key saved.'));
    setBusy(false);
  };
  return (
    <Panel title={t('Owner approval key')}>
      {key?.registered ? (
        <div className="flex flex-col gap-2 text-sm">
          <p>{t('Fingerprint:')} <code className="font-mono">{key.fingerprint}</code></p>
          <p className="text-muted">{t('Compare this value with the lead once in the terminal. To renew it, remove company/owner-key.json by hand.')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted">{t('Register a Windows Hello key so approvals you give in the UI can be verified.')}</p>
          <Button variant="primary" loading={busy} disabled={!canWrite || !key} title={canWrite ? undefined : readOnlyHint()} className="self-start" onClick={() => void register()}>{t('Register owner key')}</Button>
        </div>
      )}
    </Panel>
  );
}

function AgentRow({ id, name, config, canWrite }: { id: string; name: string; config: AgentConfig | undefined; canWrite: boolean }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const save = async (model: string, effort: string) => {
    setBusy(true);
    await run(() => actions.updateAgentConfig(id, { model, effort }), t('{name} updated. Applies to new agent sessions.', { name }));
    setBusy(false);
  };
  const model = config?.model ?? '';
  const effort = config?.effort ?? '';
  const off = !canWrite || busy || !config;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_8rem_8rem] items-center gap-2 px-4 py-1.5 text-sm">
      <AgentChip id={id} size={22} />
      <Select aria-label={t('{name} model', { name })} disabled={off} value={model} onChange={(e) => void save(e.target.value, effort)}>
        {!MODELS.includes(model) && <option value={model}>{model || '—'}</option>}
        {MODELS.map((m) => <option key={m} value={m}>{m === 'inherit' ? t('same as session') : m}</option>)}
      </Select>
      <Select aria-label={t('{name} effort level', { name })} disabled={off} value={effort} onChange={(e) => void save(model, e.target.value)}>
        {!effort && <option value="">—</option>}
        {efforts().map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </li>
  );
}

function LimitForm({ limits, canWrite }: { limits: Limits; canWrite: boolean }) {
  const t = useT();
  const LIMITS = limitFields();
  const [draft, setDraft] = useState(() => Object.fromEntries(LIMITS.map((l) => [l.key, limits[l.key]?.toString() ?? ''])) as Record<keyof Limits, string>);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const patch = Object.fromEntries(LIMITS.filter((l) => draft[l.key] !== (limits[l.key]?.toString() ?? '')).map((l) => [l.key, draft[l.key] === '' ? null : Number(draft[l.key])]));
    if (!Object.keys(patch).length) return;
    setBusy(true);
    await run(() => actions.updateLimits(patch as Partial<Limits>), t('Limits saved.'));
    setBusy(false);
  };
  return (
    <Panel title={t('Working limits')}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid grid-cols-2 gap-3">{LIMITS.map((l) => <Field key={l.key} label={l.label} hint={l.hint}><Input type="number" min={0} disabled={!canWrite} value={draft[l.key]} onChange={(e) => setDraft({ ...draft, [l.key]: e.target.value })} /></Field>)}</div>
        <Button type="submit" variant="primary" loading={busy} disabled={!canWrite} title={canWrite ? undefined : readOnlyHint()} className="self-start">{t('Save')}</Button>
      </form>
    </Panel>
  );
}
