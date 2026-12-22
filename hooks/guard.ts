/** Checks Agent, SendMessage and studio CLI calls: the concurrent-agent limit and identity correctness. */
import { openDb } from '../core/db.ts';
import { hasWork, limits, meetingFor, meetingMessageCount, openMeetingsOf, runningAgents } from '../core/queries.ts';
import { repeats } from '../core/channels.ts';
import { LEAD } from '../core/types.ts';
import { actorOf, logHookError, readInput, resolveAgent } from './lib.ts';
import { studioCalls } from './studio-calls.ts';

const deny = (reason: string): never => {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
  process.exit(0);
};

try {
  const i = readInput();
  const actor = actorOf(i);
  const input = i.tool_input ?? {};

  if (i.tool_name === 'Agent' || (i.tool_name === 'SendMessage' && typeof input.message === 'string')) {
    const spawning = i.tool_name === 'Agent';
    const target = resolveAgent(String(spawning ? (input.subagent_type ?? 'general-purpose') : input.to));
    if (spawning && !target.startsWith('ext:') && !input.name) deny(`Roster specialists must be started as real team members: set name to "${target}".`);
    const db = openDb();
    const active = runningAgents(db, i.session_id);
    const alreadyRunning = active.includes(target);
    const running = active.filter((a) => a !== LEAD && a !== target);
    const max = limits(db).maxConcurrentAgents;
    const idle = spawning && !target.startsWith('ext:') && !hasWork(db, target);
    if (!spawning) meetingRules(db, actor, target, String(input.message));
    db.close();
    if (idle) deny(`${target} has no open task, pending review or meeting in progress. Create a task first.`);
    // Messaging the lead adds no specialist; messaging one that is already running wakes no new one.
    const wakes = target !== LEAD && !target.startsWith('ext:') && !alreadyRunning;
    if (!spawning && wakes && running.length >= max) deny(`${target} is idle; this message would push concurrent specialists above the limit of ${max}. Leave the note on the task with "task comment"; the lead relays it when a slot frees up.`);
    if (spawning && running.length >= max) deny(`At most ${max} specialists can run at once. Running now: ${running.join(', ')}. Wait for one to finish.`);
  }

  // Only real calls of the studio CLI are checked, not commands that merely mention it (see studio-calls.ts).
  const command = typeof input.command === 'string' ? input.command : '';
  for (const call of studioCalls(command)) {
    const wrong = call.claimed.find((c) => c !== actor);
    if (wrong) deny(`The studio record cannot be written on behalf of another agent. Your id: ${actor}, in the command: ${wrong}.`);
    if (actor !== LEAD && call.claimed.length === 0) deny(`Add --as ${actor} to the studio command.`);
  }
} catch (error) {
  logHookError(error);
}
process.exit(0);

/**
 * Meetings: round one stays independent until every participant has spoken. Participants do not message each other yet, someone
 * who has spoken does not report their view to the lead (it is in the record), and the lead does not pass on another participant's
 * words. After that, each person has a ceiling of messages per meeting; it is a limit, not a target.
 */
function meetingRules(db: ReturnType<typeof openDb>, actor: string, target: string, message: string): void {
  for (const m of openMeetingsOf(db, actor)) {
    const sealed = meetingFor(m, null).sealed;
    const inIt = target === LEAD || m.participants.includes(target);
    if (!inIt) continue;
    if (actor === LEAD) {
      const others = m.statements.filter((s) => s.actor !== target && s.actor !== LEAD).map((s) => `${s.text} ${s.details ?? ''}`);
      if (sealed && repeats(message, others)) deny(`Round one of "${m.title}" is still independent: this message repeats another participant's view. Ask for their own view without passing on anyone else's.`);
      continue;
    }
    if (sealed && target !== LEAD) deny(`Round one of "${m.title}" is still independent: participants write to each other once everyone has spoken.`);
    if (sealed && m.statements.some((s) => s.actor === actor)) deny(`Your view in "${m.title}" is recorded and the lead sees that you spoke. Do not repeat it in a message before everyone has spoken; end your turn with one short sentence.`);
    const max = limits(db).maxMeetingMessages;
    if (meetingMessageCount(db, m, actor) >= max) deny(`You have used all ${max} messages for "${m.title}". Leave the rest to the lead's summary.`);
  }
}
