import { Download, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ACCESSORIES, DESK_PROPS, EFFORTS, ELEVATED_TOOLS, HAIR_STYLES, LEAD_ID, MODELS, TOOLS, TOP_STYLES, isElevated, slugId,
  type AgentDefinition, type AgentRecord,
} from '@core/org.ts';
import type { AgentProfile } from '@core/types.ts';
import { organization, studio, useStudio } from '@/data/index.ts';
import { t, useT } from '@/i18n/index.ts';
import { AgentAvatar, Button, Dialog, Field, Input, Select, Skeleton, Switch, Textarea, toast } from '@/ui/index.ts';
import { actions, run } from '../writes.ts';
import { downloadText } from './download.ts';

type Look = AgentProfile['look'];
const BLANK_LOOK: Look = { skin: '#e2b08c', hair: '#2e2622', hairStyle: 'short', top: '#3f5a7a', topStyle: 'tshirt', bottom: '#2b2f3a', shoes: '#3a2a20', accent: '#e8a33d', accessories: [], deskProp: 'none' };
const colorFields = (): [keyof Look, string][] => [['skin', t('Skin')], ['hair', t('Hair')], ['top', t('Top')], ['bottom', t('Trousers')], ['shoes', t('Shoes')], ['accent', t('Accent')]];
const TOKENS_PER_CHAR = 0.25; // rough estimate for English text

const blank = (department: string): AgentRecord => ({
  profile: { id: '', name: '', title: '', department, tagline: '', expertise: [], authority: '', look: BLANK_LOOK },
  definition: { model: 'inherit', effort: null, tools: ['Read', 'Grep', 'Glob', 'Edit', 'Write'], prompt: '' },
});

/** Create (agentId null) or edit one agent: profile, prompt, model, tools and appearance. */
export function AgentEditor({ agentId, onClose }: { agentId: string | null; onClose(): void }) {
  useT();
  const departments = useStudio((s) => s.data?.organization.departments) ?? organization.departments;
  const [record, setRecord] = useState<AgentRecord | null>(agentId ? null : blank(departments[0]?.id ?? ''));
  const [loaded, setLoaded] = useState<AgentDefinition | null>(null);
  const [idTouched, setIdTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!agentId) return;
    let alive = true;
    studio.agent(agentId).then((r) => { if (alive) { setRecord(r); setLoaded(r.definition); } }, (e: Error) => { if (alive) setFailed(e.message); });
    return () => { alive = false; };
  }, [agentId]);

  const elevated = record ? isElevated(record.definition) : false;
  const needsConfirm = elevated && !(loaded && isElevated(loaded));
  const tokens = useMemo(() => Math.ceil((record?.definition.prompt.length ?? 0) * TOKENS_PER_CHAR), [record?.definition.prompt]);

  if (failed) return <Dialog open onClose={onClose} title={t('Agent editor')}><p className="p-4 text-sm text-danger">{failed}</p></Dialog>;
  if (!record) return <Dialog open onClose={onClose} title={t('Agent editor')} size="lg"><div className="p-4"><Skeleton lines={6} /></div></Dialog>;

  const { profile, definition } = record;
  const setProfile = (patch: Partial<AgentProfile>) => setRecord({ ...record, profile: { ...profile, ...patch } });
  const setDef = (patch: Partial<AgentDefinition>) => setRecord({ ...record, definition: { ...definition, ...patch } });
  const setLook = (patch: Partial<Look>) => setProfile({ look: { ...profile.look, ...patch } });
  const isLead = profile.id === LEAD_ID;
  const dept = departments.find((d) => d.id === profile.department);

  const save = async () => {
    setBusy(true);
    const ok = await run(
      () => (agentId ? actions.updateAgent(agentId, record, confirm) : actions.createAgent(record, confirm)),
      agentId ? t('{name} saved. New agent sessions use the change.', { name: profile.name }) : t('{name} joined the team.', { name: profile.name }),
    );
    setBusy(false);
    if (ok) onClose();
  };
  const remove = async () => {
    if (!window.confirm(t('Delete {name}? Their agent file is removed. Past records stay.', { name: profile.name }))) return;
    if (await run(() => actions.deleteAgent(profile.id), t('{name} was removed.', { name: profile.name }))) onClose();
  };
  const exportAgent = async () => {
    const { bundle, redacted } = await studio.exportBundle({ kind: 'agent', agentId: profile.id });
    downloadText(`${profile.id}.agent.json`, JSON.stringify(bundle, null, 2));
    if (redacted.length) toast(t('The prompt contained something that looked like a secret. It was masked in the export.'), 'warning');
  };

  const valid = Boolean(profile.id && profile.name.trim() && profile.title.trim() && profile.department) && (!needsConfirm || confirm);
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={agentId ? t('Edit {name}', { name: profile.name || agentId }) : t('Add an agent')}
      footer={
        <div className="flex w-full items-center gap-2">
          {agentId && !isLead && <Button variant="danger" icon={Trash2} onClick={() => void remove()}>{t('Delete')}</Button>}
          {agentId && <Button icon={Download} onClick={() => void exportAgent().catch((e: Error) => run(() => Promise.reject(e)))}>{t('Export')}</Button>}
          <span className="flex-1" />
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" loading={busy} disabled={!valid} onClick={() => void save()}>{agentId ? t('Save') : t('Create agent')}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6 overflow-y-auto p-4">
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{t('Identity')}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Name')}><Input value={profile.name} maxLength={40} onChange={(e) => setProfile({ name: e.target.value, ...(!agentId && !idTouched ? { id: slugId(e.target.value) } : {}) })} /></Field>
            <Field label={t('Title')}><Input value={profile.title} maxLength={80} placeholder={t('e.g. QA Engineer')} onChange={(e) => setProfile({ title: e.target.value })} /></Field>
            <Field label={t('Id')} hint={agentId ? t('The id cannot change after creation.') : t('Lowercase letters, digits and hyphens. Used in the CLI and as the file name.')}>
              <Input value={profile.id} disabled={Boolean(agentId)} maxLength={40} onChange={(e) => { setIdTouched(true); setProfile({ id: e.target.value.toLowerCase() }); }} />
            </Field>
            <Field label={t('Department')}>
              <Select value={profile.department} onChange={(e) => setProfile({ department: e.target.value })}>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
            </Field>
          </div>
          <Field label={t('Tagline')}><Input value={profile.tagline} maxLength={120} onChange={(e) => setProfile({ tagline: e.target.value })} /></Field>
          <Field label={t('Voice')} hint={t('How this agent comes across in conversation, in a sentence or two. Optional; it works within the communication style set in Settings.')}>
            <Textarea rows={2} maxLength={300} value={profile.voice ?? ''} onChange={(e) => setProfile({ voice: e.target.value.replace(/\s*\n\s*/g, ' ') })} />
          </Field>
          <Field label={t('Expertise')} hint={t('Comma separated. Claude Code uses it to decide when to start this agent.')}>
            <Input value={profile.expertise.join(', ')} onChange={(e) => setProfile({ expertise: e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8) })} />
          </Field>
          <Field label={t('Authority')} hint={t('What this agent may decide on its own.')}><Textarea rows={2} maxLength={400} value={profile.authority} onChange={(e) => setProfile({ authority: e.target.value })} /></Field>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{t('Prompt')}</h3>
          <Field label={t('System prompt')} hint={t('About {tokens} tokens, sent every time this agent starts. Shorter prompts cost less.', { tokens })}>
            <Textarea rows={12} className="font-mono text-sm" maxLength={16000} value={definition.prompt} onChange={(e) => setDef({ prompt: e.target.value })} />
          </Field>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{t('Model and permissions')}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Model')}><Select value={definition.model} onChange={(e) => setDef({ model: e.target.value as AgentDefinition['model'] })}>{MODELS.map((m) => <option key={m} value={m}>{m === 'inherit' ? t('Same as the session') : m}</option>)}</Select></Field>
            <Field label={t('Effort')}><Select value={definition.effort ?? ''} onChange={(e) => setDef({ effort: (e.target.value || null) as AgentDefinition['effort'] })}><option value="">{t('Default')}</option>{EFFORTS.map((x) => <option key={x} value={x}>{x}</option>)}</Select></Field>
          </div>
          <Switch label={t('All tools (includes shell access)')} checked={definition.tools === null} onChange={(all) => setDef({ tools: all ? null : ['Read', 'Grep', 'Glob'] })} />
          {definition.tools !== null && (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
              {TOOLS.map((tool) => (
                <li key={tool}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={definition.tools!.includes(tool)} onChange={(e) => setDef({ tools: e.target.checked ? [...definition.tools!, tool] : definition.tools!.filter((x) => x !== tool) })} />
                    <span>{tool}</span>
                    {ELEVATED_TOOLS.includes(tool) && <span className="text-xs text-warning">{t('shell')}</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {needsConfirm && (
            <label className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
              <input type="checkbox" className="mt-0.5" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              <span>{t('I understand this agent can run commands on this computer, and I trust its prompt.')}</span>
            </label>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">{t('Appearance')}</h3>
          <div className="flex gap-4">
            <AgentAvatar agent={profile} color={dept?.color ?? '#8a91a0'} size={96} decorative />
            <div className="grid flex-1 grid-cols-3 gap-3">
              {colorFields().map(([key, label]) => (
                <Field key={key} label={label}><input type="color" aria-label={label} className="h-8 w-full cursor-pointer rounded-md border border-line bg-raised" value={profile.look[key] as string} onChange={(e) => setLook({ [key]: e.target.value } as Partial<Look>)} /></Field>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t('Hair style')}><Select value={profile.look.hairStyle} onChange={(e) => setLook({ hairStyle: e.target.value as Look['hairStyle'] })}>{HAIR_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
            <Field label={t('Clothing')}><Select value={profile.look.topStyle} onChange={(e) => setLook({ topStyle: e.target.value as Look['topStyle'] })}>{TOP_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
            <Field label={t('Desk item')}><Select value={profile.look.deskProp} onChange={(e) => setLook({ deskProp: e.target.value })}>{DESK_PROPS.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
            {ACCESSORIES.map((a) => (
              <li key={a}><label className="flex items-center gap-2"><input type="checkbox" checked={profile.look.accessories.includes(a)} disabled={!profile.look.accessories.includes(a) && profile.look.accessories.length >= 4} onChange={(e) => setLook({ accessories: e.target.checked ? [...profile.look.accessories, a] : profile.look.accessories.filter((x) => x !== a) })} />{a}</label></li>
            ))}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
