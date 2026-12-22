import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import type { AgentConfig } from '../core/api.ts';
import { getSetting } from '../core/db.ts';
import { organization } from '../core/queries.ts';
import { MODELS, OrgError } from '../core/org.ts';
import { agentFile, readDefinition, readRecord, saveAgent } from '../core/org-store.ts';
import { isAlive, WAKER_KEY, type Waker } from '../hooks/lib.ts';

/** Per-agent Claude Code settings, read from .claude/agents/<id>.md. */
export function agentConfigs(root: string): Record<string, AgentConfig> {
  const out: Record<string, AgentConfig> = {};
  for (const { id } of organization().agents) {
    if (!fs.existsSync(agentFile(root, id))) continue;
    const { model, effort, tools } = readDefinition(root, id);
    out[id] = { model, effort, tools };
  }
  return out;
}

/** Changes only the model and effort of one agent; the rest of its definition is kept. */
export function setAgentConfig(root: string, id: string, model: unknown, effort: unknown): void {
  if (typeof model !== 'string' || !model) throw new OrgError(`The model is required (one of: ${MODELS.join(', ')}).`);
  const { profile, definition } = readRecord(root, id);
  const keepEffort = effort === undefined || effort === null || effort === '';
  saveAgent(root, { profile, definition: { ...definition, model, effort: keepEffort ? definition.effort : effort } });
}

/** Whether hooks are running: any hook-originated event in the last 24 hours. */
export const hooksActive = (db: DatabaseSync, now = Date.now()): boolean =>
  !!db.prepare("SELECT 1 FROM events WHERE origin = 'hook' AND ts > ? LIMIT 1").get(now - 86_400_000);

/** The hooks/wake.ts waiter writes { pid, session } to the 'waker' setting; if that process is alive the waiter is running. */
export const wakerRunning = (db: DatabaseSync): boolean => {
  const w = getSetting<Waker | null>(db, WAKER_KEY, null);
  return !!w && Number.isInteger(w.pid) && w.pid > 0 && isAlive(w.pid);
};
