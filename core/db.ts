import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EventData, EventType, Origin, StudioEvent } from './types.ts';
import { redactDeep } from './redact.ts';
import { project } from './projections.ts';

/** Workspace root. Defaults to the repository; set AGENT_OFFICE_ROOT to run the core against another folder. */
export const ROOT = process.env.AGENT_OFFICE_ROOT ? path.resolve(process.env.AGENT_OFFICE_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const dbPath = () => process.env.STUDIO_DB ?? path.join(ROOT, 'data', 'studio.db');

const SCHEMA_VERSION = 2;

/** The `events` table is the single source of truth; the other tables are views that can be rebuilt from it. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL, actor TEXT NOT NULL,
  target TEXT, project TEXT, task TEXT, session TEXT, origin TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS events_type ON events(type, id);
CREATE INDEX IF NOT EXISTS events_actor ON events(actor, id);
-- The same tool call can arrive from both the hook and the transcript; the first writer wins.
DROP INDEX IF EXISTS events_callid;
CREATE UNIQUE INDEX IF NOT EXISTS events_call ON events(json_extract(data, '$.callId'), type) WHERE json_extract(data, '$.callId') IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'event records cannot be modified'); END;

CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, summary TEXT, kind TEXT NOT NULL, status TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, description TEXT, acceptance TEXT, status TEXT NOT NULL, priority TEXT NOT NULL,
  assignee TEXT, reviewer TEXT, createdBy TEXT NOT NULL, deps TEXT NOT NULL DEFAULT '[]', revision INTEGER NOT NULL DEFAULT 0,
  blockedReason TEXT, submission TEXT, files TEXT NOT NULL DEFAULT '[]', nativeId TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, completedAt INTEGER);
CREATE TABLE IF NOT EXISTS meetings (id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, agenda TEXT, room TEXT NOT NULL, participants TEXT NOT NULL, startedAt INTEGER NOT NULL, endedAt INTEGER, outcome TEXT, rationale TEXT);
CREATE TABLE IF NOT EXISTS statements (eventId INTEGER PRIMARY KEY, meeting TEXT NOT NULL, actor TEXT NOT NULL, stance TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, choice TEXT NOT NULL, rationale TEXT NOT NULL, alternatives TEXT NOT NULL, by_ TEXT NOT NULL, meeting TEXT, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, context TEXT NOT NULL, options TEXT NOT NULL, recommendation TEXT, blocking INTEGER NOT NULL, from_ TEXT NOT NULL, createdAt INTEGER NOT NULL, answer TEXT, answerNote TEXT, answeredAt INTEGER);
CREATE TABLE IF NOT EXISTS commands (id TEXT PRIMARY KEY, project TEXT, text TEXT NOT NULL, createdAt INTEGER NOT NULL, deliveredAt INTEGER, via TEXT);
CREATE TABLE IF NOT EXISTS research (id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, summary TEXT NOT NULL, confidence TEXT NOT NULL, verified INTEGER NOT NULL, kind TEXT NOT NULL, sources TEXT NOT NULL, path TEXT, by_ TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS deliverables (id TEXT PRIMARY KEY, project TEXT, task TEXT, title TEXT NOT NULL, path TEXT NOT NULL, kind TEXT NOT NULL, by_ TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS experiments (id TEXT PRIMARY KEY, project TEXT, hypothesis TEXT NOT NULL, success TEXT NOT NULL, method TEXT, status TEXT NOT NULL, result TEXT, learning TEXT, by_ TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS risks (id TEXT PRIMARY KEY, project TEXT, title TEXT NOT NULL, impact TEXT NOT NULL, likelihood TEXT NOT NULL, mitigation TEXT, status TEXT NOT NULL, note TEXT, by_ TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, project TEXT, text TEXT NOT NULL, scope TEXT NOT NULL, by_ TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS handoffs (eventId INTEGER PRIMARY KEY, project TEXT, summary TEXT NOT NULL, next TEXT NOT NULL, ts INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS counters (prefix TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage (
  messageId TEXT PRIMARY KEY, ts INTEGER NOT NULL, session TEXT NOT NULL, agent TEXT NOT NULL, model TEXT NOT NULL,
  input INTEGER NOT NULL, output INTEGER NOT NULL, cacheRead INTEGER NOT NULL, cacheWrite5m INTEGER NOT NULL, cacheWrite1h INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS usage_ts ON usage(ts);
CREATE TABLE IF NOT EXISTS usage_files (path TEXT PRIMARY KEY, offset INTEGER NOT NULL);
`;

/** Tables derived from events; `rebuild` clears and regenerates them. */
export const PROJECTION_TABLES = ['projects', 'tasks', 'meetings', 'statements', 'decisions', 'inbox', 'commands', 'research', 'deliverables', 'experiments', 'risks', 'lessons', 'handoffs'] as const;

export function openDb(file = dbPath()): DatabaseSync {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 8000 });
  const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  if (version < SCHEMA_VERSION) {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
  db.exec('PRAGMA synchronous = NORMAL');
  return db;
}

/** A write transaction that allows nested calls. BEGIN IMMEDIATE prevents cross-process races. */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Human-readable sequential id: T-12, D-3 */
export function nextId(db: DatabaseSync, prefix: string): string {
  const row = db.prepare('INSERT INTO counters(prefix, value) VALUES(?, 1) ON CONFLICT(prefix) DO UPDATE SET value = value + 1 RETURNING value').get(prefix) as { value: number };
  return `${prefix}-${row.value}`;
}

export interface NewEvent<T extends EventType> {
  type: T; actor: string; data: EventData[T]; origin: Origin;
  target?: string | null; project?: string | null; task?: string | null; session?: string | null; ts?: number;
}

/** Records the event with redaction and updates the views in the same transaction. Returns null if the same tool call is already recorded. */
export function append<T extends EventType>(db: DatabaseSync, e: NewEvent<T>): StudioEvent | null {
  return tx(db, () => {
    const ts = e.ts ?? Date.now();
    const data = redactDeep(e.data, 20_000);
    const row = db.prepare('INSERT INTO events(ts, type, actor, target, project, task, session, origin, data) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id')
      .get(ts, e.type, e.actor, e.target ?? null, e.project ?? null, e.task ?? null, e.session ?? null, e.origin, JSON.stringify(data)) as { id: number } | undefined;
    if (!row) return null;
    const event = {
      id: row.id, ts, type: e.type, actor: e.actor, origin: e.origin, data,
      ...(e.target ? { target: e.target } : {}), ...(e.project ? { project: e.project } : {}),
      ...(e.task ? { task: e.task } : {}), ...(e.session ? { session: e.session } : {}),
    } as StudioEvent;
    project(db, event);
    return event;
  });
}

export function rowToEvent(r: Record<string, unknown>): StudioEvent {
  const e: Record<string, unknown> = { id: r.id, ts: r.ts, type: r.type, actor: r.actor, origin: r.origin, data: JSON.parse(r.data as string) };
  for (const k of ['target', 'project', 'task', 'session']) if (r[k] != null) e[k] = r[k];
  return e as StudioEvent;
}

export const eventsAfter = (db: DatabaseSync, id: number, limit = 1000): StudioEvent[] =>
  db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT ?').all(id, limit).map(rowToEvent);

/** Regenerates the views from the event log. */
export function rebuild(db: DatabaseSync): number {
  return tx(db, () => {
    for (const t of PROJECTION_TABLES) db.exec(`DELETE FROM ${t}`);
    let n = 0;
    for (const row of db.prepare('SELECT * FROM events ORDER BY id').all()) { project(db, rowToEvent(row)); n++; }
    return n;
  });
}

export function getSetting<T>(db: DatabaseSync, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}
export function setSetting(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}
