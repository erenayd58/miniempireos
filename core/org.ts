/**
 * Pure organization model: validation, normalization and the agent-definition file format.
 * No file system or database access here, so the same code runs in the server, the CLI and the browser.
 */
import type { AgentProfile, Department, Organization } from './types.ts';

import { RuleError } from './errors.ts';

/** Raised for invalid organization input. */
export class OrgError extends RuleError {}
const fail = (message: string): never => { throw new OrgError(message); };

export const LEAD_ID = 'lead';
const RESERVED_IDS = new Set([LEAD_ID, 'owner', 'system', 'main', 'team-lead', 'general-purpose']);
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

export const MAX_AGENTS = 40;
export const MAX_DEPARTMENTS = 16;
export const MAX_PROMPT = 16_000;
export const MAX_VOICE = 300;

export const MODELS = ['inherit', 'sonnet', 'haiku', 'opus'] as const;
export const EFFORTS = ['low', 'medium', 'high'] as const;
/** Tools an agent may be given. `Agent` is never offered: only the lead starts other agents. */
export const TOOLS = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'NotebookEdit', 'WebSearch', 'WebFetch', 'Bash', 'PowerShell'] as const;
/**
 * Added to every agent file that lists its tools, and never offered as a choice. Claude Code only gives a subagent the tools in its
 * `tools:` list, so without this an agent could not message anyone (a teammate gets it automatically, an ordinary subagent does not:
 * non-interactive `claude -p` sessions and sessions with agent teams off). It cannot answer permission prompts or run anything.
 */
export const COORDINATION_TOOLS = ['SendMessage'] as const;
/** Tools that can run arbitrary commands on the machine. Granting them needs an explicit confirmation. */
export const ELEVATED_TOOLS: readonly string[] = ['Bash', 'PowerShell'];

export const HAIR_STYLES = ['short', 'bob', 'long', 'bun', 'curly', 'ponytail', 'buzz', 'sidepart', 'afro', 'hijab'] as const;
export const TOP_STYLES = ['tshirt', 'shirt', 'hoodie', 'blazer', 'sweater', 'vest', 'labcoat', 'overalls'] as const;
export const ACCESSORIES = ['glasses', 'headphones', 'beanie', 'scarf', 'tie', 'beard', 'cap', 'badge', 'watch', 'earrings'] as const;
export const DESK_PROPS = ['none', 'blueprints', 'dual-monitor', 'server', 'drawing-tablet', 'wallboard', 'sticky-notes', 'chess', 'microscope', 'recorder', 'phone', 'megaphone', 'calculator', 'stocks', 'robot', 'data-globe', 'easel', 'bug-jar', 'rack', 'vault', 'hourglass'] as const;

export interface AgentDefinition {
  model: (typeof MODELS)[number];
  effort: (typeof EFFORTS)[number] | null;
  /** null: every tool except `Agent`. */
  tools: string[] | null;
  /** The agent's system prompt (markdown). */
  prompt: string;
}
export interface AgentRecord { profile: AgentProfile; definition: AgentDefinition }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function str(v: unknown, name: string, max: number, opts: { required?: boolean; multiline?: boolean } = {}): string {
  if (v === undefined || v === null || v === '') return opts.required ? fail(`${name} is required.`) : '';
  if (typeof v !== 'string') return fail(`${name} must be text.`);
  const t = v.trim();
  if (opts.required && !t) fail(`${name} is required.`);
  if (t.length > max) fail(`${name} can be at most ${max} characters.`);
  // eslint-disable-next-line no-control-regex
  if ((opts.multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/ : /[\u0000-\u001F]/).test(t)) fail(`${name} contains control characters.`);
  return t;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], name: string, fallback: T): T {
  if (v === undefined || v === null || v === '') return fallback;
  return (list as readonly string[]).includes(v as string) ? (v as T) : fail(`${name} must be one of: ${list.join(', ')}.`);
}
const color = (v: unknown, name: string, fallback: string): string => {
  if (v === undefined || v === null || v === '') return fallback;
  return typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : fail(`${name} must be a #rrggbb color.`);
};

export function validateId(id: unknown, what = 'id'): string {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return fail(`The ${what} must be 1-40 characters: lowercase letters, digits and hyphens, starting with a letter or digit.`);
  return id;
}
export const slugId = (name: string): string =>
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export function validateDepartment(input: unknown): Department {
  if (!isObject(input)) return fail('A department must be an object.');
  return {
    id: validateId(input.id, 'department id'),
    name: str(input.name, 'Department name', 60, { required: true }),
    color: color(input.color, 'Department color', '#8a91a0'),
    description: str(input.description, 'Department description', 200),
  };
}

/** The agent's communication character: one or two sentences on a single line. Omitted when empty so older files stay unchanged. */
function voiceOf(v: unknown): { voice?: string } {
  const text = str(v, 'Voice', MAX_VOICE);
  if (/[\u0085\u2028\u2029]/.test(text)) fail('Voice contains line separators.');
  return text ? { voice: text } : {};
}

export function validateProfile(input: unknown, departments: Department[]): AgentProfile {
  if (!isObject(input)) return fail('An agent must be an object.');
  const id = validateId(input.id, 'agent id');
  if (RESERVED_IDS.has(id) && id !== LEAD_ID) fail(`"${id}" is a reserved id.`);
  const department = str(input.department, 'Department', 40, { required: true });
  if (!departments.some((d) => d.id === department)) fail(`Unknown department: ${department}`);
  const lookIn = isObject(input.look) ? input.look : {};
  const accessories = Array.isArray(lookIn.accessories) ? lookIn.accessories : [];
  if (accessories.length > 4) fail('At most 4 accessories.');
  const expertise = Array.isArray(input.expertise) ? input.expertise : [];
  if (expertise.length > 8) fail('At most 8 expertise entries.');
  const lookFallback = { skin: '#e2b08c', hair: '#2e2622', top: '#3f5a7a', bottom: '#2b2f3a', shoes: '#3a2a20' };
  return {
    id,
    name: str(input.name, 'Name', 40, { required: true }),
    title: str(input.title, 'Title', 80, { required: true }),
    department,
    tagline: str(input.tagline, 'Tagline', 120),
    expertise: expertise.map((e, i) => str(e, `Expertise ${i + 1}`, 60, { required: true })),
    authority: str(input.authority, 'Authority', 400),
    ...voiceOf(input.voice),
    look: {
      skin: color(lookIn.skin, 'Skin color', lookFallback.skin),
      hair: color(lookIn.hair, 'Hair color', lookFallback.hair),
      hairStyle: oneOf(lookIn.hairStyle, HAIR_STYLES, 'Hair style', 'short'),
      top: color(lookIn.top, 'Top color', lookFallback.top),
      topStyle: oneOf(lookIn.topStyle, TOP_STYLES, 'Top style', 'tshirt'),
      bottom: color(lookIn.bottom, 'Bottom color', lookFallback.bottom),
      shoes: color(lookIn.shoes, 'Shoe color', lookFallback.shoes),
      accent: color(lookIn.accent, 'Accent color', '#e8a33d'),
      accessories: accessories.map((a) => oneOf(a, ACCESSORIES, 'Accessory', 'glasses')),
      deskProp: oneOf(lookIn.deskProp, DESK_PROPS, 'Desk prop', 'none'),
    },
  };
}

export function validateDefinition(input: unknown): AgentDefinition {
  if (!isObject(input)) return fail('An agent definition must be an object.');
  let tools: string[] | null = null;
  if (input.tools !== undefined && input.tools !== null) {
    if (!Array.isArray(input.tools)) return fail('Tools must be a list or null.');
    tools = [...new Set(input.tools.map((t) => oneOf(t, TOOLS, 'Tool', 'Read')))];
  }
  return {
    model: oneOf(input.model, MODELS, 'Model', 'inherit'),
    effort: input.effort === undefined || input.effort === null || input.effort === '' ? null : oneOf(input.effort, EFFORTS, 'Effort', 'medium'),
    tools,
    prompt: str(input.prompt, 'Prompt', MAX_PROMPT, { multiline: true }),
  };
}

/** True when the definition grants shell access (an explicit shell tool, or "all tools"). */
export const isElevated = (d: Pick<AgentDefinition, 'tools'>): boolean => d.tools === null || d.tools.some((t) => ELEVATED_TOOLS.includes(t));

export function validateOrganization(input: unknown): Organization {
  if (!isObject(input)) return fail('The organization must be an object.');
  const ownerIn = isObject(input.owner) ? input.owner : {};
  const departments: Department[] = [];
  for (const d of Array.isArray(input.departments) ? input.departments : []) departments.push(validateDepartment(d));
  if (!departments.length) fail('At least one department is required.');
  if (departments.length > MAX_DEPARTMENTS) fail(`At most ${MAX_DEPARTMENTS} departments.`);
  if (new Set(departments.map((d) => d.id)).size !== departments.length) fail('Department ids must be unique.');
  const agentsIn = Array.isArray(input.agents) ? input.agents : [];
  if (agentsIn.length > MAX_AGENTS) fail(`At most ${MAX_AGENTS} agents.`);
  const agents = agentsIn.map((a) => validateProfile(a, departments));
  if (new Set(agents.map((a) => a.id)).size !== agents.length) fail('Agent ids must be unique.');
  if (!agents.some((a) => a.id === LEAD_ID)) fail(`The organization needs a lead agent with id "${LEAD_ID}".`);
  return {
    company: str(input.company, 'Organization name', 80, { required: true }),
    owner: { name: str(ownerIn.name, 'Owner name', 60) || 'Owner', title: str(ownerIn.title, 'Owner title', 60) || 'Owner' },
    departments,
    agents,
  };
}

// ---------------------------------------------------------------- agent definition files (.claude/agents/<id>.md)

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const quoteYaml = (s: string) => JSON.stringify(s);
const unquote = (raw: string): string => {
  const t = raw.trim();
  if (t.startsWith('"')) { try { return JSON.parse(t) as string; } catch { /* fall through */ } }
  return t;
};

export function describeAgent(p: AgentProfile): string {
  return `${p.title}.${p.expertise.length ? ` Use for ${p.expertise.join(', ')}.` : ''}`;
}

const VOICE_LABEL = 'How you come across: ';
export const identityLine = (p: AgentProfile) => `You are ${p.name} (\`${p.id}\`), ${p.title}. Use \`--as ${p.id}\` with the studio CLI.${p.voice ? `\n${VOICE_LABEL}${p.voice}` : ''}`;
const IDENTITY = /^You are [^\n]+ \(`[a-z0-9-]+`\), [^\n]+\. Use `--as [a-z0-9-]+` with the studio CLI\.\r?\n(?:How you come across: [^\n]*\r?\n)?\r?\n?/;

/** Renders a Claude Code subagent file. Claude Code lists the description so the lead knows when to start the agent. */
export function renderAgentFile(profile: AgentProfile, def: AgentDefinition): string {
  const head = [
    `name: ${profile.id}`,
    `description: ${quoteYaml(describeAgent(profile))}`,
    def.tools === null ? 'disallowedTools: Agent' : `tools: ${[...def.tools, ...COORDINATION_TOOLS].join(', ')}`,
    `model: ${def.model}`,
    ...(def.effort ? [`effort: ${def.effort}`] : []),
  ];
  return `---\n${head.join('\n')}\n---\n\n${identityLine(profile)}\n\n${def.prompt.trim()}\n`;
}

/** Reads model, effort, tools and prompt back from an agent file written by `renderAgentFile` (or by hand). */
export function parseAgentFile(text: string): AgentDefinition {
  const m = FRONTMATTER.exec(text);
  const head = m?.[1] ?? '';
  const get = (key: string) => { const v = new RegExp(`^${key}:[ \\t]*(.+?)[ \\t]*$`, 'm').exec(head)?.[1]; return v === undefined ? null : unquote(v); };
  const body = m ? text.slice(m[0].length) : text;
  const intro = IDENTITY.exec(body.trimStart());
  const tools = get('tools');
  const model = get('model');
  const effort = get('effort');
  return {
    model: (MODELS as readonly string[]).includes(model ?? '') ? (model as AgentDefinition['model']) : 'inherit',
    effort: (EFFORTS as readonly string[]).includes(effort ?? '') ? (effort as AgentDefinition['effort']) : null,
    // the coordination tools are implied, not part of the definition
    tools: tools ? tools.split(',').map((t) => t.trim()).filter((t) => t && !(COORDINATION_TOOLS as readonly string[]).includes(t)) : null,
    prompt: (intro ? body.trimStart().slice(intro[0].length) : body).trim(),
  };
}
