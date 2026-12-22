import type { Presence } from '@core/live.ts';
import type { AgentProfile, Task, Project } from '@core/types.ts';
import type { ReactNode } from 'react';

export type Mode = 'live' | 'replay' | 'demo';
/** State of the live stream. Replay and demo modes have no connection and show none. */
export type Connection = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface AppShellProps {
  /** Current path; decides the active nav item */
  path: string;
  navigate(to: string): void;

  projects: Project[];
  /** `null`: all projects */
  activeProject: string | null;
  onSelectProject(id: string | null): void;

  mode: Mode;
  /** Mode requested from the mode switch; for replay the caller handles period selection */
  onModeChange(mode: Mode): void;
  /** Period text shown in replay mode, e.g. "Dec 12, 2:00 PM – 3:30 PM" */
  replayLabel?: string;
  connection: Connection;

  /** Lead (Atlas) presence; shown on the quick message button */
  leadPresence: Presence;
  /** If it throws, the box keeps its text and shows the error; the success toast is the caller's */
  onSendMessage(text: string, signed?: boolean): Promise<void>;

  /** Command palette search sources */
  agents: AgentProfile[];
  tasks: Task[];
  /** Nav badges */
  counts: { inbox: number; tasks: number; meetings: number };

  /** Office screen: nav collapses to an icon rail and content fills the area edge to edge */
  compact?: boolean;
  /** Full-width bottom slot (replay and demo playback bar) */
  playbackBar?: ReactNode;
  /** Right detail panel slot: narrows the content on the board, overlays the scene when `compact` */
  panel?: ReactNode;
  children: ReactNode;
}
