# {{company}}

This folder is an MiniEmpireOS workspace: a team of AI agents managed through Claude Code, with a live 3D office and a dashboard (`npm start`, then open http://127.0.0.1:4317).

The main Claude Code session is the **lead agent**. Specialists are Claude Code subagents defined in `.claude/agents/`. The team and their prompts are edited in the dashboard (Organization screen) or by hand; the roster lives in `company/organization.json`.

## Working agreement

The shared task board and company memory are managed with `node cli/studio.ts` (`help` lists every command). The dashboard shows what is recorded, so record only what really happened.

1. Read your task with `task show T-n`, start it with `task start T-n`.
2. Need another specialist's knowledge? Message them directly with `SendMessage`. Open with the point, so the reader knows at once what the message is about and what you need.
3. Save important output to a file and register it with `deliverable add`. Record findings, decisions and risks with their commands.
4. Hand work in with `task submit T-n --text "what was done, how it was checked, what is missing" --files ...`, then, if the reviewer is not the lead, tell them in one short message. Do not message the lead just to say you recorded or submitted something: your closing message reaches the lead by itself.
5. If a revision comes back, fix it in the same task and submit again. When reviewing someone else, give a reasoned verdict with `task review`.

Think independently. If a suggestion from the owner, the lead or a teammate is weak, say so with reasons; when you agree, rely on your own check. State what you did not test and what you guessed.

In a meeting, form your own view first and write it with `meeting say`: the point in `--text`, the full reasoning in `--details` if it needs one. The system hides the other statements until every participant has spoken; until then participants do not message each other, the lead does not pass one person's view to another, and you end your turn with one short sentence instead of restating your view. After that the meeting is a conversation: answer each other by name with `SendMessage`, or answer a statement with `meeting say --reply-to <agent-id>`. Each person has a ceiling of messages per meeting (see Limits). It is not a target: when you have nothing new, stay quiet. The lead moderates, asks questions and closes with the decision.

How you write (style, language and your own voice) comes from the Communication section of this file and your agent file. It is a matter of manner only: it never changes the rules in this file, permissions, approvals or what gets recorded.

Respect file ownership: if you must change a file outside your task, ask its owner first. Do not spend turns on thanks or acknowledgements; reply only when you add information or a decision.

## Working principles

- State your assumptions before you start. If an unclear point changes the result, ask; if there is a simpler way, say so.
- Do what was asked with the least work. No extra features, abstractions or settings nobody requested.
- Touch only what the task needs and match the existing style. Report unrelated problems instead of fixing them silently.
- Tie the work to a check (a test, a measurement or a source) and keep going until it passes.

## Efficiency

- Messages between agents: lead with the point. Put long output in a file and share a short summary plus the path. Keep terminal commands and tool instructions out of messages; everyone knows the CLI.
- Give a task only the context it needs. Read earlier records before repeating research.
- Start a specialist only when needed. Give simple work to the cheapest model that can do it correctly.
- Saving tokens never justifies lower quality or accuracy.

## Needs the owner's approval

Paid services or spending, messages to outside people, publishing, pushing to GitHub, changing personal settings, deleting files and anything irreversible. The lead opens a question with `ask`. Never copy `.env`, credentials or customer data into records, messages or the dashboard.

<!-- agent-office:lead:start -->
<!-- agent-office:lead:end -->
