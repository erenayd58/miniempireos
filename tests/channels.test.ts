import { describe, expect, it } from 'vitest';
import { conversation, foldCommands, meetingOf, meetingThread, messageLines, repeats } from '../core/channels.ts';
import { LEAD, OWNER, type Meeting, type StudioEvent } from '../core/types.ts';

let n = 0;
const ev = (type: string, actor: string, data: Record<string, unknown> = {}, extra: Partial<StudioEvent> = {}): StudioEvent =>
  ({ id: ++n, ts: n * 1000, type, actor, origin: 'hook', project: 'p', data, ...extra }) as unknown as StudioEvent;
const msg = (from: string, to: string, text: string) => ev('message.sent', from, { text, native: true }, { target: to });

/** The shape of a real two-person meeting: spawn, statement, "I recorded it" notice, turn report, lead's next question. */
function meetingRun() {
  n = 0;
  const events = [
    ev('agent.start', 'strategist'),
    ev('meeting.statement', 'strategist', { meetingId: 'M-1', stance: 'support', text: 'Partly yes.' }),
    msg('strategist', LEAD, 'I wrote my round-one view to M-1: partly yes, the record-backed office is the strongest part.'),
    ev('agent.stop', 'strategist', { summary: 'Round one written.\n\n- strongest: records\n- gap: no outside users' }),
    ev('agent.start', 'critic'),
    ev('meeting.statement', 'critic', { meetingId: 'M-1', stance: 'object', text: 'No outside evidence.' }),
    msg('critic', LEAD, 'Round one written as an objection: no outside evidence.'),
    ev('agent.stop', 'critic', { summary: 'done' }),
    msg(LEAD, 'strategist', 'Round two is open. Read the objection and answer it: `node cli/studio.ts meeting show M-1`.'),
    ev('agent.start', 'strategist'),
    msg('strategist', LEAD, 'Which threshold would count as people using it, in your view?'),
  ];
  const meeting: Meeting = {
    id: 'M-1', project: 'p', title: 'Release', agenda: null, room: 'board', participants: [LEAD, 'strategist', 'critic'], startedAt: 0,
    endedAt: null, outcome: null, rationale: null,
    statements: [
      { id: 2, actor: 'strategist', stance: 'support', text: 'Partly yes.', ts: 2000 },
      { id: 6, actor: 'critic', stance: 'object', text: 'No outside evidence.', ts: 6000 },
      { id: 20, actor: 'critic', stance: 'alternative', text: 'Fair point, Ada.', replyTo: 2, ts: 20_000 },
    ],
  };
  return { events, meeting };
}

describe('messageLines', () => {
  it('moves "I recorded it" notices and turn reports to the log and keeps real messages in the conversation', () => {
    const { events } = meetingRun();
    const lines = messageLines(events);
    const kind = (text: string) => lines.find((l) => l.text.startsWith(text))?.kind;
    expect(kind('I wrote my round-one view')).toBe('notice');
    expect(kind('Round one written as')).toBe('notice');
    expect(kind('Round one written.')).toBe('report');
    expect(kind('Round two is open')).toBe('talk');
    expect(kind('Which threshold')).toBe('talk');
  });

  it('keeps a message with a question, a long unnamed one, or one with no record in the turn in the conversation', () => {
    n = 0;
    const lines = messageLines([
      ev('agent.start', 'a'), ev('meeting.statement', 'a', { meetingId: 'M-1', stance: 'info', text: 'x' }),
      msg('a', LEAD, 'Recorded. Should I also check the pricing?'),
      ev('agent.start', 'b'), ev('task.submitted', 'b', { summary: 's', files: [] }, { task: 'T-1' }),
      msg('b', LEAD, 'x'.repeat(400)),
      ev('agent.start', 'c'), msg('c', LEAD, 'Short note with no record behind it.'),
    ]);
    expect(lines.map((l) => l.kind)).toEqual(['talk', 'talk', 'talk']);
  });

  it('treats only the first message after a record as a possible notice', () => {
    n = 0;
    const lines = messageLines([
      ev('agent.start', 'a'), ev('meeting.statement', 'a', { meetingId: 'M-1', stance: 'info', text: 'x' }),
      msg('a', 'b', 'Your numbers look off by a factor of ten.'),
      msg('a', LEAD, 'Done.'),
    ]);
    expect(lines.map((l) => l.kind)).toEqual(['talk', 'talk']);
  });

  it('accepts a submission notice to the task reviewer, and a longer notice that names the record', () => {
    n = 0;
    const lines = messageLines([
      ev('task.created', LEAD, { title: 't', priority: 'normal', status: 'todo', deps: [], reviewer: 'qa' }, { task: 'T-4' }),
      ev('agent.start', 'dev'), ev('task.submitted', 'dev', { summary: 's', files: [] }, { task: 'T-4' }),
      msg('dev', 'qa', 'T-4 is submitted. ' + 'The checks passed. '.repeat(20)),
      ev('agent.start', 'dev'), ev('task.submitted', 'dev', { summary: 's', files: [] }, { task: 'T-4' }),
      msg('dev', 'designer', 'Submitted.'),
    ]);
    expect(lines.map((l) => l.kind)).toEqual(['notice', 'talk']);
  });

  it('links a reply only when the sender woke after the message, it was the latest one received, and it was unanswered', () => {
    const { events } = meetingRun();
    const lines = messageLines(events);
    const question = lines.find((l) => l.text.startsWith('Which threshold'))!;
    const prompt = lines.find((l) => l.text.startsWith('Round two is open'))!;
    expect(question.replyTo).toBe(prompt.key);
    // The lead's message is not a reply to the notice: the lead had no turn start between them in this record.
    expect(prompt.replyTo).toBeUndefined();
  });

  it('never links a reply to a notice or a turn report, which live in the log', () => {
    n = 0;
    const lines = messageLines([
      ev('agent.start', 'a'), ev('meeting.statement', 'a', { meetingId: 'M-1', stance: 'info', text: 'x' }),
      msg('a', LEAD, 'I wrote my view to M-1.'), ev('agent.start', LEAD), msg(LEAD, 'a', 'Round two is open; answer the objection.'),
    ]);
    expect(lines[0]!.kind).toBe('notice');
    expect(lines[1]!.replyTo).toBeUndefined();
  });

  it('draws no reply link when another message arrived in between or the sender did not start a new turn', () => {
    n = 0;
    const lines = messageLines([
      msg('a', 'b', 'First.'), msg('c', 'b', 'Unrelated.'), ev('agent.start', 'b'), msg('b', 'a', 'Answer?'),
      msg('d', 'e', 'Hi e.'), msg('e', 'd', 'No new turn, so not a known reply.'),
    ]);
    expect(lines.every((l) => l.replyTo === undefined)).toBe(true);
  });

  it('treats the owner prompt as conversation and as the latest message the lead received', () => {
    n = 0;
    const lines = messageLines([ev('owner.prompt', OWNER, { text: 'Start the review.' }, { target: LEAD }), ev('agent.start', LEAD), msg(LEAD, OWNER, 'On it.')]);
    expect(lines[0]!.kind).toBe('talk');
    expect(lines[1]!.replyTo).toBe(lines[0]!.key);
  });
});

describe('meetings', () => {
  it('links messages between participants while the meeting is open, never when two open meetings both fit', () => {
    const { meeting } = meetingRun();
    expect(meetingOf({ from: LEAD, to: 'strategist', ts: 5, project: 'p' }, [meeting])).toBe('M-1');
    expect(meetingOf({ from: 'strategist', to: 'outsider', ts: 5, project: 'p' }, [meeting])).toBeUndefined();
    expect(meetingOf({ from: LEAD, to: 'strategist', ts: 5, project: 'p' }, [meeting, { ...meeting, id: 'M-2' }])).toBeUndefined();
    expect(meetingOf({ from: LEAD, to: 'strategist', ts: 5, project: 'p' }, [{ ...meeting, endedAt: 1 }])).toBeUndefined();
  });

  it('splits round one from the discussion and keeps notices out of both', () => {
    const { events, meeting } = meetingRun();
    const { talk, log } = conversation(events, [meeting]);
    const thread = meetingThread(meeting, talk);
    expect(thread.opening.map((l) => l.from)).toEqual(['strategist', 'critic']);
    expect(thread.discussion.map((l) => l.text.slice(0, 12))).toEqual(['Round two is', 'Which thresh', 'Fair point, ']);
    expect(thread.discussion.at(-1)!.replyTo).toBe('e2');
    expect(log.map((l) => l.kind)).toEqual(['notice', 'report', 'notice', 'report']);
  });
});

describe('repeats', () => {
  it('spots a run of words copied from a view, ignoring case and punctuation', () => {
    expect(repeats('As she said, the record backed office is the strongest part.', ['The record-backed office is the strongest part of it.'], 6)).toBe(true);
    expect(repeats('Please give your own view on the release.', ['The record-backed office is the strongest part of it.'], 6)).toBe(false);
    expect(repeats('short', ['short'], 6)).toBe(false);
  });
});

describe('foldCommands', () => {
  it('moves commands out of the prose and leaves other code alone', () => {
    const r = foldCommands('Read it with `node cli/studio.ts meeting show M-1`, then write `meeting say M-1 support --text "..."`. The file is `notes.md`.');
    expect(r.commands).toEqual(['node cli/studio.ts meeting show M-1', 'meeting say M-1 support --text "..."']);
    expect(r.text).toBe('Read it with \uE0000\uE001, then write \uE0001\uE001. The file is `notes.md`.');
    const block = foldCommands('Run:\n```sh\nnpm test\n```\nDone.');
    expect(block.commands).toEqual(['npm test']);
    expect(foldCommands('```ts\nconst a = 1;\n```').commands).toEqual([]);
  });
});
