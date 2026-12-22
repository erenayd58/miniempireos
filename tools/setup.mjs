// Creates your organization from a template.   npm run setup [-- --template <id>] [--force] [--list]
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { applyTemplate, listTemplates } from '../core/template-store.ts';
import { organizationExists } from '../core/org-store.ts';

const root = path.resolve(import.meta.dirname, '..');
const { values } = parseArgs({ options: { template: { type: 'string', short: 't' }, force: { type: 'boolean' }, list: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' } } });
const templates = listTemplates(root);

if (values.list) {
  for (const t of templates) console.log(`${t.id.padEnd(16)} ${String(t.agents).padStart(2)} agents  ${t.description}`);
  process.exit(0);
}
if (organizationExists(root) && !values.force) {
  console.log('An organization already exists. Run `npm run setup -- --force --template <id>` to replace it (a backup is kept).');
  process.exit(0);
}
let id = values.template;
if (!id) {
  id = 'software-team';
  if (process.stdin.isTTY && !values.yes) {
    templates.forEach((t, i) => console.log(`  ${i + 1}. ${t.name} (${t.agents} agents) - ${t.description}`));
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`Pick a template [1-${templates.length}] (Enter = ${id}): `)).trim();
    rl.close();
    if (answer) id = templates[Number(answer) - 1]?.id ?? answer;
  }
}
try {
  const info = applyTemplate(root, id, { force: values.force });
  console.log(`Created "${info.name}" with ${info.agents} agents.${process.env.AGENT_OFFICE_STARTING ? "" : " Start the app with: npm start"}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
