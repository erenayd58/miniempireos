/** The "Virtual Office" page of the app: connects the data store to the scene; a clicked agent opens in the app's agent panel. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { studio, subscribeEvents, nameOf, useOrganization, useStudio } from '@/data/index.ts';
import type { Organization } from '@core/types.ts';
import type { AgentId } from '@core/types.ts';
import type { UsageBucket } from '@core/api.ts';
import { useUi } from '@/screens/state.ts';
import { intlLocale, t, tn, useT } from '@/i18n/index.ts';
import { ROOMS, type RoomId } from './layout.ts';
import { OfficeView, type Quality } from './OfficeView.tsx';
import type { OfficeSource } from './source.ts';

/** The office's link to the data store. Rebuilt only when the team itself changes, never on ordinary events. */
const makeSource = (org: Organization): OfficeSource => ({
  agents: org.agents,
  departments: org.departments,
  live: () => studio.store.getState().live,
  now: () => studio.now(),
  epoch: () => studio.store.getState().epoch,
  rate: () => { const p = studio.store.getState().playback; return p?.playing ? Number(p.speed) || 1 : 1; },
  tasks: () => studio.store.getState().data?.tasks ?? [],
  nameOf,
  subscribe: (listener) => subscribeEvents((e, info) => listener(e, info.late)),
});

const compact = (n: number): string => new Intl.NumberFormat(intlLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Recorded resource usage of the selected agent (last 7 days). Says so when there is no record. */
function Consumption({ id }: { id: AgentId }) {
  useT();
  const mode = useStudio((s) => s.mode);
  const [state, setState] = useState<{ bucket?: UsageBucket; active: number } | 'loading' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    setState('loading');
    studio.usage(7)
      .then((u) => alive && setState({ bucket: u.byAgent.find((b) => b.key === id), active: u.activeMs[id] ?? 0 }))
      .catch(() => alive && setState('error'));
    return () => { alive = false; };
  }, [id, mode]);
  const b = typeof state === 'object' ? state.bucket : undefined;
  return (
    <div className="pointer-events-none absolute left-3 top-14 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      <div className="font-medium text-fg">{t('{name} · resource usage (7 days)', { name: nameOf(id) })}{mode === 'demo' ? ' · demo' : ''}</div>
      {state === 'loading' ? <div className="text-muted">{t('Loading…')}</div>
        : state === 'error' ? <div className="text-danger">{t('Usage could not be loaded.')}</div>
        : !b && !state.active ? <div className="text-muted">{t('No recorded usage in this period.')}</div>
        : (
          <div className="tabular-nums text-muted">
            {b ? t('{tokens} tokens · {replies} · {cost}', { tokens: compact(b.input + b.output + b.cacheRead + b.cacheWrite), replies: tn(b.messages, '{n} reply', '{n} replies'), cost: b.costUsd ? `$${b.costUsd.toFixed(2)}` : t('cost unknown') }) : t('no token record')}
            {state.active ? t(' · active {n} min', { n: Math.round(state.active / 60_000) }) : ''}
          </div>
        )}
    </div>
  );
}

export default function OfficePage() {
  const navigate = useNavigate();
  const organization = useOrganization();
  const teamKey = JSON.stringify([organization.agents, organization.departments]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => makeSource(organization), [teamKey]);
  const panel = useUi((s) => s.panel);
  const openAgent = useUi((s) => s.openAgent);
  const selected = panel?.kind === 'agent' ? panel.id : null;
  const [params] = useState(() => new URLSearchParams(location.search));
  const quality = params.get('quality') as Quality | null;
  const room = ROOMS.find((r) => r.id === params.get('room'))?.id as RoomId | undefined;
  // the agent panel opens at the top right; on a narrow screen it covers everything, so no inset is left
  const inset = panel && window.innerWidth > 900 ? 416 : 0;
  return (
    <div className="absolute inset-0">
      <OfficeView source={source} insetRight={inset} selected={selected} onSelectAgent={openAgent} onOpenRoute={navigate}
        perf={params.has('perf')} room={room} {...(quality ? { quality } : {})} />
      {selected && <Consumption id={selected} />}
    </div>
  );
}
