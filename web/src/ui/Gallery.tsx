import { Bell, Inbox, Plus, Search, Settings, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { organization } from '@/data/org.ts';
import { AppShell, type Connection, type Mode } from '@/shell/AppShell.tsx';
import type { Priority, Task, TaskStatus, Project } from '@core/types.ts';
import { TASK_STATUSES } from '@core/types.ts';
import { t, useT } from '@/i18n/index.ts';
import {
  AgentAvatar, Badge, Button, DataTable, Dialog, Drawer, EmptyState, ErrorState, Field, IconButton, Input, Kbd, Markdown, Menu, Meter, PageHeader, Panel,
  PriorityIcon, RelativeTime, Row, Section, Segmented, Select, Skeleton, Stat, StatusDot, Switch, Tabs, Textarea, Tooltip, TaskStatusIcon, cn, taskStatusLabel, toast,
  type PresenceKind, type Tone,
} from './index.ts';

/**
 * Internal page (/galeri): all components, 20 portraits and a shell preview. For checking with screenshots.
 * URL parameters: `s` section, and for the shell `mode`, `path`, `compact`, `panel`, `theme`.
 */
const params = new URLSearchParams(location.search);
const SECTION_IDS = ['portreler', 'kontroller', 'yuzeyler', 'kaplamalar', 'cerceve'] as const;
type SectionId = (typeof SECTION_IDS)[number];
const sectionLabels = (): Record<SectionId, string> => ({ portreler: t('Portraits'), kontroller: t('Controls'), yuzeyler: t('Surfaces'), kaplamalar: t('Overlays'), cerceve: t('Shell') });

const deptColor = (id: string) => organization.departments.find((d) => d.id === id)?.color;
const presences: PresenceKind[] = ['working', 'waiting', 'idle', 'offline'];
const tones: Tone[] = ['neutral', 'accent', 'success', 'warning', 'danger', 'info'];

function Block({ title, note, children, className }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium text-fg">{title}</h2>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      <div className={cn('flex flex-wrap items-start gap-3', className)}>{children}</div>
    </section>
  );
}

function Portraits() {
  const t = useT();
  return (
    <div className="flex flex-col gap-8">
      <Block title={t('Twenty agents, 96 px')} note={t('Each card: portrait, name, title, outfit and hair style. The background comes from the department color.')}>
        <div className="grid w-full grid-cols-5 gap-x-4 gap-y-6">
          {organization.agents.map((a, i) => (
            <div key={a.id} className="flex items-center gap-3">
              <AgentAvatar agent={a} color={deptColor(a.department)} size={96} presence={presences[i % 4]} />
              <div className="min-w-0">
                <div className="truncate text-base font-medium">{a.name}</div>
                <div className="truncate text-xs text-muted">{a.title}</div>
                <div className="truncate text-xs text-faint">{a.look.hairStyle} · {a.look.topStyle}</div>
              </div>
            </div>
          ))}
        </div>
      </Block>
      <Block title={t('Small sizes')} note={t('20, 24, 28, 32, 40, 48 px; fine face lines are dropped when small, the silhouette and color stay.')}>
        {[20, 24, 28, 32, 40, 48].map((s) => (
          <div key={s} className="flex flex-col gap-2 rounded-md border border-line bg-surface p-2">
            <span className="text-xs text-faint">{s}</span>
            <div className="grid grid-cols-10 gap-1.5">
              {organization.agents.map((a) => <AgentAvatar key={a.id} agent={a} color={deptColor(a.department)} size={s} />)}
            </div>
          </div>
        ))}
      </Block>
      <Block title={t('List context')} note={t('24 px in a row, with a status dot.')}>
        <div className="w-80 divide-y divide-line rounded-lg border border-line bg-surface">
          {organization.agents.slice(0, 6).map((a, i) => (
            <Row key={a.id}>
              <AgentAvatar agent={a} color={deptColor(a.department)} size={24} presence={presences[i % 4]} decorative />
              <span className="flex-1 truncate text-base">{a.name}</span>
              <span className="text-xs text-muted">{a.title}</span>
            </Row>
          ))}
        </div>
      </Block>
    </div>
  );
}

function Controls() {
  const t = useT();
  const [seg, setSeg] = useState('all');
  const [on, setOn] = useState(true);
  return (
    <div className="grid grid-cols-2 gap-x-10 gap-y-8">
      <Block title={t('Buttons')} note={t('Sizes: sm 28 px, md 32 px.')}>
        <Button variant="primary" icon={Plus}>{t('Create task')}</Button>
        <Button>{t('Secondary')}</Button>
        <Button variant="ghost">{t('Ghost')}</Button>
        <Button variant="danger" icon={Trash2}>{t('Delete')}</Button>
        <Button variant="primary" loading>{t('Saving')}</Button>
        <Button disabled>{t('Disabled')}</Button>
        <Button size="sm" variant="primary">{t('Small')}</Button>
        <Button size="sm">{t('Small secondary')}</Button>
        <IconButton label={t('Settings')} icon={Settings} />
        <IconButton label={t('Notifications')} icon={Bell} variant="secondary" />
        <IconButton label={t('Search')} icon={Search} size="sm" pressed />
      </Block>
      <Block title={t('Badges and statuses')}>
        {tones.map((tone) => <Badge key={tone} tone={tone}>{tone}</Badge>)}
        <Badge tone="success" dot>{t('Active')}</Badge>
        <Badge tone="warning" icon={Bell}>{t('Waiting')}</Badge>
        {presences.map((p) => <span key={p} className="inline-flex items-center gap-1.5 text-sm text-muted"><StatusDot presence={p} />{p}</span>)}
      </Block>
      <Block title={t('Task stages')} note={t('Six stages, six distinct shapes.')}>
        {TASK_STATUSES.map((s: TaskStatus) => <span key={s} className="inline-flex w-36 items-center gap-2 text-base"><TaskStatusIcon status={s} />{taskStatusLabel[s]}</span>)}
      </Block>
      <Block title={t('Priority')}>
        {(['low', 'normal', 'high', 'urgent'] as Priority[]).map((p) => <span key={p} className="inline-flex w-28 items-center gap-2 text-base"><PriorityIcon priority={p} />{p}</span>)}
      </Block>
      <Block title={t('Form fields')} className="w-full flex-col">
        <Field label={t('Task title')} hint={t('A short name that states the action.')}><Input placeholder={t('E.g. Validate the payment flow')} /></Field>
        <Field label={t('Description')} error={t('The description must be at least 10 characters.')}><Textarea defaultValue={t('short')} /></Field>
        <Field label={t('Assignee')}><Select defaultValue="a"><option value="a">Atlas</option><option value="b">Deniz</option></Select></Field>
        <Switch checked={on} onChange={setOn} label={t('Notify me when a decision is needed')} />
      </Block>
      <Block title={t('Tabs and selector')} className="w-full flex-col">
        <Tabs label={t('Example')} value={seg} onChange={setSeg} items={[{ value: 'all', label: t('All'), count: 24 }, { value: 'open', label: t('Open'), count: 9 }, { value: 'finished', label: t('Finished') }]} />
        <Segmented label={t('View')} value={seg} onChange={setSeg} items={[{ value: 'all', label: t('All') }, { value: 'open', label: t('Open'), count: 9 }, { value: 'finished', label: t('Finished') }]} />
        <span className="flex items-center gap-2 text-sm text-muted">{t('Keyboard:')} <Kbd>Ctrl K</Kbd> <Kbd>Esc</Kbd> <Kbd>↑</Kbd></span>
      </Block>
    </div>
  );
}

/** Sample rows are built at call time so the titles follow the current language. */
const sampleRows = () => [
  { id: 'T-1', title: t('Data layer and event stream'), status: 'review' as TaskStatus, priority: 'high' as Priority, owner: 'frontend-developer', ts: Date.now() - 12 * 60_000 },
  { id: 'T-2', title: t('Design system and shell'), status: 'in_progress' as TaskStatus, priority: 'urgent' as Priority, owner: 'product-designer', ts: Date.now() - 3 * 3600_000 },
  { id: 'T-3', title: t('Office scene and character motion'), status: 'blocked' as TaskStatus, priority: 'normal' as Priority, owner: 'graphics-developer', ts: Date.now() - 26 * 3600_000 },
  { id: 'T-4', title: t('Usage and cost screen'), status: 'todo' as TaskStatus, priority: 'low' as Priority, owner: 'backend-developer', ts: Date.now() - 4 * 86_400_000 },
  { id: 'T-5', title: t('Competitor scan summary'), status: 'done' as TaskStatus, priority: 'normal' as Priority, owner: 'market-research-analyst', ts: Date.now() - 9 * 86_400_000 },
];
const agentOf = (id: string) => organization.agents.find((a) => a.id === id);

function Surfaces() {
  const t = useT();
  const rows = sampleRows();
  return (
    <div className="grid grid-cols-2 gap-x-10 gap-y-8">
      <div className="col-span-2 flex flex-col gap-6">
        <PageHeader title={t('Tasks')} description={t('All tasks of the project; filter by stage, person and priority.')} actions={<><Button>{t('Export')}</Button><Button variant="primary" icon={Plus}>{t('New task')}</Button></>} />
        <div className="grid grid-cols-4 gap-8">
          <Stat label={t('Open tasks')} value="18" hint={t('3 blocked')} />
          <Stat label={t('In review')} value="4" tone="info" hint={t('oldest 2 h')} />
          <Stat label={t('Finished this week')} value="27" tone="success" />
          <Stat label={t('Awaiting decision')} value="2" tone="warning" hint={t('1 blocking')} />
        </div>
        <Panel title={t('Recent activity')} padded={false} actions={<Button size="sm" variant="ghost">{t('All')}</Button>}>
          <DataTable
            caption={t('Tasks')}
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={() => toast(t('Row selected'))}
            columns={[
              { key: 'id', header: t('Code'), width: '5rem', cell: (r) => <span className="font-mono text-sm text-muted">{r.id}</span> },
              { key: 'title', header: t('Title'), cell: (r) => <span className="flex items-center gap-2"><TaskStatusIcon status={r.status} decorative />{r.title}</span> },
              { key: 'status', header: t('Stage'), width: '9rem', cell: (r) => <span className="text-muted">{taskStatusLabel[r.status]}</span> },
              { key: 'priority', header: t('Priority'), width: '6rem', cell: (r) => <PriorityIcon priority={r.priority} /> },
              { key: 'owner', header: t('Assignee'), width: '10rem', cell: (r) => { const a = agentOf(r.owner); return a ? <span className="flex items-center gap-2"><AgentAvatar agent={a} color={deptColor(a.department)} size={20} decorative />{a.name}</span> : null; } },
              { key: 'ts', header: t('Updated'), width: '8rem', align: 'right', cell: (r) => <RelativeTime ts={r.ts} className="text-muted" /> },
            ]}
          />
        </Panel>
      </div>
      <Section title={t('Usage')} count={3}>
        <Panel padded>
          <div className="flex flex-col gap-3">
            <div><div className="mb-1 flex justify-between text-sm"><span>{t('Daily limit')}</span><span className="text-muted">62%</span></div><Meter label={t('Daily limit')} value={62} max={100} /></div>
            <div><div className="mb-1 flex justify-between text-sm"><span>{t('Weekly limit')}</span><span className="text-warning">88%</span></div><Meter label={t('Weekly limit')} value={88} max={100} tone="warning" /></div>
            <div><div className="mb-1 flex justify-between text-sm"><span>{t('Budget')}</span><span className="text-danger">100%</span></div><Meter label={t('Budget')} value={100} max={100} tone="danger" /></div>
          </div>
        </Panel>
      </Section>
      <Section title={t('Loading')}>
        <Panel><Skeleton lines={4} /></Panel>
      </Section>
      <Panel><EmptyState icon={Inbox} title={t('Nothing awaits your decision')} text={t('It shows up here when the team needs you on something.')} action={<Button>{t('Go to tasks')}</Button>} /></Panel>
      <Panel><ErrorState text={t('Cannot reach the server. Check your connection and try again.')} onRetry={() => toast(t('Retrying'))} /></Panel>
    </div>
  );
}

const markdownSample = () => `${t('## Result summary')}

${t('The market splits into **two segments**; details are in the [source](https://example.com).')}

- ${t('First finding: `risk` is low')}
- ${t('Second finding: cost is *below expectations*')}

| ${t('Segment')} | ${t('Size')} |
|---|---|
| ${t('Individual')} | ${t('120 thousand')} |
| ${t('Corporate')} | ${t('18 thousand')} |

> ${t('Confidence level: medium')}

<script>alert('x')</script><img src=x onerror=alert(1)>
`;

function Overlays() {
  const t = useT();
  const [dialog, setDialog] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [project, setProject] = useState('MiniEmpireOS');
  const cafe = t('Cafe Board');
  return (
    <div className="grid grid-cols-2 gap-x-10 gap-y-8">
      <Block title={t('Dialog, panel, menu, tooltip, toast')}>
        <Button onClick={() => setDialog(true)}>{t('Open dialog')}</Button>
        <Button onClick={() => setDrawer((d) => !d)}>{t('Toggle side panel')}</Button>
        <Menu
          items={[{ label: 'MiniEmpireOS', selected: project === 'MiniEmpireOS', onSelect: () => setProject('MiniEmpireOS') }, { label: cafe, selected: project === cafe, onSelect: () => setProject(cafe) }, { separator: true }, { label: t('Archive'), icon: Trash2, danger: true, onSelect: () => toast(t('Archived'), 'warning') }]}
          trigger={(p) => <Button {...p}>{project}</Button>}
        />
        <Tooltip label={t('A short explanation')}><Button variant="ghost">{t('Hover me')}</Button></Tooltip>
        {tones.slice(2).map((tone) => <Button key={tone} size="sm" onClick={() => toast(t('{tone} message: operation completed', { tone }), tone)}>{tone}</Button>)}
      </Block>
      <Block title={t('Relative time')}>
        {[20_000, 5 * 60_000, 3 * 3600_000, 2 * 86_400_000, 20 * 86_400_000].map((d) => <span key={d} className="w-28 text-sm"><RelativeTime ts={Date.now() - d} /></span>)}
      </Block>
      <div className="col-span-2">
        <Block title={t('Markdown (scripts and event attributes are stripped)')}>
          <Panel className="w-full max-w-2xl"><Markdown text={markdownSample()} /></Panel>
        </Block>
      </div>
      <Dialog open={dialog} onClose={() => setDialog(false)} title={t('Delete task')} footer={<><Button onClick={() => setDialog(false)}>{t('Cancel')}</Button><Button variant="danger" onClick={() => { setDialog(false); toast(t('Deleted'), 'danger'); }}>{t('Delete')}</Button></>}>
        <p className="p-4 text-base text-muted">{t('This cannot be undone. The task history and comments are deleted too.')}</p>
      </Dialog>
      {drawer && (
        <div className="fixed inset-y-0 right-0 z-30 w-[26rem] border-l border-line shadow-panel">
          <Drawer title={t('T-2 Design system')} subtitle={t('Mira · In progress')} leading={<TaskStatusIcon status="in_progress" decorative />} onClose={() => setDrawer(false)}>
            <div className="p-4 text-base text-muted">{t('Detail content flows here; the header stays, the body scrolls.')}</div>
          </Drawer>
        </div>
      )}
    </div>
  );
}

const sampleProjects = (): Project[] => [
  { id: 'agent-office', name: 'MiniEmpireOS', summary: null, kind: 'internal', status: 'active', createdAt: 0, updatedAt: 0 },
  { id: 'kafe-panosu', name: t('Cafe Board'), summary: null, kind: 'project', status: 'active', createdAt: 0, updatedAt: 0 },
  { id: 'eski', name: t('Old Experiment'), summary: null, kind: 'project', status: 'paused', createdAt: 0, updatedAt: 0 },
];
const sampleTasks = (): Task[] => sampleRows().map((r) => ({ id: r.id, project: 'agent-office', title: r.title, description: null, acceptance: null, status: r.status, priority: r.priority, assignee: r.owner, reviewer: null, createdBy: 'lead', deps: [], revision: 0, blockedReason: null, submission: null, files: [], createdAt: r.ts, updatedAt: r.ts, completedAt: null }));

function ShellPreview() {
  const t = useT();
  const rows = sampleRows();
  const projects = sampleProjects();
  const tasks = sampleTasks();
  const [path, setPath] = useState(params.get('path') ?? '/');
  const [mode, setMode] = useState<Mode>((params.get('mode') as Mode | null) ?? 'live');
  const [active, setActive] = useState<string | null>('agent-office');
  const [panel, setPanel] = useState(params.get('panel') === '1');
  const compact = params.get('compact') === '1';
  const connection = (params.get('conn') as Connection | null) ?? 'open';
  const lead = agentOf('lead');
  return (
    <AppShell
      path={path}
      navigate={(to) => { setPath(to); if (to.startsWith('/tasks/')) setPanel(true); }}
      projects={projects}
      activeProject={active}
      onSelectProject={setActive}
      mode={mode}
      onModeChange={setMode}
      replayLabel={t('Dec 12, 14:00 – 15:30')}
      connection={connection}
      leadPresence="working"
      onSendMessage={async (text) => { await new Promise((r) => setTimeout(r, 400)); if (text.includes('error')) throw new Error(t('The server did not accept the message.')); }}
      agents={organization.agents}
      tasks={tasks}
      counts={{ inbox: 2, tasks: 18, meetings: 1 }}
      compact={compact}
      panel={panel && <Drawer title={t('T-2 Design system')} subtitle={t('Mira · In progress')} leading={lead && <AgentAvatar agent={lead} size={32} decorative />} onClose={() => setPanel(false)}><div className="p-4 text-base text-muted">{t('Panel content.')}</div></Drawer>}
      playbackBar={mode !== 'live' ? <div className="flex h-12 items-center gap-3 border-t border-line bg-surface px-4 text-sm text-muted">{t('Playback bar slot (filled by the frontend developer)')}</div> : undefined}
    >
      {compact ? (
        <div className="grid h-full place-items-center bg-raised text-muted">{t('Scene area (no padding)')}</div>
      ) : (
        <div className="flex flex-col gap-6">
          <PageHeader title={t('Command Center')} description={t('Where the company stands today.')} actions={<Button variant="primary" icon={Plus} onClick={() => setPanel(true)}>{t('New task')}</Button>} />
          <div className="grid grid-cols-4 gap-8">
            <Stat label={t('Working agents')} value="6" tone="success" hint={t('20-person roster')} />
            <Stat label={t('Open tasks')} value="18" />
            <Stat label={t('Awaiting decision')} value="2" tone="warning" />
            <Stat label={t('Events today')} value="1,284" />
          </div>
          <Panel title={t('Tasks')} padded={false}>
            <div className="divide-y divide-line">
              {rows.map((r) => (
                <Row key={r.id} onClick={() => setPanel(true)}>
                  <TaskStatusIcon status={r.status} decorative />
                  <span className="w-10 font-mono text-sm text-muted">{r.id}</span>
                  <span className="flex-1 truncate">{r.title}</span>
                  <PriorityIcon priority={r.priority} />
                  <RelativeTime ts={r.ts} className="w-20 text-right text-sm text-muted" />
                </Row>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </AppShell>
  );
}

export function Gallery() {
  const t = useT();
  const initial = (params.get('s') as SectionId | null) ?? 'portreler';
  const [section, setSection] = useState<SectionId>(SECTION_IDS.some((s) => s === initial) ? initial : 'portreler');
  const labels = sectionLabels();
  if (params.get('theme') === 'light') document.documentElement.dataset.theme = 'light';
  if (section === 'cerceve') return <ShellPreview />;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[110rem] flex-col gap-6 px-8 py-6">
        <PageHeader title={t('Gallery')} description={t('Design system components, twenty agent portraits and the app shell. For internal review only.')} />
        <Tabs<SectionId> label={t('Section')} value={section} onChange={setSection} items={SECTION_IDS.map((s) => ({ value: s, label: labels[s] }))} />
        {section === 'portreler' && <Portraits />}
        {section === 'kontroller' && <Controls />}
        {section === 'yuzeyler' && <Surfaces />}
        {section === 'kaplamalar' && <Overlays />}
      </div>
    </div>
  );
}
