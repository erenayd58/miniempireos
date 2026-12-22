import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const core = path.join(import.meta.dirname, '..', 'core');
const files = fs.readdirSync(core).filter((f) => f.endsWith('.ts'));
const imports = (file: string) => [...fs.readFileSync(path.join(core, file), 'utf8').matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
const BROWSER_SAFE = ['org.ts', 'workflow.ts', 'types.ts', 'live.ts', 'api.ts', 'errors.ts', 'approval-payload.ts'];

describe('core boundaries', () => {
  it('never imports from the server, web, hooks, cli or tools', () => {
    for (const f of files) for (const i of imports(f)) expect(i, `${f} -> ${i}`).not.toMatch(/\.\.\/(server|web|hooks|cli|tools)\b|^@\//);
  });
  it('keeps browser-facing modules free of Node built-ins and of fs-backed modules', () => {
    for (const f of BROWSER_SAFE) for (const i of imports(f)) expect(i, `${f} -> ${i}`).not.toMatch(/^node:|-store\.ts$|db\.ts$|queries\.ts$|actions\.ts$|redact\.ts$/);
  });
  it('keeps every exported subpath pointing at a real file', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(core, 'package.json'), 'utf8')) as { exports: Record<string, string> };
    for (const target of Object.values(pkg.exports)) expect(fs.existsSync(path.join(core, target)), target).toBe(true);
  });
});
