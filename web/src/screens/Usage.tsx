import { useState } from 'react';
import type { UsageBucket } from '@core/api.ts';
import { useStudio } from '@/data/index.ts';
import { DataTable, EmptyState, ErrorState, Panel, Segmented, Skeleton, Stat, type Column } from '@/ui/index.ts';
import { t, useT } from '@/i18n/index.ts';
import { fmtDay, fmtDuration, fmtNumber, fmtTokens, fmtUsd } from './fmt.ts';
import { useUsage } from './load.ts';
import { Bars, modelName, totalTokens } from './Overview.tsx';
import { AgentChip, Screen } from './parts.tsx';

const ranges = () => [{ value: '1', label: t('Today') }, { value: '7', label: t('7 days') }, { value: '30', label: t('30 days') }];

const columns = (first: Column<UsageBucket>): Column<UsageBucket>[] => {
  const num = (key: 'input' | 'output' | 'cacheRead' | 'cacheWrite', header: string): Column<UsageBucket> => ({ key, header, align: 'right', cell: (b) => <span className="tabular-nums">{fmtTokens(b[key])}</span> });
  return [
    first,
    num('input', t('Input')), num('output', t('Output')), num('cacheRead', t('Cache read')), num('cacheWrite', t('Cache write')),
    { key: 'total', header: t('Total'), align: 'right', cell: (b) => <span className="font-medium tabular-nums">{fmtTokens(totalTokens(b))}</span> },
    { key: 'messages', header: t('Responses'), align: 'right', cell: (b) => <span className="tabular-nums">{fmtNumber(b.messages)}</span> },
    { key: 'cost', header: t('API equivalent'), align: 'right', cell: (b) => <span className="tabular-nums">{fmtUsd(b.costUsd)}</span> },
  ];
};

export function Usage() {
  const t = useT();
  const [days, setDays] = useState('7');
  const mode = useStudio((s) => s.mode);
  const { value: report, failed } = useUsage(Number(days));
  const byTotal = (list: UsageBucket[]) => [...list].sort((a, b) => totalTokens(b) - totalTokens(a));
  const active = report ? Object.values(report.activeMs).reduce((n, v) => n + v, 0) : 0;

  return (
    <Screen title={t('Usage')} description={t('Resource consumption by token, model and agent.')} actions={<Segmented label={t('Time range')} value={days} onChange={setDays} items={ranges()} />}>
      <div className="flex flex-col gap-4">
        <p className="rounded-md border border-info/40 bg-info/10 px-3 py-2 text-sm text-info">{t('Cost is what the same tokens would cost at API list prices. It adds no charge to your Claude subscription.')}{mode === 'replay' && ` ${t('Figures reflect the current record, not the replayed moment.')}`}</p>
        {!report ? (failed ? <ErrorState title={t('Could not load usage data')} text={t('It will be retried in a few seconds.')} /> : <Skeleton lines={6} />)
          : report.total.messages === 0 ? <EmptyState title={t('No usage recorded in this range')} text={t('Token counts accumulate here as agents respond.')} /> : (
          <>
            <Panel>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Stat label={t('Total tokens')} value={fmtTokens(totalTokens(report.total))} hint={t('{n} from cache', { n: fmtTokens(report.total.cacheRead) })} />
                <Stat label={t('Generated (output)')} value={fmtTokens(report.total.output)} hint={t('{n} responses', { n: fmtNumber(report.total.messages) })} />
                <Stat label={t('Active time')} value={active ? fmtDuration(active) : '—'} hint={t('from tool use, summed over agents')} />
                <Stat label={t('API equivalent')} value={fmtUsd(report.total.costUsd)} hint={t('not an extra charge')} />
              </div>
            </Panel>
            {report.unpriced.length > 0 && <p className="text-sm text-warning">{t('Models with unknown pricing were left out of the cost: {list}', { list: report.unpriced.join(', ') })}</p>}
            {report.byDay.length > 1 && (
              <Panel title={t('Total tokens by day')}>
                <Bars label={t('Total tokens by day')} items={report.byDay.map((b) => ({ key: b.key, name: fmtDay(new Date(`${b.key}T12:00:00`).getTime()), value: totalTokens(b), text: `${fmtTokens(totalTokens(b))} · ${fmtUsd(b.costUsd)}` }))} />
              </Panel>
            )}
            <Panel title={t('By model')} padded={false}>
              <DataTable caption={t('Usage by model')} rows={byTotal(report.byModel)} rowKey={(b) => b.key} columns={columns({ key: 'model', header: t('Model'), cell: (b) => modelName(b.key) })} />
            </Panel>
            <Panel title={t('By agent')} padded={false}>
              <DataTable caption={t('Usage by agent')} rows={byTotal(report.byAgent)} rowKey={(b) => b.key} columns={[
                ...columns({ key: 'agent', header: t('Agent'), cell: (b) => <AgentChip id={b.key} size={20} /> }),
                { key: 'active', header: t('Active time'), align: 'right', cell: (b) => (report.activeMs[b.key] ? fmtDuration(report.activeMs[b.key]!) : '—') },
              ]} />
            </Panel>
          </>
        )}
      </div>
    </Screen>
  );
}
