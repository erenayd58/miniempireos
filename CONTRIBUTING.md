# Contributing

Thanks for helping. MiniEmpireOS is a small codebase on purpose; please keep changes focused.

## Setup

```
npm ci
npm test            # unit and integration tests (Vitest)
npm run typecheck   # TypeScript, no build step needed to run the code
npm run dev:web     # UI with hot reload (needs `npm run server` in another terminal)
```

Node 24 or newer is required (`node:sqlite`, native TypeScript).

## Ground rules

- **Layers.** `core/` is a library: it must not import from `server/`, `web/`, `hooks/`, `cli/` or `tools/`. `tests/boundaries.test.ts` enforces this.
- **Text.** English is the source language for every user-visible string. In the UI write `t('English text')`; the first argument must be a plain string literal. Add the Turkish translation in `web/src/i18n/tr/`. `tests/i18n.test.ts` fails when an entry is missing or stale. Other languages are welcome: add a dictionary and register it in `web/src/i18n/index.ts`.
- **Tests.** Behavior changes come with a test. Rules live in `core/`, not in the server or the UI.
- **No personal data.** Never commit real names, keys, paths or transcripts. `npm run audit:privacy` scans for them; add your own terms to the untracked `.audit-terms.local`.
- **Dependencies.** Prefer none. A new dependency needs a license compatible with MIT (`npm run audit:licenses`).
- **The 3D office.** The geometry and lighting are baked (`npm run bake`), and the baked files in `web/public/office/` are committed. If you change `web/src/office/layout.ts` or the model code, rebake and commit the result; see `docs/art-direction.md` for the look we aim for.

## Pull requests

Small, with a clear description of the problem and how you checked the fix. Screenshots for UI changes. CI runs typecheck, tests, build and both audits on Linux, macOS and Windows.
