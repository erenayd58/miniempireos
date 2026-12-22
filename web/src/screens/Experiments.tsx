import { FlaskConical } from 'lucide-react';
import { useT } from '@/i18n/index.ts';
import { Badge, EmptyState, Panel, Section } from '@/ui/index.ts';
import { fmtFull, levels } from './fmt.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped } from './state.ts';

const experimentStatus = (t: ReturnType<typeof useT>) => ({ running: [t('Running'), 'info'], validated: [t('Validated'), 'success'], invalidated: [t('Invalidated'), 'danger'], inconclusive: [t('Inconclusive'), 'warning'] }) as const;
const riskStatus = (t: ReturnType<typeof useT>) => ({ open: [t('Open'), 'warning'], mitigated: [t('Mitigated'), 'success'], accepted: [t('Accepted'), 'info'], closed: [t('Closed'), 'neutral'] }) as const;

export function Experiments() {
  const t = useT();
  const EXPERIMENT = experimentStatus(t);
  const RISK = riskStatus(t);
  const LEVEL = levels();
  const { experiments, risks, lessons } = useScoped();
  return (
    <Screen title={t('Experiments')} description={t('Assumptions under test, open risks and lessons learned.')}>
      <div className="flex flex-col gap-6">
        <Section title={t('Experiments')} count={experiments.length}>
          {experiments.length === 0 ? <EmptyState icon={FlaskConical} title={t('No experiments defined')} text={t('Appears here when the team starts testing an assumption.')} /> : (
            <Panel padded={false}><ul className="divide-y divide-line">{experiments.map((x) => (
              <li key={x.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <span className="flex flex-wrap items-center gap-2"><Badge tone={EXPERIMENT[x.status][1]}>{EXPERIMENT[x.status][0]}</Badge><span className="font-medium">{x.hypothesis}</span><span className="ml-auto text-xs text-muted"><AgentChip id={x.by} size={18} /></span></span>
                <p className="text-muted">{t('Success criterion: {text}', { text: x.success })}</p>
                {x.method && <p className="text-muted">{t('Method: {text}', { text: x.method })}</p>}
                {x.result && <p>{t('Result: {text}', { text: x.result })}</p>}
                {x.learning && <p className="text-accent-text">{t('Learned: {text}', { text: x.learning })}</p>}
              </li>
            ))}</ul></Panel>
          )}
        </Section>
        <Section title={t('Risks')} count={risks.length}>
          {risks.length === 0 ? <p className="text-sm text-muted">{t('No risks recorded.')}</p> : (
            <Panel padded={false}><ul className="divide-y divide-line">{risks.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <span className="flex flex-wrap items-center gap-2"><Badge tone={RISK[r.status][1]}>{RISK[r.status][0]}</Badge><span className="font-medium">{r.title}</span><span className="ml-auto text-xs text-muted">{t('Impact: {impact} · Likelihood: {likelihood}', { impact: LEVEL[r.impact], likelihood: LEVEL[r.likelihood] })}</span></span>
                {r.mitigation && <p className="text-muted">{t('Mitigation: {text}', { text: r.mitigation })}</p>}
                {r.note && <p className="text-muted">{t('Note: {text}', { text: r.note })}</p>}
              </li>
            ))}</ul></Panel>
          )}
        </Section>
        <Section title={t('Lessons')} count={lessons.length}>
          {lessons.length === 0 ? <p className="text-sm text-muted">{t('No lessons recorded.')}</p> : (
            <Panel padded={false}><ul className="divide-y divide-line">{lessons.map((l) => (
              <li key={l.id} className="flex flex-col gap-1 px-4 py-3 text-sm"><p>{l.text}</p><span className="flex items-center gap-2 text-xs text-muted"><AgentChip id={l.by} size={18} />{l.scope === 'company' ? t('Company-wide') : t('Project')} · {fmtFull(l.ts)}</span></li>
            ))}</ul></Panel>
          )}
        </Section>
      </div>
    </Screen>
  );
}
