import { ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Moon, Sun } from 'lucide-react';
import type { Project } from '@core/types.ts';
import { IconButton, Menu, Tooltip, cn, type MenuEntry } from '@/ui/index.ts';
import { intlLocale, t, useT } from '@/i18n/index.ts';
import { navGroups, isActive, type NavItem } from './nav.ts';
import type { AppShellProps } from './types.ts';
import { Logo } from './Logo.tsx';

const statusText = (): Record<Project['status'], string> => ({ active: t('Active'), paused: t('Paused'), archived: t('Archived') });

function Brand({ rail }: { rail: boolean }) {
  return (
    <div className={cn('flex h-12 items-center gap-2.5 px-3', rail && 'justify-center px-0')}>
      <Logo className="size-7 shrink-0" />
      {!rail && <span className="truncate text-base font-semibold tracking-tight">MiniEmpireOS</span>}
    </div>
  );
}

function ProjectSwitcher({ rail, projects, active, onSelect }: { rail: boolean; projects: Project[]; active: string | null; onSelect(id: string | null): void }) {
  const t = useT();
  const current = projects.find((v) => v.id === active);
  const name = current?.name ?? t('All projects');
  const visible = projects.filter((v) => v.status !== 'archived' || v.id === active);
  const items: MenuEntry[] = [
    { label: t('All projects'), selected: active === null, onSelect: () => onSelect(null) },
    { separator: true },
    ...visible.map((v): MenuEntry => ({ label: v.name, hint: v.status === 'active' ? undefined : statusText()[v.status], selected: v.id === active, onSelect: () => onSelect(v.id) })),
  ];
  return (
    <div className={cn('px-2 pb-2', rail && 'px-1.5')}>
      <Menu
        items={items}
        matchWidth={!rail}
        trigger={(p) => (
          <Tooltip label={t('Project: {name}', { name })} placement="right" disabled={!rail}>
            <button
              {...p}
              aria-label={rail ? t('Project: {name}', { name }) : undefined}
              className={cn('flex w-full items-center gap-2 rounded-md border border-line bg-bg px-2 text-left transition-colors hover:border-line-strong', rail ? 'h-9 justify-center px-0' : 'h-9')}
            >
              <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-sm bg-raised text-xs font-semibold text-muted">{name.slice(0, 1).toLocaleUpperCase(intlLocale())}</span>
              {!rail && (
                <>
                  <span className="min-w-0 flex-1 truncate text-sm text-fg">{name}</span>
                  <ChevronsUpDown size={14} aria-hidden className="shrink-0 text-faint" />
                </>
              )}
            </button>
          </Tooltip>
        )}
      />
    </div>
  );
}

function NavLink({ item, rail, active, count, navigate }: { item: NavItem; rail: boolean; active: boolean; count: number; navigate(to: string): void }) {
  const link = (
    <a
      href={item.to}
      aria-current={active ? 'page' : undefined}
      aria-label={rail ? `${item.label}${count ? `, ${count}` : ''}` : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(item.to);
      }}
      className={cn('relative flex h-8 items-center gap-2.5 rounded-md text-base transition-colors', rail ? 'w-9 justify-center' : 'px-2.5', active ? 'bg-raised font-medium text-fg' : 'text-muted hover:bg-raised/60 hover:text-fg')}
    >
      {active && <span aria-hidden className="absolute -left-2 top-2 h-4 w-0.5 rounded-full bg-accent" />}
      <item.icon size={16} aria-hidden className={active ? 'text-accent-text' : undefined} />
      {!rail && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {count > 0 && (
        <span className={cn('grid h-4 min-w-4 place-items-center rounded-full px-1 text-xs font-semibold leading-none', item.count === 'inbox' ? 'bg-accent text-accent-fg' : 'bg-fg/10 text-muted', rail && 'absolute -right-1 -top-1')}>
          {count > 99 ? '99+' : count}
        </span>
      )}
    </a>
  );
  return rail ? <Tooltip label={item.label} placement="right">{link}</Tooltip> : link;
}

interface Props extends Pick<AppShellProps, 'path' | 'navigate' | 'projects' | 'activeProject' | 'onSelectProject' | 'counts'> {
  rail: boolean;
  /** `compact` screens force the icon rail, so it cannot be expanded by hand */
  forced: boolean;
  onToggleRail(): void;
  theme: 'dark' | 'light';
  onToggleTheme(): void;
}

export function Sidebar({ rail, forced, onToggleRail, theme, onToggleTheme, path, navigate, projects, activeProject, onSelectProject, counts }: Props) {
  const t = useT();
  return (
    <nav aria-label={t('Main navigation')} className={cn('flex shrink-0 flex-col border-r border-line bg-surface transition-[width]', rail ? 'w-14' : 'w-58')}>
      <Brand rail={rail} />
      <ProjectSwitcher rail={rail} projects={projects} active={activeProject} onSelect={onSelectProject} />
      <div className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-3', rail ? 'items-center px-1.5' : 'px-2')}>
        {navGroups().map((g, i) => (
          <div key={g.label ?? i} className={cn('flex flex-col gap-0.5', rail && 'items-center')}>
            {g.label && (rail ? <div aria-hidden className="mx-auto mb-1 h-px w-5 bg-line" /> : <div className="px-2.5 pb-1 text-xs font-medium text-faint">{g.label}</div>)}
            {g.items.map((item) => (
              <NavLink key={item.to} item={item} rail={rail} active={isActive(path, item.to)} count={item.count ? counts[item.count] : 0} navigate={navigate} />
            ))}
          </div>
        ))}
      </div>
      <div className={cn('flex gap-1 border-t border-line p-2', rail ? 'flex-col items-center' : 'items-center justify-between')}>
        <IconButton label={theme === 'dark' ? t('Switch to light theme') : t('Switch to dark theme')} icon={theme === 'dark' ? Sun : Moon} tooltip="right" onClick={onToggleTheme} />
        {!forced && <IconButton label={rail ? t('Expand navigation') : t('Collapse navigation')} icon={rail ? PanelLeftOpen : PanelLeftClose} tooltip="right" onClick={onToggleRail} />}
      </div>
    </nav>
  );
}
