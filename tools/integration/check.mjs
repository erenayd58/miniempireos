/**
 * Checks what a real Claude Code run recorded (see tools/integration/prompt.txt). Read-only; makes no model calls.
 * node tools/integration/check.mjs [--db data/studio.db]
 * Exit code 0 when every required check passes. Real agent messaging (SendMessage) is reported separately from task comments.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

const root = path.resolve(import.meta.dirname, '..', '..');
const { values } = parseArgs({ options: { db: { type: 'string', default: path.join('data', 'studio.db') } } });
const db = new DatabaseSync(path.resolve(root, values.db), { readOnly: true });
const events = db.prepare('SELECT id, ts, type, actor, target, task, origin, data FROM events ORDER BY id').all().map((e) => ({ ...e, data: JSON.parse(e.data) }));
const created = events.filter((e) => e.type === 'task.created' && e.data.title === 'Hello doc').at(-1);
const id = created?.task;

const rows = [];
const check = (name, ok, detail = '', required = true) => rows.push({ name, ok, detail, required });

check('task created by the lead, assigned to builder', !!created && created.actor === 'lead' && created.data.assignee === 'builder', id ? `${id} by ${created.actor}` : 'no "Hello doc" task');
check('builder started the task', events.some((e) => e.type === 'task.status' && e.task === id && e.actor === 'builder' && e.data.to === 'in_progress'));
const submitted = events.find((e) => e.type === 'task.submitted' && e.task === id && e.actor === 'builder');
check('builder submitted it with docs/hello.md', !!submitted && submitted.data.files.includes('docs/hello.md'));
check('docs/hello.md exists on disk', fs.existsSync(path.join(root, 'docs', 'hello.md')));
check('builder was started as a team member', events.some((e) => e.type === 'agent.spawned' && e.target === 'builder') && events.some((e) => e.type === 'agent.start' && e.actor === 'builder'), 'agent.spawned + agent.start');
const tools = events.filter((e) => e.type === 'tool.end' && e.actor === 'builder').length;
check('builder activity was recorded (drives the 3D office)', tools >= 2, `${tools} tool events`);

const message = events.find((e) => e.type === 'message.sent' && e.data.native === true && /BUILDER_MESSAGE/.test(e.data.text));
const comments = events.filter((e) => e.type === 'task.comment');
check('REAL agent message (SendMessage -> message.sent, native)', !!message, message ? `${message.actor} -> ${message.target}: "${message.data.text}"` : 'no native message.sent event; builder may have had no SendMessage tool');
check('lead task comment is a separate event (task.comment)', comments.some((e) => e.actor === 'lead' && /LEAD_COMMENT/.test(e.data.text)), `${comments.length} comment(s)`);
check('the agent message is not a task comment', !comments.some((e) => /BUILDER_MESSAGE/.test(e.data.text)), 'no BUILDER_MESSAGE inside a task.comment');

for (const r of rows) console.log(`${r.ok ? 'PASS' : r.required ? 'FAIL' : 'WARN'}  ${r.name}${r.detail ? `  [${r.detail}]` : ''}`);
console.log(`\n${events.length} events in the database.`);
process.exit(rows.every((r) => r.ok || !r.required) ? 0 : 1);
