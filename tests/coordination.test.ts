import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { COORDINATION_TOOLS, parseAgentFile, renderAgentFile, validateDefinition, validateProfile, type AgentDefinition } from '../core/org.ts';
import { ensureCoordinationTools } from '../core/org-store.ts';
import { applyTemplate, listTemplates } from '../core/template-store.ts';

const REPO = path.resolve(import.meta.dirname, '..');
const dirs: string[] = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-coord-')); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const profile = validateProfile({ id: 'writer', name: 'Nova', title: 'Writer', department: 'x', expertise: ['docs'] }, [{ id: 'x', name: 'X', color: '#336699', description: '' }]);
const def = (tools: string[] | null): AgentDefinition => ({ model: 'inherit', effort: null, tools, prompt: 'Write.' });
const toolsLine = (text: string) => /^tools: (.*)$/m.exec(text)?.[1];

describe('coordination tools in agent files', () => {
  it('lists SendMessage in every agent file that lists its tools', () => {
    expect(toolsLine(renderAgentFile(profile, def(['Read', 'Bash'])))).toBe('Read, Bash, SendMessage');
    expect(toolsLine(renderAgentFile(profile, def([])))).toBe('SendMessage'); // an empty allowlist must never turn into "all tools"
  });
  it('leaves "all tools" alone (they already include it)', () => {
    const text = renderAgentFile(profile, def(null));
    expect(text).toContain('disallowedTools: Agent');
    expect(toolsLine(text)).toBeUndefined();
  });
  it('does not make it part of the definition: parse strips it, so the editor and bundles stay clean', () => {
    const parsed = parseAgentFile(renderAgentFile(profile, def(['Read', 'Bash'])));
    expect(parsed.tools).toEqual(['Read', 'Bash']);
    expect(parseAgentFile(renderAgentFile(profile, def([]))).tools).toEqual([]);
    expect(() => validateDefinition(parsed)).not.toThrow();
    // rendering again is stable
    expect(renderAgentFile(profile, parsed)).toBe(renderAgentFile(profile, def(['Read', 'Bash'])));
  });
  it('is not a choice the user can add to or remove from the list of tools', () => {
    expect(() => validateDefinition(def(['SendMessage']))).toThrow();
    expect([...COORDINATION_TOOLS]).toEqual(['SendMessage']);
  });
});

describe('ensureCoordinationTools (workspaces created before the change)', () => {
  const write = (root: string, name: string, text: string) => { fs.mkdirSync(path.join(root, '.claude', 'agents'), { recursive: true }); fs.writeFileSync(path.join(root, '.claude', 'agents', `${name}.md`), text); };
  it('adds the tool to the tools line only, and is idempotent', () => {
    const root = temp();
    const old = '---\nname: builder\ndescription: "B"\ntools: Read, Grep, Bash\nmodel: sonnet\n---\n\nBody with tools: Read in it.\n';
    write(root, 'builder', old);
    write(root, 'inherits-all', '---\nname: x\ndisallowedTools: Agent\nmodel: inherit\n---\n\nBody\n');
    write(root, 'already', '---\nname: a\ntools: Read, SendMessage\nmodel: inherit\n---\n\nBody\n');
    expect(ensureCoordinationTools(root)).toEqual(['builder']);
    expect(fs.readFileSync(path.join(root, '.claude', 'agents', 'builder.md'), 'utf8')).toBe(old.replace('tools: Read, Grep, Bash', 'tools: Read, Grep, Bash, SendMessage'));
    expect(fs.readFileSync(path.join(root, '.claude', 'agents', 'inherits-all.md'), 'utf8')).not.toContain('SendMessage');
    expect(ensureCoordinationTools(root)).toEqual([]);
  });
  it('does nothing without an agents folder', () => {
    expect(ensureCoordinationTools(temp())).toEqual([]);
  });
});

describe('templates', () => {
  it.each(listTemplates(REPO).map((t) => t.id))('%s: every agent that lists tools can message (SendMessage present)', (id) => {
    const root = temp();
    fs.mkdirSync(path.join(root, 'company'), { recursive: true });
    fs.cpSync(path.join(REPO, 'templates'), path.join(root, 'templates'), { recursive: true });
    applyTemplate(root, id, { force: true });
    const files = fs.readdirSync(path.join(root, '.claude', 'agents'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const line = toolsLine(fs.readFileSync(path.join(root, '.claude', 'agents', f), 'utf8'));
      if (line !== undefined) expect(line.split(', '), f).toContain('SendMessage');
    }
  });
});
