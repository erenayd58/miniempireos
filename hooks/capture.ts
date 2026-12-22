/** Records Claude Code events. Runs async, does not slow the session, and exits silently on error. */
import { append, getSetting, nextId, openDb, setSetting, tx, type NewEvent } from '../core/db.ts';
import { redact } from '../core/redact.ts';
import { OWNER, LEAD, type EventType } from '../core/types.ts';
import { actorOf, claimCommands, describeTool, formatCommands, ownerText, logHookError, readInput, resolveAgent, WAKER_KEY, type Waker } from './lib.ts';

const ts = Date.now();
try {
  const i = readInput();
  const db = openDb();
  const actor = actorOf(i);
  const project = getSetting<string | null>(db, 'activeProject', null);
  const currentTask = (db.prepare("SELECT id FROM tasks WHERE assignee = ? AND status = 'in_progress' ORDER BY updatedAt DESC LIMIT 1").get(actor) as { id: string } | undefined)?.id;
  const emit = <T extends EventType>(e: Pick<NewEvent<T>, 'type' | 'data'> & Partial<NewEvent<T>>) =>
    append(db, { actor, project, task: currentTask ?? null, session: i.session_id, origin: 'hook', ts, ...e } as NewEvent<T>);

  const tool = i.tool_name ?? '';
  const activity = describeTool(tool, i.tool_input);
  const call = i.tool_use_id ? { callId: i.tool_use_id } : {};

  let text: string | null;
  switch (i.hook_event_name) {
    case 'SessionEnd':
      emit({ type: 'session.end', task: null, data: i.reason ? { reason: i.reason } : {} });
      // The waiter process exits when it sees the key was cleared.
      if (getSetting<Waker | null>(db, WAKER_KEY, null)?.session === i.session_id) setSetting(db, WAKER_KEY, null);
      break;
    case 'SubagentStart': emit({ type: 'agent.start', data: { instance: i.agent_id } }); break;
    case 'TeammateIdle': emit({ type: 'agent.idle', data: { instance: i.agent_id } }); break;
    case 'SubagentStop':
      if (!i.agent_type) break; // Claude Code's own internal helpers
      emit({ type: 'agent.stop', data: { instance: i.agent_id, summary: redact(i.last_assistant_message ?? '', 1200) } });
      break;
    case 'Stop': emit({ type: 'agent.idle', data: {} }); break;
    case 'PermissionRequest': emit({ type: 'agent.waiting', data: { reason: `waiting for permission: ${activity.summary}` } }); break;
    case 'PreToolUse': emit({ type: 'tool.start', data: { tool, ...activity, ...call } }); break;
    case 'PostToolUseFailure': emit({ type: 'tool.fail', data: { tool, category: activity.category, summary: activity.summary, ...call } }); break;
    case 'PostToolUse': {
      emit({ type: 'tool.end', data: { tool, ...activity, ...call, ...(i.duration_ms ? { ms: i.duration_ms } : {}) } });
      const input = i.tool_input ?? {};
      if (tool === 'SendMessage' && typeof input.message === 'string' && input.message) {
        emit({ type: 'message.sent', target: resolveAgent(String(input.to)), data: { text: redact(input.message, 8000), native: true, ...call, ...(typeof input.summary === 'string' ? { summary: redact(input.summary, 200) } : {}) } });
      }
      if (tool === 'Agent') {
        const agent = resolveAgent(String(input.subagent_type ?? 'general-purpose'));
        emit({ type: 'agent.spawned', target: agent, data: { agent, ...call, description: redact(String(input.description ?? ''), 200), ...(typeof input.model === 'string' ? { model: input.model } : {}) } });
      }
      break;
    }
    case 'TaskCreated':
      tx(db, () => emit({ type: 'task.created', task: nextId(db, 'T'), data: { title: i.task_subject ?? 'Task', priority: 'normal', status: 'todo', deps: [], nativeId: `${i.session_id}:${i.task_id}`, ...(i.task_description ? { description: i.task_description } : {}) } }));
      break;
    case 'TaskCompleted': {
      const t = db.prepare("SELECT id, status FROM tasks WHERE nativeId = ? AND status <> 'done'").get(`${i.session_id}:${i.task_id}`) as { id: string; status: 'todo' } | undefined;
      if (t) emit({ type: 'task.status', task: t.id, data: { from: t.status, to: 'done' } });
      break;
    }
    case 'UserPromptSubmit':
      if (actor !== LEAD) break;
      emit({ type: 'agent.start', data: {} });
      text = ownerText(i.prompt ?? '');
      if (text) emit({ type: 'owner.prompt', actor: OWNER, target: LEAD, task: null, data: { text } });
      break;
  }

  if (actor === LEAD && i.hook_event_name === 'PostToolUse') {
    const commands = claimCommands(db, 'PostToolUse', i.session_id);
    if (commands.length) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: formatCommands(commands) } }));
  }
  db.close();
} catch (error) {
  logHookError(error);
}
process.exit(0);
