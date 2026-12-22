import type { EventData, AgentId, Decision, OwnerCommand, InboxItem, Meeting, Organization, StudioEvent, Task, Project } from './types.ts';
import type { Communication } from './communication.ts';
import type { LiveState } from './live.ts';
import type { Workflow } from './workflow.ts';

/** The HTTP contract between server and web. Endpoints are listed in docs/architecture.md. */
type Saved<T, Id extends keyof T> = Omit<T, Id> & { id: string; project: string | null; by: AgentId };
export type Research = Saved<EventData['research.added'], 'researchId'> & { ts: number };
export type Deliverable = Saved<EventData['deliverable.added'], 'deliverableId'> & { ts: number; task: string | null };
export type Experiment = Saved<EventData['experiment.added'], 'experimentId'> & { status: EventData['experiment.updated']['status']; result: string | null; learning: string | null; createdAt: number; updatedAt: number };
export type Risk = Saved<EventData['risk.added'], 'riskId'> & { status: EventData['risk.updated']['status']; note: string | null; createdAt: number; updatedAt: number };
export type Lesson = Saved<EventData['lesson.added'], 'lessonId'> & { ts: number };
export interface Handoff { eventId: number; project: string | null; summary: string; next: string[]; ts: number }

export interface AgentConfig { model: string; effort: string | null; tools: string[] | null }
export interface Limits { maxConcurrentAgents: number; maxRevisions: number; maxMeetingMessages: number; dailyTokenBudget: number | null }

export type { Communication, CommunicationStyle, AgentLanguage } from './communication.ts';
export interface Snapshot {
  organization: Organization;
  projects: Project[];
  activeProject: string | null;
  tasks: Task[];
  meetings: Meeting[];
  decisions: Decision[];
  inbox: InboxItem[];
  commands: OwnerCommand[];
  research: Research[];
  deliverables: Deliverable[];
  experiments: Experiment[];
  risks: Risk[];
  lessons: Lesson[];
  handoffs: Handoff[];
  agentConfigs: Record<AgentId, AgentConfig>;
  limits: Limits;
  communication: Communication;
  workflow: Workflow;
  live: LiveState;
  lastEventId: number;
  /** hooks: project hooks installed; wake: a waiter runs while the lead is idle */
  integration: { hooks: boolean; transcripts: boolean; wake: boolean };
}

/** A work period with no silence longer than 30 minutes; selected in history replay. */
export interface WorkPeriod { from: number; to: number; events: number; agents: AgentId[]; highlights: StudioEvent[] }

export interface UsageBucket { key: string; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number; messages: number }
export interface UsageReport {
  from: number; to: number; total: UsageBucket; byDay: UsageBucket[]; byModel: UsageBucket[]; byAgent: UsageBucket[];
  /** Active time per agent (ms), computed from tool uses */
  activeMs: Record<AgentId, number>;
  /** Models with unknown pricing; their costs are excluded from totals */
  unpriced: string[];
}
export interface ApiError { error: string }
