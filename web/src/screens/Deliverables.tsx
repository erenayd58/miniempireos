import { Package } from 'lucide-react';
import { useState } from 'react';
import { studio, useStudio } from '@/data/index.ts';
import { useT } from '@/i18n/index.ts';
import { EmptyState, ErrorState, Markdown, Panel, Row, Skeleton } from '@/ui/index.ts';
import { fmtFull } from './fmt.ts';
import { useLoad } from './load.ts';
import { AgentChip, Screen } from './parts.tsx';
import { useScoped, useUi } from './state.ts';

export function Deliverables() {
  const t = useT();
  const { deliverables } = useScoped();
  const openTask = useUi((s) => s.openTask);
  const [selected, setSelected] = useState<string | null>(null);
  const list = [...deliverables].sort((a, b) => b.ts - a.ts);
  const current = list.find((d) => d.id === selected) ?? list[0];
  return (
    <Screen title={t('Deliverables')} description={t('Files the team produced, and their contents.')}>
      {!current ? <EmptyState icon={Package} title={t('No deliverables yet')} text={t('When the team records an output as a deliverable, it opens here.')} /> : (
        <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Panel padded={false}>
            <ul className="max-h-[36rem] divide-y divide-line overflow-y-auto">{list.map((d) => (
              <li key={d.id}><Row selected={d.id === current.id} onClick={() => setSelected(d.id)} className="flex-col items-start gap-0.5">
                <span className="text-sm font-medium">{d.title}</span>
                <span className="text-xs text-muted">{d.kind} · {fmtFull(d.ts)}</span>
              </Row></li>
            ))}</ul>
          </Panel>
          <Panel title={current.title} actions={<span className="flex items-center gap-3 text-xs text-muted"><AgentChip id={current.by} size={18} />{current.task && <button type="button" onClick={() => openTask(current.task as string)} className="rounded-sm font-mono hover:text-accent-text">{current.task}</button>}</span>}>
            <p className="mb-3 break-all font-mono text-xs text-faint">{current.path}</p>
            <Viewer key={current.path} path={current.path} />
          </Panel>
        </div>
      )}
    </Screen>
  );
}

function Viewer({ path }: { path: string }) {
  const t = useT();
  const epoch = useStudio((s) => s.epoch);
  const [attempt, setAttempt] = useState(0);
  const { value, failed } = useLoad(`${epoch}:${path}`, attempt, () => studio.file(path));
  if (!value) return failed ? <ErrorState title={t('Could not open the file')} text={t('The file may have been moved, deleted or blocked from viewing.')} onRetry={() => setAttempt((a) => a + 1)} /> : <Skeleton lines={8} />;
  return (
    <div tabIndex={0} role="region" aria-label={t('File contents')} className="max-h-[34rem] overflow-auto">
      {/\.(md|markdown)$/i.test(path) ? <Markdown text={value.content} /> : <pre className="whitespace-pre-wrap break-words font-mono text-xs">{value.content}</pre>}
      {value.truncated && <p className="mt-2 text-xs text-warning">{t('The file is large, so only the beginning is shown.')}</p>}
    </div>
  );
}
