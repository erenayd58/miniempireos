# Architecture

## At a glance

```
Claude Code session (lead agent + subagents)
  ├─ hooks ────────────────► hooks/capture.ts ─┐
  ├─ studio CLI ───────────► core/actions.ts ──┼─► data/studio.db  (events = single source of truth)
  └─ session transcripts ──► server/transcripts ┘        │  read models update in the same transaction
        (read only)                                      ▼
Owner ◄── web (dashboard + 3D office) ◄── SSE ◄── server (127.0.0.1:4317)
  └── message / decision ──► commands table ──► hooks/wake.ts (asyncRewake) ──► the lead wakes up
```

One language (TypeScript), one process (Node 24). SQLite comes from Node itself (`node:sqlite`) and TypeScript runs without a build step. There is no Python, Docker or separate database.

## Layers

| Path | What it is | Depends on |
|---|---|---|
| `core/` | The headless library: event store, rules, organization model, bundles, templates. Published shape: `@miniempireos/core` | nothing outside `core/` |
| `server/` | HTTP API, SSE stream, transcript reader, usage accounting | `core/` |
| `hooks/`, `cli/` | The Claude Code adapter: hook scripts and the `studio` CLI agents use | `core/` |
| `web/src/ui`, `shell`, `screens`, `data` | Design system, app shell, screens, data layer | `core/` types only |
| `web/src/office` | The 3D office (React Three Fiber) | `core/` types only |
| `tools/` | start, setup, bake, audits, screenshots | everything |

`tests/boundaries.test.ts` fails the build if `core/` imports from another layer, or if a browser-facing core module pulls in Node APIs.

### Adding another provider

Claude Code is the only supported runtime in v1, but only `hooks/` and `server/transcripts.ts` know about it. Another runtime (for example Codex) needs an adapter that does two things: write events into the store (`append()` from `core/db.ts`) and read the owner's commands from the `commands` table. The dashboard, the office and the rules do not change. See "Claude Code integration" below for the contract the adapter replaces.

## The organization is data

- `company/organization.json`: owner, departments, agent profiles (name, title, department, expertise, authority, look).
- `.claude/agents/<id>.md`: Claude Code subagent files with the model, effort, tools and the system prompt. Every file that lists tools also lists `SendMessage` (added automatically, never a user choice): Claude Code gives a subagent only the tools in its list, so without it an agent could not message anyone outside an interactive agent-teams session. `npm start` adds it to older files. The lead's prompt lives in `company/lead.md` and is mirrored into a managed block of `CLAUDE.md`.
- `company/workflow.json`: rules you can change in the dashboard (distinct reviewer, owner-approval gate, default reviewer, project folders). Limits (concurrent agents, revisions, messages per person in a meeting, token budget) are stored in the database and edited in Settings.

`core/org.ts` validates everything (ids, colors, enums, lengths, tool names) and is shared with the browser. `core/org-store.ts` writes both files through a temp file and a rename. Shell access (`Bash`, `PowerShell`, or "all tools") must be confirmed explicitly, both in the editor and when importing a bundle.

The lead agent always has the id `lead`; it can be renamed and re-prompted but not deleted.

## Communication

How agents talk is configuration, not a second model pass. `core/communication.ts` holds the five styles (Natural, Professional, Technical, Concise, Custom) and the agent language. The choice is stored in the `settings` table (`communication`) and rendered into a managed `Communication` section of `CLAUDE.md`, between `agent-office:communication` markers; subagents read `CLAUDE.md` too, so the shared rules exist once. An agent's own character is the optional `voice` in its profile, written as one line under its identity line in the agent file (the lead's goes into the lead block). Custom text is quoted line by line inside the section so it cannot open headings or the managed markers, and every rendering ends with a statement that style never changes permissions, approvals, identity or recording. At boot the section is rendered again with the owner's saved choice (or the choice read back from the section when nothing is saved), so newer rule wording reaches existing workspaces without changing anyone's settings; applying a template does not touch a section that is already there.

Meetings: round one is independent. `meetingFor` in `core/queries.ts` is what `meeting show` returns to agents: while any participant other than the lead has not spoken (and the meeting is open) a caller sees only their own statements, the lead included. `hooks/guard.ts` adds three checks on `SendMessage` during round one: participants do not message each other, a participant who has spoken does not message the lead, and the lead's message to a participant may not repeat a run of six words from another participant's statement. `hooks/seal.ts` (SubagentStop) sends a participant's closing message back once when it is longer than 160 characters or repeats their statement, because Claude Code hands that message to the lead by itself. After round one each person has a ceiling of messages per meeting (`maxMeetingMessages`, default 6; statements plus messages to the lead or other participants), enforced by `meeting say` and the guard. A statement has a short `text`, optional `details` and an optional `replyTo` the speaker names with `--reply-to`; both live in the event, so older databases need no migration. The dashboard and the database keep the full record; a process that reads the database file directly can still see it, so this is a guardrail, not a sandbox, and a short paraphrase in a closing message is not detected.

### Conversation and operations log

`core/channels.ts` splits the record for reading; nothing is rewritten and no model is called. Messages, owner prompts and meeting statements are the conversation. A turn's closing message (`agent.stop`) is a turn report, and the first message of a turn after the sender recorded something (a statement, a submission, a review, a deliverable, a decision, research, a risk or an experiment) is a notice when it goes to the lead or to the task's reviewer, has no question mark, and is short (300 characters) or names the record (600). Anything else stays in the conversation. A reply link is drawn only when the record shows one: a statement's own `replyTo`, or a message sent in a turn that began after the other person's message, when that message was the latest one the sender received and was still unanswered. A message between two people who both take part in exactly one open meeting is shown in that meeting. Team Chat shows the conversation and, on its second tab, the operations log (notices, turn reports and coordination events); every line keeps its raw record behind a button. Inside a message, terminal commands are folded under "Technical detail" and known task, meeting, decision and question IDs are shown by their title, with the ID on hover.

## Bundles and templates

A **bundle** (`core/bundle.ts`) is one JSON file with one agent or a whole team. Export masks anything that looks like a secret and never includes the owner. Import is two steps: `preview` shows every agent, its tools and warnings; `apply` merges with a conflict policy (skip, replace, rename). All fields are validated again on import, the lead is never overwritten, and bundles cannot carry code or paths.

A **template** (`templates/<id>/`) is a folder: `template.json`, `organization.json`, `lead.md`, `agents/*.md`, optional `workflow.json` and `skills/`. `npm run setup` applies one.

## Event store

`EventData` in `core/types.ts` defines every event type. `append()` masks secrets, writes the event and updates the read tables (`projections.ts`) in the same transaction. Past events cannot be changed (a trigger prevents it). `node cli/studio.ts admin rebuild` regenerates the read tables.

`reduceLive` in `core/live.ts` derives each agent's current state from events. The live screen, history playback and the demo feed the same pure function from different event sources. Every behavior in the office has an event behind it.

## Live, history and demo

- **Live**: the server's SSE stream.
- **History**: recorded events from `/api/events`, replayed in the browser on a virtual clock.
- **Demo**: events generated in the browser memory. It never calls the server and cannot write to the database. It runs with no Claude Code and no API key and is always labelled "Demo".

The current mode is visible on every screen; writing is disabled in history and demo.

## HTTP contract

Body types live in `core/api.ts`. Errors return `{ "error": "message" }`; a rule violation is a 400.

| Endpoint | Purpose |
|---|---|
| `GET /api/snapshot` | The `Snapshot`: organization, workflow, limits, tables and live state |
| `GET /api/stream?after=<id>` | SSE. Each event: `id: <event id>`, `event: studio`, `data: StudioEvent`. Supports `Last-Event-ID` |
| `GET /api/events`, `/api/periods`, `/api/usage` | History, work periods, token usage |
| `GET /api/file?path=` | A text file inside the project (`projects/`, `company/`, `docs/`, delivered files) |
| `POST /api/commands`, `/api/inbox/:id/answer` | The owner's messages and decisions (optionally signed) |
| `POST /api/tasks`, `/api/tasks/:id/move` | Create and move tasks |
| `POST /api/projects`, `.../select`, `.../status` | Projects |
| `PUT /api/limits`, `PUT /api/workflow`, `PUT /api/organization`, `PUT /api/communication` | Settings |
| `GET/POST/PUT/DELETE /api/agents[/:id]`, `/api/departments[/:id]` | Edit the team |
| `PUT /api/agents/:id/config` | Change only model and effort |
| `POST /api/bundle/export`, `/preview`, `/apply` | Share agents and teams |
| `GET /api/approval/key`, `POST /api/approval/nonce`, `POST /api/approval/key` | Owner signing key (see `owner-approval.md`) |

## Security boundary

- The server listens on `127.0.0.1` only. A request is rejected when its `Host` is not local, or when a write carries an `Origin` that differs from the request's `Host` (DNS rebinding and CSRF).
- The UI cannot run commands. The owner's message is stored as data and passed to the lead as text.
- From tool calls only the `describeTool` summary is kept: no command text, file content or tool result. The model's thinking blocks are never read.
- Free text goes through `redact()`. Paths outside the project are not shown.
- Files under `~/.claude` are read only.
- Editing prompts and permissions is a privilege escalation path, so shell access needs explicit confirmation, imports are previewed, and every change is recorded as a `settings.changed` event.

## Claude Code integration

| Data | Source | Reliability |
|---|---|---|
| Tool start, end, failure | `PreToolUse`, `PostToolUse`, `PostToolUseFailure`; linked to an agent by `agent_type` | Official |
| Messages between agents | `PostToolUse` + `SendMessage` input | Official; the agent's final text also arrives with `SubagentStop` |
| Agent start, idle, stop | `SubagentStart`, `TeammateIdle`, `SubagentStop` | Official |
| Token usage | `usage` fields in the session transcript | Format is undocumented and may change between versions |
| Remaining subscription limit | not available from outside | Not shown |

Without hooks, `server/transcripts.ts` derives the same activity read-only from session transcripts; when both run, events are deduplicated by `callId`.

## Known limits

- In non-interactive `claude -p` sessions Claude Code does not spawn teammates: a named agent runs as an ordinary subagent. Agents started with the `Agent` tool run in the background by default, so a `-p` run that must continue after an agent finishes has to start it with `run_in_background: false` (see `tools/integration/prompt.txt`).
- Agent Teams is experimental. Live teammates end when the session closes; work continues from the task board and the handoff note.
- While no lead session is open, an owner message waits in the queue and the dashboard shows "not delivered".
- Cost is the API-equivalent at list prices; a subscription is not billed per token.
