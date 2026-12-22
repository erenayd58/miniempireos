---
name: status
description: Summarizes the current state of the company or a project. Use when the owner says "where do we stand", "give me a report", or "what is going on".
argument-hint: "[project]"
---

Status record:

!`node cli/studio.ts brief`

If needed, drill down with `task list --all`, `meeting show`, `task show`. Requested project: $ARGUMENTS

Answer the owner in this order: the decision expected from them, what is done, what is in progress and who is responsible, blockers and risks, the next step. Do not report progress that is not in the records. Do not start agents for this query.
