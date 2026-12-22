import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { OrgError, validateId } from '../core/org.ts';
import { agentFile, readOrganization, readRecord } from '../core/org-store.ts';
import { applyTemplate, listTemplates } from '../core/template-store.ts';

const repo = path.join(import.meta.dirname, '..');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-tpl-'));
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const workspace = (name: string) => {
  const root = path.join(base, name);
  fs.cpSync(path.join(repo, 'templates'), path.join(root, 'templates'), { recursive: true });
  return root;
};

describe('templates', () => {
  const all = listTemplates(repo);
  it('ships the five built-in templates', () => {
    expect(all.map((t) => t.id).sort()).toEqual(['content-agency', 'research-lab', 'software-team', 'solo-builder', 'venture-studio']);
  });
  for (const info of all) {
    it(`${info.id}: applies cleanly into an empty workspace`, () => {
      const root = workspace(info.id);
      applyTemplate(root, info.id);
      const org = readOrganization(root);
      expect(org.agents).toHaveLength(info.agents);
      for (const a of org.agents) {
        expect(fs.existsSync(agentFile(root, a.id)), a.id).toBe(true);
        expect(readRecord(root, a.id).definition.prompt.length, a.id).toBeGreaterThan(40);
        if (a.id !== 'lead') expect(readRecord(root, a.id).definition.tools?.includes('Agent') ?? false).toBe(false);
      }
      const claude = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
      expect(claude).toContain(`# ${org.company}`);
      expect(claude).toContain(org.agents.find((a) => a.id === 'lead')!.name);
      expect(claude).not.toContain('{{company}}');
    });
  }
  it('refuses to overwrite without force, then backs up and replaces', () => {
    const root = workspace('force');
    applyTemplate(root, 'software-team');
    expect(() => applyTemplate(root, 'solo-builder')).toThrow('already exists');
    applyTemplate(root, 'solo-builder', { force: true });
    expect(readOrganization(root).company).toBe('Solo Builder');
    expect(fs.readdirSync(path.join(root, 'company')).some((f) => f.startsWith('backup-'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.claude', 'agents', 'qa-engineer.md'))).toBe(false);
  });
  it('rejects unsafe or unknown template ids', () => {
    const root = workspace('bad');
    expect(() => applyTemplate(root, '../x')).toThrow(OrgError);
    expect(() => applyTemplate(root, 'nope')).toThrow('Unknown template');
    expect(() => validateId('../x')).toThrow();
  });
});
