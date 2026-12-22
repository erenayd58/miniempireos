/** Gives the lead the studio status at session start and any pending UI messages on every owner prompt. */
import { append, openDb } from '../core/db.ts';
import { brief } from '../core/brief.ts';
import { LEAD } from '../core/types.ts';
import { actorOf, claimCommands, formatCommands, logHookError, readInput } from './lib.ts';

try {
  const i = readInput();
  const parts: string[] = [];
  if (actorOf(i) === LEAD) {
    const db = openDb();
    if (i.hook_event_name === 'SessionStart') {
      append(db, { type: 'session.start', actor: LEAD, session: i.session_id, origin: 'hook', data: { source: i.source ?? 'startup', ...(i.model ? { model: i.model } : {}) } });
      parts.push(brief(db));
    }
    const commands = claimCommands(db, i.hook_event_name, i.session_id);
    if (commands.length) parts.push(formatCommands(commands));
    db.close();
  }
  if (parts.length) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: i.hook_event_name, additionalContext: parts.join('\n\n') } }));
} catch (error) {
  logHookError(error);
}
process.exit(0);
