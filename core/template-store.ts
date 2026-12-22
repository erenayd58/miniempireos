/**
 * Templates are folders under templates/: template.json, organization.json, lead.md, agents/*.md and optional
 * workflow.json and skills/. Applying one creates the user's organization, agent files and CLAUDE.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_COMMUNICATION } from './communication.ts';
import { LEAD_ID, OrgError, parseAgentFile, renderAgentFile, validateDefinition, validateId, validateOrganization } from './org.ts';
import { agentFile, orgFile, refreshRoster, syncCommunication, syncLeadPrompt, writeOrganization } from './org-store.ts';
import { validateWorkflow } from './workflow.ts';
import { workflowFile } from './workflow-store.ts';

export interface TemplateInfo { id: string; name: string; description: string; agents: number }

const templatesDir = (root: string) => path.join(root, 'templates');
const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));

export function listTemplates(root: string): TemplateInfo[] {
  const dir = templatesDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_') && fs.existsSync(path.join(dir, e.name, 'template.json')))
    .map((e) => readJson(path.join(dir, e.name, 'template.json')) as TemplateInfo)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface ApplyTemplateOptions { /** Replace an organization that already exists (the old files are copied to company/backup-<time>/). */ force?: boolean }

export function applyTemplate(root: string, templateId: string, opts: ApplyTemplateOptions = {}): TemplateInfo {
  validateId(templateId, 'template id');
  const dir = path.join(templatesDir(root), templateId);
  if (!fs.existsSync(path.join(dir, 'template.json'))) throw new OrgError(`Unknown template: ${templateId}`);
  const org = validateOrganization(readJson(path.join(dir, 'organization.json')));
  if (fs.existsSync(orgFile(root))) {
    if (!opts.force) throw new OrgError('An organization already exists here. Use --force to replace it (a backup is kept).');
    const backup = path.join(root, 'company', `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    fs.mkdirSync(backup, { recursive: true });
    for (const f of [orgFile(root), workflowFile(root), path.join(root, 'company', 'lead.md')]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(backup, path.basename(f)));
    const agents = path.join(root, '.claude', 'agents');
    if (fs.existsSync(agents)) { fs.cpSync(agents, path.join(backup, 'agents'), { recursive: true }); fs.rmSync(agents, { recursive: true, force: true }); }
  }
  fs.mkdirSync(path.join(root, '.claude', 'agents'), { recursive: true });
  writeOrganization(root, org);
  for (const profile of org.agents) {
    const source = profile.id === LEAD_ID ? path.join(dir, 'lead.md') : path.join(dir, 'agents', `${profile.id}.md`);
    if (!fs.existsSync(source)) throw new OrgError(`The template has no prompt file for ${profile.id}.`);
    const raw = fs.readFileSync(source, 'utf8');
    const definition = validateDefinition(profile.id === LEAD_ID ? { model: 'inherit', tools: null, prompt: raw } : parseAgentFile(raw));
    const target = agentFile(root, profile.id);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, renderAgentFile(profile, definition));
  }
  const flow = path.join(dir, 'workflow.json');
  if (fs.existsSync(flow)) fs.writeFileSync(workflowFile(root), `${JSON.stringify(validateWorkflow(readJson(flow)), null, 2)}\n`);
  const skills = path.join(dir, 'skills');
  if (fs.existsSync(skills)) fs.cpSync(skills, path.join(root, '.claude', 'skills'), { recursive: true });
  const shared = path.join(templatesDir(root), '_shared', 'CLAUDE.md');
  const claudeMd = path.join(root, 'CLAUDE.md');
  if (fs.existsSync(shared) && (!fs.existsSync(claudeMd) || opts.force)) fs.writeFileSync(claudeMd, fs.readFileSync(shared, 'utf8').replaceAll('{{company}}', org.company));
  const lead = org.agents.find((a) => a.id === LEAD_ID)!;
  syncLeadPrompt(root, lead, fs.readFileSync(path.join(dir, 'lead.md'), 'utf8'));
  // The Communication section is the owner's setting, not the template's: a fresh file gets the defaults, an existing one is kept.
  if (!syncCommunication(root, DEFAULT_COMMUNICATION, { onlyIfMissing: true })) refreshRoster(root);
  return readJson(path.join(dir, 'template.json')) as TemplateInfo;
}
