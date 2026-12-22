import { CheckCircle2, CircleSlash, Inbox } from 'lucide-react';
import { useState } from 'react';
import { CLOSED_ANSWER, type InboxItem } from '@core/types.ts';
import { signAnswer, useOwnerKey } from '@/data/approval.ts';
import { actions, readOnlyHint, run, useCanWrite } from './writes.ts';
import { useNow } from '@/data/index.ts';
import { useT } from '@/i18n/index.ts';
import { Badge, Button, EmptyState, Field, Panel, RelativeTime, Section, Switch, Textarea } from '@/ui/index.ts';
import { fmtFull } from './fmt.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped } from './state.ts';

function Question({ item, canWrite }: { item: InboxItem; canWrite: boolean }) {
  const t = useT();
  const now = useNow(10_000);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const registered = useOwnerKey()?.registered ?? false;
  const [signed, setSigned] = useState(true);
  const signing = registered && signed;
  const answer = async (choice: string) => {
    setBusy(choice);
    const ok = await run(async () => {
      const extra = note.trim();
      const signature = signing ? await signAnswer(item, choice, extra) : undefined;
      await actions.answer(item.id, choice, extra || undefined, signature);
    }, signing ? t('Your signed answer was sent to the team.') : t('Your answer was sent to the team.'));
    if (!ok) setBusy(null);
  };
  return (
    <Panel padded={false}>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-medium">{item.title}</h3>
          {item.blocking && <Badge tone="warning">{t('Blocking work')}</Badge>}
          <span className="ml-auto flex items-center gap-2 text-xs text-muted"><AgentChip id={item.from} size={18} /> · <RelativeTime ts={item.createdAt} now={now} /></span>
        </div>
        <p className="whitespace-pre-wrap text-sm text-muted">{item.context}</p>
        <div role="group" aria-label={t('Options')} className="flex flex-wrap gap-2">
          {item.options.map((o) => (
            <Button key={o} variant={o === item.recommendation ? 'primary' : 'secondary'} loading={busy === o} disabled={!canWrite || busy !== null} title={canWrite ? undefined : readOnlyHint()} onClick={() => answer(o)}>
              {o}{o === item.recommendation && <span className="ml-1 text-xs opacity-80">{t('(recommended)')}</span>}
            </Button>
          ))}
        </div>
        <Field label={t('Note (optional)')} hint={t('Sent to the team along with your answer.')}><Textarea rows={2} value={note} disabled={!canWrite} onChange={(e) => setNote(e.target.value)} /></Field>
        {registered ? <Switch label={t('Sign with Windows Hello')} checked={signed} disabled={!canWrite} onChange={setSigned} />
          : <p className="text-xs text-faint">{t('An unsigned answer does not count as approval; register your key in Settings.')}</p>}
        {!canWrite && <p className="text-xs text-faint">{readOnlyHint()}</p>}
      </div>
    </Panel>
  );
}

export function Decisions() {
  const t = useT();
  const { inbox } = useScoped();
  const canWrite = useCanWrite();
  const waiting = inbox.filter((i) => i.answer === null);
  const answered = inbox.filter((i) => i.answer !== null).sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0));
  return (
    <Screen title={t('Decision Inbox')} description={t('Matters the team is waiting on you for, with their options and recommendation.')}>
      <div className="flex flex-col gap-6">
        <Section title={t('Waiting')} count={waiting.length}>
          {waiting.length === 0 ? <Panel><EmptyState icon={Inbox} title={t('No pending decisions')} text={t('When the team needs an answer from you, it appears here.')} /></Panel>
            : <div className="flex flex-col gap-3">{waiting.map((i) => <Question key={i.id} item={i} canWrite={canWrite} />)}</div>}
        </Section>
        {answered.length > 0 && (
          <Section title={t('Resolved')} count={answered.length}>
            <Panel padded={false}><ul className="divide-y divide-line">{answered.map((i) => (
              <li key={i.id} className="flex items-start gap-3 px-4 py-3">
                {i.answer === CLOSED_ANSWER ? <CircleSlash size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden />
                  : <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden />}
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{i.title}</p><p className="text-sm text-muted">{i.answer === CLOSED_ANSWER ? t('Closed by the lead') : t('Answer: {answer}', { answer: i.answer ?? '' })}{i.answerNote ? ` — ${i.answerNote}` : ''}</p></div>
                <span className="shrink-0 text-xs text-faint">{i.answeredAt ? fmtFull(i.answeredAt) : ''}</span>
              </li>))}</ul></Panel>
          </Section>
        )}
      </div>
    </Screen>
  );
}
