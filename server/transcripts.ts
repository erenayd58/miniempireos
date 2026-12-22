import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { append, getSetting, tx, type NewEvent } from '../core/db.ts';
import { redact } from '../core/redact.ts';
import { OWNER, LEAD, type EventType } from '../core/types.ts';
import { describeTool, ownerText, resolveAgent } from '../hooks/lib.ts';
import { saveUsage } from './usage.ts';

/**
 * Derives read-only activity and usage from Claude Code session transcripts (~/.claude/projects/<project>/).
 * The format is undocumented: unknown fields are ignored and malformed lines skipped. Thinking blocks, tool results and
 * command text are never stored; tool calls are reduced to the `describeTool` summary only.
 */

/** Claude Code's project folder name: every character in the path other than a letter or digit becomes `-`. */
export const projectDirName = (root: string) => path.resolve(root).replace(/[^A-Za-z0-9]/g, '-');
export const defaultProjectsDir = (root: string) => path.join(os.homedir(), '.claude', 'projects', projectDirName(root));

const CHUNK = 8 * 1024 * 1024;
/** At most this many bytes are processed per poll, so the server is not blocked for long while importing history. */
const BUDGET = 24 * 1024 * 1024;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

interface Pending { tool: string; category: string; summary: string; file?: string; ts: number }
interface FileState { actor: string; main: boolean; pending: Map<string, Pending>; lastIdleMessage: string }
interface TaskMark { ts: number; task: string; to: string }

export interface PollResult { events: number; usage: number; more: boolean }

export class TranscriptWatcher {
  readonly dir: string;
  #db: DatabaseSync;
  #timer: NodeJS.Timeout | null = null;
  #files = new Map<string, FileState>();
  #marks = new Map<string, TaskMark[]>();
  #projectOfTask = new Map<string, string | null>();
  #activeProject: string | null = null;
  /** Session -> time of its first hook event. Hooks write everything after it; the transcript does not duplicate it. */
  #hookFrom = new Map<string, number>();

  constructor(db: DatabaseSync, dir: string) {
    this.dir = dir;
    this.#db = db;
  }

  get available(): boolean { try { return fs.statSync(this.dir).isDirectory(); } catch { return false; } }

  start(intervalMs = 1000): void {
    if (this.#timer) return;
    const tick = () => {
      let more = false;
      try { more = this.poll().more; } catch (error) { console.error('Could not read the session transcript:', (error as Error).message); }
      this.#timer = setTimeout(tick, more ? 5 : intervalMs);
    };
    this.#timer = setTimeout(tick, 0);
  }
  stop(): void { if (this.#timer) clearTimeout(this.#timer); this.#timer = null; }

  /** Processes new transcript lines. If `more` is true the budget ran out and it should be called again immediately. */
  poll(): PollResult {
    const result: PollResult = { events: 0, usage: 0, more: false };
    if (!this.available) return result;
    const offsets = new Map((this.#db.prepare('SELECT path, offset FROM usage_files').all() as { path: string; offset: number }[]).map((r) => [r.path, r.offset]));
    let budget = BUDGET;
    let prepared = false;
    for (const file of this.#discover()) {
      const key = this.#key(file);
      let size: number;
      try { size = fs.statSync(file).size; } catch { continue; }
      let offset = offsets.get(key) ?? 0;
      if (size < offset) offset = 0; // the file was truncated or rewritten
      if (size === offset) continue;
      if (!prepared) { this.#prepare(); prepared = true; }
      while (offset < size && budget > 0) {
        const read = this.#readChunk(file, key, offset, size, result);
        if (read === 0) break; // only a partial line; it is read once complete
        offset += read;
        budget -= read;
      }
      if (offset < size && budget <= 0) { result.more = true; break; }
    }
    return result;
  }

  #key(file: string): string { return path.relative(this.dir, file).replaceAll('\\', '/'); }

  #discover(): string[] {
    const out: string[] = [];
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(this.dir, { withFileTypes: true }); } catch { return out; }
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith('.jsonl')) out.push(path.join(this.dir, e.name));
      else if (e.isDirectory()) {
        const sub = path.join(this.dir, e.name, 'subagents');
        try { for (const f of fs.readdirSync(sub)) if (f.endsWith('.jsonl')) out.push(path.join(sub, f)); } catch { /* no subfolder */ }
      }
    }
    const mtime = (f: string) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
    return out.sort((a, b) => Number(this.#isSub(a)) - Number(this.#isSub(b)) || mtime(a) - mtime(b));
  }
  #isSub(file: string): boolean { return path.basename(path.dirname(file)) === 'subagents'; }

  /** Before files are processed: the task timeline and the active project. */
  #prepare(): void {
    this.#marks.clear();
    this.#projectOfTask.clear();
    this.#hookFrom = new Map((this.#db.prepare("SELECT session, MIN(ts) AS ts FROM events WHERE origin = 'hook' AND session IS NOT NULL GROUP BY session").all() as { session: string; ts: number }[]).map((r) => [r.session, r.ts]));
    this.#activeProject = getSetting<string | null>(this.#db, 'activeProject', null);
    const rows = this.#db.prepare("SELECT ts, actor, target, task, json_extract(data, '$.to') AS toStatus FROM events WHERE type = 'task.status' AND task IS NOT NULL ORDER BY ts, id").all() as
      { ts: number; actor: string; target: string | null; task: string; toStatus: string }[];
    for (const r of rows) {
      const owner = r.target ?? r.actor;
      const list = this.#marks.get(owner) ?? [];
      list.push({ ts: r.ts, task: r.task, to: r.toStatus });
      this.#marks.set(owner, list);
    }
  }

  #taskAt(actor: string, ts: number): string | null {
    const list = this.#marks.get(actor);
    if (!list) return null;
    for (let i = list.length - 1; i >= 0; i--) if (list[i]!.ts <= ts) return list[i]!.to === 'in_progress' ? list[i]!.task : null;
    return null;
  }
  #projectFor(task: string | null): string | null {
    if (!task) return this.#activeProject;
    if (!this.#projectOfTask.has(task)) {
      const row = this.#db.prepare('SELECT project FROM tasks WHERE id = ?').get(task) as { project: string | null } | undefined;
      this.#projectOfTask.set(task, row?.project ?? null);
    }
    return this.#projectOfTask.get(task) || this.#activeProject;
  }

  #state(file: string): FileState {
    let s = this.#files.get(file);
    if (s) return s;
    const main = !this.#isSub(file);
    s = { actor: main ? LEAD : this.#agentOf(file), main, pending: new Map(), lastIdleMessage: '' };
    this.#files.set(file, s);
    return s;
  }

  /** Team member id: the .meta.json next to the file, otherwise the file name. */
  #agentOf(file: string): string {
    try {
      const meta = obj(JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')));
      const name = str(meta?.name) || str(meta?.agentType) || str(meta?.customAgentType);
      if (name) return resolveAgent(name);
    } catch { /* meta missing or malformed */ }
    const m = /^agent-a?(.+?)-[0-9a-f]{8,}\.jsonl$/.exec(path.basename(file));
    return resolveAgent(m?.[1] ?? 'agent');
  }

  /** Processes complete lines starting at `offset`; returns the number of bytes consumed (up to the last line end). */
  #readChunk(file: string, key: string, offset: number, size: number, result: PollResult): number {
    const fd = fs.openSync(file, 'r');
    let buf: Buffer;
    try {
      buf = Buffer.alloc(Math.min(CHUNK, size - offset));
      buf = buf.subarray(0, fs.readSync(fd, buf, 0, buf.length, offset));
    } finally { fs.closeSync(fd); }
    const end = buf.lastIndexOf(0x0a);
    if (end < 0) return buf.length >= CHUNK ? this.#advance(key, offset + buf.length, buf.length) : 0; // a single line longer than 8 MB is skipped without inspecting it
    const state = this.#state(file);
    const lines = buf.subarray(0, end).toString('utf8').split('\n');
    const consumed = end + 1;
    tx(this.#db, () => {
      for (const line of lines) {
        if (!line.trim()) continue;
        let record: Json | null = null;
        try { record = obj(JSON.parse(line)); } catch { /* malformed line */ }
        if (record) this.#record(record, state, result);
      }
      this.#advance(key, offset + consumed, consumed);
    });
    return consumed;
  }
  #advance(key: string, to: number, returns: number): number {
    this.#db.prepare('INSERT INTO usage_files(path, offset) VALUES(?,?) ON CONFLICT(path) DO UPDATE SET offset = excluded.offset').run(key, to);
    return returns;
  }

  #emit<T extends EventType>(state: FileState, session: string, ts: number, e: Pick<NewEvent<T>, 'type' | 'data'> & Partial<NewEvent<T>>, result: PollResult): void {
    if (session && ts > (this.#hookFrom.get(session) ?? Infinity)) return;
    const actor = e.actor ?? state.actor;
    const task = e.task !== undefined ? e.task : this.#taskAt(actor, ts);
    if (append(this.#db, { actor, session: session || null, origin: 'transcript', ts, task, project: this.#projectFor(task), ...e } as NewEvent<T>)) result.events++;
  }

  #record(r: Json, state: FileState, result: PollResult): void {
    const type = str(r.type);
    if (type !== 'assistant' && type !== 'user') return;
    const ts = Date.parse(str(r.timestamp));
    const message = obj(r.message);
    if (!message || Number.isNaN(ts)) return;
    const session = str(r.sessionId);
    const content = message.content;

    if (type === 'assistant') {
      this.#usage(message, state, session, ts, result);
      for (const block of Array.isArray(content) ? content : []) {
        const b = obj(block);
        if (b?.type === 'tool_use') this.#toolUse(b, state, session, ts, result);
      }
      const messageId = str(message.id);
      if (message.stop_reason === 'end_turn' && messageId !== state.lastIdleMessage) {
        state.lastIdleMessage = messageId;
        this.#emit(state, session, ts, { type: 'agent.idle', data: {}, task: null }, result);
      }
      return;
    }

    // User line: a tool result or a new prompt.
    const blocks = Array.isArray(content) ? content.map(obj).filter((b): b is Json => b !== null) : [];
    const results = blocks.filter((b) => b.type === 'tool_result');
    for (const b of results) this.#toolResult(b, state, session, ts, result);
    if (results.length || r.isMeta === true) return;

    const text = typeof content === 'string' ? content : blocks.filter((b) => b.type === 'text').map((b) => str(b.text)).join('\n');
    if (!text.trim()) return;
    if (state.main) {
      const owner = this.#ownerText(r, text);
      if (owner) this.#emit(state, session, ts, { type: 'owner.prompt', actor: OWNER, target: LEAD, task: null, data: { text: owner } }, result);
    }
    this.#emit(state, session, ts, { type: 'agent.start', data: {}, task: null }, result);
  }

  /** The text the owner really typed; not a system reminder, task notification or team message. Only the transcript's own marker is trusted; team and other-session messages do not count as owner prompts. */
  #ownerText(r: Json, text: string): string | null {
    const origin = obj(r.origin);
    if (!(origin?.kind === 'human' || (r.promptSource === 'typed' && r.turnOrigin === 'human'))) return null;
    return ownerText(text);
  }

  #toolUse(b: Json, state: FileState, session: string, ts: number, result: PollResult): void {
    const callId = str(b.id);
    const tool = str(b.name);
    if (!callId || !tool) return;
    const input = obj(b.input) ?? {};
    const d = describeTool(tool, input);
    state.pending.set(callId, { tool, category: d.category, summary: d.summary, ...(d.file ? { file: d.file } : {}), ts });
    if (state.pending.size > 500) state.pending.delete(state.pending.keys().next().value as string);

      this.#emit(state, session, ts, { type: 'tool.start', data: { tool, category: d.category, summary: d.summary, callId, ...(d.file ? { file: d.file } : {}) } }, result);
    if (tool === 'SendMessage') {
      const text = str(input.message);
      const to = str(input.to);
      if (text && to && to !== '*') this.#message(state, session, ts, resolveAgent(to), text, str(input.summary), callId, result);
    } else if (tool === 'Agent') {
      const named = str(input.name) ? resolveAgent(str(input.name)) : '';
      const agent = named && !named.startsWith('ext:') ? named : resolveAgent(str(input.subagent_type) || 'general-purpose');
      this.#emit(state, session, ts, {
        type: 'agent.spawned', target: agent,
        data: { agent, callId, description: redact(str(input.description), 200), ...(str(input.model) ? { model: str(input.model) } : {}) },
      }, result);
    }
  }

  #message(state: FileState, session: string, ts: number, target: string, rawText: string, summary: string, callId: string, result: PollResult): void {
    const text = redact(rawText, 8000);
    this.#emit(state, session, ts, { type: 'message.sent', target, data: { text, native: true, callId, ...(summary ? { summary: redact(summary, 200) } : {}) } }, result);
  }

  #toolResult(b: Json, state: FileState, session: string, ts: number, result: PollResult): void {
    const callId = str(b.tool_use_id);
    if (!callId) return;
    let start = state.pending.get(callId);
    state.pending.delete(callId);
    if (!start) {
      // After a restart: take the summary from the start event.
      const row = this.#db.prepare("SELECT ts, data FROM events WHERE type = 'tool.start' AND json_extract(data, '$.callId') = ? LIMIT 1").get(callId) as { ts: number; data: string } | undefined;
      if (!row) return;
      const d = obj(JSON.parse(row.data)) ?? {};
      start = { tool: str(d.tool), category: str(d.category) || 'other', summary: str(d.summary), ...(str(d.file) ? { file: str(d.file) } : {}), ts: row.ts };
    }
    const failed = b.is_error === true;
    const base = { tool: start.tool, category: start.category as never, summary: start.summary, callId };
    if (failed) this.#emit(state, session, ts, { type: 'tool.fail', data: base }, result);
    else this.#emit(state, session, ts, { type: 'tool.end', data: { ...base, ...(start.file ? { file: start.file } : {}), ms: Math.max(0, ts - start.ts) } }, result);
  }

  /** The same message id repeats on several lines; only one row remains in the table. */
  #usage(message: Json, state: FileState, session: string, ts: number, result: PollResult): void {
    const id = str(message.id);
    const usage = obj(message.usage);
    const model = str(message.model);
    if (!id || !usage || !model || model.startsWith('<')) return;
    const cc = obj(usage.cache_creation);
    saveUsage(this.#db, {
      messageId: id, ts, session, agent: state.actor, model,
      input: num(usage.input_tokens), output: num(usage.output_tokens), cacheRead: num(usage.cache_read_input_tokens),
      cacheWrite5m: cc ? num(cc.ephemeral_5m_input_tokens) : num(usage.cache_creation_input_tokens), cacheWrite1h: cc ? num(cc.ephemeral_1h_input_tokens) : 0,
    });
    result.usage++;
  }
}
