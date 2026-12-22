/** File access for company/workflow.json. */
import fs from 'node:fs';
import path from 'node:path';
import { OrgError } from './org.ts';
import { DEFAULT_WORKFLOW, validateWorkflow, type Workflow } from './workflow.ts';

export const workflowFile = (root: string) => path.join(root, 'company', 'workflow.json');
export function readWorkflow(root: string): Workflow {
  try { return validateWorkflow(JSON.parse(fs.readFileSync(workflowFile(root), 'utf8'))); } catch { return DEFAULT_WORKFLOW; }
}
export function writeWorkflow(root: string, patch: unknown, agentIds: string[]): Workflow {
  const next = validateWorkflow(patch, readWorkflow(root));
  if (!agentIds.includes(next.defaultReviewer)) throw new OrgError(`Unknown default reviewer: ${next.defaultReviewer}`);
  const file = workflowFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`);
  fs.renameSync(temp, file);
  return next;
}
