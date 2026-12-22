/**
 * SubagentStop: an agent's closing message reaches the lead by itself. In round one of a meeting, a participant who has
 * spoken must not carry their view to the lead that way, so a closing message that is long or repeats the statement is sent
 * back once with a request to end in one short sentence. The statement itself is already in the record.
 */
import { openDb } from '../core/db.ts';
import { repeats } from '../core/channels.ts';
import { meetingFor, openMeetingsOf } from '../core/queries.ts';
import { LEAD } from '../core/types.ts';
import { actorOf, logHookError, readInput } from './lib.ts';

/** A closing message longer than this is sent back during round one. */
export const SEALED_CLOSING_MAX = 160;

try {
  const i = readInput() as ReturnType<typeof readInput> & { stop_hook_active?: boolean };
  const actor = actorOf(i);
  if (!i.stop_hook_active && actor !== LEAD) {
    const db = openDb();
    const m = openMeetingsOf(db, actor).find((x) => meetingFor(x, null).sealed && x.statements.some((s) => s.actor === actor));
    db.close();
    const closing = i.last_assistant_message ?? '';
    const own = m ? m.statements.filter((s) => s.actor === actor).map((s) => `${s.text} ${s.details ?? ''}`) : [];
    if (m && (closing.length > SEALED_CLOSING_MAX || repeats(closing, own, 5))) {
      console.log(JSON.stringify({
        decision: 'block',
        reason: `Round one of "${m.title}" is still independent and your closing message goes to the lead. Do not restate your view; end your turn with one short sentence such as "I recorded my round-one view."`,
      }));
    }
  }
} catch (error) {
  logHookError(error);
}
process.exit(0);
