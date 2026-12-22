/**
 * Waits in the background while the lead is idle. If the owner sends a message or decision from the UI,
 * it exits with code 2; Claude Code then wakes the idle session (asyncRewake).
 *
 * It makes no model calls while waiting, only checks whether the local database changed.
 * One waiter per machine: a new one waits for the old one to exit. Ends when the session or Claude Code closes.
 */
import { openDb, getSetting, setSetting, tx } from '../core/db.ts';
import { claimCommands, formatCommands, isAlive, logHookError, readInput, WAKER_KEY, type Waker } from './lib.ts';

const POLL_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

try {
  const i = readInput();
  const owner = Number(process.env.CLAUDE_PID) || process.ppid;
  if (i.agent_id || !isAlive(owner)) process.exit(0);

  const db = openDb();
  const previous = tx(db, () => {
    const before = getSetting<Waker | null>(db, WAKER_KEY, null);
    setSetting(db, WAKER_KEY, { pid: process.pid, session: i.session_id } satisfies Waker);
    return before;
  });
  const mine = () => getSetting<Waker | null>(db, WAKER_KEY, null)?.pid === process.pid;
  for (let waited = 0; previous && previous.pid !== process.pid && isAlive(previous.pid) && waited < POLL_MS * 2; waited += 100) await sleep(100);

  const version = db.prepare('PRAGMA data_version');
  let seen: unknown;
  while (isAlive(owner)) {
    const current = version.get()?.data_version;
    if (current !== seen) {
      seen = current;
      if (!mine()) process.exit(0);
      const commands = claimCommands(db, 'wake', i.session_id);
      if (commands.length) {
        setSetting(db, WAKER_KEY, null);
        process.stderr.write(formatCommands(commands));
        process.exit(2);
      }
    }
    await sleep(POLL_MS);
  }
  if (mine()) setSetting(db, WAKER_KEY, null);
} catch (error) {
  logHookError(error);
}
process.exit(0);
