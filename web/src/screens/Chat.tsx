import { Gavel, Hash, Users } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { meetingThread, type Line } from '@core/channels.ts';
import { OWNER } from '@core/types.ts';
import { nameOf, useNow } from '@/data/index.ts';
import { EmptyState, ErrorState, Panel, Row, Segmented, Skeleton } from '@/ui/index.ts';
import { getLocale, useT } from '@/i18n/index.ts';
import { Screen } from './parts.tsx';
import { useScoped } from './state.ts';
import { OperationsLog, Thread, useTalk, useTitles } from './talk.tsx';

interface Channel { id: string; label: string; icon: ReactNode; lines: Line[]; recipients: boolean }

export function Chat() {
  const t = useT();
  const lang = getLocale(); // memo dependency
  const { meetings } = useScoped();
  const { value: talk, failed } = useTalk();
  const titles = useTitles();
  const now = useNow(10_000);
  const [view, setView] = useState<'talk' | 'log'>('talk');
  const [selected, setSelected] = useState('all');

  const channels = useMemo(() => {
    if (!talk) return [];
    const pairs = new Map<string, Line[]>();
    for (const l of talk.talk) {
      if (l.source === 'statement' || !l.to) continue;
      const key = [l.from, l.to].sort().join('|');
      pairs.set(key, [...(pairs.get(key) ?? []), l]);
    }
    const all: Channel = { id: 'all', label: t('Project-wide'), icon: <Hash size={14} aria-hidden />, lines: talk.talk, recipients: true };
    const two: Channel[] = [...pairs].sort((a, b) => (b[1].at(-1)?.ts ?? 0) - (a[1].at(-1)?.ts ?? 0)).map(([key, lines]) => {
      const [a, b] = key.split('|') as [string, string];
      const label = a === OWNER || b === OWNER ? t('You and {name}', { name: nameOf(a === OWNER ? b : a) }) : t('{a} and {b}', { a: nameOf(a), b: nameOf(b) });
      return { id: key, label, icon: <Users size={14} aria-hidden />, lines, recipients: false };
    });
    const rooms: Channel[] = [...meetings].sort((a, b) => b.startedAt - a.startedAt).map((m) => {
      const th = meetingThread(m, talk.talk);
      return { id: m.id, label: m.title, icon: <Gavel size={14} aria-hidden />, lines: [...th.opening, ...th.discussion].sort((x, y) => x.ts - y.ts || x.id - y.id), recipients: true };
    });
    return [{ title: null, list: [all] }, { title: t('Direct messages'), list: two }, { title: t('Meetings'), list: rooms }];
  }, [talk, meetings, lang]);

  const current = channels.flatMap((g) => g.list).find((c) => c.id === selected) ?? channels[0]?.list[0];

  // Follows new messages unless the reader has scrolled up.
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useLayoutEffect(() => { pinned.current = true; }, [current?.id, view]);
  const lastKey = current?.lines.at(-1)?.key;
  useLayoutEffect(() => { const el = scroller.current; if (el && pinned.current && view === 'talk') el.scrollTop = el.scrollHeight; }, [current?.id, lastKey, view]);

  return (
    <Screen
      title={t('Team Chat')}
      description={t('What agents actually wrote to each other and in meetings. Notices, turn reports and coordination are in the operations log.')}
      actions={talk && <Segmented<'talk' | 'log'> label={t('View')} value={view} onChange={setView} items={[{ value: 'talk', label: t('Conversations') }, { value: 'log', label: t('Operations log') }]} />}
    >
      {!talk || !current ? (failed ? <ErrorState title={t('Could not load messages')} text={t('It will be retried when a new event arrives.')} /> : <Skeleton lines={6} />) : view === 'log' ? (
        <Panel padded={false} className="h-[calc(100dvh-13rem)] min-h-96 overflow-y-auto"><OperationsLog talk={talk} titles={titles} /></Panel>
      ) : (
        <div className="grid h-[calc(100dvh-13rem)] min-h-96 grid-cols-[16rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-4">
          <Panel padded={false} className="overflow-y-auto">
            <nav aria-label={t('Channels')} className="py-1">
              {channels.map((g) => g.list.length > 0 && (
                <div key={g.title ?? 'all'}>
                  {g.title && <h2 className="px-3 pb-1 pt-3 text-xs font-medium text-faint">{g.title}</h2>}
                  {g.list.map((c) => (
                    <Row key={c.id} selected={c.id === current.id} onClick={() => setSelected(c.id)} className="gap-2 py-1.5 text-sm">
                      {c.icon}<span className="min-w-0 flex-1 truncate" title={c.label}>{c.label}</span><span className="text-xs tabular-nums text-faint">{c.lines.length}</span>
                    </Row>
                  ))}
                </div>
              ))}
            </nav>
          </Panel>
          <Panel title={current.label} padded={false} className="flex min-h-0 flex-col [&>div]:min-h-0 [&>div]:flex-1">
            <div ref={scroller} tabIndex={0} role="log" aria-label={current.label} onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }} className="h-full overflow-y-auto">
              {current.lines.length === 0 ? <EmptyState title={t('No messages yet')} text={t('Messages appear here as agents write to each other.')} /> : (
                <div className="px-2 py-3"><Thread lines={current.lines} byKey={talk.byKey} titles={titles} now={now} showRecipient={current.recipients} label={current.label} /></div>
              )}
            </div>
          </Panel>
        </div>
      )}
    </Screen>
  );
}
