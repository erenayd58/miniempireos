---
name: archive
description: Closes and archives a project while preserving what was learned. Use for "archive the project" or "let's close it".
argument-hint: "[project]"
disable-model-invocation: true
---

Project: $ARGUMENTS

1. List the open tasks; if work is still in progress, tell the owner and do not close without approval.
2. Write `reports/closure.md`: goal, outcome, effort spent (from the usage records), assumptions that proved invalid, and the condition for reopening.
3. Generalize lessons that will help other work, with no private information, customer names or figures; record them with `lesson add --scope company` and add them to `company/lessons.md`.
4. Write a `handoff`, then run `project status <id> archived`. Files are not deleted, and the project can be reactivated later.
