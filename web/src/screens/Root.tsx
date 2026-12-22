import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { signCommand } from '@/data/approval.ts';
import { studio, useNow, useOrganization, useStudio } from '@/data/index.ts';
import { AppShell, type Mode } from '@/shell/AppShell.tsx';
import { useT } from '@/i18n/index.ts';
import { Skeleton, toast } from '@/ui/index.ts';
import { fmtFull } from './fmt.ts';
import { AgentPanel } from './AgentPanel.tsx';
import { PlaybackBar } from './PlaybackBar.tsx';
import { TaskPanel } from './TaskPanel.tsx';
import { AgentEditor } from './editors/AgentEditor.tsx';
import { ImportDialog } from './editors/ImportDialog.tsx';
import { useUi } from './state.ts';
import { Overview } from './Overview.tsx';
import { Decisions } from './Decisions.tsx';
import { Tasks } from './Tasks.tsx';
import { Chat } from './Chat.tsx';
import { Boardroom } from './Boardroom.tsx';
import { Research } from './Research.tsx';
import { Deliverables } from './Deliverables.tsx';
import { Experiments } from './Experiments.tsx';
import { OrgChart } from './OrgChart.tsx';
import { Usage } from './Usage.tsx';
import { Projects } from './Projects.tsx';
import { Settings } from './Settings.tsx';
import { History } from './History.tsx';

/** Set by the public web demo build (VITE_STATIC_DEMO=1): no server, so the app always runs the built-in sample scenario. */
const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1';
const OfficePage = lazy(() => import('../office/OfficePage.tsx'));

function Office() {
  return <Suspense fallback={<div className="grid h-full place-items-center"><Skeleton lines={2} className="w-64" /></div>}><OfficePage /></Suspense>;
}

export function Root() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const mode = useStudio((s) => s.mode);
  const connection = useStudio((s) => s.connection);
  const data = useStudio((s) => s.data);
  const lead = useStudio((s) => s.live.agents['lead']);
  const pending = useStudio((s) => Object.keys(s.live.questions).length);
  const playback = useStudio((s) => s.playback);
  const meetings = useStudio((s) => Object.keys(s.live.meetings).length);
  const { project, setProject, panel, closePanel, editor, openEditor } = useUi();
  const organization = useOrganization();
  const now = useNow(5000);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has('demo') || STATIC_DEMO) studio.startDemo(); else studio.goLive();
    return () => studio.stop();
  }, []);
  // Changing the project closes the open panel so it never shows another project's item.
  // Only on a real change: running on first load would close the panel a deep link opened.
  const shownProject = useRef(project);
  useEffect(() => {
    if (shownProject.current === project) return;
    shownProject.current = project;
    closePanel();
  }, [project, closePanel]);

  const projects = useMemo(() => (data?.projects ?? []).filter((v) => v.status !== 'archived'), [data?.projects]);
  const open = data?.inbox.filter((i) => i.answer === null).length ?? 0;
  const attention = data?.tasks.filter((task) => task.status === 'review' || task.status === 'blocked').length ?? 0;
  const compact = pathname === '/office';
  const leadPresence = lead ? (now - (lead.lastSeen ?? 0) > 45 * 60_000 ? 'offline' : lead.presence) : 'offline';

  const changeMode = (next: Mode) => {
    // Pressing Replay again opens the period list.
    if (next === 'replay') navigate('/history');
    else if (next === mode) return;
    else if (next === 'live' && !STATIC_DEMO) studio.goLive();
    else studio.startDemo();
  };

  return (
    <AppShell
      path={pathname}
      navigate={navigate}
      projects={projects}
      activeProject={project}
      onSelectProject={setProject}
      mode={mode}
      onModeChange={changeMode}
      replayLabel={mode === 'replay' && playback ? `${fmtFull(playback.from)} – ${fmtFull(playback.to)}` : undefined}
      connection={connection}
      leadPresence={leadPresence}
      onSendMessage={async (text, signed) => {
        const target = project ?? data?.activeProject ?? '';
        const signature = signed ? await signCommand(text, target) : undefined;
        await studio.actions.sendCommand(text, target || undefined, signature);
        toast(signed ? t('Signed message queued for Atlas.') : t('Message queued for Atlas.'), 'success');
      }}
      agents={organization.agents}
      tasks={data?.tasks ?? []}
      counts={{ inbox: Math.max(open, pending), tasks: attention, meetings }}
      compact={compact}
      playbackBar={playback ? <PlaybackBar /> : undefined}
      panel={panel ? (panel.kind === 'agent' ? <AgentPanel key={panel.id} id={panel.id} /> : <TaskPanel key={panel.id} id={panel.id} />) : undefined}
    >
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/office" element={<Office />} />
        <Route path="/decisions" element={<Decisions />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/tasks/:id" element={<Tasks />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/boardroom" element={<Boardroom />} />
        <Route path="/team" element={<OrgChart />} />
        <Route path="/team/:id" element={<OrgChart />} />
        <Route path="/research" element={<Research />} />
        <Route path="/deliverables" element={<Deliverables />} />
        <Route path="/experiments" element={<Experiments />} />
        <Route path="/usage" element={<Usage />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/history" element={<History />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {editor?.kind === 'agent' && <AgentEditor key={editor.id ?? 'new'} agentId={editor.id} onClose={() => openEditor(null)} />}
      {editor?.kind === 'import' && <ImportDialog onClose={() => openEditor(null)} />}
    </AppShell>
  );
}
