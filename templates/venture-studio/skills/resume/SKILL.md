---
name: resume
description: Resumes unfinished project work from the previous session using the records. Use when the owner says "continue", "where we left off", or reopens a project.
argument-hint: "[project]"
---

1. If a project is given, run `node cli/studio.ts project use <id>`; if you do not know the id, run `project list`. Project: $ARGUMENTS
2. Read `brief` and `projects/<project>/HANDOFF.md`. Check `inbox` for the owner's answered decisions.
3. Compare tasks shown as `in_progress` with their deliverables. The previous live agents have ended; if the records and the files disagree, trust the files and correct the task.
4. Move tasks whose blockers are cleared to `todo`. Restart only the specialists for the next tasks, giving each the task number, the relevant files and the earlier review notes.
5. Tell the owner in two or three sentences where we left off and what is being done now, then continue the work.
