import { useSyncExternalStore } from 'react';
import raw from '../../../templates/venture-studio/organization.json';
import type { AgentId, AgentProfile, Department, DepartmentId, Organization } from '@core/types.ts';
import { t } from '@/i18n/index.ts';

/** The roster used by the demo mode. It is a bundled copy of the Venture Studio template. */
export const DEMO_ORGANIZATION = raw as unknown as Organization;

/**
 * The organization shown right now. Live mode replaces it with the server's copy (see `setOrganization`);
 * demo mode uses DEMO_ORGANIZATION. Import it as a live binding and read it while rendering.
 */
export let organization: Organization = DEMO_ORGANIZATION;
let agents = new Map<AgentId, AgentProfile>();
let departments = new Map<DepartmentId, Department>();
const listeners = new Set<() => void>();
const index = () => {
  agents = new Map(organization.agents.map((a) => [a.id, a]));
  departments = new Map(organization.departments.map((d) => [d.id, d]));
};
index();

export function setOrganization(next: Organization): void {
  if (next === organization) return;
  organization = next;
  index();
  listeners.forEach((l) => l());
}
/** Re-renders the component when the organization changes (agents added, renamed, recolored). */
export const useOrganization = (): Organization => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => organization);

export const agentById = (id: AgentId | null | undefined): AgentProfile | undefined => (id ? agents.get(id) : undefined);
const FALLBACK_DEPARTMENT: Department = { id: '', name: '', color: '#8A91A0', description: '' };
export const departmentById = (id: DepartmentId): Department => departments.get(id) ?? FALLBACK_DEPARTMENT;
/** A readable name for ids that are not in the roster too (owner, system, `ext:` helpers). */
export function nameOf(id: AgentId | null | undefined): string {
  if (!id) return t('Unassigned');
  if (id === 'owner') return organization.owner.name;
  if (id === 'system') return t('System');
  return agents.get(id)?.name ?? (id.startsWith('ext:') ? t('Helper agent ({name})', { name: id.slice(4) }) : id);
}
export const colorOf = (id: AgentId | null | undefined): string => {
  const agent = agentById(id);
  return agent ? departmentById(agent.department).color : id === 'owner' ? '#E8A33D' : '#8A91A0';
};
