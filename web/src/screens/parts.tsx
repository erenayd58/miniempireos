import { WifiOff } from 'lucide-react';
import { type ReactNode } from 'react';
import type { AgentId } from '@core/types.ts';
import { presenceAt } from '@core/live.ts';
import { agentById, colorOf, nameOf, useNow, useStudio, studio } from '@/data/index.ts';
import { AgentAvatar, EmptyState, ErrorState, PageHeader, Skeleton } from '@/ui/index.ts';
import { useT } from '@/i18n/index.ts';
import { useUi } from './state.ts';

/** Screen body: handles loading and error states in one place and renders its children once data is available. */
export function Screen({ title, description, actions, children, wide }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  const t = useT();
  const status = useStudio((s) => s.status);
  const error = useStudio((s) => s.error);
  const hasData = useStudio((s) => s.data !== null);
  const body = status === 'error' && !hasData
    ? <ErrorState title={t('Could not load data')} text={error ?? t('Cannot reach the server.')} onRetry={() => studio.retry()} />
    : !hasData ? <div className="flex flex-col gap-4" aria-busy="true"><Skeleton lines={3} /><Skeleton lines={5} /></div>
    : children;
  return (
    <div className={wide ? '' : 'mx-auto w-full'}>
      <PageHeader title={title} description={description} actions={actions} />
      {error && hasData && <div role="status" className="mb-4 flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning"><WifiOff size={14} aria-hidden />{t('The last refresh failed: {error}. The data shown may be out of date.', { error })}</div>}
      {body}
    </div>
  );
}

/** Name and portrait that open the agent panel on click. */
export function AgentChip({ id, size = 24, showName = true, className }: { id: AgentId; size?: number; showName?: boolean; className?: string }) {
  const openAgent = useUi((s) => s.openAgent);
  const agent = agentById(id);
  const label = nameOf(id);
  const inner = (
    <>
      {agent ? <AgentAvatar agent={agent} color={colorOf(id)} size={size} decorative /> : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-raised text-xs text-muted" style={{ width: size, height: size }}>{label.slice(0, 1)}</span>}
      {showName && <span className="truncate">{label}</span>}
    </>
  );
  return agent ? (
    <button type="button" aria-label={showName ? undefined : label} onClick={() => openAgent(id)} className={`inline-flex min-w-0 items-center gap-2 rounded-md text-left hover:text-accent-text ${className ?? ''}`}>{inner}</button>
  ) : <span className={`inline-flex min-w-0 items-center gap-2 ${className ?? ''}`}>{inner}</span>;
}

export function usePresence(id: AgentId) {
  const live = useStudio((s) => s.live.agents[id]);
  const now = useNow(5000);
  return live ? presenceAt(live, now) : 'offline';
}

export const Empty = EmptyState;
