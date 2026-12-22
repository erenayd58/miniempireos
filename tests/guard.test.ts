import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { studioCalls } from '../hooks/studio-calls.ts';

const REPO = path.resolve(import.meta.dirname, '..');
const claims = (command: string) => studioCalls(command).map((c) => c.claimed);

describe('studioCalls: what is a call of the studio CLI', () => {
  it.each([
    ['grep -rn "studio.ts" docs'],
    ['cat cli/studio.ts'],
    ['sed -i "s/a/b/" cli/studio.ts'],
    ['git commit -m "docs: node cli/studio.ts task start T-1 --as builder"'],
    ['echo "run node cli/studio.ts task start T-1 --as builder"'],
    ["cat <<'EOF' > notes.md\nnode cli/studio.ts task start T-1 --as builder\nEOF"],
    ['cat > prompt.txt <<EOF\nnode cli/studio.ts task create --as lead\nEOF\nclaude -p < prompt.txt'],
    ['timeout 280 claude -p --model haiku --max-budget-usd 0.50 < prompt.txt'],
    ['Get-Content cli\\studio.ts'],
    ['Select-String studio.ts docs\\*.md'],
    ['node tools/setup.mjs --list'],
    ['npm run build'],
  ])('ignores a command that only mentions it: %s', (command) => {
    expect(studioCalls(command)).toEqual([]);
  });

  it.each([
    ['node cli/studio.ts task start T-1 --as builder', [['builder']]],
    ['node cli\\studio.ts brief --as=lead', [['lead']]],
    ['cd cli && node studio.ts brief', [[]]],
    ['timeout 30 node cli/studio.ts brief --as lead', [['lead']]],
    ['FOO=1 node ./cli/studio.ts task list', [[]]],
    ['& node cli\\studio.ts brief --as lead', [['lead']]],
    ['npm run studio -- task list --as tester', [['tester']]],
    ['ls && node cli/studio.ts a --as x; node cli/studio.ts b --as y', [['x'], ['y']]],
    ['echo $(node cli/studio.ts inbox --as lead)', [['lead']]],
    ['echo "$(node cli/studio.ts inbox --as lead)"', [['lead']]],
    ['bash -c "node cli/studio.ts task start T-1 --as builder"', [['builder']]],
    ['node -e "require(\'child_process\').execFile(\'node\',[\'cli/studio.ts\',\'brief\'])"', [[]]],
    ['bash <<EOF\nnode cli/studio.ts x --as a\nEOF', [['a']]],
    ['cat <<EOF | bash\nnode cli/studio.ts x --as a\nEOF', [['a']]],
    // text inside a quoted argument is not a claim
    ['node cli/studio.ts task comment T-1 --text "use --as builder" --as lead', [['lead']]],
  ])('detects the call in: %s', (command, expected) => {
    expect(claims(command)).toEqual(expected);
  });
});

describe('guard hook: identity checks on real calls', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-guard-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (command: string, who: 'lead' | 'qa-engineer') =>
    spawnSync('node', [path.join(REPO, 'hooks', 'guard.ts')], {
      input: JSON.stringify({
        session_id: 's1', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command },
        ...(who === 'qa-engineer' ? { agent_id: 'a1', agent_type: 'qa-engineer' } : {}),
      }),
      encoding: 'utf8', env: { ...process.env, STUDIO_DB: path.join(dir, 'g.db') },
    }).stdout;

  it('still rejects recording as another agent', () => {
    expect(run('node cli/studio.ts task start T-1 --as qa-engineer', 'lead')).toContain('"deny"');
    expect(run('node cli/studio.ts task start T-1 --as lead', 'qa-engineer')).toContain('"deny"');
    expect(run('echo $(node cli/studio.ts inbox --as qa-engineer)', 'lead')).toContain('"deny"');
    expect(run('bash -c "node cli/studio.ts task list --as lead"', 'qa-engineer')).toContain('"deny"');
    expect(run('node cli/studio.ts task start T-1 --as qa-engineer && node cli/studio.ts task start T-2 --as lead', 'qa-engineer')).toContain('"deny"');
  });
  it('still requires a specialist to say who it is, but not the lead', () => {
    expect(run('node cli/studio.ts task list', 'qa-engineer')).toContain('Add --as qa-engineer');
    expect(run('node cli/studio.ts task start T-1 --as qa-engineer && node cli/studio.ts task list', 'qa-engineer')).toContain('Add --as qa-engineer');
    expect(run('node cli/studio.ts task list', 'lead')).toBe('');
  });
  it('allows the matching identity', () => {
    expect(run('node cli/studio.ts task start T-1 --as qa-engineer', 'qa-engineer')).toBe('');
    expect(run('node cli/studio.ts task create --title x --as lead', 'lead')).toBe('');
  });
  it('no longer rejects commands that only mention the CLI', () => {
    for (const who of ['lead', 'qa-engineer'] as const) {
      expect(run('grep -rn studio.ts docs', who), who).toBe('');
      expect(run('cat cli/studio.ts', who), who).toBe('');
      expect(run('git commit -m "docs: node cli/studio.ts task start T-1 --as builder"', who), who).toBe('');
      expect(run("cat > prompt.txt <<'EOF'\nnode cli/studio.ts task create --as builder\nEOF\nclaude -p < prompt.txt", who), who).toBe('');
    }
  });
});
