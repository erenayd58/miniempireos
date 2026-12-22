import '@xyflow/react/dist/style.css';
import { Background, Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { ArrowRight, Plus, Upload } from 'lucide-react';
import { useMemo } from 'react';
import { LEAD } from '@core/types.ts';
import { agentById, colorOf, organization, useOrganization } from '@/data/index.ts';
import { t, tn, useT } from '@/i18n/index.ts';
import { AgentAvatar, Button, Panel, StatusDot } from '@/ui/index.ts';
import { readOnlyHint, useCanWrite } from './writes.ts';
import { useDeepLink } from './deeplink.ts';
import { useHistory } from './load.ts';
import { AgentChip, Screen, usePresence } from './parts.tsx';
import { useUi } from './state.ts';

type AgentNode = Node<{ id: string }, 'agent'>;

function AgentCard({ data }: NodeProps<AgentNode>) {
  const openAgent = useUi((s) => s.openAgent);
  const presence = usePresence(data.id);
  const agent = agentById(data.id);
  if (!agent) return null;
  return (
    <button type="button" onClick={() => openAgent(data.id)} style={{ borderLeftColor: colorOf(data.id) }} className="flex w-48 items-center gap-2 rounded-md border border-l-4 border-line bg-surface p-2 text-left hover:bg-raised">
      <Handle type="target" position={Position.Top} className="opacity-0" />
      <AgentAvatar agent={agent} color={colorOf(data.id)} size={32} decorative />
      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-sm font-medium">{agent.name}</span><span className="truncate text-xs text-muted">{agent.title}</span></span>
      <StatusDot presence={presence} />
      <Handle type="source" position={Position.Bottom} className="opacity-0" />
    </button>
  );
}
const nodeTypes = { agent: AgentCard };

const PER_ROW = 4;

/** Lead on top; each department is a column, `PER_ROW` columns per row (fits at 1280 without scaling). */
function layout(): AgentNode[] {
  const columns = organization.departments.map((d) => organization.agents.filter((a) => a.department === d.id && a.id !== LEAD)).filter((c) => c.length > 0);
  const node = (id: string, x: number, y: number): AgentNode => ({ id, type: 'agent', position: { x, y }, data: { id } });
  const nodes = [node(LEAD, ((PER_ROW - 1) * 220) / 2, 0)];
  let top = 110;
  for (let i = 0; i < columns.length; i += PER_ROW) {
    const row = columns.slice(i, i + PER_ROW);
    row.forEach((c, x) => c.forEach((a, y) => nodes.push(node(a.id, x * 220, top + y * 72))));
    top += Math.max(0, ...row.map((c) => c.length)) * 72 + 48;
  }
  return nodes;
}

export function OrgChart() {
  useT();
  const org = useOrganization();
  const canWrite = useCanWrite();
  const openEditor = useUi((s) => s.openEditor);
  useDeepLink('agent', '/team');
  const { value } = useHistory({ types: ['message.sent'], last: 500 });

  const traffic = useMemo(() => {
    const pairs = new Map<string, { a: string; b: string; count: number }>();
    for (const e of value ?? []) {
      if (!e.target || !agentById(e.actor) || !agentById(e.target)) continue;
      const [a, b] = [e.actor, e.target].sort() as [string, string];
      const key = `${a}|${b}`;
      pairs.set(key, { a, b, count: (pairs.get(key)?.count ?? 0) + 1 });
    }
    return [...pairs.values()].sort((x, y) => y.count - x.count);
  }, [value]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nodes = useMemo(layout, [org]);
  // The canvas grows with its content: no shrinking because of height, the page scrolls instead.
  const height = Math.max(...nodes.map((n) => n.position.y)) + 100;
  const edges = useMemo(() => traffic.map((p): Edge => ({
    id: `${p.a}-${p.b}`, source: p.b === LEAD ? p.b : p.a, target: p.b === LEAD ? p.a : p.b,
    style: { stroke: 'var(--accent)', strokeWidth: Math.min(5, 1 + Math.log2(p.count)), opacity: 0.6 }, focusable: false,
  })), [traffic]);

  return (
    <Screen wide title={t('Organization')} description={t('The team and the real message traffic between agents. Lines get thicker with more messages.')} actions={<div className="flex gap-2"><Button icon={Upload} disabled={!canWrite} title={canWrite ? undefined : readOnlyHint()} onClick={() => openEditor({ kind: 'import' })}>{t('Import')}</Button><Button variant="primary" icon={Plus} disabled={!canWrite} title={canWrite ? undefined : readOnlyHint()} onClick={() => openEditor({ kind: 'agent', id: null })}>{t('Add agent')}</Button></div>}>
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div style={{ height }} className="overflow-hidden rounded-lg border border-line [--xy-controls-button-background-color:var(--surface)] [--xy-controls-button-background-color-hover:var(--raised)] [--xy-controls-button-color:var(--fg)] [--xy-controls-button-border-color:var(--line)] [--xy-attribution-background-color:transparent]">
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.02 }} minZoom={0.85} maxZoom={1} preventScrolling={false} zoomOnScroll={false} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false}>
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <Panel title={t('Message traffic')} padded={false} className="self-start">
          {traffic.length === 0 ? <p className="p-4 text-sm text-muted">{t('No messages between agents yet.')}</p> : (
            <ul className="divide-y divide-line overflow-y-auto">{traffic.map((p) => (
              <li key={`${p.a}|${p.b}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                <AgentChip id={p.a} size={18} /><ArrowRight size={12} aria-hidden className="shrink-0 text-faint" /><AgentChip id={p.b} size={18} />
                <span className="ml-auto text-xs tabular-nums text-muted">{tn(p.count, '{n} message', '{n} messages')}</span>
              </li>
            ))}</ul>
          )}
        </Panel>
      </div>
    </Screen>
  );
}
