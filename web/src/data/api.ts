import { t } from '@/i18n/index.ts';
import type { Signature } from './approval.ts';
import type { AgentConfig, Communication, Limits, Snapshot, UsageReport, WorkPeriod } from '@core/api.ts';
import type { ApplyResult, BundlePreview, ExportResult } from '@core/bundle.ts';
import type { AgentDefinition, AgentRecord } from '@core/org.ts';
import type { Workflow } from '@core/workflow.ts';
import type { Department, EventType, Organization, Priority, StudioEvent, TaskStatus, ProjectStatus } from '@core/types.ts';

export class RequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** JSON request. Passes the server's error message through unchanged; turns a connection failure into a readable sentence. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new RequestError(t('Cannot reach the MiniEmpireOS server.'), 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: string } | null)?.error;
    throw new RequestError(message ?? (response.status >= 500 ? t('Cannot reach the MiniEmpireOS server.') : t('The request failed ({status}).', { status: response.status })), response.status);
  }
  return body as T;
}
const send = <T = unknown>(method: 'POST' | 'PUT' | 'DELETE', path: string, body: object = {}): Promise<T> =>
  request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const id = encodeURIComponent;

export interface EventQuery { types?: EventType[]; /** actor or target */ agent?: string; actor?: string; task?: string; from?: number; to?: number; after?: number; limit?: number; /** last N events */ last?: number }
export interface StudioFile { path: string; content: string; size: number; truncated: boolean }
export interface NewTaskInput { title: string; description?: string; acceptance?: string; assignee?: string; reviewer?: string; priority?: Priority; project?: string; status?: 'backlog' | 'todo'; deps?: string[] }

const events = (q: EventQuery) => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) params.set(k, Array.isArray(v) ? v.join(',') : String(v));
  return request<StudioEvent[]>(`/api/events?${params}`);
};

/** Raw endpoints. Screens use the mode-checking store object instead of this. */
export const api = {
  snapshot: () => request<Snapshot>('/api/snapshot'),
  events,
  /** All events matching the filter, regardless of the server's page limit. */
  async allEvents(q: EventQuery): Promise<StudioEvent[]> {
    const limit = 5000;
    const result: StudioEvent[] = [];
    for (let after = 0; ;) {
      const page = await events({ ...q, after, limit });
      result.push(...page);
      const last = page.at(-1);
      if (!last || page.length < limit) return result;
      after = last.id;
    }
  },
  periods: (days: number) => request<WorkPeriod[]>(`/api/periods?days=${days}`),
  usage: (days: number) => request<UsageReport>(`/api/usage?days=${days}`),
  file: (path: string) => request<StudioFile>(`/api/file?path=${id(path)}`),

  command: (text: string, project?: string, signature?: Signature) => send('POST', '/api/commands', { text, project, signature }),
  answer: (inboxId: string, answer: string, note?: string, signature?: Signature) => send('POST', `/api/inbox/${id(inboxId)}/answer`, { answer, note, signature }),
  createTask: (task: NewTaskInput) => send('POST', '/api/tasks', task),
  moveTask: (taskId: string, to: TaskStatus) => send('POST', `/api/tasks/${id(taskId)}/move`, { to }),
  createProject: (name: string, summary?: string) => send('POST', '/api/projects', { name, summary }),
  selectProject: (project: string) => send('POST', `/api/projects/${id(project)}/select`),
  projectStatus: (project: string, status: ProjectStatus) => send('POST', `/api/projects/${id(project)}/status`, { status }),
  limits: (limits: Partial<Limits>) => send('PUT', '/api/limits', limits),
  communication: (settings: Communication) => send('PUT', '/api/communication', settings),
  agentConfig: (agent: string, config: Pick<AgentConfig, 'model' | 'effort'>) => send('PUT', `/api/agents/${id(agent)}/config`, config),

  agent: (agent: string) => request<AgentRecord>(`/api/agents/${id(agent)}`),
  createAgent: (record: { profile: AgentRecord['profile']; definition: AgentDefinition }, confirmElevated = false) => send<AgentRecord>('POST', '/api/agents', { ...record, confirmElevated }),
  updateAgent: (agent: string, record: { profile: AgentRecord['profile']; definition: AgentDefinition }, confirmElevated = false) => send<AgentRecord>('PUT', `/api/agents/${id(agent)}`, { ...record, confirmElevated }),
  deleteAgent: (agent: string) => send('DELETE', `/api/agents/${id(agent)}`),
  createDepartment: (department: Department) => send<Department>('POST', '/api/departments', department),
  updateDepartment: (department: Department) => send<Department>('PUT', `/api/departments/${id(department.id)}`, department),
  deleteDepartment: (department: string) => send('DELETE', `/api/departments/${id(department)}`),
  updateOrganization: (patch: Partial<Pick<Organization, 'company' | 'owner'>>) => send<Organization>('PUT', '/api/organization', patch),
  updateWorkflow: (patch: Partial<Workflow>) => send<Workflow>('PUT', '/api/workflow', patch),
  exportBundle: (input: { kind: 'agent' | 'team'; agentId?: string; meta?: { name?: string; description?: string; author?: string; license?: string } }) => send<ExportResult>('POST', '/api/bundle/export', input),
  previewBundle: (text: string) => send<BundlePreview>('POST', '/api/bundle/preview', { text }),
  applyBundle: (text: string, onConflict: 'skip' | 'replace' | 'rename', confirmElevated: boolean) => send<ApplyResult>('POST', '/api/bundle/apply', { text, onConflict, confirmElevated }),
};
