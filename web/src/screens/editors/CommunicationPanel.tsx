import { useState } from 'react';
import type { Communication } from '@core/api.ts';
import { AGENT_LANGUAGES, COMMUNICATION_STYLES, MAX_CUSTOM_STYLE, STYLE_RULES, type AgentLanguage, type CommunicationStyle } from '@core/communication.ts';
import { useT } from '@/i18n/index.ts';
import { Button, Field, Panel, Select, Textarea } from '@/ui/index.ts';
import { actions, readOnlyHint, run } from '../writes.ts';

/** Settings: how the agents talk (style) and in which language. The interface language is a separate setting under Appearance. */
export function CommunicationPanel({ communication, canWrite }: { communication: Communication; canWrite: boolean }) {
  const t = useT();
  const [draft, setDraft] = useState<Communication>(communication);
  const [busy, setBusy] = useState(false);
  const styleLabel: Record<CommunicationStyle, string> = { natural: t('Natural (default)'), professional: t('Professional'), technical: t('Technical'), concise: t('Concise'), custom: t('Custom') };
  const languageLabel: Record<AgentLanguage, string> = { en: 'English', tr: 'Türkçe' };
  const dirty = draft.style !== communication.style || draft.language !== communication.language || draft.custom.trim() !== communication.custom;
  const invalid = draft.style === 'custom' && !draft.custom.trim();
  const save = async () => {
    setBusy(true);
    await run(() => actions.updateCommunication({ ...draft, custom: draft.custom.trim() }), t('Communication settings saved. New agent sessions follow them.'));
    setBusy(false);
  };
  return (
    <Panel title={t('Communication')}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Communication style')}>
            <Select disabled={!canWrite} value={draft.style} onChange={(e) => setDraft({ ...draft, style: e.target.value as CommunicationStyle })}>
              {COMMUNICATION_STYLES.map((s) => <option key={s} value={s}>{styleLabel[s]}</option>)}
            </Select>
          </Field>
          <Field label={t('Agent language')} hint={t('The language agents write in. The interface language is set under Appearance.')}>
            <Select disabled={!canWrite} value={draft.language} onChange={(e) => setDraft({ ...draft, language: e.target.value as AgentLanguage })}>
              {AGENT_LANGUAGES.map((l) => <option key={l} value={l}>{languageLabel[l]}</option>)}
            </Select>
          </Field>
        </div>
        {draft.style === 'custom' ? (
          <Field label={t('Your instructions')} hint={t('Permissions, approvals and the recording rules always apply, whatever is written here.')}>
            <Textarea rows={6} maxLength={MAX_CUSTOM_STYLE} disabled={!canWrite} value={draft.custom} onChange={(e) => setDraft({ ...draft, custom: e.target.value })} />
          </Field>
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted">{t('What the agents are told')}</span>
            <ul className="list-disc space-y-1 pl-5 text-muted">{STYLE_RULES[draft.style].map((rule) => <li key={rule}>{rule}</li>)}</ul>
          </div>
        )}
        <p className="text-xs text-muted">{t('Each agent also has its own voice, edited in the agent editor. The lead follows the same style.')}</p>
        <Button type="submit" variant="primary" loading={busy} disabled={!canWrite || !dirty || invalid} title={canWrite ? undefined : readOnlyHint()} className="self-start">{t('Save')}</Button>
      </form>
    </Panel>
  );
}
