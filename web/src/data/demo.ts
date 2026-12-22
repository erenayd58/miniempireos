import type { UsageBucket, UsageReport } from '@core/api.ts';
import { DEFAULT_COMMUNICATION } from '@core/communication.ts';
import { DEFAULT_WORKFLOW } from '@core/workflow.ts';
import type { EventData, EventType, StudioEvent } from '@core/types.ts';
import { DEMO_ORGANIZATION as organization } from './org.ts';
import { emptyData, type StudioData } from './project.ts';
import { t } from '@/i18n/index.ts';

/**
 * Demo scenario. Generated in memory only; never touches the network and cannot write to the database.
 * Follows a fictional venture through tasks, messages, a meeting, an objection, a revision and an approval.
 * Events use the real event schema, so they pass through the same code as live and replay modes.
 * Text goes through t() at creation time, so the scenario follows the current language.
 */
const PROJECT = 'demo-coffee';
const LEAD = 'lead';
const OWNER = 'owner';
const REPORT_PATH = 'projects/demo-coffee/market.md';

export interface Demo {
  events: StudioEvent[];
  from: number;
  to: number;
  base: StudioData;
  usage: UsageReport;
  files: Record<string, string>;
}

export function createDemo(start = Date.now()): Demo {
  const report = `${t('# Market summary (demo)')}

${t('This file belongs to the demo scenario only.')}

- ${t('Target audience: home filter-coffee drinkers who go through more than 3 bags a week.')}
- ${t('Competitors: two local roasters offer subscriptions; neither allows a flexible pause.')}
- ${t('Assumption: willingness to pay over $20 a month. Not validated.')}
`;
  const lowPrice = t('$15 per month');
  const highPrice = t('$22 per month');
  const prompt = t('Let us evaluate a flexible subscription idea for home filter-coffee drinkers.');
  const events: StudioEvent[] = [];
  let id = 0;
  const at = (s: number) => start + s * 1000;
  const add = <T extends EventType>(s: number, type: T, actor: string, data: EventData[T], extra: { target?: string; task?: string; project?: string | null } = {}) => {
    const { project = PROJECT, ...rest } = extra;
    events.push({ id: ++id, ts: at(s), type, actor, ...rest, ...(project ? { project } : {}), session: 'demo', origin: 'system', data } as StudioEvent);
  };
  const tool = (s: number, actor: string, category: EventData['tool.start']['category'], summary: string, ms = 4000, file?: string) => {
    const callId = `c${id + 1}`;
    add(s, 'tool.start', actor, { tool: category, category, summary, callId, ...(file ? { file } : {}) });
    add(s + ms / 1000, 'tool.end', actor, { tool: category, category, summary, callId, ms, ...(file ? { file } : {}) });
  };
  const say = (s: number, from: string, to: string, text: string) => add(s, 'message.sent', from, { text, summary: text.slice(0, 60), native: true }, { target: to });
  const status = (s: number, actor: string, task: string, from: EventData['task.status']['from'], to: EventData['task.status']['to'], note?: string) =>
    add(s, 'task.status', actor, { from, to, ...(note ? { note } : {}) }, { task, target: actor });

  add(0, 'session.start', 'system', { source: 'demo' }, { project: null });
  add(1, 'project.created', LEAD, { name: t('Demo: Flexible Coffee Subscription'), slug: PROJECT, summary: t('A fictional scenario. Not a real record.'), kind: 'project' });
  add(2, 'project.selected', LEAD, {} as EventData['project.selected']);
  add(3, 'owner.prompt', OWNER, { text: prompt });
  add(3, 'command.queued', OWNER, { commandId: 'k1', text: prompt });
  add(5, 'command.delivered', 'system', { commandId: 'k1', via: 'demo' });
  add(6, 'agent.start', LEAD, {});
  tool(7, LEAD, 'planning', t('Planning the tasks'), 3000);

  add(11, 'task.created', LEAD, { title: t('Market and competitor scan'), description: t('Identify the target audience and the local competitors.'), assignee: 'market-research-analyst', reviewer: 'devils-advocate', priority: 'high', status: 'todo', deps: [], acceptance: t('At least three sources, with confidence levels marked.') }, { task: 'D-1' });
  add(12, 'task.created', LEAD, { title: t('Unit economics draft'), assignee: 'financial-analyst', reviewer: 'investment-analyst', priority: 'normal', status: 'todo', deps: ['D-1'], acceptance: t('Margin per bag and the effect of pausing.') }, { task: 'D-2' });
  add(13, 'task.created', LEAD, { title: t('Product outline for the subscription flow'), assignee: 'product-manager', reviewer: LEAD, priority: 'normal', status: 'backlog', deps: [], acceptance: t('A three-screen flow.') }, { task: 'D-3' });
  for (const [s, agent, d] of [[14, 'market-research-analyst', t('Market scan')], [15, 'financial-analyst', t('Economics draft')]] as const)
    add(s, 'agent.spawned', LEAD, { agent, description: d, model: 'sonnet' }, { target: agent });
  add(16, 'agent.start', 'market-research-analyst', {});
  status(16, 'market-research-analyst', 'D-1', 'todo', 'in_progress');
  say(17, LEAD, 'market-research-analyst', t('D-1 is yours. Find the local competitors and their prices.'));
  tool(19, 'market-research-analyst', 'research', t('Looking up competitor subscription prices'), 9000);
  tool(30, 'market-research-analyst', 'reading', t('Reading a competitor campaign page'), 5000);
  tool(37, 'market-research-analyst', 'coding', t('Writing the market summary'), 7000, REPORT_PATH);

  add(46, 'research.added', 'market-research-analyst', { researchId: 'R-1', title: t('Local competitors do not offer a flexible pause'), summary: t('Both roasters reviewed only let customers cancel the subscription.'), confidence: 'medium', verified: true, kind: 'finding', sources: [{ title: t('Competitor A, subscription page'), url: 'https://example.com/a' }, { title: t('Competitor B, FAQ'), url: 'https://example.com/b' }], path: REPORT_PATH }, { task: 'D-1' });
  add(47, 'deliverable.added', 'market-research-analyst', { deliverableId: 'T-1', title: t('Market summary'), path: REPORT_PATH, kind: 'report' }, { task: 'D-1' });
  add(48, 'task.submitted', 'market-research-analyst', { summary: t('Market summary ready with three sources. Willingness to pay is not validated.'), files: [REPORT_PATH] }, { task: 'D-1' });
  status(48, 'market-research-analyst', 'D-1', 'in_progress', 'review');
  add(49, 'agent.idle', 'market-research-analyst', {});

  add(52, 'agent.spawned', LEAD, { agent: 'devils-advocate', description: t('Review of D-1'), model: 'sonnet' }, { target: 'devils-advocate' });
  add(53, 'agent.start', 'devils-advocate', {});
  tool(54, 'devils-advocate', 'reading', t('Reviewing the market summary'), 6000);
  add(62, 'task.reviewed', 'devils-advocate', { verdict: 'revise', note: t('Only two sources really contain prices; willingness to pay must be marked as an assumption.'), revision: 1 }, { task: 'D-1' });
  status(62, 'devils-advocate', 'D-1', 'review', 'in_progress', t('Revision requested'));
  say(63, 'devils-advocate', 'market-research-analyst', t('Separate willingness to pay as an assumption and make the price sources clear.'));
  add(64, 'agent.idle', 'devils-advocate', {});

  add(66, 'agent.start', 'market-research-analyst', {});
  tool(67, 'market-research-analyst', 'research', t('Looking for a third price source'), 8000);
  tool(77, 'market-research-analyst', 'coding', t('Revising the summary'), 6000, REPORT_PATH);
  add(85, 'task.submitted', 'market-research-analyst', { summary: t('Three price sources; willingness to pay marked as an assumption.'), files: [REPORT_PATH] }, { task: 'D-1' });
  status(85, 'market-research-analyst', 'D-1', 'in_progress', 'review');
  add(87, 'task.reviewed', 'devils-advocate', { verdict: 'approve', note: t('Sources are sufficient and the assumption is clearly separated.'), revision: 1 }, { task: 'D-1' });
  status(87, 'devils-advocate', 'D-1', 'review', 'done');
  add(88, 'agent.idle', 'market-research-analyst', {});

  add(90, 'agent.start', 'financial-analyst', {});
  status(90, 'financial-analyst', 'D-2', 'todo', 'in_progress');
  tool(91, 'financial-analyst', 'coding', t('Calculating unit economics'), 8000);
  add(100, 'risk.added', 'financial-analyst', { riskId: 'K-1', title: t('Demand for pausing could erode the margin'), impact: 'high', likelihood: 'medium', mitigation: t('Limit pausing to once a month.') });
  add(102, 'experiment.added', 'financial-analyst', { experimentId: 'E-1', hypothesis: t('20% of users will use pausing in the first three months.'), success: t('Margin does not fall below 35%.'), method: t('Waitlist signup page') });
  add(104, 'agent.waiting', 'financial-analyst', { reason: t('Waiting for the owner to decide the price range') });
  add(104, 'inbox.asked', 'financial-analyst', { inboxId: 'I-1', title: t('Which starting price range should we use?'), context: t('The numbers work in both ranges. The low price grows faster; the high price protects the margin.'), options: [lowPrice, highPrice], recommendation: highPrice, blocking: true });

  add(108, 'meeting.started', LEAD, { meetingId: 'M-1', title: t('Price and pause decision'), room: 'board', participants: [LEAD, 'financial-analyst', 'market-research-analyst', 'devils-advocate'], agenda: t('Balancing flexible pausing against margin') });
  const name = (agent: string) => organization.agents.find((a) => a.id === agent)?.name ?? agent;
  add(112, 'meeting.statement', 'financial-analyst', { meetingId: 'M-1', stance: 'support', text: t('At $22 a month the margin holds if pausing stays limited.') });
  add(113, 'agent.stop', 'financial-analyst', { summary: t('I recorded my round-one view.') });
  add(118, 'meeting.statement', 'devils-advocate', { meetingId: 'M-1', stance: 'object', text: t('Willingness to pay is not validated. If the first trials at $22 fail, we would reach the wrong conclusion.') });
  const objection = id;
  add(124, 'meeting.statement', 'market-research-analyst', { meetingId: 'M-1', stance: 'alternative', text: t('Let us test both prices side by side on the waitlist page.') });
  say(126, LEAD, 'devils-advocate', t('{name}, would a side-by-side price test answer your objection, or is something still missing?', { name: name('devils-advocate') }));
  add(127, 'agent.start', 'devils-advocate', {});
  say(128, 'devils-advocate', LEAD, t('It would, if we write down the threshold before the test starts. Otherwise we will read whatever comes out as a win.'));
  add(129, 'agent.start', 'financial-analyst', {});
  add(130, 'meeting.statement', 'financial-analyst', { meetingId: 'M-1', stance: 'support', text: t('Fair point, {name}. I will put the margin threshold into the experiment before we launch it.', { name: name('devils-advocate') }), replyTo: objection });
  add(133, 'meeting.statement', LEAD, { meetingId: 'M-1', stance: 'info', text: t('Then we test both prices for two weeks, with the threshold written down first.') });
  add(136, 'meeting.ended', LEAD, { meetingId: 'M-1', outcome: t('Both prices will be tested on the waitlist page.'), rationale: t('Do not commit to a single price before the assumption is validated.') });
  add(137, 'decision.recorded', LEAD, { decisionId: 'D-K1', title: t('Price test'), choice: t('Test both prices side by side'), rationale: t('Willingness to pay is not validated yet.'), alternatives: [t('Start at $15 per month'), t('Start at $22 per month')], meetingId: 'M-1' });

  add(142, 'inbox.answered', OWNER, { inboxId: 'I-1', answer: highPrice, note: t('Make this the priority in the test.') });
  add(143, 'agent.start', 'financial-analyst', {});
  tool(144, 'financial-analyst', 'coding', t('Updating the economics draft'), 7000);
  add(153, 'task.submitted', 'financial-analyst', { summary: t('Two price scenarios and the effect of pausing calculated.'), files: [] }, { task: 'D-2' });
  status(153, 'financial-analyst', 'D-2', 'in_progress', 'review');
  add(155, 'agent.idle', 'financial-analyst', {});
  add(156, 'lesson.added', LEAD, { lessonId: 'L-1', text: t('Do not lock into one number before the price assumption is validated; test it cheaply with a waitlist page.'), scope: 'company' });
  add(158, 'handoff.saved', LEAD, { summary: t('Market scan is done; the price test is waiting on a signup page.'), next: [t('Build the signup page'), t('Publish both prices')] });
  add(160, 'agent.idle', LEAD, {});

  const from = at(0);
  const to = at(165);
  const org = organization.agents;
  const usageFor = (key: string, weight: number): UsageBucket => ({ key, input: 42_000 * weight, output: 9_000 * weight, cacheRead: 310_000 * weight, cacheWrite: 28_000 * weight, costUsd: Math.round(0.9 * weight * 100) / 100, messages: 18 * weight });
  const buckets = [...org.slice(0, 5).map((a, i) => usageFor(a.id, 5 - i))];
  const total = buckets.reduce<UsageBucket>((sum, b) => ({ key: 'total', input: sum.input + b.input, output: sum.output + b.output, cacheRead: sum.cacheRead + b.cacheRead, cacheWrite: sum.cacheWrite + b.cacheWrite, costUsd: sum.costUsd + b.costUsd, messages: sum.messages + b.messages }), { key: 'total', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, messages: 0 });
  const usage: UsageReport = {
    from, to, total, byDay: [{ ...total, key: new Date(start).toISOString().slice(0, 10) }], byModel: [{ ...total, key: 'claude-sonnet-5-5' }], byAgent: buckets,
    activeMs: Object.fromEntries(buckets.map((b, i) => [b.key, (5 - i) * 60_000])), unpriced: [],
  };

  const base = emptyData({
    organization,
    agentConfigs: Object.fromEntries(org.map((a) => [a.id, { model: 'sonnet', effort: 'medium', tools: null }])),
    limits: { maxConcurrentAgents: 4, maxRevisions: 2, maxMeetingMessages: 6, dailyTokenBudget: null },
    communication: DEFAULT_COMMUNICATION,
    workflow: DEFAULT_WORKFLOW,
    integration: { hooks: true, transcripts: true, wake: true },
  });
  return { events, from, to, base, usage, files: { [REPORT_PATH]: report } };
}
