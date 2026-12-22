<div align="center">

<img src="branding/logo.svg" alt="MiniEmpireOS logo" width="96" />

# MiniEmpireOS

**Build your own AI empire.**

An open-source, living 3D office for your AI agents. Run a team of AI agents like a company, and watch them work.

Design your own organization, give every agent a role, a prompt, a model and permissions, and manage the work from a dashboard. Built for [Claude Code](https://claude.com/claude-code).

[English](README.md) · [Türkçe](README.tr.md) · **[Try the live demo](https://erenayd58.github.io/miniempireos/)** (no install) · [Watch the 40-second tour](https://github.com/erenayd58/miniempireos/releases/download/v0.1.0/miniempireos-tour.webm)

![The 3D office](docs/media/office.gif)

</div>

## What it is

MiniEmpireOS turns Claude Code subagents into a team you can see and steer:

- **Your own organization.** Add and remove agents and departments, edit roles, system prompts, models, effort and tool permissions in the browser. Nothing is hard-coded.
- **A live 3D office.** Agents walk to their desks, type, hold meetings and send each other messages. Every movement is driven by a real event, never a canned animation.
- **A dashboard.** Task board, decision inbox, team chat, boardroom, research, deliverables, token usage and history playback.
- **Templates.** Start from a software team, a research lab, a content agency, a solo builder or a venture studio.
- **Share agents safely.** Export one agent or a whole team as a JSON file; imports are previewed and validated before anything is saved.
- **Demo mode.** Try the whole interface with no Claude Code and no API key. The demo is clearly labelled and cannot write anything.
- **English and Turkish** interface, with a simple way to add more languages.

![Dashboard](docs/media/dashboard.png)

## Quick start

You need [Node.js 24 or newer](https://nodejs.org) and [Claude Code](https://claude.com/claude-code). Demo mode needs only Node.

```bash
git clone https://github.com/erenayd58/miniempireos.git
cd miniempireos
npm start
```

That one command installs dependencies, asks which template you want on the first run, builds the interface and opens http://localhost:4317. On Windows you can also double-click `start.cmd`; on macOS and Linux use `./start.sh`. If port 4317 is busy (for example another MiniEmpireOS is running), the next free port is used and printed; set `AGENT_OFFICE_PORT` to choose one.

Then, in the same folder, start Claude Code:

```bash
claude
```

The project's hooks are already configured in `.claude/settings.json`, so what the lead agent and its subagents do shows up in the office. Ask the lead for something ("plan a landing page for ...") and watch the team work. Use the **Demo** switch in the top bar to explore without Claude Code.

> The 3D office is pre-built and ships with the repository; there is nothing to bake on first run.

## Templates

| Template | Agents | For |
|---|---|---|
| `software-team` | 8 | Plan, build, test and review software (default) |
| `research-lab` | 7 | Investigate a question and check the evidence |
| `content-agency` | 7 | Plan, write, design and review content |
| `solo-builder` | 5 | One person building one project |
| `venture-studio` | 20 | Research, validate and build new product ideas |

```bash
npm run setup -- --list                      # see them
npm run setup -- --template research-lab    # first run
npm run setup -- --force --template solo-builder   # switch (your files are backed up)
```

## Make it yours

Open **Organization** in the dashboard. **Add agent** opens the editor: identity, system prompt (with a token estimate), model, effort, tools and the look of the character. Departments, the owner's name and workflow rules (who may review, the owner-approval gate, default reviewer, project folders) are in **Settings**.

![Organization chart](docs/media/team.png)

![Agent editor](docs/media/editor.png)

Giving an agent shell access (`Bash`, or "all tools") needs an explicit confirmation, because a prompt plus a shell is the same power as running commands yourself.

### Share and import

**Export** one agent from its editor, or the whole team from Settings. The file is plain JSON: profiles and prompts only, with secrets masked and without your name. **Import** on the Organization screen shows what is inside, which agents have shell access and which would be replaced, and saves nothing until you confirm.

### How the team talks

In **Settings → Communication** you choose a style (Natural by default, Professional, Technical, Concise, or Custom with your own text) and the language the agents write in (English or Turkish). The interface language is a separate choice under Appearance, and the lead follows the same style as everyone else. Each agent also has a one-line **Voice** in its editor (for example "calm and steady" or "curious about the customer"); the templates ship with one for every agent. The style is written once into a managed section of `CLAUDE.md`, which every agent reads, so nothing is repeated per agent and no extra model call rewrites messages. A style only changes manner: it cannot change permissions, approvals or what is recorded.

In a meeting the first round is independent: `meeting show` returns only your own statement until every participant has spoken, that includes the lead, and participants cannot message each other until then. After that the meeting is a conversation: people answer each other by name, up to a per-person ceiling (6 by default) that is a limit, not a target.

**Team Chat** shows what people said, Slack-style, with the message it answers above a reply. Notices such as "I recorded my view", turn reports and coordination go to the **operations log** tab, and every line keeps its raw record. The **Boardroom** shows the independent views first, then the discussion and the decision.

## How it works

```
Claude Code ─ hooks ─► event store (SQLite) ─► server ─► dashboard + 3D office
        ▲                                                       │
        └────────── owner messages and decisions ◄──────────────┘
```

Hooks record what agents do as events; the dashboard and the office are views of those events. Only short summaries are stored: no command text, file contents or tool output. Details: [docs/architecture.md](docs/architecture.md).

## Use the core as a library

`core/` is a headless package (`@miniempireos/core`): the event store, the task and review rules, the organization model, bundles and templates, with no UI and no server. See [core/README.md](core/README.md).

## Security

The server listens on `127.0.0.1` only, writes are protected against cross-site requests, and messages from the dashboard are data, never commands. An optional owner key (WebAuthn) makes approvals that other processes on your machine cannot forge. Read [SECURITY.md](SECURITY.md) and [docs/owner-approval.md](docs/owner-approval.md).

## Roadmap

- Claude Code is the supported runtime in v1. The adapter boundary (`hooks/` and `server/transcripts.ts`) is small on purpose so that other runtimes, such as Codex, can be added.
- More languages and more templates: contributions welcome.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Dependency licenses are listed in [docs/third-party.md](docs/third-party.md). MiniEmpireOS is released under the [MIT License](LICENSE).
