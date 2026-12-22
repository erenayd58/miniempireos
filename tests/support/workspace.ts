/**
 * Runs before every test file. Points the core at a throwaway workspace that holds the Venture Studio roster,
 * so tests never depend on (or touch) the team the developer set up in the repository.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-test-'));
fs.mkdirSync(path.join(root, 'company'), { recursive: true });
fs.copyFileSync(path.join(import.meta.dirname, '..', '..', 'templates', 'venture-studio', 'organization.json'), path.join(root, 'company', 'organization.json'));
fs.writeFileSync(path.join(root, 'package.json'), '{}'); // a file tests can submit as a deliverable
process.env.AGENT_OFFICE_ROOT = root;
process.on('exit', () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ } });
