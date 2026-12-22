import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../core/actions.ts';
import { applyBundle, exportBundle, parseBundle, previewBundle } from '../core/bundle.ts';
import { openDb } from '../core/db.ts';
import { OrgError, isElevated, parseAgentFile, renderAgentFile, validateDefinition, validateId, validateOrganization } from '../core/org.ts';
import { deleteAgent, deleteDepartment, readOrganization, readRecord, saveAgent, saveDepartment } from '../core/org-store.ts';
import { createApp } from '../server/app.ts';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-org-'));
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const source = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'templates', 'venture-studio', 'organization.json'), 'utf8'));

let n = 0;
let root = '';
beforeEach(() => {
  root = path.join(base, String(++n));
  fs.mkdirSync(path.join(root, 'company'), { recursive: true });
  fs.mkdirSync(path.join(root, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(root, 'company', 'organization.json'), JSON.stringify(source));
});

const profile = (id: string, over: object = {}) => ({ id, name: `Agent ${id}`, title: 'Tester', department: source.departments[0].id, expertise: ['testing'], ...over });
const safe = { model: 'sonnet', effort: 'low', tools: ['Read', 'Grep'], prompt: 'Be careful.' };

describe('validation', () => {
  it('accepts only safe ids', () => {
    for (const bad of ['', 'Upper', '../x', 'a/b', 'a b', '-a', 'x'.repeat(41), 'a.md', 42]) expect(() => validateId(bad)).toThrow(OrgError);
    expect(validateId('qa-2')).toBe('qa-2');
  });
  it('rejects reserved ids, unknown departments, bad colors and control characters', () => {
    const org = (agent: object) => ({ ...source, agents: [...source.agents, agent] });
    expect(() => validateOrganization(org(profile('owner')))).toThrow('reserved');
    expect(() => validateOrganization(org(profile('x1', { department: 'nope' })))).toThrow('Unknown department');
    expect(() => validateOrganization(org(profile('x2', { look: { skin: 'red' } })))).toThrow('color');
    expect(() => validateOrganization(org(profile('x3', { name: 'a\u0000b' })))).toThrow('control');
    expect(() => validateOrganization({ ...source, agents: source.agents.filter((a: { id: string }) => a.id !== 'lead') })).toThrow('lead');
  });
  it('limits the tool list to the known set and never offers Agent', () => {
    expect(() => validateDefinition({ tools: ['Agent'] })).toThrow('Tool must be one of');
    expect(() => validateDefinition({ model: 'gpt-9' })).toThrow('Model');
    expect(isElevated({ tools: null })).toBe(true);
    expect(isElevated({ tools: ['Read', 'Bash'] })).toBe(true);
    expect(isElevated({ tools: ['Read', 'Grep'] })).toBe(false);
  });
});

describe('agent files', () => {
  it('round-trips the definition, including quotes, colons and a prompt that starts like the identity line', () => {
    const p = validateOrganization({ ...source, agents: [...source.agents, profile('tricky', { title: 'Lead: "QA" #1' })] }).agents.find((a) => a.id === 'tricky')!;
    const def = validateDefinition({ model: 'opus', effort: 'high', tools: ['Read', 'Edit'], prompt: 'You are the best.\n\n---\nnot front matter' });
    const text = renderAgentFile(p, def);
    expect(parseAgentFile(text)).toEqual(def);
    expect(text).toMatch(/^---\nname: tricky\ndescription: ".*Lead: \\"QA\\" #1/);
  });
  it('reads a hand-written file without an identity line', () => {
    expect(parseAgentFile('---\nname: x\nmodel: haiku\n---\nJust a prompt.\n')).toEqual({ model: 'haiku', effort: null, tools: null, prompt: 'Just a prompt.' });
  });
});

describe('store', () => {
  it('creates, updates and deletes an agent and keeps both files in step', () => {
    saveAgent(root, { profile: profile('helper'), definition: safe }, { create: true });
    expect(readOrganization(root).agents.some((a) => a.id === 'helper')).toBe(true);
    expect(readRecord(root, 'helper').definition).toEqual(safe);
    saveAgent(root, { profile: profile('helper', { name: 'Renamed' }), definition: { ...safe, prompt: 'New prompt' } });
    expect(readRecord(root, 'helper').profile.name).toBe('Renamed');
    expect(() => saveAgent(root, { profile: profile('helper'), definition: safe }, { create: true })).toThrow('already exists');
    deleteAgent(root, 'helper');
    expect(fs.existsSync(path.join(root, '.claude', 'agents', 'helper.md'))).toBe(false);
    expect(() => deleteAgent(root, 'lead')).toThrow('cannot be deleted');
  });
  it('asks for confirmation before granting shell access, but not for an agent that already has it', () => {
    const shell = { ...safe, tools: ['Read', 'Bash'] };
    expect(() => saveAgent(root, { profile: profile('risky'), definition: shell }, { create: true })).toThrow('shell commands');
    expect(() => saveAgent(root, { profile: profile('risky'), definition: { ...shell, tools: null } }, { create: true })).toThrow('shell commands');
    saveAgent(root, { profile: profile('risky'), definition: shell }, { create: true, confirmElevated: true });
    saveAgent(root, { profile: profile('risky'), definition: { ...shell, prompt: 'edited' } }); // already elevated
    saveAgent(root, { profile: profile('plain'), definition: safe }, { create: true });
    expect(() => saveAgent(root, { profile: profile('plain'), definition: shell })).toThrow('shell commands');
  });
  it('protects departments that still have agents', () => {
    saveDepartment(root, { id: 'ops-2', name: 'Ops 2', color: '#112233' }, true);
    saveAgent(root, { profile: profile('o', { department: 'ops-2' }), definition: safe }, { create: true });
    expect(() => deleteDepartment(root, 'ops-2')).toThrow('Move or delete');
    deleteAgent(root, 'o');
    deleteDepartment(root, 'ops-2');
  });
  it('leaves the organization untouched when a save fails', () => {
    const before = fs.readFileSync(path.join(root, 'company', 'organization.json'), 'utf8');
    expect(() => saveAgent(root, { profile: profile('bad', { department: 'zzz' }), definition: safe }, { create: true })).toThrow();
    expect(fs.readFileSync(path.join(root, 'company', 'organization.json'), 'utf8')).toBe(before);
    expect(fs.existsSync(path.join(root, '.claude', 'agents', 'bad.md'))).toBe(false);
  });
});

describe('bundles', () => {
  beforeEach(() => {
    saveAgent(root, { profile: profile('writer'), definition: { ...safe, prompt: 'Write clearly. key=AKIAABCDEFGHIJKLMNOP' } }, { create: true }); // audit-ignore (fake fixture)
  });
  it('exports without the owner and masks secrets in prompts', () => {
    const { bundle, redacted } = exportBundle(root, { kind: 'agent', agentId: 'writer' });
    expect(redacted).toEqual(['writer']);
    expect(JSON.stringify(bundle)).not.toContain('AKIAABCDEFGHIJKLMNOP'); // audit-ignore (fake fixture)
    expect(JSON.stringify(bundle)).not.toContain(source.owner.name);
    expect(bundle.agents).toHaveLength(1);
  });
  it('imports into another workspace: preview first, conflicts handled, lead ignored', () => {
    const team = exportBundle(root, { kind: 'team' }).bundle;
    const other = path.join(base, `other-${n}`);
    fs.mkdirSync(path.join(other, 'company'), { recursive: true });
    fs.mkdirSync(path.join(other, '.claude', 'agents'), { recursive: true });
    fs.writeFileSync(path.join(other, 'company', 'organization.json'), JSON.stringify({ ...source, departments: source.departments.slice(0, 1), agents: source.agents.filter((a: { id: string }) => a.id === 'lead').map((a: object) => ({ ...a, department: source.departments[0].id })) }));
    const parsed = parseBundle(JSON.stringify(team));
    const preview = previewBundle(other, parsed);
    expect(preview.agents.find((a) => a.id === 'writer')).toMatchObject({ exists: false, elevated: false });
    expect(preview.warnings.join(' ')).toMatch(/shell|lead/);
    expect(() => applyBundle(other, parsed, { onConflict: 'skip' })).toThrow('shell access'); // team bundle contains elevated agents
    const first = applyBundle(other, parsed, { onConflict: 'skip', confirmElevated: true });
    expect(first.added).toContain('writer');
    expect(first.skipped).toContain('lead');
    const one = parseBundle(JSON.stringify(exportBundle(root, { kind: 'agent', agentId: 'writer' }).bundle));
    const again = applyBundle(other, one, { onConflict: 'rename' });
    expect(again.renamed.writer).toBe('writer-2');
    expect(readOrganization(other).agents.some((a) => a.id === 'writer-2')).toBe(true);
  });
  it('rejects hostile or malformed files', () => {
    const good = JSON.parse(JSON.stringify(exportBundle(root, { kind: 'agent', agentId: 'writer' }).bundle));
    expect(() => parseBundle('{nope')).toThrow('not valid JSON');
    expect(() => parseBundle('{"format":"other"}')).toThrow('not an MiniEmpireOS bundle');
    expect(() => parseBundle(JSON.stringify({ ...good, version: 99 }))).toThrow('Unsupported');
    expect(() => parseBundle('x'.repeat(1_000_001))).toThrow('too large');
    for (const id of ['../../etc/passwd', 'A/B', 'a.md']) {
      const bad = JSON.parse(JSON.stringify(good));
      bad.agents[0].profile.id = id;
      expect(() => parseBundle(JSON.stringify(bad))).toThrow(OrgError);
    }
    const tools = JSON.parse(JSON.stringify(good));
    tools.agents[0].definition.tools = ['Agent'];
    expect(() => parseBundle(JSON.stringify(tools))).toThrow('Tool');
    const proto = JSON.parse(JSON.stringify(good).replace('{', '{"__proto__":{"polluted":true},'));
    expect(parseBundle(JSON.stringify(proto)).agents).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('http api', () => {
  const H = { host: '127.0.0.1:4317', 'content-type': 'application/json' };
  let db: ReturnType<typeof openDb>;
  let studio: ReturnType<typeof createApp>;
  beforeEach(() => { db = openDb(path.join(root, 'studio.db')); studio = createApp({ db, root, pollMs: 20 }); });
  afterEach(() => { studio.stop(); db.close(); });
  const send = (method: string, url: string, body?: unknown) => studio.app.request(`http://127.0.0.1:4317${url}`, { method, headers: H, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

  it('creates, edits and deletes an agent and records the change', async () => {
    const create = await send('POST', '/api/agents', { profile: profile('api-agent'), definition: safe });
    expect(create.status).toBe(201);
    expect((await send('GET', '/api/agents/api-agent')).status).toBe(200);
    expect((await send('PUT', '/api/agents/api-agent', { profile: profile('other'), definition: safe })).status).toBe(400); // id mismatch
    expect((await send('PUT', '/api/agents/api-agent', { profile: profile('api-agent', { title: 'Edited' }), definition: safe })).status).toBe(200);
    expect((await send('DELETE', '/api/agents/api-agent')).status).toBe(200);
    expect(db.prepare("SELECT COUNT(*) n FROM events WHERE type = 'settings.changed'").get()).toEqual({ n: 3 });
  });
  it('refuses shell access without confirmation and deleting an agent with open tasks', async () => {
    const shell = { ...safe, tools: ['Bash'] };
    expect((await send('POST', '/api/agents', { profile: profile('sh'), definition: shell })).status).toBe(400);
    expect((await send('POST', '/api/agents', { profile: profile('sh'), definition: shell, confirmElevated: true })).status).toBe(201);
    A.createTask({ db, actor: 'lead', origin: 'cli' }, { title: 'work', assignee: 'qa-engineer' });
    const res = await send('DELETE', '/api/agents/qa-engineer');
    expect(res.status).toBe(400);
    expect((await res.json() as { error: string }).error).toContain('open tasks');
  });
  it('previews and applies a bundle over http', async () => {
    const text = JSON.stringify(exportBundle(root, { kind: 'agent', agentId: 'lead' }).bundle);
    const preview = await send('POST', '/api/bundle/preview', { text });
    expect(preview.status).toBe(200);
    expect((await send('POST', '/api/bundle/apply', { text: 'junk' })).status).toBe(400);
    const applied = await send('POST', '/api/bundle/apply', { text, confirmElevated: true });
    expect(await applied.json()).toMatchObject({ skipped: ['lead'] });
  });
});

describe('workflow', () => {
  it('validates folders and flags, and persists changes', async () => {
    const { validateWorkflow, DEFAULT_WORKFLOW } = await import('../core/workflow.ts');
    const { readWorkflow, writeWorkflow } = await import('../core/workflow-store.ts');
    for (const bad of [{ projectFolders: ['../escape'] }, { projectFolders: ['a/b'] }, { projectFolders: 'x' }, { ownerGate: 'yes' }, []]) expect(() => validateWorkflow(bad)).toThrow(OrgError);
    expect(readWorkflow(root)).toEqual(DEFAULT_WORKFLOW);
    const next = writeWorkflow(root, { requireDistinctReviewer: false, projectFolders: ['notes', 'src'] }, ['lead']);
    expect(readWorkflow(root)).toEqual(next);
    expect(() => writeWorkflow(root, { defaultReviewer: 'ghost' }, ['lead'])).toThrow('Unknown default reviewer');
  });
});
