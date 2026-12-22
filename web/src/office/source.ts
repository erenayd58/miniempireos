/** The office's only link to data. In the app it is the data store (web/src/data); in tests, a plain object. */
import type { LiveState } from '../../../core/live.ts';
import type { AgentId, AgentProfile, Department, StudioEvent, Task } from '../../../core/types.ts';

export interface OfficeSource {
  agents: AgentProfile[];
  departments: Department[];
  live(): LiveState;
  /** Real clock when live, virtual clock in replay and demo. */
  now(): number;
  /** Increments on mode change, first load or seeking: characters are placed without animation. */
  epoch(): number;
  /** Playback speed (1 when live). */
  rate(): number;
  tasks(): Task[];
  nameOf(id: AgentId): string;
  /** New events; `late` ones are not animated. The returned function unsubscribes. */
  subscribe(listener: (e: StudioEvent, late: boolean) => void): () => void;
}
