import { CheckCircle2, Clock3, Gavel, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { meetingThread } from '@core/channels.ts';
import { LEAD, type Decision, type Meeting } from '@core/types.ts';
import { nameOf, useNow } from '@/data/index.ts';
import { useT } from '@/i18n/index.ts';
import { Badge, EmptyState, Panel, RelativeTime, Row, Section, cn } from '@/ui/index.ts';
import { fmtFull, stances } from './fmt.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped } from './state.ts';
import { Body, Thread, useTalk, useTitles, type Talk } from './talk.tsx';

export function Boardroom() {
  const t = useT();
  const { meetings, decisions } = useScoped();
  const { value: talk } = useTalk();
  const [selected, setSelected] = useState<string | null>(null);
  const sorted = [...meetings].sort((a, b) => b.startedAt - a.startedAt);
  const current = sorted.find((m) => m.id === selected) ?? sorted[0];
  const log = [...decisions].sort((a, b) => b.ts - a.ts);

  return (
    <Screen title={t('Boardroom')} description={t('Independent views first, then the discussion and the decision.')}>
      <div className="flex flex-col gap-6">
        {!current ? <EmptyState icon={Gavel} title={t('No meetings yet')} text={t('When the lead brings a topic to the boardroom, the views appear here.')} /> : (
          <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <Panel title={t('Meetings')} padded={false}>
              <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto">{sorted.map((m) => (
                <li key={m.id}><Row selected={m.id === current.id} onClick={() => setSelected(m.id)} className="flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">{m.title}</span>
                  <span className="text-xs text-muted">{fmtFull(m.startedAt)}{m.endedAt === null ? ` · ${t('in progress')}` : ''}</span>
                </Row></li>
              ))}</ul>
            </Panel>
            <Minutes meeting={current} talk={talk} decision={decisions.find((d) => d.meeting === current.id)} />
          </div>
        )}
        <Section title={t('Decision log')} count={log.length}>
          {log.length === 0 ? <p className="text-sm text-muted">{t('No decisions recorded.')}</p> : (
            <Panel padded={false}>
              <ul className="divide-y divide-line">{log.map((d) => (
                <li key={d.id} className="flex flex-col gap-1 px-4 py-3">
                  <span className="flex flex-wrap items-center gap-2"><span className="font-medium">{d.title}</span><span className="ml-auto flex items-center gap-2 text-xs text-muted"><AgentChip id={d.by} size={18} />{fmtFull(d.ts)}</span></span>
                  <p className="text-sm text-accent-text">{d.choice}</p>
                  <p className="text-sm text-muted">{d.rationale}</p>
                  {d.alternatives.length > 0 && <p className="text-xs text-faint">{t('Alternatives considered: {list}', { list: d.alternatives.join('; ') })}</p>}
                </li>
              ))}</ul>
            </Panel>
          )}
        </Section>
      </div>
    </Screen>
  );
}

function Minutes({ meeting: m, talk, decision }: { meeting: Meeting; talk: Talk | null; decision?: Decision }) {
  const t = useT();
  const stance = stances();
  const now = useNow(10_000);
  const titles = useTitles();
  const thread = useMemo(() => meetingThread(m, talk?.talk ?? []), [m, talk]);
  const spoke = new Set(thread.opening.map((l) => l.from));
  const waiting = m.endedAt === null ? m.participants.filter((p) => p !== LEAD && !spoke.has(p)) : [];
  const phase = m.endedAt !== null ? { icon: CheckCircle2, label: t('Ended'), tone: 'neutral' as const }
    : waiting.length ? { icon: Lock, label: t('Round one · independent'), tone: 'warning' as const } : { icon: Clock3, label: t('Discussion'), tone: 'info' as const };
  const byKey = talk?.byKey ?? new Map();
  return (
    <Panel padded={false}>
      <header className="flex flex-col gap-3 border-b border-line px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{m.title}</h2>
          <Badge tone={phase.tone} icon={phase.icon}>{phase.label}</Badge>
          <span className="ml-auto text-xs text-muted">{fmtFull(m.startedAt)}</span>
        </div>
        {m.agenda && <p className="text-sm text-muted">{m.agenda}</p>}
        <ul aria-label={t('Participants')} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">{m.participants.map((p) => (
          <li key={p} className="flex items-center gap-1.5">
            <AgentChip id={p} size={24} />
            {p !== LEAD && m.endedAt === null && <span className={cn('text-xs', spoke.has(p) ? 'text-success' : 'text-faint')}>{spoke.has(p) ? t('spoke') : t('waiting')}</span>}
            {p === LEAD && <span className="text-xs text-faint">{t('chairs')}</span>}
          </li>
        ))}</ul>
      </header>

      <div className="flex flex-col gap-6 px-5 py-5">
        <section aria-labelledby={`${m.id}-opening`} className="flex flex-col gap-3">
          <h3 id={`${m.id}-opening`} className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted">
            <Lock size={13} aria-hidden />{t('Independent views')}
            <span className="font-normal normal-case tracking-normal text-faint">{t('Each was written before seeing the others.')}</span>
          </h3>
          {thread.opening.length === 0 ? <p className="text-sm text-muted">{t('No views shared yet.')}</p> : (
            <ul className="grid gap-3 xl:grid-cols-2">{thread.opening.map((l) => (
              <li key={l.key} id={`line-${l.key}`} className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-raised/40 p-4">
                <div className="flex items-center gap-2.5">
                  <span className="shrink-0"><AgentChip id={l.from} size={36} showName={false} /></span>
                  <div className="flex min-w-0 flex-col">
                    <span className="text-sm font-semibold">{nameOf(l.from)}</span>
                    <RelativeTime ts={l.ts} now={now} className="text-xs text-faint" />
                  </div>
                  {l.stance && <Badge tone={stance[l.stance].tone} className="ml-auto">{stance[l.stance].label}</Badge>}
                </div>
                <Body line={l} titles={titles} />
              </li>
            ))}</ul>
          )}
          {waiting.length > 0 && <p className="text-xs text-muted">{t('Waiting for {names}. Until then, participants see only their own view.', { names: waiting.map(nameOf).join(', ') })}</p>}
        </section>

        {(thread.discussion.length > 0 || (!waiting.length && m.endedAt === null)) && (
          <section aria-labelledby={`${m.id}-discussion`} className="flex flex-col gap-1">
            <h3 id={`${m.id}-discussion`} className="text-xs font-medium uppercase tracking-wide text-muted">{t('Discussion')}</h3>
            {thread.discussion.length === 0 ? <p className="text-sm text-muted">{t('Nobody has replied yet.')}</p> : <Thread lines={thread.discussion} byKey={byKey} titles={titles} now={now} showRecipient label={t('Discussion')} />}
          </section>
        )}

        <section className="flex gap-3 rounded-lg border border-line bg-raised p-4">
          <span className="shrink-0"><AgentChip id={LEAD} size={32} showName={false} /></span>
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <h3 className="text-xs font-medium text-muted">{m.endedAt === null ? t('Outcome') : t('{name} summed up', { name: nameOf(LEAD) })}</h3>
            <p className="font-medium">{m.outcome ?? t('The meeting is in progress.')}</p>
            {m.rationale && <p className="text-muted">{m.rationale}</p>}
            {decision && <p className="mt-1 text-xs text-accent-text">{t('Recorded decision: {choice}', { choice: decision.choice })}</p>}
          </div>
        </section>
      </div>
    </Panel>
  );
}
