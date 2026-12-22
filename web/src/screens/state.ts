import { useMemo } from 'react';
import { create } from 'zustand';
import type { AgentId, Task } from '@core/types.ts';
import { useStudio } from '@/data/index.ts';

export type PanelTarget = { kind: 'agent'; id: AgentId } | { kind: 'task'; id: string };

/** UI state only: the project filter and the item open in the right panel. Server data lives in `@/data`. */
interface UiState {
  project: string | null;
  panel: PanelTarget | null;
  /** Open editor dialog: an agent (null id = new agent) or the import dialog. */
  editor: { kind: 'agent'; id: AgentId | null } | { kind: 'import' } | null;
  setProject(id: string | null): void;
  openAgent(id: AgentId): void;
  openTask(id: string): void;
  closePanel(): void;
  openEditor(editor: UiState['editor']): void;
}
export const useUi = create<UiState>((set) => ({
  project: null,
  panel: null,
  setProject: (project) => set({ project }),
  openAgent: (id) => set({ panel: { kind: 'agent', id } }),
  openTask: (id) => set({ panel: { kind: 'task', id } }),
  closePanel: () => set({ panel: null }),
  editor: null,
  openEditor: (editor) => set({ editor }),
}));

const inScope = (item: { project: string | null }, project: string | null) => project === null || item.project === null || item.project === project;

/** Record lists filtered by the selected project. Company-level records (no project) are always visible. */
export function useScoped() {
  const data = useStudio((s) => s.data);
  const project = useUi((s) => s.project);
  return useMemo(() => {
    const pick = <T extends { project: string | null }>(list: T[] | undefined) => (list ?? []).filter((i) => inScope(i, project));
    return {
      project,
      tasks: pick(data?.tasks), meetings: pick(data?.meetings), decisions: pick(data?.decisions), inbox: pick(data?.inbox),
      commands: pick(data?.commands), research: pick(data?.research), deliverables: pick(data?.deliverables),
      experiments: pick(data?.experiments), risks: pick(data?.risks), lessons: pick(data?.lessons), handoffs: pick(data?.handoffs),
    };
  }, [data, project]);
}

export const isOpen = (t: Task) => t.status !== 'done';
