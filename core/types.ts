/**
 * Shared MiniEmpireOS contract. Hooks, CLI, server and web share these types.
 * Contains only pure types and constants; also usable in the browser.
 */

export const OWNER = 'owner';
export const LEAD = 'lead';
/** The `answer` field of a question the lead closed without an answer; not an owner answer. */
export const CLOSED_ANSWER = 'closed by the lead';

export type AgentId = string;

export const TASK_STATUSES = ['backlog', 'todo', 'in_progress', 'blocked', 'review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** The office behavior a tool use corresponds to. */
export type ActivityCategory =
  | 'coding'
  | 'reading'
  | 'terminal'
  | 'research'
  | 'communicating'
  | 'delegating'
  | 'planning'
  | 'other';

export type Stance = 'support' | 'object' | 'alternative' | 'question' | 'info';
/** `transcript`: a real event derived read-only from the session transcript when no hook ran. */
export type Origin = 'hook' | 'cli' | 'ui' | 'system' | 'transcript';

/** The owner's WebAuthn signature; binary fields are base64. `target`: the project for a message (empty if none), "Q-n#question digest" for a decision. */
export interface Approval {
  kind: 'command' | 'answer'; target: string; text: string; note: string; nonce: string; time: number;
  authenticatorData: string; clientDataJSON: string; signature: string;
}

/** Event type -> data body. Every body is stored as JSON. */
export interface EventData {
  'session.start': { source: string; model?: string };
  'session.end': { reason?: string };
  'owner.prompt': { text: string };
  'agent.spawned': { agent: AgentId; description?: string; model?: string; callId?: string };
  'agent.start': { instance?: string };
  'agent.idle': { instance?: string };
  'agent.stop': { instance?: string; summary?: string };
  'agent.waiting': { reason: string };
  'tool.start': { tool: string; category: ActivityCategory; summary: string; file?: string; callId?: string };
  'tool.end': { tool: string; category: ActivityCategory; summary: string; file?: string; callId?: string; ms?: number };
  'tool.fail': { tool: string; category: ActivityCategory; summary: string; callId?: string };
  'message.sent': { text: string; summary?: string; native: boolean; callId?: string };
  'task.created': {
    title: string; description?: string; assignee?: AgentId; reviewer?: AgentId; priority: Priority;
    status: TaskStatus; deps: string[]; acceptance?: string; nativeId?: string;
  };
  'task.assigned': { assignee: AgentId; from?: AgentId };
  'task.status': { from: TaskStatus; to: TaskStatus; note?: string };
  'task.submitted': { summary: string; files: string[] };
  'task.reviewed': { verdict: 'approve' | 'revise'; note: string; revision: number };
  'task.comment': { text: string };
  'meeting.started': { meetingId: string; title: string; room: 'board' | 'meeting-a' | 'meeting-b'; participants: AgentId[]; agenda?: string };
  'meeting.statement': { meetingId: string; stance: Stance; text: string; details?: string; replyTo?: number };
  'meeting.ended': { meetingId: string; outcome: string; rationale?: string };
  'decision.recorded': { decisionId: string; title: string; choice: string; rationale: string; alternatives: string[]; meetingId?: string };
  'inbox.asked': { inboxId: string; title: string; context: string; options: string[]; recommendation?: string; blocking: boolean };
  'inbox.answered': { inboxId: string; answer: string; note?: string; approval?: Approval };
  /** A question the lead withdrew before the owner answered. */
  'inbox.closed': { inboxId: string; reason: string };
  'command.queued': { commandId: string; text: string; approval?: Approval };
  'command.delivered': { commandId: string; via: string };
  'project.created': { name: string; slug: string; summary?: string; kind: 'internal' | 'project' };
  'project.status': { status: ProjectStatus };
  'project.selected': Record<string, never>;
  'research.added': { researchId: string; title: string; summary: string; confidence: 'low' | 'medium' | 'high'; verified: boolean; kind: 'finding' | 'competitor' | 'report'; sources: { title: string; url: string }[]; path?: string };
  'deliverable.added': { deliverableId: string; title: string; path: string; kind: string };
  'experiment.added': { experimentId: string; hypothesis: string; success: string; method?: string };
  'experiment.updated': { experimentId: string; status: 'running' | 'validated' | 'invalidated' | 'inconclusive'; result?: string; learning?: string };
  'risk.added': { riskId: string; title: string; impact: 'low' | 'medium' | 'high'; likelihood: 'low' | 'medium' | 'high'; mitigation?: string };
  'risk.updated': { riskId: string; status: 'open' | 'mitigated' | 'accepted' | 'closed'; note?: string };
  'lesson.added': { lessonId: string; text: string; scope: 'company' | 'project' };
  'handoff.saved': { summary: string; next: string[] };
  'settings.changed': { keys: string[] };
}
export type EventType = keyof EventData;
export type ProjectStatus = 'active' | 'paused' | 'archived';

export type StudioEvent = {
  [T in EventType]: {
    id: number;
    /** epoch ms */
    ts: number;
    type: T;
    actor: AgentId | 'system';
    target?: AgentId;
    project?: string;
    task?: string;
    session?: string;
    origin: Origin;
    data: EventData[T];
  };
}[EventType];

export interface Project { id: string; name: string; summary: string | null; kind: 'internal' | 'project'; status: ProjectStatus; createdAt: number; updatedAt: number }
export interface Task {
  id: string; project: string | null; title: string; description: string | null; acceptance: string | null; status: TaskStatus;
  priority: Priority; assignee: AgentId | null; reviewer: AgentId | null; createdBy: string; deps: string[]; revision: number;
  blockedReason: string | null; submission: string | null; files: string[]; createdAt: number; updatedAt: number; completedAt: number | null;
}
export interface Meeting {
  id: string; project: string | null; title: string; agenda: string | null; room: string; participants: AgentId[]; startedAt: number;
  endedAt: number | null; outcome: string | null; rationale: string | null;
  /** `id` is the statement event; `replyTo` is the statement it answers, as the speaker named it. */
  statements: { id: number; actor: AgentId; stance: Stance; text: string; details?: string | null; replyTo?: number | null; ts: number }[];
}
export interface Decision { id: string; project: string | null; title: string; choice: string; rationale: string; alternatives: string[]; by: AgentId; meeting: string | null; ts: number }
export interface InboxItem { id: string; project: string | null; title: string; context: string; options: string[]; recommendation: string | null; blocking: boolean; from: AgentId; createdAt: number; answer: string | null; answerNote: string | null; answeredAt: number | null }
export interface OwnerCommand { id: string; project: string | null; text: string; createdAt: number; deliveredAt: number | null; via: string | null }

/** The company roster; read from company/organization.json. */
export interface AgentProfile {
  id: AgentId; name: string; title: string; department: DepartmentId; tagline: string; expertise: string[]; authority: string;
  /** How this agent comes across in conversation (optional, one or two sentences). Rendered into the agent file. */
  voice?: string;
  look: {
    skin: string; hair: string; hairStyle: 'short' | 'bob' | 'long' | 'bun' | 'curly' | 'ponytail' | 'buzz' | 'sidepart' | 'afro' | 'hijab';
    top: string; topStyle: 'tshirt' | 'shirt' | 'hoodie' | 'blazer' | 'sweater' | 'vest' | 'labcoat' | 'overalls';
    bottom: string; shoes: string; accent: string;
    accessories: ('glasses' | 'headphones' | 'beanie' | 'scarf' | 'tie' | 'beard' | 'cap' | 'badge' | 'watch' | 'earrings')[];
    deskProp: string;
  };
}
export type DepartmentId = string;
export interface Department { id: DepartmentId; name: string; color: string; description: string }
export interface Organization { company: string; owner: { name: string; title: string }; departments: Department[]; agents: AgentProfile[] }
