import { Moon, Play, Radio, History, Search, Send, Sun, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { AgentProfile, Task } from '@core/types.ts';
import { AgentAvatar, Dialog, Kbd, TaskStatusIcon } from '@/ui/index.ts';
import { cn } from '@/ui/cn.ts';
import { getLocale, useT } from '@/i18n/index.ts';
import { navItems, fold } from './nav.ts';
import type { Mode } from './types.ts';

type Group = 'pages' | 'actions' | 'agents' | 'tasks';
interface Command { id: string; group: Group; label: string; hint?: string; search: string; leading: ReactNode; run(): void }

interface Props {
  open: boolean;
  onClose(): void;
  navigate(to: string): void;
  agents: AgentProfile[];
  tasks: Task[];
  mode: Mode;
  onModeChange(mode: Mode): void;
  theme: 'dark' | 'light';
  onToggleTheme(): void;
  onComposeLead(): void;
}

const icon = (Icon: LucideIcon) => <Icon size={16} aria-hidden className="text-muted" />;
const LIMIT: Record<Group, number> = { pages: 20, actions: 8, agents: 6, tasks: 6 };

/** Ctrl+K command palette: reach pages, agents, tasks and actions from one box. */
export function CommandPalette({ open, onClose, navigate, agents, tasks, mode, onModeChange, theme, onToggleTheme, onComposeLead }: Props) {
  const t = useT();
  const lang = getLocale(); // memo dependency: text is rebuilt when the language changes
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => { if (open) { setQuery(''); setActive(0); } }, [open]);

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate(to);
    const modes: [Mode, string, LucideIcon][] = [['live', t('Switch to live mode'), Radio], ['replay', t('Switch to replay mode'), History], ['demo', t('Start demo'), Play]];
    return [
      ...navItems().map((n): Command => ({ id: `nav:${n.to}`, group: 'pages', label: n.label, search: fold(`${n.label} ${n.keywords ?? ''}`), leading: icon(n.icon), run: go(n.to) })),
      { id: 'act:lead', group: 'actions', label: t('Message Atlas'), search: fold(t('atlas lead message write send')), leading: icon(Send), run: onComposeLead },
      { id: 'act:theme', group: 'actions', label: theme === 'dark' ? t('Switch to light theme') : t('Switch to dark theme'), search: fold(t('theme light dark appearance')), leading: icon(theme === 'dark' ? Sun : Moon), run: onToggleTheme },
      ...modes.filter(([m]) => m !== mode).map(([m, label, Icon]): Command => ({ id: `act:${m}`, group: 'actions', label, search: fold(`${label} ${t('mode live replay demo')}`), leading: icon(Icon), run: () => onModeChange(m) })),
      ...agents.map((a): Command => ({ id: `agent:${a.id}`, group: 'agents', label: a.name, hint: a.title, search: fold(`${a.name} ${a.title} ${a.id}`), leading: <AgentAvatar agent={a} size={20} decorative />, run: go(`/team/${a.id}`) })),
      ...tasks.map((t): Command => ({ id: `task:${t.id}`, group: 'tasks', label: t.title, hint: t.id, search: fold(`${t.id} ${t.title}`), leading: <TaskStatusIcon status={t.status} decorative />, run: go(`/tasks/${t.id}`) })),
    ];
  }, [agents, tasks, navigate, mode, theme, onToggleTheme, onModeChange, onComposeLead, lang]);

  const results = useMemo(() => {
    const q = fold(query.trim());
    const rank = (c: Command) => (!q ? 1 : fold(c.label).startsWith(q) || c.id.endsWith(`:${q}`) ? 0 : c.search.includes(q) ? 1 : -1);
    const taken: Record<string, number> = {};
    return commands
      .filter((c) => (q ? true : c.group === 'pages' || c.group === 'actions') && rank(c) >= 0)
      .sort((a, b) => rank(a) - rank(b))
      .filter((c) => (taken[c.group] = (taken[c.group] ?? 0) + 1) <= LIMIT[c.group]);
  }, [commands, query]);

  // Keep groups contiguous in the list
  const groups = useMemo(() => {
    const order: [Group, string][] = [['pages', t('Pages')], ['actions', t('Actions')], ['agents', t('Agents')], ['tasks', t('Tasks')]];
    return order.map(([g, name]) => ({ name, items: results.filter((r) => r.group === g) })).filter((g) => g.items.length);
  }, [results, lang]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active, flat]);

  const choose = (c: Command | undefined) => { if (!c) return; onClose(); c.run(); };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (flat.length ? (i + 1) % flat.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (flat.length ? (i - 1 + flat.length) % flat.length : 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[active]); }
  };

  return (
    <Dialog open={open} onClose={onClose} label={t('Command palette')} placement="top">
      <div onKeyDown={onKeyDown}>
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} aria-hidden className="text-faint" />
          <input
            data-autofocus
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={flat[active] ? `${id}-${flat[active].id}` : undefined}
            aria-label={t('Search pages, agents, tasks or actions')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search pages, agents, tasks or actions')}
            className="h-12 flex-1 bg-transparent text-lg text-fg placeholder:text-faint focus-visible:outline-none"
          />
        </div>
        <div ref={listRef} id={`${id}-list`} role="listbox" aria-label={t('Results')} className="max-h-[50vh] overflow-y-auto p-1.5">
          {flat.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">{t('No results for "{query}".', { query })}</p>}
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="px-2.5 pb-1 pt-2 text-xs font-medium text-faint">{g.name}</div>
              {g.items.map((c) => {
                const selected = flat[active]?.id === c.id;
                return (
                  <div
                    key={c.id}
                    id={`${id}-${c.id}`}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => setActive(flat.indexOf(c))}
                    onClick={() => choose(c)}
                    className={cn('flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2', selected && 'bg-raised')}
                  >
                    <span className="grid size-5 shrink-0 place-items-center">{c.leading}</span>
                    <span className="min-w-0 flex-1 truncate text-base text-fg">{c.label}</span>
                    {c.hint && <span className="shrink-0 text-xs text-faint">{c.hint}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-xs text-faint">
          <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> {t('navigate')}</span>
          <span className="flex items-center gap-1.5"><Kbd>Enter</Kbd> {t('open')}</span>
          <span className="flex items-center gap-1.5"><Kbd>Esc</Kbd> {t('close')}</span>
        </div>
      </div>
    </Dialog>
  );
}
