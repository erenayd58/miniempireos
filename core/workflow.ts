/** Workflow rules the user can change (company/workflow.json). Pure: safe to import in the browser. Missing fields fall back to the defaults. */
import { LEAD_ID, OrgError } from './org.ts';

export interface Workflow {
  /** Folders created inside every new project. */
  projectFolders: string[];
  /** A task's reviewer must differ from its assignee. */
  requireDistinctReviewer: boolean;
  /** A blocked or submitted task that says it waits for the owner's approval goes to the owner's inbox automatically. */
  ownerGate: boolean;
  /** Reviewer used when a task is created without one. */
  defaultReviewer: string;
}
export const DEFAULT_WORKFLOW: Workflow = {
  projectFolders: ['research', 'product', 'architecture', 'design', 'experiments', 'deliverables', 'reports', 'app'],
  requireDistinctReviewer: true,
  ownerGate: true,
  defaultReviewer: LEAD_ID,
};

const FOLDER = /^[a-z0-9][a-z0-9._-]{0,39}$/i;
export function validateWorkflow(input: unknown, base: Workflow = DEFAULT_WORKFLOW): Workflow {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new OrgError('The workflow must be an object.');
  const v = input as Record<string, unknown>;
  const out = { ...base };
  if (v.projectFolders !== undefined) {
    if (!Array.isArray(v.projectFolders) || v.projectFolders.length > 20 || v.projectFolders.some((f) => typeof f !== 'string' || !FOLDER.test(f) || f === '.' || f === '..')) {
      throw new OrgError('Project folders must be up to 20 simple folder names (letters, digits, . _ -).');
    }
    out.projectFolders = [...new Set(v.projectFolders as string[])];
  }
  for (const key of ['requireDistinctReviewer', 'ownerGate'] as const) {
    if (v[key] !== undefined) { if (typeof v[key] !== 'boolean') throw new OrgError(`${key} must be true or false.`); out[key] = v[key] as boolean; }
  }
  if (v.defaultReviewer !== undefined) { if (typeof v.defaultReviewer !== 'string' || !v.defaultReviewer) throw new OrgError('defaultReviewer must be an agent id.'); out.defaultReviewer = v.defaultReviewer; }
  return out;
}

