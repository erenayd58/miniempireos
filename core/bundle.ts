/**
 * Shareable agent and team bundles (one JSON file). A bundle is data only: it never carries code, paths,
 * secrets or the owner's identity. Importing is two steps (preview, then apply) and every field is
 * re-validated, so a bundle from a stranger cannot do more than a person typing into the editor.
 */
import { redact } from './redact.ts';
import {
  ELEVATED_TOOLS, LEAD_ID, MAX_AGENTS, OrgError, isElevated, slugId, validateDefinition, validateDepartment, validateProfile, validateId,
  type AgentRecord,
} from './org.ts';
import { readDefinition, readOrganization, saveAgent, writeOrganization } from './org-store.ts';
import type { Department } from './types.ts';

export const BUNDLE_FORMAT = 'agent-office.bundle';
export const BUNDLE_VERSION = 1;
export const MAX_BUNDLE_BYTES = 1_000_000;

export interface BundleMeta { name: string; description: string; author: string; license: string }
export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  version: typeof BUNDLE_VERSION;
  kind: 'agent' | 'team';
  meta: BundleMeta;
  /** Team bundles only. */
  organization?: { company: string; departments: Department[] };
  agents: AgentRecord[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export interface ExportOptions { kind: 'agent' | 'team'; /** Required for kind "agent". */ agentId?: string; meta?: Partial<BundleMeta> }
export interface ExportResult { bundle: Bundle; /** Agents whose prompt contained something that looked like a secret; it was masked. */ redacted: string[] }

export function exportBundle(root: string, opts: ExportOptions): ExportResult {
  const org = readOrganization(root);
  const redacted: string[] = [];
  const pick = opts.kind === 'agent'
    ? org.agents.filter((a) => a.id === opts.agentId)
    : org.agents;
  if (!pick.length) throw new OrgError(`No such agent: ${opts.agentId ?? ''}`);
  const agents = pick.map((profile) => {
    const def = readDefinition(root, profile.id);
    const prompt = redact(def.prompt, 20_000);
    if (prompt !== def.prompt) redacted.push(profile.id);
    return { profile, definition: { ...def, prompt } };
  });
  const usedDepartments = new Set(agents.map((a) => a.profile.department));
  const meta: BundleMeta = {
    name: text(opts.meta?.name, 80) || (opts.kind === 'agent' ? pick[0]!.name : org.company),
    description: text(opts.meta?.description, 300), author: text(opts.meta?.author, 80), license: text(opts.meta?.license, 40),
  };
  return {
    redacted,
    bundle: {
      format: BUNDLE_FORMAT, version: BUNDLE_VERSION, kind: opts.kind, meta, agents,
      ...(opts.kind === 'team' ? { organization: { company: org.company, departments: org.departments } } : { organization: { company: org.company, departments: org.departments.filter((d) => usedDepartments.has(d.id)) } }),
    },
  };
}

/** Parses and fully validates untrusted bundle text. Throws OrgError with a readable reason. */
export function parseBundle(raw: string): Bundle {
  if (raw.length > MAX_BUNDLE_BYTES) throw new OrgError('This file is too large to be a bundle (limit 1 MB).');
  let data: unknown;
  try { data = JSON.parse(raw); } catch { throw new OrgError('This file is not valid JSON.'); }
  if (!isObject(data) || data.format !== BUNDLE_FORMAT) throw new OrgError('This is not an MiniEmpireOS bundle.');
  if (typeof data.version !== 'number' || data.version > BUNDLE_VERSION) throw new OrgError(`Unsupported bundle version ${String(data.version)}; this app reads up to ${BUNDLE_VERSION}.`);
  if (data.kind !== 'agent' && data.kind !== 'team') throw new OrgError('The bundle kind must be "agent" or "team".');
  const orgIn = isObject(data.organization) ? data.organization : {};
  const departments = (Array.isArray(orgIn.departments) ? orgIn.departments : []).map((d) => validateDepartment(d));
  const agentsIn = Array.isArray(data.agents) ? data.agents : [];
  if (!agentsIn.length) throw new OrgError('The bundle contains no agents.');
  if (agentsIn.length > MAX_AGENTS) throw new OrgError(`A bundle can contain at most ${MAX_AGENTS} agents.`);
  if (data.kind === 'agent' && agentsIn.length !== 1) throw new OrgError('An agent bundle contains exactly one agent.');
  const metaIn = isObject(data.meta) ? data.meta : {};
  const agents = agentsIn.map((a) => {
    if (!isObject(a)) throw new OrgError('Every agent entry must be an object.');
    return { profile: validateProfile(a.profile, departments.length ? departments : [{ id: String((a.profile as { department?: unknown })?.department ?? ''), name: '-', color: '#8a91a0', description: '' }]), definition: validateDefinition(a.definition) };
  });
  if (new Set(agents.map((a) => a.profile.id)).size !== agents.length) throw new OrgError('Agent ids in the bundle must be unique.');
  return {
    format: BUNDLE_FORMAT, version: BUNDLE_VERSION, kind: data.kind,
    meta: { name: text(metaIn.name, 80) || 'Untitled', description: text(metaIn.description, 300), author: text(metaIn.author, 80), license: text(metaIn.license, 40) },
    organization: { company: text(orgIn.company, 80), departments },
    agents,
  };
}

export interface PreviewAgent {
  id: string; name: string; title: string; department: string; model: string; tools: string[] | null;
  /** Existing agent with the same id. */
  exists: boolean; elevated: boolean; promptChars: number; looksLikeSecret: boolean;
}
export interface BundlePreview { meta: BundleMeta; kind: Bundle['kind']; agents: PreviewAgent[]; newDepartments: string[]; elevatedCount: number; warnings: string[] }

export function previewBundle(root: string, bundle: Bundle): BundlePreview {
  const org = readOrganization(root);
  const known = new Set(org.agents.map((a) => a.id));
  const agents: PreviewAgent[] = bundle.agents.map(({ profile, definition }) => ({
    id: profile.id, name: profile.name, title: profile.title, department: profile.department, model: definition.model, tools: definition.tools,
    exists: known.has(profile.id), elevated: isElevated(definition), promptChars: definition.prompt.length, looksLikeSecret: redact(definition.prompt, 100_000) !== definition.prompt,
  }));
  const elevatedCount = agents.filter((a) => a.elevated).length;
  const warnings: string[] = [];
  if (elevatedCount) warnings.push(`${elevatedCount} agent(s) can run shell commands (${ELEVATED_TOOLS.join('/')} or all tools). Read their prompts before you accept.`);
  if (agents.some((a) => a.looksLikeSecret)) warnings.push('A prompt contains something that looks like a secret or token.');
  if (bundle.agents.some((a) => a.profile.id === LEAD_ID)) warnings.push('The bundle contains a lead agent; in merge mode it is ignored.');
  const have = new Set(org.departments.map((d) => d.id));
  return { meta: bundle.meta, kind: bundle.kind, agents, elevatedCount, warnings, newDepartments: (bundle.organization?.departments ?? []).filter((d) => !have.has(d.id)).map((d) => d.id) };
}

export interface ApplyOptions {
  /** What to do when an agent id already exists. */
  onConflict: 'skip' | 'replace' | 'rename';
  /** Needed when any imported agent has shell access. */
  confirmElevated?: boolean;
}
export interface ApplyResult { added: string[]; replaced: string[]; skipped: string[]; renamed: Record<string, string> }

/** Merges a bundle into the current organization. Never touches the lead, the owner or the organization name. */
export function applyBundle(root: string, bundle: Bundle, opts: ApplyOptions): ApplyResult {
  const preview = previewBundle(root, bundle);
  if (preview.elevatedCount && !opts.confirmElevated) throw new OrgError('This bundle gives shell access to some agents. Confirm explicitly to import it.');
  const result: ApplyResult = { added: [], replaced: [], skipped: [], renamed: {} };
  // Departments the bundle needs but the organization lacks.
  let org = readOrganization(root);
  const needed = new Map((bundle.organization?.departments ?? []).map((d) => [d.id, d]));
  const missing = [...new Set(bundle.agents.map((a) => a.profile.department))].filter((id) => !org.departments.some((d) => d.id === id));
  if (missing.length) {
    writeOrganization(root, { ...org, departments: [...org.departments, ...missing.map((id) => needed.get(id) ?? { id, name: id, color: '#8a91a0', description: '' })] });
  }
  for (const { profile, definition } of bundle.agents) {
    if (profile.id === LEAD_ID) { result.skipped.push(profile.id); continue; }
    org = readOrganization(root);
    const exists = org.agents.some((a) => a.id === profile.id);
    let id = profile.id;
    if (exists) {
      if (opts.onConflict === 'skip') { result.skipped.push(id); continue; }
      if (opts.onConflict === 'rename') {
        const base = slugId(id) || 'agent';
        for (let n = 2; ; n++) { id = validateId(`${base.slice(0, 36)}-${n}`); if (!org.agents.some((a) => a.id === id)) break; }
        result.renamed[profile.id] = id;
      }
    }
    if (org.agents.length >= MAX_AGENTS && !org.agents.some((a) => a.id === id)) throw new OrgError(`The organization is full (${MAX_AGENTS} agents).`);
    const saved = saveAgent(root, { profile: { ...profile, id }, definition }, { create: !org.agents.some((a) => a.id === id), confirmElevated: opts.confirmElevated });
    (org.agents.some((a) => a.id === saved.profile.id) ? result.replaced : result.added).push(saved.profile.id);
  }
  return result;
}
