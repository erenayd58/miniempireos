/**
 * File-backed organization store. Two files per agent keep Claude Code and the app in sync:
 *   company/organization.json     profiles, departments, owner
 *   .claude/agents/<id>.md        model, effort, tools and the system prompt (what Claude Code reads)
 * Every write goes through a temp file and a rename, and the organization is validated before it is saved.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  COORDINATION_TOOLS, LEAD_ID, OrgError, isElevated, parseAgentFile, renderAgentFile, validateDefinition, validateDepartment, validateId, validateOrganization, validateProfile,
  type AgentDefinition, type AgentRecord,
} from './org.ts';
import { applyCommunicationBlock, DEFAULT_COMMUNICATION, hasCommunicationBlock, readBlockSettings, refreshRosterLine, type Communication, type RosterEntry } from './communication.ts';
import type { AgentProfile, Department, Organization } from './types.ts';

export const orgFile = (root: string) => path.join(root, 'company', 'organization.json');
/** The lead is the main Claude Code session, not a subagent: its prompt lives in company/lead.md and is copied into CLAUDE.md. */
export const agentFile = (root: string, id: string) => (id === LEAD_ID ? path.join(root, 'company', 'lead.md') : path.join(root, '.claude', 'agents', `${validateId(id)}.md`));
const LEAD_START = '<!-- agent-office:lead:start -->';
const LEAD_END = '<!-- agent-office:lead:end -->';

/** Writes the lead's role and prompt into the managed block of CLAUDE.md (created at the end of the file when missing). */
export function syncLeadPrompt(root: string, profile: AgentProfile, prompt: string): void {
  const file = path.join(root, 'CLAUDE.md');
  if (!fs.existsSync(file)) return;
  const voice = profile.voice ? `How you come across: ${profile.voice}\n\n` : '';
  const block = `${LEAD_START}\n## Lead: ${profile.name}, ${profile.title}\n\n${voice}${prompt.trim()}\n${LEAD_END}`;
  const text = fs.readFileSync(file, 'utf8');
  const a = text.indexOf(LEAD_START);
  const b = text.indexOf(LEAD_END);
  writeAtomic(file, a >= 0 && b > a ? `${text.slice(0, a)}${block}${text.slice(b + LEAD_END.length)}` : `${text.trimEnd()}\n\n${block}\n`);
}

/**
 * Writes the managed Communication section into CLAUDE.md. With `onlyIfMissing` an existing section is left alone, so a fresh
 * workspace gets the defaults without a later boot overwriting what the owner (or a hand edit) already set.
 */
const rosterOf = (root: string): RosterEntry[] => { try { return readOrganization(root).agents.map((a) => ({ id: a.id, name: a.name })); } catch { return []; } };

/** After the roster changed: keeps the Team line of the Communication section current. */
export function refreshRoster(root: string): boolean {
  const file = path.join(root, 'CLAUDE.md');
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  const next = refreshRosterLine(text, rosterOf(root));
  if (next === text) return false;
  writeAtomic(file, next);
  return true;
}

export function syncCommunication(root: string, settings: Communication, opts: { onlyIfMissing?: boolean } = {}): boolean {
  const file = path.join(root, 'CLAUDE.md');
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  if (opts.onlyIfMissing && hasCommunicationBlock(text)) return false;
  const next = applyCommunicationBlock(text, settings, rosterOf(root));
  if (next === text) return false;
  writeAtomic(file, next);
  return true;
}

/**
 * At startup: renders the section again with the owner's choice (saved in the database, or else read back from the section), so
 * rule wording from a newer version reaches existing workspaces without changing anyone's style, language or own instructions.
 */
export function refreshCommunication(root: string, saved: Communication | null): boolean {
  const file = path.join(root, 'CLAUDE.md');
  if (!fs.existsSync(file)) return false;
  return syncCommunication(root, saved ?? readBlockSettings(fs.readFileSync(file, 'utf8')) ?? DEFAULT_COMMUNICATION);
}

function writeAtomic(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

const cache = new Map<string, { mtime: number; size: number; org: Organization }>();
export function readOrganization(root: string): Organization {
  const file = orgFile(root);
  let stat: fs.Stats;
  try { stat = fs.statSync(file); } catch { throw new OrgError(`No organization found at ${file}. Run "npm run setup" to pick a template.`); }
  const hit = cache.get(file);
  if (hit && hit.mtime === stat.mtimeMs && hit.size === stat.size) return hit.org;
  const org = validateOrganization(JSON.parse(fs.readFileSync(file, 'utf8')));
  cache.set(file, { mtime: stat.mtimeMs, size: stat.size, org });
  return org;
}
export const organizationExists = (root: string): boolean => fs.existsSync(orgFile(root));

export function writeOrganization(root: string, input: unknown): Organization {
  const org = validateOrganization(input);
  writeAtomic(orgFile(root), `${JSON.stringify(org, null, 2)}\n`);
  cache.delete(orgFile(root));
  return org;
}

/**
 * Workspaces created before the coordination tools were added have agent files whose `tools:` list lacks them. Edits only that
 * line, only in files that list their tools, and does nothing when it is already right. Returns the ids it changed.
 */
export function ensureCoordinationTools(root: string): string[] {
  const dir = path.join(root, '.claude', 'agents');
  if (!fs.existsSync(dir)) return [];
  const changed: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.md')) continue;
    const file = path.join(dir, name);
    const text = fs.readFileSync(file, 'utf8');
    const head = /^---\r?\n[\s\S]*?\r?\n---/.exec(text)?.[0];
    const line = head && /^tools:[ \t]*(.*?)[ \t]*$/m.exec(head);
    if (!head || !line) continue;
    const listed = line[1]!.split(',').map((t) => t.trim()).filter(Boolean);
    const missing = COORDINATION_TOOLS.filter((t) => !listed.includes(t));
    if (!missing.length) continue;
    const fixed = head.replace(line[0], `tools: ${[...listed, ...missing].join(', ')}`);
    writeAtomic(file, fixed + text.slice(head.length));
    changed.push(name.slice(0, -3));
  }
  return changed;
}

export function readDefinition(root: string, id: string): AgentDefinition {
  try { return validateDefinition(parseAgentFile(fs.readFileSync(agentFile(root, id), 'utf8'))); } catch (e) {
    if (e instanceof OrgError) throw e;
    return { model: 'inherit', effort: null, tools: null, prompt: '' }; // no file yet: show an empty editor instead of failing
  }
}
export const readRecord = (root: string, id: string): AgentRecord => {
  const profile = readOrganization(root).agents.find((a) => a.id === id);
  if (!profile) throw new OrgError(`No such agent: ${id}`);
  return { profile, definition: readDefinition(root, id) };
};

export interface SaveOptions { /** Required when the definition grants shell access. */ confirmElevated?: boolean; create?: boolean }

/** Creates or updates one agent: profile in the organization file, definition in the agent file. */
export function saveAgent(root: string, input: { profile: unknown; definition: unknown }, opts: SaveOptions = {}): AgentRecord {
  const org = readOrganization(root);
  const profile = validateProfile(input.profile, org.departments);
  const definition = validateDefinition(input.definition);
  const exists = org.agents.some((a) => a.id === profile.id);
  if (opts.create && exists) throw new OrgError(`An agent with id "${profile.id}" already exists.`);
  if (!opts.create && !exists) throw new OrgError(`No such agent: ${profile.id}`);
  if (profile.id === LEAD_ID && !exists) throw new OrgError('The lead agent already exists.');
  if (isElevated(definition) && !opts.confirmElevated) {
    const before = exists ? readDefinition(root, profile.id) : null;
    if (!before || !isElevated(before)) throw new OrgError('This agent can run shell commands (Bash/PowerShell, or all tools). Confirm explicitly to grant that.');
  }
  const agents = exists ? org.agents.map((a) => (a.id === profile.id ? profile : a)) : [...org.agents, profile];
  // Agent file first: a failure leaves the organization unchanged.
  writeAtomic(agentFile(root, profile.id), renderAgentFile(profile, definition));
  writeOrganization(root, { ...org, agents });
  if (profile.id === LEAD_ID) syncLeadPrompt(root, profile, definition.prompt);
  refreshRoster(root);
  return { profile, definition };
}

export function deleteAgent(root: string, id: string): void {
  const org = readOrganization(root);
  if (id === LEAD_ID) throw new OrgError('The lead agent cannot be deleted.');
  if (!org.agents.some((a) => a.id === id)) throw new OrgError(`No such agent: ${id}`);
  writeOrganization(root, { ...org, agents: org.agents.filter((a) => a.id !== id) });
  fs.rmSync(agentFile(root, id), { force: true });
  refreshRoster(root);
}

export function saveDepartment(root: string, input: unknown, create: boolean): Department {
  const org = readOrganization(root);
  const dept = validateDepartment(input);
  const exists = org.departments.some((d) => d.id === dept.id);
  if (create && exists) throw new OrgError(`A department with id "${dept.id}" already exists.`);
  if (!create && !exists) throw new OrgError(`No such department: ${dept.id}`);
  writeOrganization(root, { ...org, departments: exists ? org.departments.map((d) => (d.id === dept.id ? dept : d)) : [...org.departments, dept] });
  return dept;
}

export function deleteDepartment(root: string, id: string): void {
  const org = readOrganization(root);
  if (!org.departments.some((d) => d.id === id)) throw new OrgError(`No such department: ${id}`);
  const members = org.agents.filter((a) => a.department === id).map((a) => a.name);
  if (members.length) throw new OrgError(`Move or delete these agents first: ${members.join(', ')}`);
  if (org.departments.length === 1) throw new OrgError('At least one department is required.');
  writeOrganization(root, { ...org, departments: org.departments.filter((d) => d.id !== id) });
}

export function saveOrganizationMeta(root: string, patch: { company?: unknown; owner?: unknown }): Organization {
  const org = readOrganization(root);
  return writeOrganization(root, { ...org, ...(patch.company !== undefined ? { company: patch.company } : {}), ...(patch.owner !== undefined ? { owner: patch.owner } : {}) });
}

export type { AgentProfile };
