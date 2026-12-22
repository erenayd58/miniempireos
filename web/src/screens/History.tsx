import { History as HistoryIcon, Play } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { WorkPeriod } from '@core/api.ts';
import { studio, useStudio } from '@/data/index.ts';
import { tn, useT } from '@/i18n/index.ts';
import { Button, EmptyState, ErrorState, Panel, Segmented, Skeleton } from '@/ui/index.ts';
import { describeEvent } from './feed.ts';
import { fmtClock, fmtDuration, fmtFull } from './fmt.ts';
import { useLoad } from './load.ts';
import { AgentChip, Screen } from './parts.tsx';

export function History() {
  const t = useT();
  const navigate = useNavigate();
  const mode = useStudio((s) => s.mode);
  const playback = useStudio((s) => s.playback);
  const [days, setDays] = useState('7');
  const [attempt, setAttempt] = useState(0);
  const { value, failed } = useLoad(`${days}:${mode === 'demo'}`, attempt, () => studio.periods(Number(days)));
  const replay = (p: WorkPeriod) => { void studio.startReplay(p.from, p.to); navigate('/'); };

  return (
    <Screen title={t('Replay')} description={t('Pick a work period; the Command Center and office replay that moment.')}
      actions={<Segmented label={t('Time range')} value={days} onChange={setDays} items={[{ value: '1', label: t('24 hours') }, { value: '7', label: t('7 days') }, { value: '30', label: t('30 days') }]} />}>
      {mode === 'demo' ? <EmptyState icon={HistoryIcon} title={t('No history in demo mode')} text={t('Return to live mode for real work periods.')} action={<Button onClick={() => studio.goLive()}>{t('Back to live')}</Button>} />
        : !value ? (failed ? <ErrorState title={t('Could not load periods')} onRetry={() => setAttempt((a) => a + 1)} /> : <Skeleton lines={5} />)
          : value.length === 0 ? <EmptyState icon={HistoryIcon} title={t('No work recorded in this range')} /> : (
            <ul className="flex flex-col gap-3">{[...value].sort((a, b) => b.from - a.from).map((p) => (
              <li key={p.from}>
                <Panel>
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-medium">{fmtFull(p.from)} – {fmtClock(p.to)}</h2>
                      <span className="text-sm text-muted">{fmtDuration(p.to - p.from)} · {tn(p.events, '{n} event', '{n} events')}</span>
                      <Button size="sm" variant={playback && playback.from === p.from ? 'primary' : 'secondary'} icon={Play} className="ml-auto" onClick={() => replay(p)}>{t('Play')}</Button>
                    </div>
                    <ul aria-label={t('Active agents')} className="flex flex-wrap gap-3 text-sm">{p.agents.map((a) => <li key={a}><AgentChip id={a} size={20} /></li>)}</ul>
                    <ul className="flex flex-col gap-0.5 text-sm text-muted">{p.highlights.map((e) => ({ e, text: describeEvent(e) })).filter((x) => x.text).slice(0, 4).map(({ e, text }) => <li key={e.id} className="truncate">{fmtClock(e.ts)} · {text}</li>)}</ul>
                  </div>
                </Panel>
              </li>
            ))}</ul>
          )}
    </Screen>
  );
}
