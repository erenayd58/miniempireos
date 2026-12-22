# @miniempireos/core

The headless part of MiniEmpireOS. It has no UI, no HTTP server and no network access, so you can use it from your own tools.

- `db.ts`, `actions.ts`, `queries.ts`, `projections.ts`: an append-only event store on `node:sqlite` with read-model tables, and the rules for tasks, reviews, meetings, decisions and the owner's inbox.
- `org.ts`, `org-store.ts`: the organization model (departments, agents, prompts, tools), validation, and atomic file storage. `workflow.ts` holds the rules you can configure.
- `bundle.ts`, `template-store.ts`: share an agent or a team as one JSON file; start from a template.
- `live.ts`: a pure reducer that turns events into "who is doing what right now".

Everything is plain TypeScript that Node 24 runs without a build step. Rules for the code in this folder (checked by `tests/boundaries.test.ts`): it never imports from `server/`, `web/`, `hooks/`, `cli/` or `tools/`, and `org.ts`, `workflow.ts`, `types.ts`, `live.ts` and `api.ts` stay free of Node APIs so the browser can use them.

```ts
import { openDb } from '@miniempireos/core/db';
import * as actions from '@miniempireos/core/actions';
```

Set `AGENT_OFFICE_ROOT` to point the core at a workspace folder other than the repository.
