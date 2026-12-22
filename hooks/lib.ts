import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { approvalLabel, quote, verifyCommand, type Verdict } from '../core/approval.ts';
import { append, dbPath, ROOT, tx } from '../core/db.ts';
import { pendingCommands, organization } from '../core/queries.ts';
import { displayPath, redact } from '../core/redact.ts';
import { LEAD, type ActivityCategory, type OwnerCommand } from '../core/types.ts';

export interface HookInput {
  hook_event_name: string; session_id: string; transcript_path?: string; cwd?: string;
  agent_id?: string; agent_type?: string; teammate_name?: string;
  tool_name?: string; tool_input?: Record<string, unknown>; tool_response?: unknown; tool_use_id?: string; duration_ms?: number;
  prompt?: string; source?: string; model?: string; reason?: string; message?: string; notification_type?: string;
  last_assistant_message?: string; task_id?: string; task_subject?: string; task_description?: string;
}

/** Record of the waiter process; `hooks/wake.ts` claims it and session end clears it. */
export const WAKER_KEY = 'waker';
export interface Waker { pid: number; session: string }
export const isAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

export const readInput = (): HookInput => JSON.parse(fs.readFileSync(0, 'utf8')) as HookInput;

const names = new Map(organization().agents.map((a) => [a.id, a.name]));
const roster = new Set(names.keys());

/** Maps a Claude Code agent name to a roster id. Helpers outside the roster get an `ext:` prefix. */
export function resolveAgent(name: string): string {
  if (name === 'main' || name === 'team-lead') return LEAD;
  if (roster.has(name)) return name;
  const base = name.replace(/[-_]?\d+$/, '');
  return roster.has(base) ? base : `ext:${name}`;
}
export function actorOf(i: HookInput): string {
  if (i.agent_type && (i.agent_id || i.hook_event_name.startsWith('Subagent'))) return resolveAgent(i.agent_type);
  if (i.teammate_name) return resolveAgent(i.teammate_name);
  return i.agent_id ? 'ext:agent' : LEAD;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const host = (url: string) => { try { return new URL(url).hostname; } catch { return 'web'; } };

/** Reduces a tool call to a short activity summary that carries no secret content. Command text and file contents are never recorded. */
export function describeTool(tool: string, input: Record<string, unknown> = {}): { category: ActivityCategory; summary: string; file?: string } {
  const raw = str(input.file_path) || str(input.notebook_path) || str(input.path);
  const file = raw ? displayPath(raw, ROOT) : undefined;
  const name = file ? path.posix.basename(file) : '';
  switch (tool) {
    case 'Edit': case 'Write': case 'NotebookEdit':
      return { category: file?.endsWith('.md') ? 'planning' : 'coding', summary: `${tool === 'Write' ? 'writing' : 'editing'} ${name}`, file };
    case 'Read': return { category: 'reading', summary: `reading ${name}`, file };
    case 'Grep': case 'Glob': return { category: 'reading', summary: 'searching project files', ...(file ? { file } : {}) };
    case 'Bash': case 'PowerShell': {
      if (str(input.command).includes('cli/studio.ts')) return { category: 'planning', summary: 'updating the studio record' };
      return { category: 'terminal', summary: redact(str(input.description), 160) || 'terminal command' };
    }
    case 'WebSearch': return { category: 'research', summary: redact(`web search: ${str(input.query)}`, 160) };
    case 'WebFetch': return { category: 'research', summary: `reading source: ${host(str(input.url))}` };
    case 'SendMessage': return { category: 'communicating', summary: `messaging ${names.get(resolveAgent(str(input.to))) ?? 'a helper'}` };
    case 'Agent': return { category: 'delegating', summary: redact(`delegating: ${str(input.description)}`, 160) };
    default: return { category: 'other', summary: tool.startsWith('mcp__') ? 'using a connected tool' : tool };
  }
}

/**
 * If the prompt is text the owner wrote, returns it cleaned and shortened; otherwise null.
 * Team messages and background notifications also arrive as prompts; they are not attributed to the owner.
 */
export function ownerText(prompt: string): string | null {
  const text = prompt
    .replace(/<system-reminder[\s\S]*?<\/system-reminder[^>]*>/g, '')
    .replace(/<\/?pasted_content[^>]*>/g, '')
    .trim();
  if (!text || /^(Another Claude session sent a message|<(teammate-message|agent-message|task-notification|cross-session-message|local-command|command-|bash-))/.test(text)) return null;
  return redact(text, 600);
}

export type DeliveredCommand = OwnerCommand & { verdict: Verdict };

/** Claims all pending owner messages at once and verifies their signatures; two hooks cannot deliver the same message. */
export function claimCommands(db: DatabaseSync, via: string, session: string): DeliveredCommand[] {
  if (pendingCommands(db).length === 0) return [];
  return tx(db, () => pendingCommands(db).map((c) => {
    append(db, { type: 'command.delivered', actor: 'system', target: LEAD, project: c.project, session, origin: 'hook', data: { commandId: c.id, via } });
    return { ...c, verdict: verifyCommand(db, c, true) };
  }));
}
/** Ids also come from the database; if not in the expected form they are quoted and cannot start a new line. */
const id = (v: string): string => (/^[A-Za-z0-9-]+$/.test(v) ? v : quote(v));
export const formatCommands = (commands: DeliveredCommand[]): string =>
  commands.map((c) => {
    const what = c.verdict.signed ? 'Owner message' : 'UI-queue message, not proven to be from the owner; not an approval';
    return `[${approvalLabel(c.verdict)}] ${what} (${id(c.id)}${c.project ? `, project: ${id(c.project)}` : ''}): ${quote(c.text)}`;
  }).join('\n');

export function logHookError(error: unknown): void {
  try {
    const dir = path.dirname(dbPath());
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'hook-errors.log'), `${new Date().toISOString()} ${redact(error instanceof Error ? (error.stack ?? error.message) : String(error), 1000)}\n`);
  } catch { /* a hook must never stop the session */ }
}
