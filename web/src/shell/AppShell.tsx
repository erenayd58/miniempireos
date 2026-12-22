import { useCallback, useEffect, useState } from 'react';
import { Toaster, cn } from '@/ui/index.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { Sidebar } from './Sidebar.tsx';
import { ConnectionChip, LeadMessage, ModeSwitch, SearchButton } from './TopBar.tsx';
import { useTheme } from './useTheme.ts';
import { useT } from '@/i18n/index.ts';
import type { AppShellProps } from './types.ts';

export type { AppShellProps, Connection, Mode } from './types.ts';

const RAIL_KEY = 'studio.nav.collapsed';
const PANEL_WIDTH = 'w-[26rem]';

/**
 * App frame: left navigation, top bar (mode, search, lead message, connection), content, right panel slot and bottom playback bar.
 * Purely presentational: data, routing and sending come in as props.
 */
export function AppShell(props: AppShellProps) {
  const t = useT();
  const { path, navigate, mode, onModeChange, replayLabel, connection, leadPresence, onSendMessage, agents, tasks, counts, compact, playbackBar, panel, children } = props;
  const [theme, toggleTheme] = useTheme();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; } });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const rail = Boolean(compact) || collapsed;
  const lead = agents.find((a) => a.id === 'lead');
  const live = mode === 'live';

  const toggleRail = useCallback(() => setCollapsed((c) => { const next = !c; try { localStorage.setItem(RAIL_KEY, next ? '1' : '0'); } catch { /* storage unavailable */ } return next; }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const modeLine = mode === 'replay'
    ? { text: `${t('Replay')}${replayLabel ? ` · ${replayLabel}` : ''}`, hint: t('Read-only'), cls: 'text-info', bar: 'bg-info' }
    : mode === 'demo'
      ? { text: t('Demo'), hint: t('Sample data; real records are not affected'), cls: 'text-accent-text', bar: 'bg-accent' }
      : null;

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <a href="#main" className="sr-only z-[90] rounded-md bg-accent px-3 py-1.5 text-accent-fg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t('Skip to content')}</a>
      <div aria-hidden className={cn('h-0.5 shrink-0', modeLine?.bar)} />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          rail={rail}
          forced={Boolean(compact)}
          onToggleRail={toggleRail}
          theme={theme}
          onToggleTheme={toggleTheme}
          path={path}
          navigate={navigate}
          projects={props.projects}
          activeProject={props.activeProject}
          onSelectProject={props.onSelectProject}
          counts={counts}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className={'flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4'}>
            <ModeSwitch mode={mode} onChange={onModeChange} />
            {modeLine && (
              <span className={cn('flex min-w-0 items-center gap-2 text-sm', modeLine.cls)}>
                <span className="truncate font-medium">{modeLine.text}</span>
                <span className="hidden truncate text-muted xl:inline">{modeLine.hint}</span>
              </span>
            )}
            <div className="flex flex-1 justify-center px-2"><SearchButton onClick={() => setPaletteOpen(true)} /></div>
            <LeadMessage lead={lead} presence={leadPresence} disabled={!live} open={composeOpen} onOpenChange={setComposeOpen} onSend={onSendMessage} />
            {live && <ConnectionChip connection={connection} />}
          </header>
          <div className="relative flex min-h-0 flex-1">
            <main id="main" tabIndex={-1} className={cn('min-w-0 flex-1', compact ? 'relative overflow-hidden' : 'overflow-y-auto px-8 py-6')}>
              {compact ? children : <div className="mx-auto w-full max-w-[90rem]">{children}</div>}
            </main>
            {panel && (
              <div className={cn(PANEL_WIDTH, 'shrink-0 border-l border-line', compact && 'absolute inset-y-0 right-0 z-20 shadow-panel')}>{panel}</div>
            )}
          </div>
          {playbackBar && <div className="shrink-0">{playbackBar}</div>}
        </div>
      </div>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navigate={navigate}
        agents={agents}
        tasks={tasks}
        mode={mode}
        onModeChange={onModeChange}
        theme={theme}
        onToggleTheme={toggleTheme}
        onComposeLead={() => setComposeOpen(true)}
      />
      <Toaster />
    </div>
  );
}
