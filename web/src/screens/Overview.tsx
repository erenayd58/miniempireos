import { ArrowRight, CircleHelp, Gavel } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { agentLive, presenceAt } from '@core/live.ts';
import type { UsageBucket } from '@core/api.ts';
import { tn, useT } from '@/i18n/index.ts';
import { nameOf, organization, useNow, useStudio } from '@/data/index.ts';
import { Badge, EmptyState, Panel, RelativeTime, Row, Skeleton, Stat, StatusDot, TaskStatusIcon, presenceText, taskStatusLabel } from '@/ui/index.ts';
import { AgentChip, Screen } from './parts.tsx';
import { describeEvent } from './feed.ts';
import { fmtDuration, fmtNumber, fmtTokens, fmtUsd } from './fmt.ts';
import { useHistory, useUsage } from './load.ts';
import { useScoped, useUi } from './state.ts';

export const totalTokens = (b: UsageBucket) => b.input + b.output + b.cacheRead + b.cacheWrite;
export const modelName = (id: string) => id.replace(/^claude-/, '');
const ORDER = { working: 0, waiting: 1, idle: 2, offline: 3 } as const;
const TASK_ORDER = { blocked: 0, in_progress: 1, review: 2, todo: 3, backlog: 4, done: 5 } as const;

const More = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to} className="flex items-center gap-1 text-xs text-muted hover:text-accent-text">{children}<ArrowRight size={12} aria-hidden /></Link>;

/** Ranked horizontal bars; each row also gives the value as text. */
export function Bars({ items, label }: { items: { key: string; name: ReactNode; value: number; text: string }[]; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-1.5">
      {items.map((i) => (
        <li key={i.key} className="grid grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <span className="truncate">{i.name}</span>
          <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-fg/10"><span className="block h-full rounded-full bg-accent" style={{ width: `${(i.value / max) * 100}%` }} /></span>
          <span className="text-right text-xs tabular-nums text-muted">{i.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function Overview() {
  const t = useT();
  const navigate = useNavigate();
  const scoped = useScoped();
  const live = useStudio((s) => s.live);
  const configs = useStudio((s) => s.data?.agentConfigs);
  const mode = useStudio((s) => s.mode);
  const now = useNow(2000);
  const openTask = useUi((s) => s.openTask);
  const usage = useUsage(1);
  const talk = useHistory({ types: ['message.sent', 'owner.prompt', 'meeting.statement', 'task.reviewed'], last: 30 });
  const recent = useHistory({ types: ['task.status', 'task.submitted', 'decision.recorded', 'deliverable.added', 'inbox.answered'], last: 5 });

  const waiting = scoped.inbox.filter((i) => i.answer === null);
  const undelivered = scoped.commands.filter((c) => c.deliveredAt === null);
  const blocked = scoped.tasks.filter((x) => x.status === 'blocked');
  const agents = organization.agents
    .map((a) => { const l = agentLive(live, a.id); return { a, l, p: presenceAt(l, now) }; })
    .filter((x) => x.p !== 'offline')
    .sort((x, y) => ORDER[x.p] - ORDER[y.p] || (y.l.lastSeen ?? 0) - (x.l.lastSeen ?? 0));
  const working = agents.filter((x) => x.p === 'working' || x.p === 'waiting').length;
  const open = scoped.tasks.filter((x) => x.status !== 'done' && x.status !== 'backlog').sort((a, b) => TASK_ORDER[a.status] - TASK_ORDER[b.status] || b.updatedAt - a.updatedAt);
  const done = scoped.tasks.filter((x) => x.status === 'done').length;
  const meetings = Object.values(live.meetings);
  const flow = (talk.value ?? []).slice(-6).reverse();
  const feed = (recent.value ?? []).map((e) => ({ e, text: describeEvent(e) })).filter((x) => x.text).reverse();
  const report = usage.value;
  const tokensBy = new Map(report?.byAgent.map((b) => [b.key, totalTokens(b)]));
  const expected = waiting.length + blocked.length; // The owner's own undelivered message is not work expected from them

  return (
    <Screen title={t('Command Center')} description={t('What is happening right now and what is expected from you.')}>
      <div className="flex flex-col gap-4">
        <Panel>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <Stat label={t('Working agents')} value={working} hint={t('{active} active, team of {total}', { active: agents.length, total: organization.agents.length })} tone={working ? 'accent' : 'neutral'} />
            <Stat label={t('Open tasks')} value={open.length} hint={t('{n} completed', { n: done })} />
            <Stat label={t('Expected from you')} value={expected} tone={expected ? 'warning' : 'neutral'} hint={expected ? t('listed below') : t('nothing pending')} />
            <Stat label={t('Tokens (today)')} value={report ? fmtTokens(totalTokens(report.total)) : '—'} hint={report ? t('{n} output', { n: fmtTokens(report.total.output) }) : usage.failed ? t('unavailable') : t('loading')} />
            <Stat label={t('API equivalent')} value={report ? fmtUsd(report.total.costUsd) : '—'} hint={t('not an extra charge on your subscription')} />
          </div>
        </Panel>

        {expected > 0 && (
          <Panel title={t('Expected from you ({n})', { n: expected })} padded={false} className="border-warning/50">
            <ul className="max-h-56 divide-y divide-line overflow-y-auto">
              {waiting.map((i) => (
                <li key={i.id}>
                  <Row onClick={() => navigate('/decisions')}>
                    <CircleHelp size={16} className="shrink-0 text-warning" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{i.title}</span>
                    {i.recommendation && <span className="max-w-[40%] truncate text-sm text-muted">{t('Recommendation: {text}', { text: i.recommendation })}</span>}
                    {i.blocking && <Badge tone="warning">{t('Blocking work')}</Badge>}
                    <ArrowRight size={14} className="shrink-0 text-faint" aria-hidden />
                  </Row>
                </li>
              ))}
              {blocked.map((task) => <li key={task.id}><Row onClick={() => openTask(task.id)}><Badge tone="danger">{t('Blocked')}</Badge><span className="min-w-0 flex-1 truncate">{task.title}</span><span className="max-w-[40%] truncate text-sm text-muted">{task.blockedReason}</span></Row></li>)}
              {undelivered.map((c) => <li key={c.id}><Row><Badge tone="info">{t('Not delivered')}</Badge><span className="min-w-0 flex-1 truncate">{c.text}</span><span className="text-xs text-faint">{t('Will be delivered when the lead session opens')}</span></Row></li>)}
            </ul>
          </Panel>
        )}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Panel title={t('Live agent activity')} padded={false} actions={<More to="/team">{t('Organization')}</More>}>
              {agents.length === 0 ? (
                <EmptyState title={t('No active agents right now')} text={mode === 'live' ? t('The team appears here once the lead session opens and work starts.') : t('Nobody is active at this moment.')} />
              ) : (
                <ul className="divide-y divide-line">{agents.map(({ a, l, p }) => (
                  <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                    <StatusDot presence={p} />
                    <AgentChip id={a.id} size={28} className="w-40 shrink-0 text-sm font-medium" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm" title={l.activity?.summary}>{l.activity?.summary ?? presenceText(p)}</span>
                      <span className="truncate text-xs text-faint">{[configs?.[a.id]?.model, l.activity ? fmtDuration(now - l.activity.since) : null, tokensBy.has(a.id) ? t('{n} tokens', { n: fmtTokens(tokensBy.get(a.id) as number) }) : null].filter(Boolean).join(' · ')}</span>
                    </span>
                    {l.taskId && <button type="button" onClick={() => openTask(l.taskId as string)} className="shrink-0 rounded-sm font-mono text-xs text-muted hover:text-accent-text">{l.taskId}</button>}
                  </li>
                ))}</ul>
              )}
              {meetings.length > 0 && <ul className="divide-y divide-line border-t border-line">{meetings.map((m) => <li key={m.id}><Row onClick={() => navigate('/boardroom')}><Gavel size={16} className="text-muted" aria-hidden /><span className="min-w-0 flex-1 truncate">{t('Meeting: {title}', { title: m.title })}</span><span className="text-xs text-muted">{tn(m.participants.length, '{n} participant', '{n} participants')}</span></Row></li>)}</ul>}
            </Panel>

            <Panel title={t('Open tasks ({n})', { n: open.length })} padded={false} actions={<More to="/tasks">{t('Board')}</More>}>
              {open.length === 0 ? <EmptyState title={t('No open tasks')} /> : (
                <ul className="divide-y divide-line">{open.slice(0, 8).map((task) => (
                  <li key={task.id}><Row onClick={() => openTask(task.id)}>
                    <TaskStatusIcon status={task.status} />
                    <span className="min-w-0 flex-1 truncate text-sm">{task.title}</span>
                    <span className="shrink-0 text-xs text-muted">{task.assignee ? nameOf(task.assignee) : t('Unassigned')}</span>
                    <span className="w-20 shrink-0 text-right text-xs text-faint">{taskStatusLabel[task.status]}</span>
                  </Row></li>
                ))}</ul>
              )}
            </Panel>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Panel title={t('Resource usage (today)')} actions={<More to="/usage">{t('Details')}</More>}>
              {!report ? (usage.failed ? <p className="text-sm text-danger">{t('Could not load usage data.')}</p> : <Skeleton lines={4} />) : report.total.messages === 0 ? <p className="text-sm text-muted">{t('No token usage recorded today.')}</p> : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5"><h3 className="text-xs font-medium text-muted">{t('Model')}</h3><Bars label={t('Tokens by model')} items={report.byModel.map((b) => ({ key: b.key, name: modelName(b.key), value: totalTokens(b), text: `${fmtTokens(totalTokens(b))} · ${fmtUsd(b.costUsd)}` }))} /></div>
                  <div className="flex flex-col gap-1.5"><h3 className="text-xs font-medium text-muted">{t('Agent')}</h3><Bars label={t('Tokens by agent')} items={[...report.byAgent].sort((a, b) => totalTokens(b) - totalTokens(a)).slice(0, 4).map((b) => ({ key: b.key, name: nameOf(b.key), value: totalTokens(b), text: `${fmtTokens(totalTokens(b))} · ${t('{n} responses', { n: fmtNumber(b.messages) })}` }))} /></div>
                </div>
              )}
            </Panel>

            <Panel title={t('Agent-to-agent communication')} padded={false} actions={<More to="/chat">{t('Team Chat')}</More>}>
              {!talk.value ? (talk.failed ? <p className="p-4 text-sm text-danger">{t('Could not load the communication log.')}</p> : <Skeleton lines={4} className="p-4" />) : flow.length === 0 ? <EmptyState title={t('No messages yet')} /> : (
                <ul className="divide-y divide-line">{flow.map((e) => (
                  <li key={e.id} className="flex flex-col gap-0.5 px-3 py-2">
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <AgentChip id={e.actor} size={16} />
                      {e.target && <><ArrowRight size={12} aria-label={t('recipient')} /><AgentChip id={e.target} size={16} /></>}
                      <RelativeTime ts={e.ts} now={now} className="ml-auto shrink-0 text-faint" />
                    </span>
                    <span className="truncate text-sm">{e.type === 'message.sent' ? (e.data.summary ?? e.data.text) : e.type === 'owner.prompt' || e.type === 'meeting.statement' ? e.data.text : e.type === 'task.reviewed' ? `${e.task}: ${e.data.verdict === 'approve' ? t('approved') : t('revision requested')}. ${e.data.note}` : ''}</span>
                  </li>
                ))}</ul>
              )}
            </Panel>

            {feed.length > 0 && (
              <Panel title={t('Latest updates')} padded={false}>
                <ul className="divide-y divide-line">{feed.map(({ e, text }) => <li key={e.id} className="flex items-baseline gap-3 px-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate">{text}</span><RelativeTime ts={e.ts} now={now} className="shrink-0 text-xs text-faint" /></li>)}</ul>
              </Panel>
            )}
          </div>
        </div>
        {mode !== 'live' && <p className="text-xs text-faint">{t('This view is not live; it shows a recording or the sample scenario.')}{mode === 'replay' && ` ${t('Token and cost figures reflect the current record, not the replayed moment.')}`}</p>}
      </div>
    </Screen>
  );
}
