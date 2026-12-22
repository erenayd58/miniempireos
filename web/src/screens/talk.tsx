import { ChevronDown, CornerDownRight, FileJson, SquareTerminal } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { COMMAND_MARK, CONVERSATION_TYPES, conversation, foldCommands, type Conversation, type Line } from '@core/channels.ts';
import type { StudioEvent } from '@core/types.ts';
import { nameOf } from '@/data/index.ts';
import { getLocale, t, useT } from '@/i18n/index.ts';
import { Badge, Markdown, RelativeTime, cn } from '@/ui/index.ts';
import { describeEvent } from './feed.ts';
import { stances } from './fmt.ts';
import { useHistory } from './load.ts';
import { AgentChip } from './parts.tsx';
import { useScoped } from './state.ts';

/** Coordination events shown in the operations log next to notices and turn reports. */
export const LOG_EVENTS = ['agent.spawned', 'meeting.started', 'meeting.ended', 'task.status', 'inbox.asked', 'inbox.answered', 'inbox.closed', 'experiment.updated', 'lesson.added', 'handoff.saved'] as const;
const LOGGED = new Set<string>([...LOG_EVENTS, 'task.created', 'task.submitted', 'task.reviewed', 'deliverable.added', 'decision.recorded', 'research.added', 'risk.added', 'experiment.added']);

export interface Talk extends Conversation { byKey: Map<string, Line>; events: StudioEvent[] }

/** The project's conversation and log, from one read of the record. Nothing is rewritten; every line keeps its raw event. */
export function useTalk(): { value: Talk | null; failed: boolean } {
  const { meetings, project } = useScoped();
  const { value, failed } = useHistory({ types: [...CONVERSATION_TYPES, ...LOG_EVENTS], last: 2000 });
  const talk = useMemo(() => {
    if (!value) return null;
    const events = value.filter((e) => !project || !e.project || e.project === project);
    const c = conversation(events, meetings);
    return { ...c, byKey: new Map(c.lines.map((l) => [l.key, l])), events };
  }, [value, meetings, project]);
  return { value: talk, failed };
}

/** Titles for task, meeting, decision and question IDs, so a message can name the thing instead of its code. */
export function useTitles(): Map<string, string> {
  const { tasks, meetings, decisions, inbox } = useScoped();
  return useMemo(() => new Map<string, string>([
    ...tasks.map((x) => [x.id, x.title] as const), ...meetings.map((x) => [x.id, x.title] as const),
    ...decisions.map((x) => [x.id, x.title] as const), ...inbox.map((x) => [x.id, x.title] as const),
  ]), [tasks, meetings, decisions, inbox]);
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Shows known IDs by their title (the ID stays on hover) and folded commands as a small marker. Code is left as it is. */
function present(text: string, titles: Map<string, string>): string {
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => (i % 2 ? part : part
    .replace(/\b([TMDQ]-\d+)\b/g, (id) => { const title = titles.get(id); return title ? `<abbr title="${id}">${escape(title)}</abbr>` : id; })
    .replace(COMMAND_MARK, () => `<kbd>${escape(t('command'))}</kbd>`))).join('');
}

const LONG = 520;
const isLong = (s: string) => s.length > LONG || s.split('\n').length > 8;

/** A message body: the text once (no separate summary), long text folded, commands and full reasoning one click away. */
export function Body({ line, titles, clamp = true }: { line: Line; titles: Map<string, string>; clamp?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const folded = useMemo(() => foldCommands(line.text), [line.text]);
  const html = useMemo(() => present(folded.text, titles), [folded.text, titles]);
  const long = clamp && isLong(line.text);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className={cn('relative', long && !open && 'max-h-36 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]')}>
        <Markdown text={html} className="text-sm leading-6" />
      </div>
      {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="self-start rounded-sm text-xs font-medium text-accent-text hover:underline">{open ? t('Show less') : t('Show more')}</button>}
      {line.details && <Fold label={t('Full reasoning')}><Markdown text={present(line.details, titles)} className="text-sm leading-6 text-muted" /></Fold>}
      {folded.commands.length > 0 && (
        <Fold icon={<SquareTerminal size={13} aria-hidden />} label={t('Technical detail · {n} command(s)', { n: folded.commands.length })}>
          <pre className="overflow-x-auto rounded-md border border-line bg-bg p-2 font-mono text-xs leading-5">{folded.commands.join('\n')}</pre>
        </Fold>
      )}
    </div>
  );
}

function Fold({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <details className="group/fold rounded-md text-xs">
      <summary className="inline-flex cursor-pointer select-none items-center gap-1 rounded-sm text-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <ChevronDown size={13} aria-hidden className="-rotate-90 transition-transform group-open/fold:rotate-0" />{icon}{label}
      </summary>
      <div className="mt-1.5 border-l-2 border-line pl-3">{children}</div>
    </details>
  );
}

/** The exact stored record of a line, behind a button that shows on hover or focus. */
function RawButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = useT();
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} title={t('Show the raw record')} className={cn('rounded-sm p-1 text-faint hover:bg-raised hover:text-fg', open ? 'opacity-100' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}>
      <FileJson size={14} aria-label={t('Raw record')} />
    </button>
  );
}
const RawRecord = ({ value }: { value: unknown }) => <pre className="max-h-64 overflow-auto rounded-md border border-line bg-bg p-2 font-mono text-xs leading-5 text-muted">{JSON.stringify(value, null, 2)}</pre>;

function ReplyContext({ to, onJump }: { to: Line; onJump: (key: string) => void }) {
  const t = useT();
  const snippet = foldCommands(to.text).text.replace(COMMAND_MARK, '…').replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim();
  return (
    <button type="button" onClick={() => onJump(to.key)} className="flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-sm text-xs text-muted hover:text-fg">
      <CornerDownRight size={13} aria-hidden className="shrink-0 text-faint" />
      <span className="shrink-0">{t('Reply to {name}', { name: nameOf(to.from) })}</span>
      <span className="truncate text-faint">{snippet}</span>
    </button>
  );
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const dayLabel = (ts: number) => new Date(ts).toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * A Slack-like conversation: the portrait and name once per run of messages, the reply context above a reply, the stance as a
 * badge, and the raw record behind a hover button. Consecutive messages from one person within five minutes share a header.
 */
export function Thread({ lines, byKey, titles, now, showRecipient = false, label }: { lines: Line[]; byKey: Map<string, Line>; titles: Map<string, string>; now: number; showRecipient?: boolean; label?: string }) {
  const [flash, setFlash] = useState<string | null>(null);
  const jump = (key: string) => {
    const el = document.getElementById(`line-${key}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(key);
    setTimeout(() => setFlash((k) => (k === key ? null : k)), 1600);
  };
  return (
    <ol aria-label={label} className="flex flex-col">
      {lines.map((l, i) => {
        const prev = lines[i - 1];
        const newDay = !prev || !sameDay(prev.ts, l.ts);
        const reply = l.replyTo ? byKey.get(l.replyTo) : undefined;
        const head = newDay || !prev || prev.from !== l.from || prev.to !== l.to || l.ts - prev.ts > 5 * 60_000 || !!reply || !!l.stance;
        return (
          <Fragment key={l.key}>
            {newDay && (
              <li aria-hidden className="my-3 flex items-center gap-3 text-xs text-faint first:mt-0">
                <span className="h-px flex-1 bg-line" /><span className="capitalize">{dayLabel(l.ts)}</span><span className="h-px flex-1 bg-line" />
              </li>
            )}
            <Item line={l} head={head} reply={reply} flash={flash === l.key} onJump={jump} titles={titles} now={now} showRecipient={showRecipient} />
          </Fragment>
        );
      })}
    </ol>
  );
}

function Item({ line: l, head, reply, flash, onJump, titles, now, showRecipient }: { line: Line; head: boolean; reply?: Line; flash: boolean; onJump: (key: string) => void; titles: Map<string, string>; now: number; showRecipient: boolean }) {
  const t = useT();
  const stance = stances();
  const [raw, setRaw] = useState(false);
  return (
    <li id={`line-${l.key}`} className={cn('group grid grid-cols-[2.25rem_minmax(0,1fr)_auto] gap-x-3 rounded-md px-2 transition-colors hover:bg-raised/50', head ? 'mt-2 pt-1.5 pb-1' : 'py-0.5', flash && 'bg-accent/10')}>
      <div className="pt-0.5">{head ? <AgentChip id={l.from} size={36} showName={false} /> : <RelativeTime ts={l.ts} now={now} className="hidden pt-1 text-[0.625rem] text-faint group-hover:block" />}</div>
      <div className="flex min-w-0 flex-col gap-0.5">
        {reply && <ReplyContext to={reply} onJump={onJump} />}
        {head && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-semibold text-fg">{nameOf(l.from)}</span>
            {showRecipient && l.to && <span className="text-xs text-muted">{t('to {name}', { name: nameOf(l.to) })}</span>}
            {l.stance && <Badge tone={stance[l.stance].tone}>{stance[l.stance].label}</Badge>}
            <RelativeTime ts={l.ts} now={now} className="text-xs text-faint" />
          </div>
        )}
        <Body line={l} titles={titles} />
      </div>
      <div className="pt-0.5"><RawButton open={raw} onToggle={() => setRaw(!raw)} /></div>
      {raw && <div className="col-start-2 col-end-4 mt-1"><RawRecord value={l.raw} /></div>}
    </li>
  );
}

interface LogItem { key: string; ts: number; actor: string; text: string; line?: Line; event?: StudioEvent }

/** How the work moved: notices, turn reports and coordination events, one compact row each. Open a row for its text and raw record. */
export function OperationsLog({ talk, titles }: { talk: Talk; titles: Map<string, string> }) {
  const t = useT();
  const items = useMemo<LogItem[]>(() => [
    ...talk.log.map((l) => ({ key: l.key, ts: l.ts, actor: l.from, text: l.text, line: l })),
    ...talk.events.filter((e) => LOGGED.has(e.type)).map((e) => ({ key: `e${e.id}`, ts: e.ts, actor: e.actor, text: describeEvent(e) ?? e.type, event: e })),
  ].sort((a, b) => b.ts - a.ts), [talk]);
  if (!items.length) return <p className="p-4 text-sm text-muted">{t('Nothing in the log yet.')}</p>;
  return (
    <ol className="divide-y divide-line">
      {items.map((x) => <LogRow key={x.key} item={x} titles={titles} />)}
    </ol>
  );
}

function LogRow({ item: x, titles }: { item: LogItem; titles: Map<string, string> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const kind = x.line?.kind === 'notice' ? t('Notice') : x.line?.kind === 'report' ? t('Turn report') : null;
  const first = x.text.split('\n').find((s) => s.trim())?.replace(/[`*_#>]/g, '') ?? '';
  const time = new Date(x.ts).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
  return (
    <li className="group px-4 py-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full min-w-0 items-center gap-2 text-left text-sm">
        <span className="w-11 shrink-0 font-mono text-xs tabular-nums text-faint">{time}</span>
        <AgentChip id={x.actor} size={18} showName={false} />
        <span className="shrink-0 font-medium">{nameOf(x.actor)}</span>
        {kind && <Badge>{kind}</Badge>}
        {x.line?.to && <span className="shrink-0 text-xs text-muted">{t('to {name}', { name: nameOf(x.line.to) })}</span>}
        <span className="min-w-0 flex-1 truncate text-muted">{first}</span>
        <ChevronDown size={14} aria-hidden className={cn('shrink-0 text-faint transition-transform', !open && '-rotate-90')} />
      </button>
      {open && (
        <div className="ml-13 mt-2 flex flex-col gap-2">
          {x.line && <Body line={x.line} titles={titles} clamp={false} />}
          <RawRecord value={x.line?.raw ?? x.event} />
        </div>
      )}
    </li>
  );
}
