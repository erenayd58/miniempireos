import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AgentProfile, Organization } from '../core/types.ts';
import { assignOffice } from '../web/src/office/assign.ts';
import { SLOTS } from '../web/src/office/layout.ts';

const load = (id: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'templates', id, 'organization.json'), 'utf8')) as Organization;
const agent = (id: string, department: string): AgentProfile => ({ ...load('solo-builder').agents[0]!, id, name: id, department });

describe('office assignment', () => {
  it('gives the Venture Studio roster the desks it was modeled for', () => {
    const org = load('venture-studio');
    const a = assignOffice(org.agents, org.departments);
    for (const p of org.agents) expect(a.slotOf.get(p.id), p.id).toBe(p.id);
    expect(a.relabel.size).toBe(0);
  });
  it.each(['software-team', 'research-lab', 'content-agency', 'solo-builder'])('seats every agent of %s at a distinct desk and relabels rooms', (id) => {
    const org = load(id);
    const a = assignOffice(org.agents, org.departments);
    expect(a.slotOf.size).toBe(org.agents.length);
    expect(new Set(a.slotOf.values()).size).toBe(org.agents.length);
    expect(a.slotOf.get('lead')).toBe('lead');
    expect(a.relabel.size).toBeGreaterThan(0);
  });
  it('keeps departments together when they fit', () => {
    const org = load('software-team');
    const a = assignOffice(org.agents, org.departments);
    const room = (id: string) => SLOTS.find((s) => s.id === a.slotOf.get(id))!.room;
    expect(new Set(['software-architect', 'frontend-developer', 'backend-developer'].map(room)).size).toBe(1);
  });
  it('scales past the number of desks: the surplus has no desk and nobody shares one', () => {
    const org = load('solo-builder');
    const many = [...org.agents, ...Array.from({ length: 35 }, (_, i) => agent(`extra-${i}`, 'build'))];
    const a = assignOffice(many, org.departments);
    expect(a.slotOf.size).toBe(SLOTS.length);
    expect(new Set(a.slotOf.values()).size).toBe(SLOTS.length);
    expect(a.slotOf.get('lead')).toBe('lead');
  });
  it('handles an empty or lead-less organization', () => {
    expect(assignOffice([], []).slotOf.size).toBe(0);
    const org = load('solo-builder');
    expect(assignOffice(org.agents.filter((x) => x.id !== 'lead'), org.departments).slotOf.size).toBe(org.agents.length - 1);
  });
});
