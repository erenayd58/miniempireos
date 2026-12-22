import { ExternalLink, Telescope } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/i18n/index.ts';
import { Badge, EmptyState, Panel, Segmented } from '@/ui/index.ts';
import { confidences, fmtFull } from './fmt.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped } from './state.ts';

const kinds = (t: ReturnType<typeof useT>) => ({ finding: t('Finding'), competitor: t('Competitor'), report: t('Report') }) as const;
const safe = (url: string) => /^https?:\/\//i.test(url);

export function Research() {
  const t = useT();
  const KIND = kinds(t);
  const CONFIDENCE = confidences();
  const { research } = useScoped();
  const [kind, setKind] = useState('all');
  const list = [...research].filter((r) => kind === 'all' || r.kind === kind).sort((a, b) => b.ts - a.ts);
  return (
    <Screen title={t('Research')} description={t('Findings, confidence levels and sources.')}
      actions={<Segmented label={t('Type')} value={kind} onChange={setKind} items={[{ value: 'all', label: t('All') }, ...Object.entries(KIND).map(([value, label]) => ({ value, label }))]} />}>
      {list.length === 0 ? <EmptyState icon={Telescope} title={t('No research recorded')} text={t('Findings appear here when the research team adds them.')} /> : (
        <div className="flex flex-col gap-3">{list.map((r) => (
          <Panel key={r.id}>
            <article className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">{r.title}</h2><Badge>{KIND[r.kind]}</Badge>
                <Badge tone={r.confidence === 'high' ? 'success' : r.confidence === 'low' ? 'warning' : 'info'}>{CONFIDENCE[r.confidence]}</Badge>
                <Badge tone={r.verified ? 'success' : 'neutral'}>{r.verified ? t('Verified') : t('Unverified')}</Badge>
                <span className="ml-auto flex items-center gap-2 text-xs text-muted"><AgentChip id={r.by} size={18} />{fmtFull(r.ts)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{r.summary}</p>
              {r.path && <p className="truncate font-mono text-xs text-faint">{r.path}</p>}
              {r.sources.length === 0 ? <p className="text-xs text-warning">{t('No sources cited.')}</p> : (
                <ul className="flex flex-col gap-1 text-sm">{r.sources.map((s, i) => (
                  <li key={i}>{safe(s.url) ? <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-accent-text hover:underline">{s.title}<ExternalLink size={12} aria-hidden /></a> : <span className="text-muted">{s.title} ({s.url})</span>}</li>
                ))}</ul>
              )}
            </article>
          </Panel>
        ))}</div>
      )}
    </Screen>
  );
}
